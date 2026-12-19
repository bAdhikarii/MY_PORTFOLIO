import type { DisposableBag } from '@engine/core/disposable';
import {
  abs,
  clamp,
  dot,
  exp,
  float,
  length,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalView,
  positionView,
  positionWorld,
  pow,
  smoothstep,
  uniform,
  uv,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { SceneSharedUniforms } from '../types';
import { sampleStreetHeight } from './terrain-geometry';

export interface StreetlampHandle {
  update: (elapsed: number) => void;
  setConeVisible: (visible: boolean) => void;
}

export function buildBentStreetlamp(
  scene: THREE.Scene,
  lights: {
    streetlampLight: THREE.PointLight;
    streetlampSpot: THREE.SpotLight;
  },
  rustedPipeMat: THREE.Material,
  uniforms: SceneSharedUniforms,
  disposables: DisposableBag,
): StreetlampHandle {
  const { streetlampLight, streetlampSpot } = lights;
  const { uTime } = uniforms;

  const lampX = 5.05;
  const lampZ = -2.65;
  const lampBaseY = sampleStreetHeight(lampX, lampZ) - 0.02;
  const bentLampGroup = new THREE.Group();
  bentLampGroup.name = 'BentStreetlamp';
  bentLampGroup.position.set(lampX, lampBaseY, lampZ);
  bentLampGroup.rotation.y = -2.35;
  scene.add(bentLampGroup);

  const lampCastMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#2d333b',
      roughness: 0.48,
      metalness: 0.78,
    }),
  );

  const lampPedestal = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.105, 0.155, 0.56, 8)),
    lampCastMat,
  );
  lampPedestal.position.y = 0.28;
  lampPedestal.castShadow = true;
  bentLampGroup.add(lampPedestal);

  const lampLowerPole = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.056, 0.078, 1.38, 14)),
    lampCastMat,
  );
  lampLowerPole.position.y = 1.22;
  lampLowerPole.castShadow = true;
  bentLampGroup.add(lampLowerPole);

  const bentUpperGrp = new THREE.Group();
  bentUpperGrp.position.set(0, 1.88, 0);
  bentUpperGrp.rotation.z = -0.28;
  bentLampGroup.add(bentUpperGrp);

  const kinkCollar = new THREE.Mesh(
    disposables.track(new THREE.TorusGeometry(0.058, 0.012, 8, 16)),
    rustedPipeMat,
  );
  kinkCollar.rotation.x = Math.PI / 2;
  bentUpperGrp.add(kinkCollar);

  const gooseneckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.0, 0),
    new THREE.Vector3(0.02, 1.25, 0),
    new THREE.Vector3(0.28, 1.82, 0),
    new THREE.Vector3(0.78, 1.98, 0),
    new THREE.Vector3(1.16, 1.88, 0),
  ]);
  const gooseneckMesh = new THREE.Mesh(
    disposables.track(new THREE.TubeGeometry(gooseneckCurve, 28, 0.04, 12, false)),
    lampCastMat,
  );
  gooseneckMesh.castShadow = true;
  bentUpperGrp.add(gooseneckMesh);

  const luminaireGrp = new THREE.Group();
  luminaireGrp.position.set(1.24, 1.84, 0);
  luminaireGrp.rotation.z = -0.14;
  bentUpperGrp.add(luminaireGrp);

  const cowlTop = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.11, 0.22, 0.14, 14)),
    lampCastMat,
  );
  cowlTop.scale.set(1.45, 0.72, 0.92);
  cowlTop.position.y = 0.04;
  cowlTop.castShadow = true;
  luminaireGrp.add(cowlTop);

  const lampBulbMat = disposables.track(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(4.4, 2.15, 0.52) }),
  );
  const lampBulb = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.088, 16, 12)),
    lampBulbMat,
  );
  lampBulb.scale.set(1.52, 0.72, 0.94);
  lampBulb.position.set(0.02, -0.048, 0);
  luminaireGrp.add(lampBulb);

  const uLampHaloIntensity = uniform(0.88);
  const lampHaloMat = disposables.track(
    new THREE.SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  {
    const d = length(uv().sub(0.5)).mul(2.0);
    const radialClip = smoothstep(float(0.28), float(1.0), d).oneMinus();
    const core = exp(d.mul(d).mul(-6.8));
    const halo = exp(d.mul(d).mul(-2.2)).mul(0.3);
    const mask = clamp(core.add(halo), float(0), float(1)).mul(radialClip);
    lampHaloMat.colorNode = vec3(1.85, 0.96, 0.28).mul(uLampHaloIntensity);
    lampHaloMat.opacityNode = mask.mul(0.72).mul(uLampHaloIntensity);
  }
  const lampHaloSprite = new THREE.Sprite(lampHaloMat);
  lampHaloSprite.scale.set(0.95, 0.95, 1);
  lampHaloSprite.position.set(0.02, -0.075, 0);
  lampHaloSprite.renderOrder = 13;
  luminaireGrp.add(lampHaloSprite);

  bentLampGroup.updateMatrixWorld(true);
  lampBulb.getWorldPosition(streetlampLight.position);
  streetlampLight.position.y -= 0.08;
  streetlampSpot.position.copy(streetlampLight.position);
  const lampPoolTarget = new THREE.Vector3(
    streetlampLight.position.x - 1.55,
    0.0,
    streetlampLight.position.z + 1.35,
  );
  streetlampSpot.target.position.copy(lampPoolTarget);
  streetlampSpot.target.updateMatrixWorld(true);

  const uConeIntensity = uniform(0.16);
  const coneLength = streetlampLight.position.distanceTo(lampPoolTarget) + 0.12;
  const coneGeo = disposables.track(
    new THREE.CylinderGeometry(0.12, 1.92, coneLength, 36, 1, true),
  );
  coneGeo.translate(0, -coneLength * 0.5, 0);
  const coneMat = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  {
    const vUv = uv();
    const wp = positionWorld;
    const apexSoft = smoothstep(float(0.86), float(1.0), vUv.y).oneMinus();
    const axialFalloff = pow(clamp(vUv.y, float(0), float(1)), float(1.75));
    const groundFade = smoothstep(float(0.04), float(0.82), wp.y);
    const viewDir = normalize(positionView.negate());
    const facing = abs(dot(normalize(normalView), viewDir));
    const edgeSoft = pow(clamp(facing, float(0), float(1)), float(2.85));
    const dustNoise = mx_fractal_noise_float(
      vec3(
        wp.x.mul(1.25).add(uTime.mul(0.12)),
        wp.y.mul(0.95).sub(uTime.mul(0.16)),
        wp.z.mul(1.25),
      ),
      2,
      2.05,
      0.52,
    )
      .mul(0.5)
      .add(0.5);
    const dustMod = mix(float(0.62), float(1.32), dustNoise);
    const beamMask = clamp(
      apexSoft.mul(axialFalloff).mul(groundFade).mul(edgeSoft).mul(dustMod).mul(uConeIntensity),
      float(0),
      float(0.36),
    );
    coneMat.colorNode = vec3(1.08, 0.54, 0.15).mul(mix(float(0.65), float(1.2), vUv.y));
    coneMat.opacityNode = beamMask;
  }
  const streetlampConeMesh = new THREE.Mesh(coneGeo, coneMat);
  streetlampConeMesh.position.copy(streetlampLight.position);
  {
    const aimDir = lampPoolTarget.clone().sub(streetlampLight.position).normalize();
    streetlampConeMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), aimDir);
  }
  streetlampConeMesh.frustumCulled = false;
  streetlampConeMesh.renderOrder = 12;
  scene.add(streetlampConeMesh);

  const update = (elapsed: number) => {
    const buzzGate = Math.sin(elapsed * 2.9) * Math.sin(elapsed * 19.5 + 0.8);
    const lampFlicker = buzzGate > 0.86 ? 0.68 : 0.94 + Math.sin(elapsed * 14.0) * 0.06;
    streetlampLight.intensity = 4.2 * lampFlicker;
    streetlampSpot.intensity = 28.0 * lampFlicker;
    lampBulbMat.color.setRGB(3.8 * lampFlicker, 1.85 * lampFlicker, 0.42 * lampFlicker);
    uLampHaloIntensity.value = 0.72 * lampFlicker;
    uConeIntensity.value = 0.16 * lampFlicker;
  };

  return {
    update,
    setConeVisible: (visible) => {
      streetlampConeMesh.visible = visible;
      lampHaloSprite.visible = visible;
    },
  };
}
