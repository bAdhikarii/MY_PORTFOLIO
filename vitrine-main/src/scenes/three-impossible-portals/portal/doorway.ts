import {
  abs,
  attribute,
  cameraPosition,
  clamp,
  dot,
  float,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  positionWorld,
  pow,
  smoothstep,
  texture,
  uv,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { DOOR_POS, DOOR_YAW, PORTAL_H, PORTAL_W } from '../config/constants';
import type { StationAssets } from '../station/assets';
import type { StationPlatformBaseMaterials } from '../station/platform-materials';
import type { ThreeImpossiblePortalsParams, TrackDisposable } from '../types';
import type { PortalRenderTargets } from './render-targets';

export interface PortalDoorwayHandle {
  doorGroup: THREE.Group;
  entryTokyo: THREE.Mesh;
  entryKyoto: THREE.Mesh;
  syncDoorSpillUniforms: () => void;
  setFrameAccent: (frameAccent: number) => void;
}

export function createPortalDoorway(
  stationScene: THREE.Scene,
  assets: StationAssets,
  baseMats: StationPlatformBaseMaterials,
  renderTargets: PortalRenderTargets,
  params: ThreeImpossiblePortalsParams,
  track: TrackDisposable,
): PortalDoorwayHandle {
  const { bronzePBR, ornateDoorwayFrameGeo, ornateDoorwayBrassGeo } = assets;
  const { uTokyoSpillPos, uKyotoSpillPos } = baseMats;
  const { portalTokyoMat, portalKyotoMat } = renderTargets;

  const doorGroup = new THREE.Group();
  doorGroup.position.copy(DOOR_POS);
  doorGroup.rotation.y = DOOR_YAW;
  stationScene.add(doorGroup);

  // Authentic Meiji antique brushed bronze: warm copper-bronze reflectance, calibrated metalness (0.76-0.84)
  // and subtle grazing Fresnel patina so columns read unmistakably as aged warm metal from every angle (never dead black!)
  const doorBronzeMat = track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: bronzePBR.normalMap,
      normalScale: new THREE.Vector2(0.52, 0.52),
      envMapIntensity: 2.05,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const viewDir = normalize(cameraPosition.sub(wp));
    const vAo = attribute('color', 'vec3').r;
    const bUv = uv().mul(1.35);
    const bCol = texture(bronzePBR.map, bUv).rgb;
    const bArm = texture(bronzePBR.armMap, bUv).rgb;
    const patinaN = mx_fractal_noise_float(wp.mul(4.5), 3, 2.05, 0.52).mul(0.5).add(0.5);
    const brushN = mx_fractal_noise_float(
      vec3(wp.x.mul(18.0), wp.y.mul(4.2), wp.z.mul(18.0)),
      3,
      2.1,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const ndotv = clamp(abs(dot(nw, viewDir)), float(0.02), float(1.0));
    const grazingRim = pow(float(1.0).sub(ndotv), float(2.6));

    // Warm antique Meiji bronze body + subtle verdigris crease hints + warm brushed bevel lift
    const bronzeBody = bCol.mul(vec3(0.92, 0.72, 0.5)).mul(mix(float(0.84), float(1.16), brushN));
    const verdigris = vec3(0.22, 0.32, 0.27);
    const patinaMask = smoothstep(float(0.68), float(0.9), patinaN).mul(0.24);
    let col = mix(bronzeBody, verdigris, patinaMask);
    // Warm subtle metallic rim recovery on beveled edges so pilasters never crush to #000 under night skies
    col = col.add(vec3(0.14, 0.095, 0.055).mul(grazingRim));
    col = col.mul(mix(float(0.62), float(1.04), vAo.mul(0.6).add(bArm.r.mul(0.4))));
    doorBronzeMat.colorNode = col;
    doorBronzeMat.roughnessNode = clamp(
      mix(float(0.27), float(0.44), bArm.g.mul(0.65).add(patinaN.mul(0.35))),
      float(0.25),
      float(0.48),
    );
    doorBronzeMat.metalnessNode = clamp(
      mix(float(0.84), float(0.66), patinaMask.mul(2.0)),
      float(0.74),
      float(0.86),
    );
  }

  // Hand-rubbed warm brushed architectural brass for bolted splice collars, rivets, reveals & stepped cornice
  const doorBrassMat = track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: bronzePBR.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      envMapIntensity: 2.35,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const viewDir = normalize(cameraPosition.sub(wp));
    const vAo = attribute('color', 'vec3').r;
    const bUv = uv().mul(1.6);
    const bArm = texture(bronzePBR.armMap, bUv).rgb;
    const brush = mx_fractal_noise_float(
      vec3(wp.x.mul(24.0), wp.y.mul(8.0), wp.z.mul(24.0)),
      3,
      2.1,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const ndotv = clamp(abs(dot(nw, viewDir)), float(0.02), float(1.0));
    const brassRim = pow(float(1.0).sub(ndotv), float(2.8));

    const brassBase = mix(vec3(0.62, 0.46, 0.22), vec3(0.88, 0.69, 0.36), brush);
    doorBrassMat.colorNode = brassBase
      .add(vec3(0.16, 0.12, 0.055).mul(brassRim))
      .mul(mix(float(0.66), float(1.06), vAo));
    doorBrassMat.roughnessNode = clamp(
      mix(float(0.24), float(0.38), bArm.g.mul(0.5).add(brush.mul(0.5))),
      float(0.22),
      float(0.42),
    );
    doorBrassMat.metalnessNode = float(0.84);
  }

  const tokyoCoveMat = track(
    new THREE.MeshStandardMaterial({
      color: '#e8fbff',
      emissive: '#3ae4ff',
      emissiveIntensity: 2.2 * params.frameAccent,
      roughness: 0.2,
    }),
  );
  const kyotoCoveMat = track(
    new THREE.MeshStandardMaterial({
      color: '#fff4dc',
      emissive: '#ffb248',
      emissiveIntensity: 2.2 * params.frameAccent,
      roughness: 0.2,
    }),
  );

  const frameDepth = 0.16;
  const thresholdH = 0.05;

  // Drop in Blender-sculpted fluted bronze pilasters, bolted brass splice collars w/ 24 rivets & ogee cornice!
  const ornateFrameMesh = new THREE.Mesh(ornateDoorwayFrameGeo, doorBronzeMat);
  ornateFrameMesh.castShadow = true;
  ornateFrameMesh.receiveShadow = true;
  doorGroup.add(ornateFrameMesh);

  const ornateBrassMesh = new THREE.Mesh(ornateDoorwayBrassGeo, doorBrassMat);
  ornateBrassMesh.castShadow = true;
  ornateBrassMesh.receiveShadow = true;
  doorGroup.add(ornateBrassMesh);

  const coveVGeo = track(new THREE.BoxGeometry(0.018, PORTAL_H - 0.04, 0.014));
  const coveHGeo = track(new THREE.BoxGeometry(PORTAL_W - 0.04, 0.018, 0.014));
  for (const side of [-1, 1]) {
    const coveT = new THREE.Mesh(coveVGeo, tokyoCoveMat);
    coveT.position.set(
      side * (PORTAL_W * 0.5 + 0.01),
      thresholdH + PORTAL_H * 0.5,
      frameDepth * 0.5 + 0.008,
    );
    doorGroup.add(coveT);

    const coveK = new THREE.Mesh(coveVGeo, kyotoCoveMat);
    coveK.position.set(
      side * (PORTAL_W * 0.5 + 0.01),
      thresholdH + PORTAL_H * 0.5,
      -(frameDepth * 0.5 + 0.008),
    );
    doorGroup.add(coveK);
  }

  const coveHT = new THREE.Mesh(coveHGeo, tokyoCoveMat);
  coveHT.position.set(0, thresholdH + PORTAL_H - 0.01, frameDepth * 0.5 + 0.008);
  doorGroup.add(coveHT);

  const coveHK = new THREE.Mesh(coveHGeo, kyotoCoveMat);
  coveHK.position.set(0, thresholdH + PORTAL_H - 0.01, -(frameDepth * 0.5 + 0.008));
  doorGroup.add(coveHK);

  // Dual Real-Time Off-Axis Portal Quads (`entryTokyo` faces +Z, `entryKyoto` faces -Z)
  const portalQuadGeo = track(new THREE.PlaneGeometry(PORTAL_W, PORTAL_H));
  const entryTokyo = new THREE.Mesh(portalQuadGeo, portalTokyoMat);
  entryTokyo.position.set(0, thresholdH + PORTAL_H * 0.5, 0.048);
  entryTokyo.name = 'portal-tokyo';
  doorGroup.add(entryTokyo);

  const entryKyoto = new THREE.Mesh(portalQuadGeo, portalKyotoMat);
  entryKyoto.position.set(0, thresholdH + PORTAL_H * 0.5, -0.048);
  entryKyoto.rotation.y = Math.PI;
  entryKyoto.name = 'portal-kyoto';
  doorGroup.add(entryKyoto);

  // Balanced portal directional spill spotlights (cinematic wet-puddle color spill without blowing out concrete!)
  const tokyoSpillLight = new THREE.SpotLight('#3ce2ff', 15, 10.5, Math.PI * 0.3, 0.85, 1.55);
  tokyoSpillLight.position.set(0, 2.25, 0.25);
  tokyoSpillLight.target.position.set(0, 0.0, 3.2);
  doorGroup.add(tokyoSpillLight, tokyoSpillLight.target);

  const kyotoSpillLight = new THREE.SpotLight('#ffb14c', 24, 11.5, Math.PI * 0.3, 0.85, 1.45);
  kyotoSpillLight.position.set(0, 2.25, -0.25);
  kyotoSpillLight.target.position.set(0, 0.0, -3.2);
  doorGroup.add(kyotoSpillLight, kyotoSpillLight.target);

  // Subtle upward grazing brass/bronze rim accents flanking the portal threshold so beveled bronze
  // pilasters, rivets, and stepped cornice gleam warmly from macro M9 and shot2!
  const frameWarmAccentBack = new THREE.PointLight('#ffd08a', 5.2, 5.2, 1.45);
  frameWarmAccentBack.position.set(0.0, 1.95, -0.82);
  doorGroup.add(frameWarmAccentBack);

  const frameWarmAccentFront = new THREE.PointLight('#ffe0b0', 4.6, 5.2, 1.45);
  frameWarmAccentFront.position.set(0.0, 1.95, 0.82);
  doorGroup.add(frameWarmAccentFront);

  const syncDoorSpillUniforms = () => {
    const yaw = doorGroup.rotation.y;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    uTokyoSpillPos.value.set(DOOR_POS.x + sinY * 1.15, 2.05, DOOR_POS.z + cosY * 1.15);
    uKyotoSpillPos.value.set(DOOR_POS.x - sinY * 1.25, 2.15, DOOR_POS.z - cosY * 1.25);
  };
  syncDoorSpillUniforms();

  const setFrameAccent = (frameAccent: number) => {
    tokyoCoveMat.emissiveIntensity = 2.0 * frameAccent;
    kyotoCoveMat.emissiveIntensity = 2.0 * frameAccent;
    tokyoSpillLight.intensity = 15 * frameAccent;
    kyotoSpillLight.intensity = 24 * frameAccent;
  };

  return {
    doorGroup,
    entryTokyo,
    entryKyoto,
    syncDoorSpillUniforms,
    setFrameAccent,
  };
}
