import type { DisposableBag } from '@engine/core/disposable';
import {
  abs,
  clamp,
  Discard,
  dot,
  exp,
  float,
  Fn,
  fract,
  hash,
  If,
  instanceIndex,
  length,
  max,
  mix,
  mx_noise_float,
  normalize,
  positionLocal,
  smoothstep,
  uniform,
  uv,
  varyingProperty,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { AtmosphereUniforms } from './atmosphere-uniforms';

export interface RainVolumeHandle {
  readonly mesh: THREE.InstancedMesh;
  readonly uRainOpacity: THREE.UniformNode<'float'>;
  readonly uStreakVel: THREE.UniformNode<'vec3'>;
  readonly uMinCamDist: THREE.UniformNode<'float'>;
}

export function createRainVolume(
  disposables: DisposableBag,
  uElapsed: THREE.UniformNode<'float'>,
  uCameraPos: THREE.UniformNode<'vec3'>,
  uStrobePulse: THREE.UniformNode<'float'>,
  uLocalInCloud: THREE.UniformNode<'float'>,
): RainVolumeHandle {
  const COUNT = 820;
  const BOX_XZ = 30.0;
  const BOX_Y = 18.0;

  const uRainOpacity = uniform(0.0);
  const uStreakVel = uniform(new THREE.Vector3(0, -14, 24));
  const uMinCamDist = uniform(2.0);

  const geo = disposables.track(new THREE.PlaneGeometry(0.008, 1.0, 1, 1));
  const mat = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    }),
  );

  const vRainDist = varyingProperty('float', 'vRainDist');

  mat.positionNode = Fn(() => {
    const idx = instanceIndex.toFloat();
    const seedX = hash(idx.mul(1.13).add(3.7));
    const seedY = hash(idx.mul(2.71).add(11.3));
    const seedZ = hash(idx.mul(4.19).add(23.1));
    const speedScale = mix(float(0.82), float(1.28), hash(idx.mul(6.37).add(5.1)));

    const basePos = vec3(seedX.mul(BOX_XZ), seedY.mul(BOX_Y), seedZ.mul(BOX_XZ));
    const drifted = basePos.add(uStreakVel.mul(uElapsed.mul(speedScale)));
    const rel = vec3(
      fract(drifted.x.sub(uCameraPos.x).div(BOX_XZ).add(0.5)).sub(0.5).mul(BOX_XZ),
      fract(drifted.y.sub(uCameraPos.y).div(BOX_Y).add(0.5)).sub(0.5).mul(BOX_Y),
      fract(drifted.z.sub(uCameraPos.z).div(BOX_XZ).add(0.5)).sub(0.5).mul(BOX_XZ),
    );

    vRainDist.assign(length(rel));

    const velLen = max(length(uStreakVel), float(2.0));
    const velDir = uStreakVel.div(velLen);
    const toCam = normalize(rel.negate().add(vec3(0.0001, 0.0002, 0.0001)));
    const sideRaw = vec3(
      velDir.y.mul(toCam.z).sub(velDir.z.mul(toCam.y)),
      velDir.z.mul(toCam.x).sub(velDir.x.mul(toCam.z)),
      velDir.x.mul(toCam.y).sub(velDir.y.mul(toCam.x)),
    );
    const sideDir = normalize(sideRaw.add(vec3(0.0001, 0.0, 0.0001)));

    const streakLen = clamp(velLen.mul(0.016), float(0.32), float(1.35)).mul(speedScale);
    return uCameraPos
      .add(rel)
      .add(sideDir.mul(positionLocal.x))
      .add(velDir.mul(positionLocal.y.mul(streakLen)));
  })();

  mat.colorNode = Fn(() => {
    const strobeBoost = uStrobePulse.mul(uLocalInCloud).mul(0.38);
    return vec3(0.56, 0.67, 0.79).add(vec3(0.75, 0.85, 1.0).mul(strobeBoost));
  })();

  mat.opacityNode = Fn(() => {
    const vUv = uv();
    const axial = smoothstep(float(0.0), float(0.34), vUv.y).mul(
      smoothstep(float(0.66), float(1.0), vUv.y).oneMinus(),
    );
    const radial = smoothstep(
      float(0.0),
      float(0.5),
      float(0.5)
        .sub(abs(vUv.x.sub(0.5)))
        .mul(2.0),
    );
    const nearFade = smoothstep(uMinCamDist, uMinCamDist.add(2.6), vRainDist);
    const farFade = smoothstep(uMinCamDist.add(6.5), uMinCamDist.add(13.5), vRainDist).oneMinus();

    const alpha = clamp(
      axial.mul(radial).mul(nearFade).mul(farFade).mul(uRainOpacity).mul(0.18),
      float(0.0),
      float(0.24),
    );
    If(alpha.lessThan(0.006), () => {
      Discard();
    });
    return alpha;
  })();

  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.name = 'StormRainIceVolume';
  mesh.frustumCulled = false;
  mesh.renderOrder = 14;
  mesh.visible = false;

  const identity = new THREE.Matrix4();
  for (let i = 0; i < COUNT; i += 1) {
    mesh.setMatrixAt(i, identity);
  }
  mesh.instanceMatrix.needsUpdate = true;

  return { mesh, uRainOpacity, uStreakVel, uMinCamDist };
}

export interface CloudVaporVolumeHandle {
  readonly mesh: THREE.InstancedMesh;
  readonly uVaporOpacity: THREE.UniformNode<'float'>;
  readonly uVaporVel: THREE.UniformNode<'vec3'>;
  readonly uVaporMinDist: THREE.UniformNode<'float'>;
}

export function createCloudVaporVolume(
  disposables: DisposableBag,
  u: AtmosphereUniforms,
): CloudVaporVolumeHandle {
  const COUNT = 112;
  const BOX_X = 64.0;
  const BOX_Y = 38.0;
  const BOX_Z = 72.0;

  const uVaporOpacity = uniform(0.0);
  const uVaporVel = uniform(new THREE.Vector3(0, 0, 108));
  const uVaporMinDist = uniform(3.6);

  const geo = disposables.track(new THREE.PlaneGeometry(1.0, 1.0, 1, 1));
  const mat = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    }),
  );

  const vVaporSeeds = varyingProperty('vec4', 'vVaporSeeds');
  const vVaporWorldDist = varyingProperty('vec4', 'vVaporWorldDist');

  mat.positionNode = Fn(() => {
    const idx = instanceIndex.toFloat();
    const seedX = hash(idx.mul(1.73).add(7.1));
    const seedY = hash(idx.mul(3.19).add(13.9));
    const seedZ = hash(idx.mul(5.41).add(29.3));
    const seedSize = hash(idx.mul(8.17).add(41.7));
    const seedTone = hash(idx.mul(13.37).add(19.9));
    const speedScale = mix(float(0.84), float(1.26), hash(idx.mul(11.13).add(3.3)));

    const basePos = vec3(seedX.mul(BOX_X), seedY.mul(BOX_Y), seedZ.mul(BOX_Z));
    const drifted = basePos.add(u.uVaporScroll.mul(speedScale));
    const rel = vec3(
      fract(drifted.x.sub(u.uCameraPos.x).div(BOX_X).add(0.5)).sub(0.5).mul(BOX_X),
      fract(drifted.y.sub(u.uCameraPos.y).div(BOX_Y).add(0.5)).sub(0.5).mul(BOX_Y),
      fract(drifted.z.sub(u.uCameraPos.z).div(BOX_Z).add(0.5)).sub(0.5).mul(BOX_Z),
    );

    const velLen = max(length(uVaporVel), float(4.0));
    const velDir = uVaporVel.div(velLen);
    const toCam = normalize(rel.negate().add(vec3(0.0001, 0.0002, 0.0001)));
    const sideRaw = vec3(
      velDir.y.mul(toCam.z).sub(velDir.z.mul(toCam.y)),
      velDir.z.mul(toCam.x).sub(velDir.x.mul(toCam.z)),
      velDir.x.mul(toCam.y).sub(velDir.y.mul(toCam.x)),
    );
    const sideDir = normalize(sideRaw.add(vec3(0.0001, 0.0, 0.0001)));

    const wispWidth = mix(float(2.4), float(7.4), seedSize);
    const wispLength = mix(float(8.5), float(21.0), seedSize).mul(
      clamp(velLen.div(85.0), float(0.7), float(1.45)),
    );

    const worldPos = u.uCameraPos
      .add(rel)
      .add(sideDir.mul(positionLocal.x.mul(wispWidth)))
      .add(velDir.mul(positionLocal.y.mul(wispLength)));

    vVaporSeeds.assign(vec4(seedX, seedY, seedZ, seedTone));
    vVaporWorldDist.assign(vec4(worldPos, length(rel)));
    return worldPos;
  })();

  mat.colorNode = Fn(() => {
    const vUv = uv();
    const sX = vVaporSeeds.x;
    const sZ = vVaporSeeds.z;
    const sTone = vVaporSeeds.w;
    const wPos = vVaporWorldDist.xyz;

    const n1 = mx_noise_float(
      vec3(vUv.x.mul(3.6).add(sX.mul(12.0)), vUv.y.mul(2.4).add(u.uElapsed.mul(2.2)), sZ.mul(9.0)),
    )
      .mul(0.5)
      .add(0.5);

    const portDelta = wPos.sub(u.uPortWingPos);
    const stbdDelta = wPos.sub(u.uStbdWingPos);
    const dPortSq = dot(portDelta, portDelta);
    const dStbdSq = dot(stbdDelta, stbdDelta);
    const portXenon = exp(dPortSq.mul(-0.018));
    const stbdXenon = exp(dStbdSq.mul(-0.018));
    const portNavTiny = exp(dPortSq.mul(-0.18));
    const stbdNavTiny = exp(dStbdSq.mul(-0.18));

    const xenonGlow = vec3(0.88, 0.95, 1.0).mul(
      portXenon.add(stbdXenon).mul(u.uStrobePulse).mul(2.6),
    );
    const navEdgeTiny = vec3(1.0, 0.16, 0.12)
      .mul(portNavTiny.mul(0.28))
      .add(vec3(0.12, 1.0, 0.38).mul(stbdNavTiny.mul(0.28)));

    const darkShred = vec3(0.014, 0.024, 0.042);
    const silverShred = vec3(0.095, 0.132, 0.175);
    const stormShredBase = mix(
      darkShred,
      silverShred,
      clamp(n1.mul(0.68).add(sTone.mul(0.32)), float(0.0), float(1.0)),
    );
    const dayShredBase = mix(u.uCloudBaseAmbient.mul(0.75), u.uCloudTopAmbient.mul(1.08), n1).add(
      u.uSunColor.mul(u.uSunVisibility.mul(0.18)),
    );

    return mix(dayShredBase, stormShredBase, u.uImcCoreStrength.mul(0.82))
      .add(navEdgeTiny.mul(u.uLocalInCloud))
      .add(xenonGlow);
  })();

  mat.opacityNode = Fn(() => {
    const vUv = uv();
    const sX = vVaporSeeds.x;
    const sY = vVaporSeeds.y;
    const sZ = vVaporSeeds.z;
    const distFromCam = vVaporWorldDist.w;

    const centered = vUv.sub(0.5).mul(2.0);
    const radialSq = dot(centered, centered);
    const softOval = smoothstep(float(0.04), float(1.0), radialSq).oneMinus();

    const n1 = mx_noise_float(
      vec3(vUv.x.mul(3.6).add(sX.mul(12.0)), vUv.y.mul(2.4).add(u.uElapsed.mul(2.2)), sZ.mul(9.0)),
    )
      .mul(0.5)
      .add(0.5);
    const n2 = mx_noise_float(
      vec3(vUv.x.mul(7.8).sub(sY.mul(15.0)), vUv.y.mul(5.2).sub(u.uElapsed.mul(3.4)), sX.mul(6.0)),
    )
      .mul(0.5)
      .add(0.5);
    const shredMask = smoothstep(float(0.24), float(0.84), n1.mul(0.62).add(n2.mul(0.38)));

    const nearFade = smoothstep(uVaporMinDist, uVaporMinDist.add(3.8), distFromCam);
    const farFade = smoothstep(
      uVaporMinDist.add(12.0),
      uVaporMinDist.add(24.5),
      distFromCam,
    ).oneMinus();

    const alpha = clamp(
      softOval.mul(shredMask).mul(nearFade).mul(farFade).mul(uVaporOpacity).mul(0.36),
      float(0.0),
      float(0.38),
    );
    If(alpha.lessThan(0.008), () => {
      Discard();
    });
    return alpha;
  })();

  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.name = 'ImcRushingCloudVaporVolume';
  mesh.frustumCulled = false;
  mesh.renderOrder = 15;
  mesh.visible = false;

  const identity = new THREE.Matrix4();
  for (let i = 0; i < COUNT; i += 1) {
    mesh.setMatrixAt(i, identity);
  }
  mesh.instanceMatrix.needsUpdate = true;

  return { mesh, uVaporOpacity, uVaporVel, uVaporMinDist };
}
