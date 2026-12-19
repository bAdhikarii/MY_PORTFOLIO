import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import { Fn, globalId, sampler, texture3D, textureStore, wgslFn } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { CLOUD_MASS, EXTINCTION, type weatherNoise } from './cloud-density';

// Preserve a short light path at the rolling edge near the station while
// covering both horizons. Coordinates are in kilometres.
export const SKY_GRID = `
fn cloudUVW(p:vec3f)->vec3f{
  let h=.5+.5*p.xz/(1.66+.858*abs(p.xz));
  return vec3f(h.x,p.y/1.2,h.y);
}
fn cloudPosition(uv:vec3f)->vec3f{
  let q=2.*uv.xz-1.;
  let h=1.66*q/(1.-.858*abs(q));
  return vec3f(h.x,uv.y*1.2,h.y);
}`;

const DENSITY = [192, 40, 192] as const;
const LIGHT = [160, 36, 160] as const;

export function cloudLight(
  ctx: ThreeWebGPUContext,
  noise: ReturnType<typeof weatherNoise>,
  t: THREE.Node<'float'>,
  sun: THREE.Node<'vec3'>,
  env: THREE.Node<'vec4'>,
) {
  const { renderer, disposables } = ctx;
  function grid(size: readonly [number, number, number]) {
    const map = disposables.track(new THREE.Storage3DTexture(...size));
    map.type = THREE.UnsignedByteType;
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.generateMipmaps = false;
    return map;
  }
  const mass = grid(DENSITY);
  const fieldMap = texture3D(mass);
  const cache = grid(LIGHT);
  const sample = wgslFn(`
fn packDensity(id:vec3u,t:f32,noise:texture_3d<f32>,s:sampler,env:vec4f)->vec4f{
  let p=cloudPosition((vec3f(id)+.5)/vec3f(${DENSITY.join('.0,')}.0));
  let m=cloudMass(p,t,noise,s,false,env);
  return vec4f(m,.0,.0,1.);
}
${SKY_GRID}
${CLOUD_MASS}`);
  const scatter = wgslFn(`
fn transport(id:vec3u,sun:vec3f,mass:texture_3d<f32>,s:sampler,k:f32)->vec4f{
  let uv=(vec3f(id)+.5)/vec3f(${LIGHT.join('.0,')}.0);
  let p=cloudPosition(uv);
  var length=.0;
  var step=.041;
  var tau=.0;
  for(var i=0;i<9;i++){
    let point=p+sun*(length+.5*step);
    if(point.y>1.16 || tau>3.3){break;}
    tau+=lookup(point,mass,s)*step/(1.+.91*length*length);
    length+=step;
    step*=1.455;
  }
  let u=vec3f(.0,1.,.0);
  let side=vec3f(sun.x,.0,sun.z);
  let top=.43*lookup(p+.079*u,mass,s)+.35*lookup(p+.183*u,mass,s)+.22*lookup(p+.361*u+.171*side,mass,s);
  let below=.41*lookup(p-.066*u,mass,s)+.38*lookup(p-.196*u,mass,s)+.21*lookup(p-.128*u+.18*side,mass,s);
  let direct=exp(-.1*k*tau);
  let neighbour=textureSampleLevel(mass,s,uv,0.).x*direct;
  return vec4f(direct,exp(-2.37*top),exp(-2.07*below),neighbour);
}
fn lookup(p:vec3f,mass:texture_3d<f32>,s:sampler)->f32{
  return textureSampleLevel(mass,s,cloudUVW(p),0.).r;
}
${SKY_GRID}`);
  const optical = wgslFn(`fn attenuation(env:vec4f)->f32{return extinction(env);}
${EXTINCTION}`);
  const volume = disposables.track(
    Fn(() => {
      textureStore(mass, globalId, sample(globalId, t, noise, sampler(noise), env));
    })().computeKernel([4, 4, 4]),
  );
  const radiance = disposables.track(
    Fn(() => {
      textureStore(
        cache,
        globalId,
        scatter(globalId, sun, fieldMap, sampler(fieldMap), optical(env)),
      );
    })().computeKernel([4, 4, 4]),
  );
  const batch = (size: readonly number[]) =>
    size.map((axis) => axis / 4) as [number, number, number];
  const densities = batch(DENSITY),
    lights = batch(LIGHT);
  return {
    cache: texture3D(cache),
    bake() {
      renderer.compute(volume, densities);
      renderer.compute(radiance, lights);
    },
  };
}
