import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import {
  Fn,
  If,
  atomicMax,
  cameraPosition,
  instanceIndex,
  instancedArray,
  positionWorld,
  sampler,
  storage,
  varying,
  uniform,
  uint,
  uv,
  uvec2,
  vec4,
  wgsl,
  wgslFn,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { CAMERA_ONLY, SEA_LEVEL } from './config/constants';
import { particleStream } from './spray-stream';
import { FREE_SURFACE } from './runup';
import { PLUME_LIGHT } from './breakers';
import { BED, SURFACE_NOISE, type Shoreline } from './headland';
import { type Lighting } from './lighting';
import { BAND_SAMPLING, type Spectrum } from './spectrum';
import { DT, GRID, INCIDENT, MEMORY, type Surf } from './surf';

const sampleBands = wgsl(BAND_SAMPLING);
const SHORT_ROWS = 32;
const CREST_SAMPLES = 4096;

// Wind shears the tops of fast, steepening waves. Sample in material space
// so the initial spray inherits the orbital velocity of the same crest.
const shear = wgslFn(
  `
fn shear(seed:vec4f,w:texture_2d_array<f32>,velocity:texture_2d_array<f32>,s:sampler,
         bed:texture_2d<f32>,b:sampler,wind:f32)->vec4f{
  let angle=6.2831853*seed.x;
  let radius=13.+185.*pow(seed.y,1.39);
  let q=radius*vec2f(sin(angle),cos(angle));
  let jacobian=orbitSample(velocity,s,q).z-1.;
  let wave=orbitSample(w,s,q);
  let p=q+wave.yz;
  let compression=1.-smoothstep(.131,.473,jacobian);
  let head=smoothstep(.18,1.7,wave.x);
  let driven=smoothstep(.38,.92,wind)*smoothstep(-1.11,.792,wave.w);
  let separation=smoothstep(1.52,7.2,sounding(bed,b,p).x);
  return vec4f(q,compression*head*driven*separation,wave.x);
}
${BED}`,
  [sampleBands],
);

const detachment = wgslFn(
  `
fn seaSpray(event:vec4f,w:texture_2d_array<f32>,s:sampler,seed:vec4f)->vec4f{
  let p=event.xy+orbitSample(w,s,event.xy).yz;
  let size=(.397+.69*seed.z)*(.546+.588*event.z);
  return vec4f(p.x,(${SEA_LEVEL})+event.w+.073,p.y,size);
}`,
  [sampleBands],
);

const leeward = wgslFn(
  `
fn blown(event:vec4f,velocity:texture_2d_array<f32>,s:sampler,seed:vec4f,wind:f32)->vec4f{
  let m=orbitSample(velocity,s,event.xy);
  let r=m.xy*.67+vec2f(5.69,1.99+3.77*(seed.w-1.5))*wind*(.51+.9*seed.z);
  let up=1.47+.34*m.w+1.84*event.z+1.32*(seed.w-1.);
  return vec4f(r.x,up,r.y,.13+.79*event.z);
}`,
  [sampleBands],
);

const birth = wgslFn(`
fn launch(site:vec4f,impact:vec4f,seed:vec4f)->vec4f{
  let normal=site.zw;
  let side=vec2f(-normal.y,normal.x);
  let u=impact.y;
  let through=seed.w<.54 && seed.z>.46;
  let rebound=.56+u*(1.27+seed.z*3.84);
  let onshore=.77+u*(3.28+4.16*seed.x)+.31*max(.0,impact.z);
  let lateral=select(rebound,-onshore,through)*normal;
  let horizontal=lateral+side*(impact.w*.67+(seed.x-.5)*(1.39+u*5.84));
  let spray=step(.29,seed.w);
  let spread=sin(site.x*1.34-site.y*.73)*.124+sin(site.x*4.63+site.y*4.37)*.087;
  let vy=(1.43+17.81*u)*(.48+.617*seed.y+spread)*mix(1.13,.96,spray);
  return vec4f(horizontal.x,select(vy,.698*vy,through),horizontal.y,clamp(u*1.54,0.,1.));
}`);

const origin = wgslFn(`
fn crest(site:vec4f,impact:vec4f,seed:vec4f)->vec4f{
  let n=site.zw;
  let start=site.xy+n*(.77+1.08*seed.x)+vec2f(-n.y,n.x)*.627*(seed.y-.5);
  let size=select(.014+.027*seed.x,.027+.096*seed.w+.086*seed.z,seed.w>.211);
  let radius=mix(size,.639+.698*seed.x,smoothstep(.517,.937,seed.w));
  return vec4f(start.x,(${SEA_LEVEL})+impact.x-.22,start.y,radius*(.58+.68*impact.y));
}`);

// Look inland along each shoreline normal for a second impact. A tall,
// stationary pool of water must not keep launching jets.
const ledge = wgslFn(`
fn ledge(site:vec4f,seed:vec4f,bed:texture_2d<f32>,film:texture_2d<f32>,prior:texture_2d<f32>,b:sampler)->vec4f {
  let n=site.zw;
  let source=site.xy+vec2f(-n.y,n.x)*(seed.x-.5)*.63;
  var best=vec4f(0.);
  for(var i=0;i<9;i++){
    let point=source-n*(.42+(.69*f32(i)+.65*seed.z));
    let st=point/288.+.5;
    let surge=textureSampleLevel(film,b,st,0.);
    if(surge.w<.057||surge.x<.19){continue;}
    let previous=textureSampleLevel(prior,b,st,0.).x;
    let rise=smoothstep(.037,.49,surge.x-previous);
    let ground=textureSampleLevel(bed,b,st,0.).xy;
    let height=38.*ground.y-18.;
    let gap=surge.x-height;
    let lip=smoothstep(-.46,.17,gap)*(1.-smoothstep(.24,1.56,gap));
    let force=lip*rise*smoothstep(.063,.64,surge.w);
    if(force>best.w && ground.x<.499){
      let contact=point+n*(.14-.197*seed.w);
      best=vec4f(contact.x,(${SEA_LEVEL})+min(surge.x,height+.34)+.114,contact.y,force);
    }
  }
  return best;
}`);

const rebound = wgslFn(`
fn rebound(site:vec4f,jet:vec4f,seed:vec4f)->vec4f {
  let outward=site.zw*(.85+jet.w*(.76+2.38*seed.y));
  let sideways=vec2f(site.w,-site.z)*(seed.x-.5)*3.34;
  let horizontal=outward+sideways;
  let vertical=1.39+(3.76+4.12*seed.z)*jet.w;
  return vec4f(horizontal.x,vertical,horizontal.y,.34+.66*jet.w);
}`);

const accelerate = wgslFn(`
fn gust(v:vec4f,seed:vec4f,wind:f32)->vec4f{
  let mist=smoothstep(.52,1.,seed.w);
  let ocean=step(1.,seed.w);
  let drag=mix(.165,1.87,mist);
  let eddy=vec3f(seed.y-.5,seed.z-.5,seed.x-.5);
  let air=(vec3f(8.12,2.33*mist,3.41)+3.28*eddy)*wind*(.72+.68*seed.z);
  let g=vec3f(0.,-9.81,0.);
  let delta=(air-v.xyz)*drag+g;
  return vec4f(v.xyz+delta*${DT},max(.0,v.w-${DT}*(.174+.137*mist+.717*ocean)));
}`);

// Rising spray can strike the windward face of an outcrop. Keep the
// contact elevation, not the height of the top of that column.
const landing = wgslFn(
  `
fn landing(p:vec3f,v:vec3f,bed:texture_2d<f32>,w:texture_2d_array<f32>,s:sampler,state:texture_2d<f32>,wash:texture_2d<f32>,b:sampler)->vec2u{
  let st=p.xz/288.+.5;
  let empty=vec2u(0u);
  if(any(st<vec2f(.0))||any(st>=vec2f(1.))){return empty;}
  let cell=vec2u(st*${GRID}.);
  let land=textureSampleLevel(bed,b,st,0.).xy;
  let top=38.*land.y-18.;
  let h=p.y-(${SEA_LEVEL});
  let grounded=h<=top;
  if(!grounded && v.y>=.0){return empty;}
  let address=1u+cell.y*${GRID}u+cell.x;
  let coast=(land.x-.5)*72.;
  if(coast> -8.){
    let q=restPoint(p.xz,w,s);
    let wave=orbitSample(w,s,q).x;
    let head=textureSampleLevel(wash,b,st,0.).x;
    let climb=liftAt(vec2f(coast,top),wave,textureSampleLevel(state,b,st,0.).x,head);
    let z=wave+climb;
    if(h<z && z>top){return vec2u(address,0u);}
  }
  if(!grounded){return empty;}
  let elevation=min(top+.08,h+clamp(-v.y*${DT},.0,.47));
  return vec2u(address,u32(256.*clamp(elevation+6.14,.01,17.)));
}
${FREE_SURFACE}
${INCIDENT}`,
  [sampleBands],
);

const fan = wgslFn(`
fn windblown(p:vec4f,v:vec4f,seed:vec4f,eye:vec3f,uv:vec2f,phase:f32,id:u32,slot:f32,count:f32)->vec3f{
  let a=p.xyz+v.xyz*phase*${DT};
  let look=normalize(eye-a);
  let right=normalize(vec3f(look.z,.000001,-look.x));
  let up=cross(look,right);
  let u=uv*2.-1.;
  let breeze=step(1.,seed.w);
  let first=u32(count)*${MEMORY}u;
  let lifespan=select(${MEMORY}u,${SHORT_ROWS}u,id>=first);
  let offshore=first+${SHORT_ROWS}u*u32(count);
  let born=select(id/u32(count)%lifespan,(id-offshore)/${CREST_SAMPLES}u,id>=offshore);
  let age=f32((u32(slot)+lifespan-born)%lifespan)+phase;
  let fade=smoothstep(.0,2.47,age)*(1.-smoothstep(f32(lifespan)-3.,f32(lifespan),age));
  let mist=smoothstep(.47,.826,seed.w);
  let life=1.-v.w;
  let w=p.w*(1.+.91*mist*life)*mix(1.,.571+.89*life,step(seed.w,.0));
  let axisSpeed=vec3f(v.x,v.y*(1.-.86*breeze),v.z);
  let motion=vec2f(dot(axisSpeed,right),dot(axisSpeed,up));
  let principal=normalize(motion+vec2f(.0001,.0001));
  let skew=(.47+.481*seed.x)*mix(seed.z-.5,seed.y-.37,mist);
  let h=right*principal.x+up*principal.y;
  let j=right*principal.y-up*principal.x;
  let stretch=clamp(length(motion)/9.,.0,1.)*(1.-mist);
  let lengthwise=.67+.636*seed.y+stretch*(.437+.594*seed.x);
  let crosswise=.596+mist*.456;
  let axis=h*u.y*mix(lengthwise,1.423,breeze)+j*(u.x+skew*u.y)*mix(crosswise,.627,breeze);
  let streak=min(1.,abs(v.y)*.12)*v.xyz*(1.-mist)*u.y*.0019;
  return a+(axis*w+streak)*smoothstep(.0,.122,v.w)*fade;
}`);

const volume = wgslFn(`
fn spindrift(eye:vec3f,p:vec3f,uv:vec2f,seed:vec4f,vel:vec4f,key:vec4f,exposed:f32)->vec4f{
  let local=uv*2.-1.;
  let r=dot(local,local);
  let pixel=max(length(dpdx(local)),length(dpdy(local)));
  let aerosol=smoothstep(.476,.764,seed.w);
  let offset=vec2f(195.7*seed.y,121.7*seed.z);
  let breeze=step(1.,seed.w);
  let q=local*vec2f(1.87,1.73)+offset;
  let a=weathering(q+seed.z*vel.w*.83);
  let m=weathering(q*2.13+vec2f(1.07*a,1.72*vel.w));
  let wisps=weathering(q*vec2f(5.51,5.08)-a*1.14+m*1.44);
  let dust=.49*(a-.5)+.36*(m-.5)+.27*(wisps-.5);
  let edge=max(0.,1.-r);
  let fluff=smoothstep(-.26,.92,(.491-r)+dust*2.13)*edge;
  let body=clamp(.35+2.03*dust,.0,1.);
  let silver=airborne(eye,p,key,m,exposed);
  let hue=silver*mix(.581,1.444,body)*(.79+.38*smoothstep(-16.,-6.,p.y));
  if(seed.w<.46){
    let clusters=grain2(local*vec2f(5.74,8.85)+offset+.79*(a-.5));
    let resolvable=1.-smoothstep(.036,.153,pixel);
    let gaps=clusters-.485+.77*dust;
    let beads=mix(.291,smoothstep(.024,.378,gaps),resolvable);
    let splinter=smoothstep(-.626,.57,.39-r+1.91*dust);
    let drops=mix(beads*splinter+.083*fluff,.36*edge,1.-smoothstep(.094,.233,abs(seed.w)));
    return vec4f(hue*1.28,drops*edge*min(1.,vel.w*1.43));
  }
  let base=fluff*(.62+.53*body)*.413;
  let thin=(.016*edge*edge+.174*fluff)*(.63+body);
  let high=smoothstep(-12.,-3.,p.y);
  let upper=1.-(.53+.186*aerosol)*high;
  let proximity=smoothstep(1.2,5.71,distance(p,eye));
  let density=mix(base,thin,aerosol)*min(1.,1.39*vel.w)*upper*mix(1.-.31*aerosol,1.541,breeze)*proximity;
  return vec4f(hue,density);
}
${SURFACE_NOISE}
${PLUME_LIGHT}`);

export function spindrift(
  ctx: ThreeWebGPUContext,
  lighting: Lighting,
  sea: Spectrum,
  flow: Surf,
  shore: Shoreline,
) {
  const { renderer, disposables } = ctx;
  const { addresses, impacts, slot, count, clear, fallout, state } = flow;
  const shoreline = count * MEMORY;
  const offshore = shoreline + count * SHORT_ROWS;
  const total = offshore + SHORT_ROWS * CREST_SAMPLES;
  const data = new Float32Array(total * 4);
  let seed = 617313;
  const randomize = (start: number, end: number) => {
    for (let j = start * 4; j < end * 4; j++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      data[j] = (seed + 0.5) / 4294967296;
    }
  };
  randomize(0, shoreline);
  randomize(offshore, total);
  randomize(shoreline, offshore);
  // W distinguishes inland jets (<0), surf (0..1), and airborne foam (>1).
  for (let i = shoreline; i < offshore; i++) data[4 * i + 3] = -data[4 * i + 3]!;
  for (let i = offshore; i < total; i++) data[4 * i + 3] = 1 + data[4 * i + 3]!;
  const noise = instancedArray(data, 'vec4');
  const { centres, indices, indirect, compact } = particleStream(ctx, total);
  const velocity = instancedArray(total, 'vec4');
  const advance = Fn(() => {
    const id = instanceIndex;
    const place = centres.element(id);
    const speed = velocity.element(id);
    const rand = noise.element(id);
    const row = id.div(uint(count));
    const splashRow = row.sub(uint(MEMORY));
    const windRow = id.sub(uint(offshore)).div(uint(CREST_SAMPLES));
    const shortSlot = uint(slot).mod(uint(SHORT_ROWS));
    If(id.lessThan(uint(shoreline)).and(row.equal(uint(slot))), () => {
      const index = id.mod(uint(count));
      const site = addresses.element(index);
      const wave = impacts.load(uvec2(index, row)).toVar();
      If(wave.y.greaterThan(0.095), () => {
        place.assign(origin(site, wave, rand));
        speed.assign(birth(site, wave, rand));
      }).Else(() => {
        place.assign(vec4(0));
        speed.assign(vec4(0));
      });
    })
      .ElseIf(splashRow.equal(shortSlot).and(clear.lessThan(0.5)), () => {
        const site = addresses.element(id.mod(uint(count)));
        const jet = (
          ledge(
            site,
            rand,
            shore.bed,
            flow.wash,
            flow.lastWash,
            sampler(shore.bed),
          ) as THREE.Node<'vec4'>
        ).toVar();
        If(jet.w.greaterThan(0.082), () => {
          const size = rand.w.mul(-0.165).add(0.071).mul(jet.w.mul(0.712).add(0.524));
          place.assign(vec4(jet.xyz, size));
          speed.assign(rebound(site, jet, rand));
        }).Else(() => {
          place.assign(vec4(0));
          speed.assign(vec4(0));
        });
      })
      .ElseIf(windRow.equal(shortSlot), () => {
        const point = (
          shear(
            rand,
            sea.water,
            sea.velocity,
            sampler(sea.water),
            shore.bed,
            sampler(shore.bed),
            lighting.wind,
          ) as THREE.Node<'vec4'>
        ).toVar();
        If(point.z.greaterThan(0.092), () => {
          place.assign(detachment(point, sea.water, sampler(sea.water), rand));
          speed.assign(leeward(point, sea.velocity, sampler(sea.water), rand, lighting.wind));
        }).Else(() => {
          place.assign(vec4(0));
          speed.assign(vec4(0));
        });
      })
      .ElseIf(clear.greaterThan(0.5), () => {
        place.assign(vec4(0));
        speed.assign(vec4(0));
      })
      .ElseIf(place.w.greaterThan(0), () => {
        const v = (accelerate(speed, rand, lighting.wind) as THREE.Node<'vec4'>).toVar();
        const next = place.xyz.add(speed.xyz.add(v.xyz).mul(0.5 * DT)).toVar();
        place.assign(vec4(next, place.w));
        speed.assign(v);
        If(v.w.lessThanEqual(0.0), () => {
          place.assign(vec4(0));
        }).Else(() => {
          const hit = (
            landing(
              next,
              v.xyz,
              shore.bed,
              sea.water,
              sampler(sea.water),
              state,
              flow.wash,
              sampler(state),
            ) as THREE.Node<'uvec2'>
          ).toVar();
          If(hit.x.greaterThan(uint(0)), () => {
            If(id.lessThan(uint(offshore)), () => {
              const cell = hit.x.sub(uint(1));
              If(hit.y.greaterThan(uint(0)), () => {
                atomicMax(fallout.element(cell.add(uint(GRID * GRID))), hit.y);
              }).Else(() => {
                atomicMax(fallout.element(cell), uint(v.y.negate().max(0).mul(104)));
              });
            });
            place.assign(vec4(0));
          });
        });
      });
  })().compute(total);
  disposables.track(advance);
  disposables.add(() => {
    noise.value.dispose();
    velocity.value.dispose();
  });
  const geometry = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry();
  geometry.setAttribute('position', plane.getAttribute('position'));
  geometry.setAttribute('uv', plane.getAttribute('uv'));
  geometry.setIndex(plane.index);
  geometry.instanceCount = total;
  geometry.setIndirect(indirect);
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.forceSinglePass = true;
  const shape = storage(noise.value, 'vec4', total).toReadOnly().element(indices);
  const vel = storage(velocity.value, 'vec4', total).toReadOnly().element(indices);
  const pos = storage(centres.value, 'vec4', centres.value.count).toReadOnly().element(indices);
  mat.name = 'Gale spray';
  mat.positionNode = fan(
    pos,
    vel,
    shape,
    cameraPosition,
    uv(),
    flow.phase,
    indices,
    flow.slot,
    uniform(count),
  ) as THREE.Node<'vec3'>;
  mat.fragmentNode = volume(
    cameraPosition,
    positionWorld,
    uv(),
    varying(shape),
    varying(vel),
    lighting.light,
    lighting.direct,
  ) as THREE.Node<'vec4'>;
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.layers.set(CAMERA_ONLY);
  mesh.renderOrder = 0.5;
  mesh.frustumCulled = false;
  ctx.scene.add(mesh);
  return { mesh, compact, update: () => renderer.compute(advance) };
}
