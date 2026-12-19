import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import { sampler, screenUV, texture, uniform, vec4, wgslFn } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Lighting } from './lighting';

// xy is the centre of rotation in the horizontal plane. The third component
// is the velocity ratio of each rigid part to the main carriage.
export const shaft = wgslFn(`
fn rotatingPart(p:vec3f)->vec3f{
  let pinion=vec2f(-.6677056,.3855);
  if(p.y<.764 || p.y>3.37 || length(p.xz)>1.02){return vec3f(0.);}
  if(length(p.xz-pinion)<.086&&p.y<.834){return vec3f(pinion,-9.);}
  return vec3f(0.,0.,1.);
}`);

const expose = wgslFn(`
fn expose(rgb:vec3f,eye:vec3f,world:vec3f,previous:mat4x4f,previousEye:vec3f,
     state:vec2f,part:vec3f,history:texture_2d<f32>,hs:sampler)->vec4f{
  let segmentLength=length(world);
  let current=vec4f(rgb,segmentLength);
  if(state.y<=0.){return current;}
  let p=eye+world;
  let a=-state.x*part.z;
  let turning=part.z!=.0;
  let center=part.xy;
  let q=p.xz-center;
  let lastXZ=center+cos(a)*q+sin(a)*vec2f(q.y,-q.x);
  let pt=vec3f(lastXZ.x,p.y,lastXZ.y);
  let clip=previous*vec4f(pt,1.);
  let st=(clip.xy/max(.0001,clip.w))*vec2f(.5,-.5)+.5;
  let h=textureSampleLevel(history,hs,st,0.);
  let oldDistance=distance(pt,previousEye);
  let diff=abs(h.a-oldDistance);
  let valid=1.-smoothstep(.016+.005*oldDistance,.046+.013*oldDistance,diff);
  let visible=all(st>vec2f(0.))&&all(st<vec2f(1.))&&clip.w>.0;
  let limit=select(.129,.366,turning);
  let delta=clamp(h.rgb-rgb,vec3f(-limit),vec3f(limit));
  // Sea glints are uncorrelated with the raindrops on the near panes.
  // Accumulate only while translation parallax across the window is small.
  let sea=smoothstep(9.,16.,segmentLength)*(1.-smoothstep(.0,.012,distance(eye,previousEye)));
  let rate=select(.526+.167*sea,.857,turning);
  let trust=select(.0,valid*rate*state.y,visible);
  return vec4f(rgb+delta*trust,segmentLength);
}`);

// Store camera distance alongside a bounded, perceptual-space exposure.
// Reproject the two moving shafts independently before rejecting disocclusions.
export function shutter(
  ctx: ThreeWebGPUContext,
  shot: THREE.RenderPipeline,
  film: THREE.Node<'vec4'>,
  eye: THREE.Node<'vec3'>,
  segment: THREE.Node<'vec3'>,
  part: THREE.Node<'vec3'>,
  lighting: Lighting,
) {
  const { renderer, camera, disposables } = ctx;
  const buffer = () =>
    disposables.track(
      new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }),
    );
  let previous = buffer(),
    current = buffer();
  const view = uniform(new THREE.Matrix4());
  const origin = uniform(new THREE.Vector3());
  const history = texture(previous.texture);
  const image = texture(current.texture, screenUV);
  const state = uniform(new THREE.Vector2());
  const size = new THREE.Vector2();
  const motion = lighting.motion.value;
  const lastView = new THREE.Quaternion();
  const lastLight = new THREE.Vector4();
  let angle = 0,
    brightness = 0,
    field = 0,
    exposure = 0;
  shot.outputNode = expose(
    film.rgb,
    eye,
    segment,
    view,
    origin,
    state,
    part,
    history,
    sampler(history),
  ) as THREE.Node<'vec4'>;
  const display = disposables.track(new THREE.RenderPipeline(renderer));
  display.outputColorTransform = false;
  display.outputNode = vec4(image.rgb, 1);
  return (dt: number) => {
    const target = renderer.getRenderTarget();
    renderer.getDrawingBufferSize(size);
    const resized = current.width !== size.x || current.height !== size.y;
    if (resized) {
      previous.setSize(size.x, size.y);
      current.setSize(size.x, size.y);
    }
    const spin = motion.x - angle;
    // A sharp edit can land on the same piece of glass at a different angle.
    // Depth alone would then accept a reflection from the previous viewpoint.
    const offset = camera.position.distanceTo(origin.value);
    const continuity = 1 - THREE.MathUtils.smoothstep(offset, 0.003, 0.061);
    const keep =
      dt > 0 &&
      dt < 0.076 &&
      !resized &&
      Math.abs(camera.quaternion.dot(lastView)) > 0.998 &&
      Math.abs(camera.fov - field) < 1.6 &&
      lastLight.equals(lighting.light.value) &&
      Math.abs(spin) < 0.012 &&
      Math.abs(brightness - motion.z) < 0.022 &&
      Math.abs(renderer.toneMappingExposure - exposure) < 0.023;
    state.value.set(spin, keep ? continuity * Math.min(1, 1.37 - 11.6 * dt) : 0);
    history.value = previous.texture;
    image.value = current.texture;
    try {
      renderer.setRenderTarget(current);
      shot.render();
    } finally {
      renderer.setRenderTarget(target);
    }
    display.render();
    origin.value.copy(camera.position);
    lastView.copy(camera.quaternion);
    lastLight.copy(lighting.light.value);
    field = camera.fov;
    view.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    angle = motion.x;
    brightness = motion.z;
    exposure = renderer.toneMappingExposure;
    [previous, current] = [current, previous];
  };
}
