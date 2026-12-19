import { withBaseUrl } from '@app/paths';
import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import {
  cameraPosition,
  cubeTexture,
  float,
  positionWorld,
  sampler,
  texture,
  uniform,
  varying,
  vec3,
  vec4,
  wgslFn,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { CLOUDS } from './sky';
import { SKY_LIGHT, SUN } from './weather-state';
import { rollingFront } from './weather-front';
import { markings } from './engraving';
import { ASSETS, CAMERA_ONLY, FOCUS, START_ANGLE } from './config/constants';

export const WEATHER_LIGHT = `
${SKY_LIGHT}
fn skylightColor(c:vec3f,key:vec4f)->vec3f {
  let luma=dot(c,vec3f(.242,.644,.114));
  let tint=mix(vec3f(.365,.756,1.41),vec3f(1.),key.w);
  let adjusted=mix(vec3f(luma),c,.563+.437*key.w);
  let twilight=adjusted*tint/(1.+.057*luma*(1.-key.w));
  let night=mix(vec3f(luma),c,.536)*vec3f(1.19,1.594,2.216);
  let silver=mix(night,vec3f(1.,1.11,1.31)*luma,.78*smoothstep(.53,2.4,luma));
  return key.x*mix(twilight,silver,lunar(key));
}
fn sunlightColor(key:vec4f)->vec3f {
  let day=mix(vec3f(.28,.453,.639),vec3f(1.,.731,.41),key.w);
  return key.x*mix(day,vec3f(1.977,2.617,3.416),lunar(key));
}`;

export const PROJECT = `
fn probeVector(p:vec3f,rd:vec3f) -> vec3f {
  let a=dot(rd.xz,rd.xz);
  let b=dot(p.xz,rd.xz);
  let d=sqrt(max(.001,b*b+a*(14.54-dot(p.xz,p.xz))));
  let wall=(d-b)/max(.0001,a);
  let cap=select(-p.y,3.91-p.y,rd.y>0.)/(rd.y+.000001);
  let hit=p+rd*max(.05,min(wall,cap))-vec3f(0.,1.95,0.);
  return normalize(hit)*vec3f(-1.,1.,1.);
}`;

export const BEAM = `
fn field(p:vec3f,rotation:f32) -> f32 {
  let r=length(p.xz);
  let a=fract((atan2(p.x,p.z)-rotation)*.954929659+.5)-.5;
  let width=.418+.019*r;
  let u=sin(a*1.04719755)*r/width;
  let v=(p.y-1.95)/(.482+.016*r);
  let q=dot(vec2f(u,v),vec2f(u,v));
  return (1.-smoothstep(.44,1.35,q))*(.47+1.75*exp(-q*6.))*smoothstep(.74,1.04,r);
}`;

export type Lighting = Awaited<ReturnType<typeof createLighting>>;

export async function createLighting(ctx: ThreeWebGPUContext) {
  const { disposables, scene } = ctx;
  const loader = new THREE.TextureLoader();
  const load = async (name: string, color = true) => {
    const map = disposables.track(await loader.loadAsync(withBaseUrl(`${ASSETS}/${name}`)));
    map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
    map.flipY = false;
    map.anisotropy = 4;
    return texture(map);
  };
  const front = rollingFront(ctx);
  const { clouds } = front;
  const [patina, paint, timber, irradiance, table, lamps] = await Promise.all([
    load('brass.webp'),
    load('enamel.webp'),
    load('teak.webp'),
    load('skylight.png', false),
    load('table.png', false),
    load('lamps.png', false),
  ]);
  const atlas = texture(disposables.track(markings()));
  const motion = uniform(new THREE.Vector4(START_ANGLE, 0, 1, 1));
  const wind = uniform(1);
  const light = uniform(new THREE.Vector4(1, 1, 1, 1));
  const skyFn = wgslFn(`
    fn cloudColor(d:vec3f,eye:vec3f,t:f32,key:vec4f,sky:texture_2d<f32>,s:sampler)->vec3f{
      return skylightColor(skyAt(d,eye,t,sky,s,key),key);
    }
    ${CLOUDS}
    ${WEATHER_LIGHT}
  `);
  const backdrop = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  const sky = skyFn(
    positionWorld.sub(cameraPosition),
    cameraPosition,
    front.time,
    light,
    clouds,
    sampler(clouds),
  ) as THREE.Node<'vec3'>;
  // In the room probe, zero coverage identifies glass rays that escape to the moving sky.
  backdrop.fragmentNode = vec4(sky, 0);
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(1850, 52, 28), backdrop);
  sphere.renderOrder = -5;
  scene.add(sphere);
  const target = disposables.track(
    new THREE.CubeRenderTarget(512, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    }),
  );
  const capture = new THREE.CubeCamera(0.035, 2300, target);
  capture.position.set(0, FOCUS, 0);
  capture.layers.enable(CAMERA_ONLY);
  // Never bind the cube being written as an input to its own capture.
  const dark = new THREE.CubeRenderTarget(1);
  ctx.renderer.initRenderTarget(dark);
  const env = cubeTexture(dark.texture);
  const shadow = disposables.track(
    new THREE.RenderTarget(2048, 2048, {
      type: THREE.HalfFloatType,
      format: THREE.RedFormat,
      magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearFilter,
    }),
  );
  const sunCamera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 28);
  const sunMatrix = uniform(new THREE.Matrix4());
  const shade = texture(shadow.texture);
  const keyLight = uniform(SUN.clone());
  const depth = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      side: THREE.DoubleSide,
      blending: THREE.NoBlending,
    }),
  );
  depth.colorNode = vec3(positionWorld.dot(keyLight).add(float(6)));
  const occluderLayer = 3;
  sunCamera.layers.set(occluderLayer);
  let marked = false;
  const captureSun = (axis: THREE.Vector3 = SUN) => {
    if (!marked) {
      // Only the static room is present on the first capture. The mirror,
      // cloud dome, moving lens and rain must not enter later shadow passes.
      scene.traverseVisible((obj) => {
        if (obj !== sphere && obj instanceof THREE.Mesh && obj.layers.isEnabled(0))
          obj.layers.enable(occluderLayer);
      });
      marked = true;
    } else if (axis.equals(keyLight.value)) return;
    keyLight.value.copy(axis);
    sunCamera.position
      .copy(axis)
      .multiplyScalar(12)
      .add(new THREE.Vector3(0, 2, 0));
    sunCamera.lookAt(0, 2, 0);
    sunCamera.updateMatrixWorld();
    sunMatrix.value.multiplyMatrices(sunCamera.projectionMatrix, sunCamera.matrixWorldInverse);
    const { renderer } = ctx;
    const cached = renderer.getRenderTarget();
    const previous = new THREE.Color();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(previous);

    scene.overrideMaterial = depth;
    renderer.setRenderTarget(shadow);
    renderer.setClearColor(0x000000, 1);
    try {
      renderer.render(scene, sunCamera);
    } finally {
      renderer.setRenderTarget(cached);
      renderer.setClearColor(previous, alpha);
      scene.overrideMaterial = null;
    }
  };
  return {
    front,
    direct: varying(front.sunlight(positionWorld)),
    lamps,
    table,
    atlas,
    clouds,
    paint,
    patina,
    timber,
    irradiance,
    motion,
    light,
    env,
    shade,
    wind,
    sunMatrix,
    captureSun,
    captureRoom: () => {
      motion.value.z = light.value.z = 0;
      try {
        capture.update(ctx.renderer, scene);
      } finally {
        env.value = target.texture;
        motion.value.z = light.value.z = 1;
        dark.dispose();
      }
    },
  };
}
