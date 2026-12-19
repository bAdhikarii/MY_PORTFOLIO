import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import {
  atomicAdd,
  atomicStore,
  Fn,
  instanceIndex,
  instancedArray,
  uint,
  uniform,
  wgslFn,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { MEMORY, RATE, type Surf } from './surf';
import { SEA_LEVEL } from './config/constants';

const contribution = wgslFn(`
fn breakerSound(site:vec4f,index:u32,observer:vec3f,right:vec3f,
                logbook:texture_2d<f32>,slot:f32,fill:f32)->vec4u{
  let delta=vec3f(site.x,${SEA_LEVEL},site.y)-observer;
  let distance=max(1.,length(delta));
  let pan=clamp(dot(delta,right)/distance,-1.,1.);
  let travel=i32(round(distance*${RATE}./343.));
  var arrival=.0;
  var wash=.0;
  for(var i=0;i<4;i++){
    let age=travel+2*i;
    let row=(i32(slot)+${MEMORY}-age)%${MEMORY};
    let hit=textureLoad(logbook,vec2i(i32(index),row),0).y*step(f32(age+1),fill);
    let power=hit*hit;
    arrival+=power*select(.09,.73,i==0);
    wash+=power*.25;
  }
  let stereo=vec2f(.5-.413*pan,.5+.413*pan);
  let gain=4096.*(.23+.77*smoothstep(.09,.72,sqrt(arrival)))/(1.+.00042*distance*distance);
  return vec4u(gain*vec4f(stereo*arrival,stereo*wash));
}`);

// Only four integrated levels cross to the audio thread. Never stall a draw
// for readback, and never dispatch the meter while the scene is muted.
export function surfMeter(ctx: ThreeWebGPUContext, flow: Surf) {
  const { renderer, camera, disposables } = ctx;
  const bins = instancedArray(4, 'uint').toAtomic();
  const eye = uniform(camera.position);
  const right = uniform(new THREE.Vector3());
  const clear = disposables.track(
    Fn(() => {
      atomicStore(bins.element(instanceIndex), uint(0));
    })().compute(4),
  );
  const listen = disposables.track(
    Fn(() => {
      const sample = (
        contribution(
          flow.addresses.element(instanceIndex),
          instanceIndex,
          eye,
          right,
          flow.impacts,
          flow.slot,
          flow.fill,
        ) as THREE.Node<'uvec4'>
      ).toVar();
      atomicAdd(bins.element(0), sample.x);
      atomicAdd(bins.element(1), sample.y);
      atomicAdd(bins.element(2), sample.z);
      atomicAdd(bins.element(3), sample.w);
    })().compute(flow.count),
  );
  disposables.add(() => bins.value.dispose());
  return async function read() {
    right.value.setFromMatrixColumn(camera.matrixWorld, 0);
    renderer.compute([clear, listen]);
    const data = await renderer.getArrayBufferAsync(bins.value);
    return Array.from(new Uint32Array(data), (x) => x / 4096);
  };
}
