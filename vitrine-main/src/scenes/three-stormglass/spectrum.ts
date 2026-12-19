import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import {
  Fn,
  If,
  instancedArray,
  instanceIndex,
  invocationLocalIndex as lane,
  storageTexture,
  texture,
  uint,
  uvec2,
  uniform,
  vec4,
  wgslFn,
  workgroupArray,
  workgroupBarrier,
  workgroupId,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Lighting } from './lighting';

export const N = 256;
export const BANDS = [
  {
    length: 437,
    direction: 0.769,
    peak: 18.3,
    fade: 1.76,
    power: 12,
    rms: 1.21,
    gain: 1,
    chop: 1.27,
  },
  {
    length: 113,
    direction: 0.286,
    peak: 4.23,
    fade: 0.283,
    power: 5,
    rms: 0.86,
    gain: 0.84,
    chop: 1.24,
  },
  {
    length: 22.7,
    direction: 0.423,
    peak: 0.558,
    fade: 0.069,
    power: 3,
    rms: 0.067,
    gain: 1,
    chop: 1.04,
  },
  {
    length: 3.79,
    direction: 0.35,
    peak: 0.064,
    fade: 0.009,
    power: 4,
    rms: 0.0044,
    gain: 1,
    chop: 0.71,
  },
];
export const LENGTHS = `vec4f(${BANDS.map((b) => b.length.toFixed(2)).join(',')})`;
const GAIN = `vec4f(${BANDS.map((b) => b.gain.toFixed(2)).join(',')})`;
const RATE = `vec4f(${BANDS.map((b) => b.chop).join(',')})`;
export const BAND_SAMPLING = `
fn waveBand(field:texture_2d_array<f32>,s:sampler,p:vec2f,i:u32,footprint:f32)->vec4f{
  let L=${LENGTHS};
  let lod=log2(max(1.,footprint*${N}./L[i]));
  return textureSampleLevel(field,s,p/L[i]+.5/${N}.,i32(i),lod);
}
fn bandSample(field:texture_2d_array<f32>,s:sampler,p:vec2f,i:u32)->vec4f{
  return waveBand(field,s,p,i,0.);
}
fn orbitSample(field:texture_2d_array<f32>,s:sampler,p:vec2f)->vec4f{
  return bandSample(field,s,p,0u)+bandSample(field,s,p,1u);
}`;

// Independent directional spectra. Each complex seed is stored alongside the
// conjugate at -k. RMS height is defined before the sea-state control is applied.
export function waveSeeds(index: number) {
  const band = BANDS[index]!;
  const along = Math.cos(band.direction),
    across = Math.sin(band.direction);
  let seed = 88726 + index * 7141;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed + 0.5) / 4294967296;
  };
  const values = new Float32Array(4 * N * N);
  let power = 0;
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      if ((x === 0 && z === 0) || x === N / 2 || z === N / 2) continue;
      const kx = ((x > N / 2 ? x - N : x) * Math.PI * 2) / band.length;
      const kz = ((z > N / 2 ? z - N : z) * Math.PI * 2) / band.length;
      const k = Math.hypot(kx, kz);
      const projection = (along * kx + across * kz) / k;
      const spread =
        (0.015 + 0.985 * Math.abs(projection) ** band.power) * (projection < 0 ? 0.026 : 1);
      const variance =
        (spread * Math.exp(-1 / (k * band.peak) ** 2 - (k * band.fade) ** 2)) / k ** 4;
      const radii = Math.sqrt(-2 * variance * Math.log(random()));
      const phase = 2 * Math.PI * random();
      const a = radii * Math.cos(phase);
      const b = radii * Math.sin(phase);
      const offset = (z * N + x) * 4;
      const partner = (((N - z) % N) * N + ((N - x) % N)) * 4;
      values[offset] = values[partner + 2] = a;
      values[offset + 1] = b;
      values[partner + 3] = -b;
      power += 2 * radii * radii;
    }
  }
  const scale = band.rms / Math.sqrt(power);
  for (let i = 0; i < values.length; i++) values[i] = values[i]! * scale;
  return values;
}

const evolve = wgslFn(`
fn phasors(sample0:vec4f,index:vec2u,i:u32,t:f32) -> vec4f {
  let coord=vec2f(index)-select(vec2f(0.),vec2f(${N}.),index>=vec2u(${N / 2}u));
  let L=${LENGTHS};
  let k=coord*(6.2831853/L[i]);
  let size=length(k);
  let dir=k/max(.00001,size);
  let tension=select(0.,.000072*size*size,i==3u);
  let w=sqrt((9.81+tension)*size);
  let c=cos(w*t);
  let s=sin(w*t);
  let forward=sample0.xy*c+sample0.yx*vec2f(s,-s);
  let reverse=sample0.zw*c+sample0.wz*vec2f(-s,s);
  let h=forward+reverse;
  let d=vec2f(-h.y,h.x);
  // Each complex transform carries two real fields, (height, Dx) and (Dz, vertical velocity).
  return vec4f(h*(1.-dir.x),d*dir.y+w*(forward-reverse));
}`);

const CHOPPINESS = `
fn steepness(wind:f32)->f32 {
  return min(1.08,wind)*mix(.67,1.,smoothstep(.04,.97,wind));
}`;

const amplitude = wgslFn(`
fn seaState(v:vec4f,i:u32,wind:f32)->vec4f {
  let rates=${RATE};
  let steep=rates[i]*steepness(wind);
  return v*${GAIN}[i]*vec4f(wind,steep,steep,wind);
}
${CHOPPINESS}`);

const permute = wgslFn(`fn reverse8(x:u32)->u32 { return reverseBits(x)>>24u; }`);
const twist = wgslFn(`
fn multiplyPair(v:vec4f,j:u32,span:u32)->vec4f{
  let theta=3.14159265*f32(j)/f32(span);
  return cos(theta)*v+sin(theta)*v.yxwz*vec4f(-1.,1.,-1.,1.);
}`);

const gradients = wgslFn(`
fn compression(field:texture_2d_array<f32>,coord:vec2u,i:u32,previous:f32,dt:f32)->vec4f {
  let p=vec2i(coord);
  let mask=vec2i(${N - 1});
  let L=${LENGTHS};
  let step=L[i]/${N}.;
  let u=vec2i(1,0);
  let v=vec2i(0,1);
  let dx=(textureLoad(field,(p+u)&mask,i32(i),0)-textureLoad(field,(p-u)&mask,i32(i),0)).yxz/(2.*step);
  let dz=(textureLoad(field,(p+v)&mask,i32(i),0)-textureLoad(field,(p-v)&mask,i32(i),0)).yxz/(2.*step);
  let normal=cross(dz+vec3f(0.,0.,1.),dx+vec3f(1.,0.,0.));
  let J=normal.y;
  let prior=select(0.,previous*exp(-dt*vec4f(.594,.953,3.4,7.)[i]),dt>=0.);
  let breaking=1.-smoothstep(.104,.632,J);
  return vec4f(normal,max(prior,breaking));
}`);

const drift = wgslFn(`
fn orbitalSpeed(v:vec4f,old:vec4f,jacobian:f32,dt:f32,wind:f32)->vec4f{
  // Exclude the instantaneous change in wave scale from particle velocity.
  let ratio=steepness(wind)/max(.0001,steepness(old.w));
  let vel=clamp((v.yz-old.xy*ratio)/max(.0001,dt),vec2f(-12.),vec2f(12.));
  let c=select(vec2f(.0),vel,dt>.0001);
  return vec4f(c,jacobian,v.a);
}
${CHOPPINESS}`);

export function simulateSea(ctx: ThreeWebGPUContext, lighting: Lighting) {
  const { renderer, disposables } = ctx;
  const spectra = new Float32Array(N * N * 4 * BANDS.length);
  for (let i = 0; i < BANDS.length; i++) spectra.set(waveSeeds(i), i * N * N * 4);
  const seeds = instancedArray(spectra, 'vec4');
  const scratch = instancedArray(N * N * BANDS.length, 'vec4');
  const history = instancedArray(N * N * BANDS.length, 'vec4');
  const step = uniform(0);
  const commit = uniform(true);
  const clock = uniform(0);
  const layers = (depth: number, filtered: boolean) => {
    const target = disposables.track(new THREE.StorageArrayTexture(N, N, depth));
    target.type = THREE.HalfFloatType;
    target.wrapS = target.wrapT = THREE.RepeatWrapping;
    target.minFilter = filtered ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    target.generateMipmaps = filtered;
    target.mipmapsAutoUpdate = false;
    return target;
  };
  const waves = layers(BANDS.length, true);
  const moments = layers(BANDS.length, true);
  moments.anisotropy = 4;
  const speed = layers(2, false);
  // One dispatch per level reduces all four layers. Do this only for the
  // displayed water state, never for the intermediate surf physics ticks.
  const pyramid = Array.from({ length: Math.log2(N) }, (_, level) => {
    const width = N >> (level + 1);
    return Fn(() => {
      const layer = instanceIndex.div(uint(width * width));
      const xy = uvec2(
        instanceIndex.mod(uint(width)),
        instanceIndex.div(uint(width)).mod(uint(width)),
      );
      for (const field of [waves, moments]) {
        const previous = storageTexture(field).setMipLevel(level).toReadOnly();
        const output = storageTexture(field).setMipLevel(level + 1);
        previous.mergeable = output.mergeable = false;
        const block = xy.mul(uint(2));
        const read = (x: number, y: number) => previous.depth(layer).load(block.add(uvec2(x, y)));
        const sum = read(0, 0).add(read(1, 0)).add(read(0, 1)).add(read(1, 1));
        output.depth(layer).store(xy, sum.mul(0.25));
      }
    })().compute(width * width * BANDS.length);
  });
  const row = workgroupId.x.mod(uint(N));
  const band = workgroupId.x.div(uint(N));
  const base = band.mul(uint(N * N));
  const cache = () => {
    const a = workgroupArray('vec4', N);
    // r187 provides element() on WorkgroupInfoNode but its declaration omits it.
    return a as typeof a & { element: (i: THREE.Node) => THREE.Node<'vec4'> };
  };
  const transform = (horizontal: boolean) => {
    let input = cache();
    let output = cache();
    return Fn(() => {
      const slots = [lane, lane.add(uint(N / 2))];
      for (const x of slots) {
        const k = permute(x) as THREE.Node<'uint'>;
        const at = base.add(row.mul(uint(N))).add(k);
        const wave = horizontal
          ? (evolve(seeds.element(at), uvec2(k, row), band, clock) as THREE.Node<'vec4'>)
          : scratch.element(at);
        input.element(x).assign(wave);
      }
      for (let half = 1; half < N; half *= 2) {
        workgroupBarrier();
        const span = uint(half);
        const offset = lane.bitAnd(uint(half - 1)).toVar();
        const first = lane.mul(2).sub(offset).toVar();
        const second = first.add(span);
        const a = input.element(first);
        const b = twist(input.element(second), offset, span) as THREE.Node<'vec4'>;
        output.element(first).assign(a.add(b));
        output.element(second).assign(a.sub(b));
        [input, output] = [output, input];
      }
      workgroupBarrier();
      for (const x of slots) {
        const v = input.element(x);
        if (horizontal) scratch.element(base.add(x.mul(uint(N))).add(row)).assign(v);
        else
          storageTexture(waves)
            .depth(band)
            .store(uvec2(row, x), amplitude(v, band, lighting.wind));
      }
    })().computeKernel([N / 2]);
  };
  const normals = Fn(() => {
    const pixel = uvec2(lane, row);
    const id = workgroupId.x.mul(uint(N)).add(lane);
    const old = history.element(id).toVar();
    const v = texture(waves).depth(band).load(pixel).toVar();
    const n = (gradients(texture(waves), pixel, band, old.z, step) as THREE.Node<'vec4'>).toVar();
    const slope = n.xz.div(n.y.max(0.34)).toVar();
    storageTexture(moments)
      .depth(band)
      .store(pixel, vec4(slope, slope.dot(slope), n.w));
    If(band.lessThan(uint(2)), () => {
      const u = (drift(v, old, n.y, step, lighting.wind) as THREE.Node<'vec4'>).toVar();
      storageTexture(speed).depth(band).store(pixel, u);
    });
    If(commit, () => {
      history.element(id).assign(vec4(v.gb, n.w, lighting.wind));
    });
  })().computeKernel([N]);
  const kernels = [transform(true), transform(false), normals];
  for (const kernel of [...kernels, ...pyramid]) disposables.track(kernel);
  disposables.add(() => {
    seeds.value.dispose();
    scratch.value.dispose();
    history.value.dispose();
  });
  const update = (t: number, dt: number, advance = true) => {
    // Fractional samples need orbital velocity and foam decay too. The next
    // fixed tick must still start with the last committed displacement.
    commit.value = advance;
    step.value = dt;
    clock.value = t;
    renderer.compute(kernels, [N * BANDS.length, 1, 1]);
  };
  return {
    update,
    spectra,
    filter: () => renderer.compute(pyramid),
    water: texture(waves),
    moments: texture(moments),
    velocity: texture(speed),
  };
}

export type Spectrum = ReturnType<typeof simulateSea>;
