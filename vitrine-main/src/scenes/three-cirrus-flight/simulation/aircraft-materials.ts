import { withBaseUrl } from '@app/paths';
import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { AIRCRAFT_MATERIALS, AIRCRAFT_NODES } from '../config/constants';

const sharedFallbackTextureLoader = new THREE.TextureLoader();
sharedFallbackTextureLoader.setCrossOrigin('anonymous');

export async function loadWebPTexture(
  url: string,
  colorSpace: THREE.ColorSpace,
  disposables: DisposableBag,
  options?: {
    wrapS?: THREE.Wrapping;
    wrapT?: THREE.Wrapping;
    anisotropy?: number;
  },
): Promise<THREE.Texture> {
  const fullUrl = withBaseUrl(url);
  let texture: THREE.Texture;
  let bitmap: ImageBitmap | undefined;

  if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
    const response = await fetch(fullUrl, { mode: 'cors', credentials: 'omit' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} loading texture ${fullUrl}`);
    }
    const blob = await response.blob();
    bitmap = await createImageBitmap(blob, {
      imageOrientation: 'from-image',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
    texture = new THREE.Texture(bitmap);
  } else {
    texture = await new Promise<THREE.Texture>((resolve, reject) => {
      sharedFallbackTextureLoader.load(
        fullUrl,
        (tex) => resolve(tex),
        undefined,
        (err) => reject(err),
      );
    });
  }

  texture.colorSpace = colorSpace;
  texture.flipY = false;
  texture.wrapS = options?.wrapS ?? THREE.ClampToEdgeWrapping;
  texture.wrapT = options?.wrapT ?? THREE.ClampToEdgeWrapping;
  texture.anisotropy = options?.anisotropy ?? 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  if (disposables.isDisposed) {
    texture.dispose();
    bitmap?.close();
  } else {
    disposables.add(() => {
      texture.dispose();
      bitmap?.close();
    });
  }

  return texture;
}

function isMeshStandard(
  mat: THREE.Material,
): mat is THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial {
  return mat instanceof THREE.MeshStandardMaterial;
}

export interface AircraftMaterialTextures {
  fuselageColor: THREE.Texture;
  fuselageNormal: THREE.Texture;
  fuselageArm: THREE.Texture;
  cockpitColor?: THREE.Texture | null;
  cockpitNormal?: THREE.Texture | null;
  cockpitArm?: THREE.Texture | null;
  propBlur: THREE.Texture;
  pfdTexture: THREE.CanvasTexture;
  mfdTexture: THREE.CanvasTexture;
}

export interface ConfiguredAircraftMaterials {
  canopyGlassMaterials: THREE.MeshStandardMaterial[];
  fuselagePaintMaterials: THREE.MeshStandardMaterial[];
  cockpitPbrMaterials: THREE.MeshStandardMaterial[];
}

export function configureAircraftMaterials(
  aircraftRoot: THREE.Object3D,
  textures: AircraftMaterialTextures,
): ConfiguredAircraftMaterials {
  const canopyGlassMaterials: THREE.MeshStandardMaterial[] = [];
  const fuselagePaintMaterials: THREE.MeshStandardMaterial[] = [];
  const cockpitPbrMaterials: THREE.MeshStandardMaterial[] = [];
  const processed = new Set<THREE.Material>();

  const noShadowNodes = new Set<string>([
    AIRCRAFT_NODES.Canopy_Glass,
    AIRCRAFT_NODES.Prop_Hub,
    AIRCRAFT_NODES.Prop_BlurDisk,
    AIRCRAFT_NODES.MFD_PFD_Screen,
    AIRCRAFT_NODES.MFD_Nav_Screen,
    AIRCRAFT_NODES.NavLight_Port,
    AIRCRAFT_NODES.NavLight_Stbd,
    AIRCRAFT_NODES.NavLight_Tail,
    AIRCRAFT_NODES.LandingLight_L,
    AIRCRAFT_NODES.LandingLight_R,
  ]);

  aircraftRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;

    const disableShadow = noShadowNodes.has(obj.name);
    obj.castShadow = !disableShadow;
    obj.receiveShadow = !disableShadow;

    if (obj.name === AIRCRAFT_NODES.Canopy_Glass) {
      obj.renderOrder = 12;
    } else if (obj.name === AIRCRAFT_NODES.Prop_BlurDisk) {
      obj.renderOrder = 11;
    }

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || !isMeshStandard(mat) || processed.has(mat)) continue;
      processed.add(mat);

      const matName = mat.name;

      if (matName === AIRCRAFT_MATERIALS.Mat_FuselagePaint) {
        mat.color.setHex(0xffffff);
        mat.map = textures.fuselageColor;
        mat.normalMap = textures.fuselageNormal;
        mat.normalScale.set(0.75, 0.75);
        mat.aoMap = textures.fuselageArm;
        mat.aoMapIntensity = 0.65;
        mat.roughnessMap = textures.fuselageArm;
        mat.metalnessMap = textures.fuselageArm;
        mat.roughness = 1.0;
        mat.metalness = 1.0;
        mat.envMapIntensity = 1.22;
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0.74;
          mat.clearcoatRoughness = 0.13;
        }
        mat.needsUpdate = true;
        fuselagePaintMaterials.push(mat);
      } else if (
        matName === AIRCRAFT_MATERIALS.Mat_PropBlade ||
        matName === AIRCRAFT_MATERIALS.Mat_PropTip
      ) {
        mat.transparent = true;
        mat.depthWrite = false;
        mat.opacity = 0.14;
        mat.envMapIntensity = 0.72;
        mat.needsUpdate = true;
      } else if (
        matName === AIRCRAFT_MATERIALS.Mat_PropBlur ||
        obj.name === AIRCRAFT_NODES.Prop_BlurDisk
      ) {
        mat.color.setHex(0xd0d8e0);
        mat.map = textures.propBlur;
        mat.transparent = true;
        mat.depthWrite = false;
        mat.opacity = 0.84;
        mat.roughness = 0.25;
        mat.metalness = 0.08;
        mat.side = THREE.DoubleSide;
        mat.vertexColors = false;
        mat.needsUpdate = true;
      } else if (
        matName === AIRCRAFT_MATERIALS.Mat_CanopyGlass ||
        obj.name === AIRCRAFT_NODES.Canopy_Glass
      ) {
        mat.color.setHex(0x1a2c3d);
        mat.transparent = true;
        mat.depthWrite = false;
        mat.opacity = 0.42;
        mat.roughness = 0.05;
        mat.metalness = 0.14;
        mat.envMapIntensity = 2.2;
        mat.side = THREE.DoubleSide;
        mat.vertexColors = false;
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 1.0;
          mat.clearcoatRoughness = 0.04;
          mat.reflectivity = 0.96;
        }
        mat.needsUpdate = true;
        canopyGlassMaterials.push(mat);
      } else if (
        matName === AIRCRAFT_MATERIALS.Mat_CockpitScreenPFD ||
        obj.name === AIRCRAFT_NODES.MFD_PFD_Screen
      ) {
        mat.color.setHex(0x04070b);
        mat.map = null;
        mat.emissive.setHex(0xffffff);
        mat.emissiveMap = textures.pfdTexture;
        mat.emissiveIntensity = 1.06;
        mat.roughness = 0.22;
        mat.metalness = 0.04;
        mat.envMapIntensity = 0.14;
        mat.vertexColors = false;
        mat.toneMapped = true;
        mat.needsUpdate = true;
      } else if (
        matName === AIRCRAFT_MATERIALS.Mat_CockpitScreenMFD ||
        obj.name === AIRCRAFT_NODES.MFD_Nav_Screen
      ) {
        mat.color.setHex(0x04070b);
        mat.map = null;
        mat.emissive.setHex(0xffffff);
        mat.emissiveMap = textures.mfdTexture;
        mat.emissiveIntensity = 1.06;
        mat.roughness = 0.22;
        mat.metalness = 0.04;
        mat.envMapIntensity = 0.14;
        mat.vertexColors = false;
        mat.toneMapped = true;
        mat.needsUpdate = true;
      } else if (
        matName === AIRCRAFT_MATERIALS.Mat_CockpitPanel ||
        matName === AIRCRAFT_MATERIALS.Mat_CockpitLeather ||
        matName === AIRCRAFT_MATERIALS.Mat_CockpitMetal
      ) {
        if (textures.cockpitColor && textures.cockpitNormal && textures.cockpitArm) {
          mat.color.setHex(0xffffff);
          mat.map = textures.cockpitColor;
          mat.normalMap = textures.cockpitNormal;
          mat.normalScale.set(0.72, 0.72);
          mat.aoMap = textures.cockpitArm;
          mat.aoMapIntensity = 0.62;
          mat.roughnessMap = textures.cockpitArm;
          mat.metalnessMap = textures.cockpitArm;
          mat.roughness = 1.0;
          mat.metalness = 1.0;
        } else {
          mat.color.setHex(matName === AIRCRAFT_MATERIALS.Mat_CockpitMetal ? 0x3b4048 : 0x1d2026);
          mat.roughness = matName === AIRCRAFT_MATERIALS.Mat_CockpitMetal ? 0.36 : 0.72;
          mat.metalness = matName === AIRCRAFT_MATERIALS.Mat_CockpitMetal ? 0.78 : 0.08;
        }
        mat.envMapIntensity = matName === AIRCRAFT_MATERIALS.Mat_CockpitMetal ? 1.05 : 0.52;
        mat.needsUpdate = true;
        cockpitPbrMaterials.push(mat);
      } else if (matName === AIRCRAFT_MATERIALS.Mat_CockpitBacklight) {
        mat.emissiveIntensity = Math.min(0.42, mat.emissiveIntensity || 0.35);
        mat.envMapIntensity = 0.25;
        mat.needsUpdate = true;
      } else if (matName === AIRCRAFT_MATERIALS.Mat_RubberTire) {
        mat.roughness = Math.max(0.82, mat.roughness || 0.88);
        mat.metalness = Math.min(0.05, mat.metalness || 0.0);
        mat.envMapIntensity = 0.32;
        mat.needsUpdate = true;
      } else if (matName === AIRCRAFT_MATERIALS.Mat_ExhaustMetal) {
        mat.envMapIntensity = 1.25;
        mat.needsUpdate = true;
      } else if (matName === AIRCRAFT_MATERIALS.Mat_ChromeMetal) {
        mat.envMapIntensity = 1.45;
        mat.needsUpdate = true;
      } else if (matName === AIRCRAFT_MATERIALS.Mat_FuselageCarbon) {
        mat.envMapIntensity = 0.98;
        mat.needsUpdate = true;
      } else if (
        matName === AIRCRAFT_MATERIALS.Mat_NavRed ||
        matName === AIRCRAFT_MATERIALS.Mat_NavGreen ||
        matName === AIRCRAFT_MATERIALS.Mat_NavWhite ||
        matName === AIRCRAFT_MATERIALS.Mat_LandingBeam
      ) {
        mat.emissiveIntensity = Math.max(1.4, mat.emissiveIntensity || 1.55);
        mat.needsUpdate = true;
      }
    }
  });

  return { canopyGlassMaterials, fuselagePaintMaterials, cockpitPbrMaterials };
}
