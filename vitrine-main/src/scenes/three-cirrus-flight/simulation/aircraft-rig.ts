import * as THREE from 'three/webgpu';
import { AIRCRAFT_MATERIALS, AIRCRAFT_NODES } from '../config/constants';
import type { CameraMode, WeatherPreset } from '../types';

export const DEFAULT_PILOT_EYE_LOCAL = new THREE.Vector3(-0.255, 0.46, -0.05);

interface ArticulatedNodeRef {
  readonly object: THREE.Object3D;
  readonly restRotation: THREE.Euler;
}

interface LightEmissiveRef {
  readonly material: THREE.MeshStandardMaterial;
  readonly baseEmissiveIntensity: number;
}

export interface AircraftRigUpdateInput {
  dt: number;
  elapsed: number;
  weather: WeatherPreset;
  cameraMode: CameraMode;
  rpm: number;
  throttle: number;
  flapsActual: number;
  aileronDeflection: number;
  elevatorDeflection: number;
  rudderDeflection: number;
}

export interface AircraftRigHandle {
  readonly pilotEyeLocal: THREE.Vector3;
  attach(root: THREE.Object3D): void;
  syncTransform(position: THREE.Vector3, quaternion: THREE.Quaternion): void;
  updateArticulated(input: AircraftRigUpdateInput): void;
  dispose(): void;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function createAircraftRig(): AircraftRigHandle {
  let aircraftRoot: THREE.Object3D | null = null;
  const pilotEyeLocal = DEFAULT_PILOT_EYE_LOCAL.clone();
  const articulatedNodes = new Map<string, ArticulatedNodeRef>();
  let propBlurMaterial: THREE.MeshStandardMaterial | null = null;
  const propBladeMaterials: THREE.MeshStandardMaterial[] = [];
  const strobeMaterials: LightEmissiveRef[] = [];
  const navMaterials: LightEmissiveRef[] = [];
  const landingMaterials: LightEmissiveRef[] = [];

  let propAngleRad = 0;
  let propBlurAngleRad = 0;

  function attach(root: THREE.Object3D): void {
    aircraftRoot = root;
    articulatedNodes.clear();
    propBladeMaterials.length = 0;
    strobeMaterials.length = 0;
    navMaterials.length = 0;
    landingMaterials.length = 0;
    propBlurMaterial = null;
    pilotEyeLocal.copy(DEFAULT_PILOT_EYE_LOCAL);

    const trackedNodeNames = new Set<string>([
      AIRCRAFT_NODES.Prop_Hub,
      AIRCRAFT_NODES.Prop_BlurDisk,
      AIRCRAFT_NODES.Aileron_L,
      AIRCRAFT_NODES.Aileron_R,
      AIRCRAFT_NODES.Elevator,
      AIRCRAFT_NODES.Rudder,
      AIRCRAFT_NODES.Flap_L,
      AIRCRAFT_NODES.Flap_R,
      AIRCRAFT_NODES.Yoke_L,
      AIRCRAFT_NODES.Yoke_R,
      AIRCRAFT_NODES.Throttle_Lever,
      AIRCRAFT_NODES.NavLight_Port,
      AIRCRAFT_NODES.NavLight_Stbd,
      AIRCRAFT_NODES.NavLight_Tail,
      AIRCRAFT_NODES.LandingLight_L,
      AIRCRAFT_NODES.LandingLight_R,
      AIRCRAFT_NODES.Pilot_Eye_Anchor,
    ]);

    root.updateMatrixWorld(true);
    const rootInverse = root.matrixWorld.clone().invert();

    root.traverse((obj) => {
      if (trackedNodeNames.has(obj.name)) {
        articulatedNodes.set(obj.name, {
          object: obj,
          restRotation: obj.rotation.clone(),
        });
      }

      if (obj.name === AIRCRAFT_NODES.Pilot_Eye_Anchor) {
        const worldPos = new THREE.Vector3();
        obj.getWorldPosition(worldPos);
        pilotEyeLocal.copy(worldPos).applyMatrix4(rootInverse);
      }

      if (obj instanceof THREE.Mesh) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!(mat instanceof THREE.MeshStandardMaterial)) continue;

          if (
            obj.name === AIRCRAFT_NODES.Prop_BlurDisk ||
            mat.name === AIRCRAFT_MATERIALS.Mat_PropBlur
          ) {
            propBlurMaterial = mat;
            mat.transparent = true;
            mat.depthWrite = false;
          } else if (
            mat.name === AIRCRAFT_MATERIALS.Mat_PropBlade ||
            mat.name === AIRCRAFT_MATERIALS.Mat_PropTip
          ) {
            mat.transparent = true;
            mat.depthWrite = false;
            if (!propBladeMaterials.includes(mat)) {
              propBladeMaterials.push(mat);
            }
          }

          if (
            obj.name === AIRCRAFT_NODES.NavLight_Tail ||
            mat.name === AIRCRAFT_MATERIALS.Mat_NavWhite
          ) {
            strobeMaterials.push({
              material: mat,
              baseEmissiveIntensity: Math.max(0.8, mat.emissiveIntensity || 1.2),
            });
          } else if (
            obj.name === AIRCRAFT_NODES.NavLight_Port ||
            obj.name === AIRCRAFT_NODES.NavLight_Stbd ||
            mat.name === AIRCRAFT_MATERIALS.Mat_NavRed ||
            mat.name === AIRCRAFT_MATERIALS.Mat_NavGreen
          ) {
            navMaterials.push({
              material: mat,
              baseEmissiveIntensity: Math.max(1.0, mat.emissiveIntensity || 1.5),
            });
          } else if (
            obj.name === AIRCRAFT_NODES.LandingLight_L ||
            obj.name === AIRCRAFT_NODES.LandingLight_R ||
            mat.name === AIRCRAFT_MATERIALS.Mat_LandingBeam
          ) {
            landingMaterials.push({
              material: mat,
              baseEmissiveIntensity: Math.max(1.0, mat.emissiveIntensity || 1.8),
            });
          }
        }
      }
    });
  }

  function syncTransform(position: THREE.Vector3, quaternion: THREE.Quaternion): void {
    if (aircraftRoot) {
      aircraftRoot.position.copy(position);
      aircraftRoot.quaternion.copy(quaternion);
    }
  }

  function updateArticulated(input: AircraftRigUpdateInput): void {
    const {
      dt,
      elapsed,
      weather,
      cameraMode,
      rpm,
      throttle,
      flapsActual,
      aileronDeflection,
      elevatorDeflection,
      rudderDeflection,
    } = input;

    const propOmega = (rpm / 60) * Math.PI * 2;
    propAngleRad = (propAngleRad + propOmega * dt) % (Math.PI * 2);
    propBlurAngleRad = (propBlurAngleRad + propOmega * 0.21 * dt) % (Math.PI * 2);

    const propHub = articulatedNodes.get(AIRCRAFT_NODES.Prop_Hub);
    if (propHub) {
      propHub.object.rotation.set(
        propHub.restRotation.x,
        propHub.restRotation.y,
        propHub.restRotation.z + propAngleRad,
      );
    }

    const propBlur = articulatedNodes.get(AIRCRAFT_NODES.Prop_BlurDisk);
    const rpmNorm = clamp((rpm - 800) / 1750, 0, 1);

    const bladeFade = clamp((rpm - 900) / 650, 0, 1);
    const minBladeOpacity = cameraMode === 'cockpit' ? 0.07 : 0.14;
    const bladeOpacity = 1.0 - bladeFade * (1.0 - minBladeOpacity);
    for (let i = 0; i < propBladeMaterials.length; i += 1) {
      const mat = propBladeMaterials[i];
      if (mat) {
        mat.opacity = bladeOpacity;
      }
    }

    if (propBlur) {
      propBlur.object.rotation.set(
        propBlur.restRotation.x,
        propBlur.restRotation.y,
        propBlur.restRotation.z - propBlurAngleRad,
      );
      if (propBlurMaterial) {
        const maxOpacity = cameraMode === 'cockpit' ? 0.42 : 0.86;
        propBlurMaterial.opacity = 0.22 + rpmNorm * (maxOpacity - 0.22);
      }
    }

    const aileronL = articulatedNodes.get(AIRCRAFT_NODES.Aileron_L);
    if (aileronL) {
      aileronL.object.rotation.x = aileronL.restRotation.x - aileronDeflection * 0.34;
    }
    const aileronR = articulatedNodes.get(AIRCRAFT_NODES.Aileron_R);
    if (aileronR) {
      aileronR.object.rotation.x = aileronR.restRotation.x + aileronDeflection * 0.34;
    }

    const elevator = articulatedNodes.get(AIRCRAFT_NODES.Elevator);
    if (elevator) {
      elevator.object.rotation.x = elevator.restRotation.x + elevatorDeflection * 0.18;
    }

    const rudder = articulatedNodes.get(AIRCRAFT_NODES.Rudder);
    if (rudder) {
      rudder.object.rotation.y = rudder.restRotation.y - rudderDeflection * 0.32;
    }

    const flapAngle = flapsActual * 0.56;
    const flapL = articulatedNodes.get(AIRCRAFT_NODES.Flap_L);
    if (flapL) {
      flapL.object.rotation.x = flapL.restRotation.x - flapAngle;
    }
    const flapR = articulatedNodes.get(AIRCRAFT_NODES.Flap_R);
    if (flapR) {
      flapR.object.rotation.x = flapR.restRotation.x - flapAngle;
    }

    const yokeRoll = -aileronDeflection * 0.42;
    const yokePitch = elevatorDeflection * 0.1;
    const yokeL = articulatedNodes.get(AIRCRAFT_NODES.Yoke_L);
    if (yokeL) {
      yokeL.object.rotation.set(
        yokeL.restRotation.x + yokePitch,
        yokeL.restRotation.y,
        yokeL.restRotation.z + yokeRoll,
      );
    }
    const yokeR = articulatedNodes.get(AIRCRAFT_NODES.Yoke_R);
    if (yokeR) {
      yokeR.object.rotation.set(
        yokeR.restRotation.x + yokePitch,
        yokeR.restRotation.y,
        yokeR.restRotation.z + yokeRoll,
      );
    }

    const throttleLever = articulatedNodes.get(AIRCRAFT_NODES.Throttle_Lever);
    if (throttleLever) {
      throttleLever.object.rotation.x = throttleLever.restRotation.x - (throttle - 0.5) * 0.72;
    }

    const cycle = elapsed % 1.35;
    const strobeOn = (cycle >= 0.0 && cycle < 0.055) || (cycle >= 0.12 && cycle < 0.175);
    const isImcCore = weather === 'imc-storm';
    const strobeBoost = strobeOn ? (isImcCore ? 6.2 : 4.8) : isImcCore ? 0.55 : 0.45;
    for (let i = 0; i < strobeMaterials.length; i += 1) {
      const ref = strobeMaterials[i];
      if (ref) {
        ref.material.emissiveIntensity = ref.baseEmissiveIntensity * strobeBoost;
      }
    }

    const navBoost = strobeOn ? (isImcCore ? 3.2 : 2.6) : isImcCore ? 1.35 : 1.15;
    for (let i = 0; i < navMaterials.length; i += 1) {
      const ref = navMaterials[i];
      if (ref) {
        ref.material.emissiveIntensity = ref.baseEmissiveIntensity * navBoost;
      }
    }

    const stormBoost = isImcCore
      ? 2.8
      : weather === 'thunderstorm' || weather === 'overcast-rain' || flapsActual > 0.1
        ? 2.2
        : 0.85;
    for (let i = 0; i < landingMaterials.length; i += 1) {
      const ref = landingMaterials[i];
      if (ref) {
        ref.material.emissiveIntensity = ref.baseEmissiveIntensity * stormBoost;
      }
    }
  }

  function dispose(): void {
    articulatedNodes.clear();
    propBladeMaterials.length = 0;
    strobeMaterials.length = 0;
    navMaterials.length = 0;
    landingMaterials.length = 0;
    propBlurMaterial = null;
    aircraftRoot = null;
  }

  return {
    pilotEyeLocal,
    attach,
    syncTransform,
    updateArticulated,
    dispose,
  };
}
