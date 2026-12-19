import {
  Fn,
  globalId,
  sampler,
  texture,
  textureStore,
  uint,
  uniform,
  uvec2,
  wgslFn,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import { EYE_LEVEL } from './config/constants';
import { SKY_RATE } from './sky';
import { CLOUD_MASS, type weatherNoise } from './cloud-density';

const SIZE = 384;
const projection = `
fn toSunPlane(p:vec3f,sun:vec3f)->vec2f{
  let u=normalize(vec3f(-sun.z,0.,sun.x));
  let v=cross(u,sun);
  return vec2f(dot(u,p),dot(v,p));
}
fn sunUV(point:vec2f,layer:f32)->vec2f{
  let p=.5+.5*point/(vec2f(.552,.314)+.917*abs(point));
  let uv=clamp(p,vec2f(.5/${SIZE}.),vec2f(1.-.5/${SIZE}.));
  return vec2f(uv.x,(uv.y+layer)/3.);
}`;

// Integrate extinction once per parallel light ray. The horizontal coordinate
// is compressed away from the station to cover kilometres of distant mist.
export function cloudShadows(
  ctx: ThreeWebGPUContext,
  source: ReturnType<typeof weatherNoise>,
  sun: THREE.Vector3,
  state: THREE.Node<'vec4'>,
) {
  const { disposables, renderer } = ctx;
  const transmission = wgslFn(`
fn integrateSun(coords:vec2u,t:f32,sun:vec3f,noise:texture_3d<f32>,s:sampler,env:vec4f)->vec4f{
  let p=(vec2f(coords)+.5)*(2./${SIZE}.)-1.;
  let offset=vec2f(.552,.314)*p/(1.-.917*abs(p));
  let u=normalize(vec3f(-sun.z,.0,sun.x));
  let v=cross(u,sun);
  let origin=offset.x*u+offset.y*v;
  let base=cloudFloor(env);
  let step=(1.161-base)/(54.*sun.y);
  var q=origin+sun*((base-origin.y)/sun.y+.5*step);
  var thickness=.0;
  for(var i=0;i<54;i++){
    let m=cloudMass(q,t,noise,s,true,env);
    thickness+=m*step;
    if(thickness>1.34){break;}
    q+=sun*step;
  }
  let optical=extinction(env)*thickness;
  return vec4f(exp(-optical),exp(-.326*optical),exp(-.116*optical),1.);
}
${CLOUD_MASS}`);
  const light = wgslFn(`
fn directSun(p:vec3f,t:f32,sun:vec3f,image:texture_2d<f32>,s:sampler,env:vec4f)->f32{
  let q=toSunPlane((p-vec3f(0.,${EYE_LEVEL},0.))*.001,sun);
  let frame=max(.0,t)*${SKY_RATE}.;
  let id=u32(floor(frame))%3u;
  let a=textureSampleLevel(image,s,sunUV(q,f32(id)),0.).rgb;
  let b=textureSampleLevel(image,s,sunUV(q,f32((id+1u)%3u)),0.).rgb;
  let v=mix(a,b,fract(frame));
  return mix(.115,.018,max(env.y,env.z))+.65*v.x+.16*v.y+.102*v.z;
}
${projection}`);
  const atlas = disposables.track(new THREE.StorageTexture(SIZE, SIZE * 3));
  atlas.type = THREE.UnsignedByteType;
  atlas.magFilter = atlas.minFilter = THREE.LinearFilter;
  atlas.generateMipmaps = false;
  const shadow = texture(atlas);
  const page = uniform(0);
  const time = uniform(0);
  const direction = uniform(sun);
  const batch = disposables.track(
    Fn(() => {
      const to = uvec2(globalId.x, globalId.y.add(uint(page).mul(uint(SIZE))));
      const lightPath = transmission(globalId.xy, time, direction, source, sampler(source), state);
      textureStore(atlas, to, lightPath);
    })().computeKernel([8, 8]),
  );
  return {
    shadow,
    page,
    bake(tick: number, at: number) {
      page.value = tick % 3;
      time.value = at;
      renderer.compute(batch, [SIZE / 8, SIZE / 8, 1]);
    },
    sunlight: (p: THREE.Node<'vec3'>, t: THREE.Node<'float'>) =>
      light(p, t, direction, shadow, sampler(shadow), state) as THREE.Node<'float'>,
  };
}

export const SHAFTS =
  projection +
  `
fn rays(d:vec3f,sun:vec3f,shade:texture_2d<f32>,s:sampler,page:f32,env:vec4f)->vec3f{
  let q=toSunPlane(d,sun);
  let range=min(9.6,.418/max(.01,d.y));
  let step=range/20.;
  var power=vec2f(.0);
  for(var i=0;i<20;i++){
    let depth=(f32(i)+.5)*step;
    let c=textureSampleLevel(shade,s,sunUV(depth*q,page),0.).rg;
    power+=c*exp(-depth*.233);
  }
  let mu=max(.0,dot(d,sun));
  let forward=.062+1.69*pow(mu,17.)+.64*pow(mu,73.);
  let haze=(.81*power.x+.19*power.y)*step;
  let tint=mix(vec3f(1.,.584,.261),vec3f(.68,.806,1.)*.56,env.z);
  return tint*(1.-.88*env.y)*.179*haze*forward;
}`;
