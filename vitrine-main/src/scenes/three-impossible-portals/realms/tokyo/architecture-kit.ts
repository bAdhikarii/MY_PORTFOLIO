import {
  abs,
  clamp,
  float,
  normalWorld,
  positionWorld,
  smoothstep,
  texture,
  vec2,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import {
  createCastConcreteFacadePBR,
  createJapaneseCeramicTilePBR,
  createStripedAwningTexture,
  createTokyoCurtainWallTexture,
  createTokyoStorefrontInteriorTexture,
  createTokyoWindowInteriorTexture,
} from '../../textures';
import type { TrackDisposable } from '../../types';

export type FacadeStyle =
  | 'ceramicIvory'
  | 'ceramicCharcoal'
  | 'castConcrete'
  | 'terracottaBrick'
  | 'darkGlass';

export type ShopStyle = 'ramen' | 'izakaya' | 'konbini' | 'cafe';

export interface AnimatedNorenPanel {
  mesh: THREE.Mesh;
  phase: number;
}

export interface AnimatedNeonMat {
  mat: THREE.MeshStandardMaterial;
  base: number;
  phase: number;
}

export interface TokyoArchitectureKit {
  track: TrackDisposable;
  // Shared unit geometries
  unitBox: THREE.BoxGeometry;
  unitCyl: THREE.CylinderGeometry;
  unitPlane: THREE.PlaneGeometry;
  /** 16 UV-cropped 1-bay × 1-floor planes sampling individual rooms from the 4×4 interior atlas */
  windowBayPlanes: THREE.PlaneGeometry[];
  beaconSphere: THREE.SphereGeometry;
  // Shared PBR facade materials
  facadeMats: Record<FacadeStyle, THREE.Material>;
  windowMats: Record<'office' | 'izakaya' | 'bar' | 'residential', THREE.MeshStandardMaterial>;
  shopMats: Record<ShopStyle, THREE.MeshStandardMaterial>;
  curtainMat: THREE.MeshStandardMaterial;
  // Architectural trim & mechanical materials
  granitePlinthMat: THREE.MeshStandardMaterial;
  darkSteelMat: THREE.MeshStandardMaterial;
  galvSteelMat: THREE.MeshStandardMaterial;
  stainlessDuctMat: THREE.MeshStandardMaterial;
  mullionMat: THREE.MeshStandardMaterial;
  acBodyMat: THREE.MeshStandardMaterial;
  acConduitMat: THREE.MeshStandardMaterial;
  frostedGlassMat: THREE.MeshStandardMaterial;
  windowOuterGlassMat: THREE.MeshPhysicalMaterial;
  shutterMat: THREE.MeshStandardMaterial;
  awningMats: THREE.MeshStandardMaterial[];
  norenMats: THREE.MeshStandardMaterial[];
  beaconMat: THREE.MeshBasicMaterial;
  warmUnderglowMat: THREE.MeshBasicMaterial;
  coolUnderglowMat: THREE.MeshBasicMaterial;
  // Animated registries
  norenPanels: AnimatedNorenPanel[];
  neonMats: AnimatedNeonMat[];
}

export function createTokyoArchitectureKit(track: TrackDisposable): TokyoArchitectureKit {
  const tileIvory = track(createJapaneseCeramicTilePBR('ivory'));
  const tileCharcoal = track(createJapaneseCeramicTilePBR('charcoal'));
  const tileTerra = track(createJapaneseCeramicTilePBR('terracotta'));
  const castConc = track(createCastConcreteFacadePBR());
  const curtainTex = track(createTokyoCurtainWallTexture());

  const winOfficeTex = track(createTokyoWindowInteriorTexture('office'));
  const winIzakayaTex = track(createTokyoWindowInteriorTexture('izakaya'));
  const winBarTex = track(createTokyoWindowInteriorTexture('bar'));
  const winResTex = track(createTokyoWindowInteriorTexture('residential'));

  const shopRamenTex = track(createTokyoStorefrontInteriorTexture('ramen'));
  const shopIzakayaTex = track(createTokyoStorefrontInteriorTexture('izakaya'));
  const shopKonbiniTex = track(createTokyoStorefrontInteriorTexture('konbini'));
  const shopCafeTex = track(createTokyoStorefrontInteriorTexture('cafe'));

  const awnCrimsonTex = track(createStripedAwningTexture('#8e1f26', '#d8cfc0'));
  const awnTealTex = track(createStripedAwningTexture('#17505a', '#c4d8dc'));
  const awnNavyTex = track(createStripedAwningTexture('#1b2a4a', '#c9a662'));
  const awnCharcoalTex = track(createStripedAwningTexture('#242934', '#9e522c'));

  /** Fast world-space box-mapped TSL facade material (zero UV stretching, 2 texture fetches per pixel!) */
  const makeWorldFacadeMat = (
    pbr: { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture },
    scaleU: number,
    scaleV: number,
    baseRough: number,
    metal: number,
  ): THREE.MeshStandardNodeMaterial => {
    const mat = track(
      new THREE.MeshStandardNodeMaterial({
        metalness: metal,
      }),
    );
    const wp = positionWorld;
    const nw = abs(normalWorld);
    // Exact box-projected metric UV with a SINGLE texture fetch per map (6× faster than full triplanar + 3D fBM!)
    const wallUV = nw.x
      .greaterThan(nw.z)
      .select(vec2(wp.z.mul(scaleU), wp.y.mul(scaleV)), vec2(wp.x.mul(scaleU), wp.y.mul(scaleV)));
    const boxUV = nw.y
      .greaterThan(float(0.65))
      .select(vec2(wp.x.mul(scaleU), wp.z.mul(scaleU)), wallUV);
    const colTex = texture(pbr.map, boxUV).rgb;
    const rghTex = texture(pbr.roughnessMap, boxUV).r;

    const topShade = nw.y.greaterThan(float(0.65)).select(float(0.74), float(1.0));
    // Realistic nocturnal rain-splash darkening near sidewalk base (`y < 2.2`)
    const baseDamp = smoothstep(float(0.15), float(2.4), wp.y).oneMinus();
    mat.colorNode = colTex.mul(topShade).mul(float(1.0).sub(baseDamp.mul(0.22)));
    mat.roughnessNode = clamp(
      rghTex.mul(baseRough).mul(float(1.0).sub(baseDamp.mul(0.26))),
      float(0.22),
      float(0.95),
    );
    return mat;
  };

  const facadeMats: Record<FacadeStyle, THREE.Material> = {
    ceramicIvory: makeWorldFacadeMat(tileIvory, 0.34, 0.34, 0.92, 0.08),
    ceramicCharcoal: makeWorldFacadeMat(tileCharcoal, 0.34, 0.34, 0.86, 0.16),
    castConcrete: makeWorldFacadeMat(castConc, 0.24, 0.24, 0.96, 0.08),
    terracottaBrick: makeWorldFacadeMat(tileTerra, 0.36, 0.36, 0.94, 0.06),
    darkGlass: track(
      new THREE.MeshStandardMaterial({
        color: '#111b2a',
        roughness: 0.24,
        metalness: 0.72,
      }),
    ),
  };

  // Pre-slice 16 unique 1-bay × 1-floor window interior geometries from the 4×4 window atlas!
  const windowBayPlanes: THREE.PlaneGeometry[] = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const geo = track(new THREE.PlaneGeometry(1, 1));
      const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
      const u0 = col * 0.25 + 0.015;
      const u1 = (col + 1) * 0.25 - 0.015;
      const v0 = row * 0.25 + 0.018;
      const v1 = (row + 1) * 0.25 - 0.018;
      for (let i = 0; i < uvAttr.count; i++) {
        const u = uvAttr.getX(i);
        const v = uvAttr.getY(i);
        uvAttr.setXY(i, u > 0.5 ? u1 : u0, v > 0.5 ? v1 : v0);
      }
      uvAttr.needsUpdate = true;
      windowBayPlanes.push(geo);
    }
  }

  const makeWindowMat = (
    tex: THREE.CanvasTexture,
    emissive: string,
    gain: number,
  ): THREE.MeshStandardMaterial =>
    track(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive,
        emissiveIntensity: gain,
        roughness: 0.18,
        metalness: 0.42,
      }),
    );

  const windowMats = {
    office: makeWindowMat(winOfficeTex, '#eef7ff', 0.92),
    izakaya: makeWindowMat(winIzakayaTex, '#ffe2b8', 0.96),
    bar: makeWindowMat(winBarTex, '#ffd4e6', 0.92),
    residential: makeWindowMat(winResTex, '#fff0d4', 0.84),
  };

  const shopMats: Record<ShopStyle, THREE.MeshStandardMaterial> = {
    ramen: track(
      new THREE.MeshStandardMaterial({
        map: shopRamenTex,
        emissiveMap: shopRamenTex,
        emissive: '#ffd29a',
        emissiveIntensity: 0.92,
        roughness: 0.26,
        metalness: 0.1,
      }),
    ),
    izakaya: track(
      new THREE.MeshStandardMaterial({
        map: shopIzakayaTex,
        emissiveMap: shopIzakayaTex,
        emissive: '#ffbe82',
        emissiveIntensity: 0.88,
        roughness: 0.28,
        metalness: 0.1,
      }),
    ),
    konbini: track(
      new THREE.MeshStandardMaterial({
        map: shopKonbiniTex,
        emissiveMap: shopKonbiniTex,
        emissive: '#e8f6ff',
        emissiveIntensity: 1.05,
        roughness: 0.2,
        metalness: 0.12,
      }),
    ),
    cafe: track(
      new THREE.MeshStandardMaterial({
        map: shopCafeTex,
        emissiveMap: shopCafeTex,
        emissive: '#a8dcff',
        emissiveIntensity: 0.78,
        roughness: 0.24,
        metalness: 0.15,
      }),
    ),
  };

  const curtainMat = track(
    new THREE.MeshStandardMaterial({
      map: curtainTex,
      emissiveMap: curtainTex,
      emissive: '#d6e8ff',
      emissiveIntensity: 0.68,
      roughness: 0.22,
      metalness: 0.54,
    }),
  );

  return {
    track,
    unitBox: track(new THREE.BoxGeometry(1, 1, 1)),
    unitCyl: track(new THREE.CylinderGeometry(0.5, 0.5, 1, 12)),
    unitPlane: track(new THREE.PlaneGeometry(1, 1)),
    windowBayPlanes,
    beaconSphere: track(new THREE.SphereGeometry(0.13, 10, 8)),
    facadeMats,
    windowMats,
    shopMats,
    curtainMat,
    granitePlinthMat: track(
      new THREE.MeshStandardMaterial({ color: '#282e38', roughness: 0.52, metalness: 0.18 }),
    ),
    darkSteelMat: track(
      new THREE.MeshStandardMaterial({ color: '#171c25', roughness: 0.38, metalness: 0.82 }),
    ),
    galvSteelMat: track(
      new THREE.MeshStandardMaterial({ color: '#6b7684', roughness: 0.36, metalness: 0.78 }),
    ),
    stainlessDuctMat: track(
      new THREE.MeshStandardMaterial({ color: '#8a95a4', roughness: 0.28, metalness: 0.86 }),
    ),
    mullionMat: track(
      new THREE.MeshStandardMaterial({ color: '#262f3e', roughness: 0.32, metalness: 0.82 }),
    ),
    acBodyMat: track(
      new THREE.MeshStandardMaterial({ color: '#9ca4ae', roughness: 0.56, metalness: 0.26 }),
    ),
    acConduitMat: track(
      new THREE.MeshStandardMaterial({ color: '#c4cad2', roughness: 0.62, metalness: 0.1 }),
    ),
    frostedGlassMat: track(
      new THREE.MeshStandardMaterial({
        color: '#6e8398',
        roughness: 0.34,
        metalness: 0.2,
        transparent: true,
        opacity: 0.44,
      }),
    ),
    windowOuterGlassMat: track(
      new THREE.MeshPhysicalMaterial({
        color: '#7aa4c8',
        roughness: 0.08,
        metalness: 0.12,
        transparent: true,
        opacity: 0.2,
        clearcoat: 1.0,
      }),
    ),
    shutterMat: track(
      new THREE.MeshStandardMaterial({ color: '#38404d', roughness: 0.46, metalness: 0.68 }),
    ),
    awningMats: [
      track(
        new THREE.MeshStandardMaterial({ map: awnCrimsonTex, roughness: 0.74, metalness: 0.05 }),
      ),
      track(new THREE.MeshStandardMaterial({ map: awnTealTex, roughness: 0.74, metalness: 0.05 })),
      track(new THREE.MeshStandardMaterial({ map: awnNavyTex, roughness: 0.74, metalness: 0.05 })),
      track(
        new THREE.MeshStandardMaterial({ map: awnCharcoalTex, roughness: 0.74, metalness: 0.05 }),
      ),
    ],
    norenMats: [
      track(new THREE.MeshStandardMaterial({ color: '#1b355a', roughness: 0.84 })),
      track(new THREE.MeshStandardMaterial({ color: '#8a1e22', roughness: 0.84 })),
      track(new THREE.MeshStandardMaterial({ color: '#8a5d1c', roughness: 0.84 })),
    ],
    beaconMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 0.3, 0.3) })),
    warmUnderglowMat: track(
      new THREE.MeshBasicMaterial({ color: '#ffd9a4', transparent: true, opacity: 0.85 }),
    ),
    coolUnderglowMat: track(
      new THREE.MeshBasicMaterial({ color: '#c8f0ff', transparent: true, opacity: 0.85 }),
    ),
    norenPanels: [],
    neonMats: [],
  };
}

export function addBox(
  parent: THREE.Object3D,
  kit: TokyoArchitectureKit,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(kit.unitBox, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

export function addCyl(
  parent: THREE.Object3D,
  kit: TokyoArchitectureKit,
  mat: THREE.Material,
  radius: number,
  height: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(kit.unitCyl, mat);
  m.scale.set(radius * 2, height, radius * 2);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/**
 * Collapses thousands of static single-material architectural meshes sharing identical
 * `(geometry, material, shadowFlags)` into tracked `THREE.InstancedMesh` draw calls.
 * Preserves animated meshes (e.g. swaying noren panels) and multi-material sign boxes untouched.
 */
export function batchStaticTokyoMeshes(
  root: THREE.Object3D,
  excludeMeshes: ReadonlySet<THREE.Object3D>,
  track: TrackDisposable,
): void {
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();
  const localMat = new THREE.Matrix4();

  interface Bucket {
    geometry: THREE.BufferGeometry;
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    meshes: THREE.Mesh[];
    matrices: THREE.Matrix4[];
  }

  const buckets = new Map<string, Bucket>();
  const toVisit: THREE.Object3D[] = [root];
  while (toVisit.length > 0) {
    const obj = toVisit.pop();
    if (!obj) continue;
    if (excludeMeshes.has(obj)) continue;
    if (
      obj instanceof THREE.Mesh &&
      !(obj instanceof THREE.InstancedMesh) &&
      !Array.isArray(obj.material)
    ) {
      const key = `${obj.geometry.uuid}|${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          geometry: obj.geometry,
          material: obj.material,
          castShadow: obj.castShadow,
          receiveShadow: obj.receiveShadow,
          meshes: [],
          matrices: [],
        };
        buckets.set(key, bucket);
      }
      localMat.multiplyMatrices(invRoot, obj.matrixWorld);
      bucket.meshes.push(obj);
      bucket.matrices.push(localMat.clone());
    }
    for (const child of obj.children) {
      toVisit.push(child);
    }
  }

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;
    const inst = track(
      new THREE.InstancedMesh(bucket.geometry, bucket.material, bucket.meshes.length),
    );
    inst.castShadow = bucket.castShadow;
    inst.receiveShadow = bucket.receiveShadow;
    inst.frustumCulled = false;
    for (let i = 0; i < bucket.matrices.length; i++) {
      const m = bucket.matrices[i];
      if (m) inst.setMatrixAt(i, m);
    }
    inst.instanceMatrix.needsUpdate = true;
    for (const orig of bucket.meshes) {
      orig.parent?.remove(orig);
    }
    root.add(inst);
  }
}
