import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import {
  atomicLoad,
  atomicStore,
  Fn,
  globalId,
  instanceIndex,
  instancedArray,
  sampler,
  texture,
  textureStore,
  uint,
  uniform,
  uvec2,
  wgsl,
  wgslFn,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { type Shoreline } from './headland';
import { uprush } from './runup';
import { BAND_SAMPLING, type Spectrum } from './spectrum';

export const RATE = 24;
export const MEMORY = 96;
export const GRID = 512;
const STEP = 288 / GRID;
export const DT = 1 / RATE;

// A wind jump rebuilds the short wave history. Only new ticks should age
// water already on land. A seek or scene reset starts with dry surfaces.
export function surfSteps(tick: number, target: number, windChange: number) {
  const rewind = tick < 0 || target < tick;
  const reset = rewind || target - tick > 4 || Math.abs(windChange) > 0.33;
  const first = reset ? target - 1.5 * RATE + 1 : tick + 1;
  return { first, reset, replayThrough: rewind ? first - 1 : tick };
}

// Solve X=q+D(q,t) before sampling at a stationary wall. The velocity
// is the material velocity, so outgoing waves cannot trigger an impact.
export const INCIDENT = `
fn restPoint(p:vec2f,w:texture_2d_array<f32>,s:sampler)->vec2f {
  let first=p-orbitSample(w,s,p).yz;
  return p-orbitSample(w,s,first).yz;
}
fn incoming(elevation:f32,u:f32,rise:f32)->f32 {
  let head=clamp((elevation+.04)/2.05,.0,1.);
  let pressure=clamp((u-.44)/2.52,.0,1.);
  return sqrt(pressure*head)*(.66+.34*clamp((rise+.55)*.55,.0,1.));
}`;

const collision = wgslFn(`
fn wall(point:vec4f,w:texture_2d_array<f32>,velocity:texture_2d_array<f32>,s:sampler,
         state:texture_2d<f32>,b:sampler)->vec4f{
  let p=point.xy;
  let n=point.zw;
  let q=restPoint(p+1.5*n,w,s);
  let motion=orbitSample(velocity,s,q);
  let level=orbitSample(w,s,q);
  let run=textureSampleLevel(state,b,(p+n)/288.+.5,0.);
  let forward=-dot(n,motion.xy);
  let force=incoming(level.x,forward,level.w);
  let sideways=dot(vec2f(-n.y,n.x),motion.xy);
  return vec4f(level.x+run.x,force,forward,sideways);
}
${BAND_SAMPLING}
${INCIDENT}`);

const incident = wgsl(BAND_SAMPLING + INCIDENT);
const onshore = wgslFn(uprush(GRID, DT), [incident]);
const deflect = wgslFn(
  `
fn surfCell(pixel:vec2u,land:texture_2d<f32>,source:texture_2d<f32>,b:sampler,
    ocean:texture_2d_array<f32>,velocity:texture_2d_array<f32>,s:sampler,fall:u32,clean:f32)->vec4f{
  let xy=vec2i(pixel);
  let grid=vec2f(${GRID}.);
  let st=(vec2f(pixel)+.5)/grid;
  let world=(st-.5)*288.;
  let f=textureLoad(land,xy,0).xy;
  let depth=18.-38.*f.y;
  let coast=(f.x-.5)*72.;
  if(coast>30.||coast< -8.){return vec4f(.0);}
  let i=vec2i(1,0);
  let j=vec2i(0,1);
  let gradient=vec2f(textureLoad(land,xy+i,0).x-textureLoad(land,xy-i,0).x,
                     textureLoad(land,xy+j,0).x-textureLoad(land,xy-j,0).x);
  let normal=gradient*inverseSqrt(.000004+dot(gradient,gradient));
  let before=1.-clean;
  let state=textureLoad(source,xy,0)*before;
  let q=restPoint(world,ocean,s);
  let m=orbitSample(velocity,s,q);
  let wave=orbitSample(ocean,s,q);
  let u=-dot(m.xy,normal);
  let strike=incoming(wave.x,u,wave.w);
  let hit=(1.-smoothstep(.92,3.8,abs(coast-.65)))*strike;
  let dh=textureLoad(source,xy+i,0)+textureLoad(source,xy-i,0)
        +textureLoad(source,xy+j,0)+textureLoad(source,xy-j,0)-4.*state;
  let lap=dh.x*before/(${STEP}*${STEP});
  let dt=${DT};
  // The residual solves a damped two-dimensional wave equation. A soft
  // boundary ramps up to the local excess head, providing an outward pulse.
  let speed=3.98+1.96*smoothstep(.0,12.,depth);
  let reflectivity=1.-smoothstep(1.7,4.,abs(coast-.37));
  let forcing=29.*hit*(.76+.23*min(u,4.))-13.5*state.x*reflectivity;
  let damp=exp(-dt*(1.24+1.26*reflectivity+8.7*smoothstep(.0,3.,-coast)));
  let edge=1.-smoothstep(18.,29.,coast);
  let v=clamp((state.y+dt*(speed*speed*lap+forcing))*damp,-9.,9.)*edge;
  let residual=clamp(state.x+dt*v,-1.4,2.63)*edge;
  let flow=m.xy+normal*(1.26+3.16*state.z+max(0.,-v)*.83)+vec2f(.772,.379);
  let old=textureSampleLevel(source,b,st-flow*(dt/288.),0.).z*before;
  let contact=1.-smoothstep(.12,2.89,abs(coast));
  let air=hit*1.78+contact*(.127+.472*max(.0,u)+.273*abs(m.w));
  let energy=clamp(f32(fall)/1024.,0.,1.)*before;
  let churn=clamp(.943*old+.057*(state.z+.25*before*dh.z),0.,1.);
  let foam=clamp(churn*exp(-dt*.37)+dt*air+.39*energy,0.,1.)*edge;
  return vec4f(residual,v,foam,hit);
}`,
  [incident],
);

export function surf(ctx: ThreeWebGPUContext, sea: Spectrum, shore: Shoreline) {
  const { renderer, disposables } = ctx;
  const { water, velocity } = sea;
  const { bed, runs } = shore;
  const sites = runs.flat();
  const count = sites.length;
  const addresses = instancedArray(new Float32Array(sites.flat()), 'vec4');
  const fallout = instancedArray(2 * GRID * GRID, 'uint').toAtomic();
  const clear = uniform(0);
  const elapsed = uniform(DT);
  const slot = uniform(0);
  const phase = uniform(0);
  const fill = uniform(0);
  const make = (w: number, h: number) => {
    const target = disposables.track(new THREE.StorageTexture(w, h));
    target.type = THREE.HalfFloatType;
    target.magFilter = target.minFilter = THREE.LinearFilter;
    target.generateMipmaps = false;
    return target;
  };
  const log = make(count, MEMORY);
  const A = make(GRID, GRID),
    B = make(GRID, GRID);
  const filmA = make(GRID, GRID),
    filmB = make(GRID, GRID);
  const lastWash = texture(filmB);
  const wash = texture(filmA);
  const lastState = texture(B);
  const state = texture(A);
  const impacts = texture(log);
  const solve = (
    prev: THREE.StorageTexture,
    next: THREE.StorageTexture,
    film: THREE.StorageTexture,
    nextFilm: THREE.StorageTexture,
  ) =>
    Fn(() => {
      const at = globalId.xy;
      const index = at.y.mul(uint(GRID)).add(at.x);
      const returned = atomicLoad(fallout.element(index)).toVar();
      atomicStore(fallout.element(index), uint(0));
      const deposited = fallout.element(index.add(uint(GRID * GRID)));
      const splash = atomicLoad(deposited).toVar();
      atomicStore(deposited, uint(0));
      const cell = (
        deflect(
          at,
          bed,
          texture(prev),
          sampler(bed),
          water,
          velocity,
          sampler(water),
          returned,
          clear,
        ) as THREE.Node<'vec4'>
      ).toVar();
      textureStore(next, at, cell);
      textureStore(
        nextFilm,
        at,
        onshore(at, bed, texture(film), cell, splash, clear, elapsed, water, sampler(water)),
      );
    })().computeKernel([8, 8]);
  const waveA = disposables.track(solve(A, B, filmA, filmB));
  const waveB = disposables.track(solve(B, A, filmB, filmA));
  const probes = disposables.track(
    Fn(() => {
      const impulse = collision(
        addresses.element(instanceIndex),
        water,
        velocity,
        sampler(water),
        state,
        sampler(bed),
      );
      textureStore(log, uvec2(instanceIndex, uint(slot)), impulse);
    })().compute(count),
  );
  disposables.add(() => {
    addresses.value.dispose();
    fallout.value.dispose();
  });
  let flip = false;
  function advance(tick: number, reset: boolean, replay: boolean) {
    elapsed.value = replay ? 0 : DT;
    clear.value = reset ? 1 : 0;
    slot.value = tick % MEMORY;
    fill.value = reset ? 1 : Math.min(MEMORY, fill.value + 1);
    renderer.compute(flip ? waveB : waveA, [GRID / 8, GRID / 8, 1]);
    lastState.value = flip ? B : A;
    state.value = flip ? A : B;
    lastWash.value = flip ? filmB : filmA;
    wash.value = flip ? filmA : filmB;
    flip = !flip;
    renderer.compute(probes);
  }
  return {
    advance,
    addresses,
    fallout,
    impacts,
    count,
    clear,
    slot,
    fill,
    phase,
    state,
    lastState,
    wash,
    lastWash,
  };
}

export type Surf = ReturnType<typeof surf>;
