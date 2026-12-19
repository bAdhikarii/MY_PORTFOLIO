import type { DisposableBag } from '@engine/core/disposable';
import type { SoundscapeController } from '@engine/core/soundscape';
import {
  abs,
  attribute,
  cameraFar,
  cameraNear,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  length,
  linearDepth,
  max,
  min,
  mix,
  mx_fractal_noise_float,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  reflector,
  screenUV,
  sin,
  smoothstep,
  step,
  vec2,
  vec3,
  viewportDepthTexture,
  viewportSharedTexture,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { WATER_FLOOR_Y } from '../config/constants';
import { createBoundedCoveWaterGeometry } from '../geometry/cutaway-and-water';
import { SLAB_CENTER_Z, SLAB_HALF_X, SLAB_HALF_Z, WATER_Y } from '../geometry/slab-math';
import type { ActiveMoodPalette, SharedRiverUniforms } from '../types';
import { createCutawayAquariumWalls, evalCoveSwellHeight } from './aquarium-walls';

export interface RiverWaterState {
  waterTargetEnabled: boolean;
  waterFill: number;
  currentWaterY: number;
}

export interface RiverWaterSystem {
  waterLayerGroup: THREE.Group;
  waterPlane: THREE.Plane;
  setAquariumColors: (shallow: THREE.Color, deep: THREE.Color) => void;
  setTargetEnabled: (enabled: boolean, onDrainStart?: () => void) => void;
  getState: () => RiverWaterState;
  update: (
    simDt: number,
    elapsed: number,
    shoreIceMat: THREE.MeshPhysicalMaterial,
    soundscape: SoundscapeController,
  ) => RiverWaterState;
}

export function createRiverWaterSystem(
  scene: THREE.Scene,
  activePalette: ActiveMoodPalette,
  uniforms: SharedRiverUniforms,
  disposables: DisposableBag,
): RiverWaterSystem {
  const {
    uTime,
    uSnowTint,
    uLanternColor,
    uLanternPos,
    uPierLanternPos,
    uLanternStrength,
    uWaterDeep,
    uWaterTint,
    uReflectionGain,
    uFloatPos,
    uBoatCenter,
    uWaterLevel,
    uWaterFill,
    uWetHighWater,
    uWaterSurge,
    uBobberActive,
    uBoatInWater,
    rippleUniforms,
    bubbleRippleUniforms,
  } = uniforms;
  const [ripple0, ripple1, ripple2, ripple3] = rippleUniforms;
  const [bubbleRipple0, bubbleRipple1, bubbleRipple2] = bubbleRippleUniforms;

  const waterLayerGroup = new THREE.Group();
  scene.add(waterLayerGroup);

  const { aquariumWalls, underwaterGodRays } = createCutawayAquariumWalls(
    waterLayerGroup,
    activePalette,
    uniforms,
    disposables,
  );

  const waterReflection = reflector({ resolutionScale: 0.5, bounces: false });
  disposables.add(() => waterReflection.dispose());

  const waterGeo = disposables.track(createBoundedCoveWaterGeometry(84, 80));
  const waterMat = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
    }),
  );
  {
    const localWorldXZ = vec2(positionLocal.x, positionLocal.y.negate());
    const vWaveY = evalCoveSwellHeight(localWorldXZ, uniforms);
    waterMat.positionNode = vec3(positionLocal.x, positionLocal.y, positionLocal.z.add(vWaveY));

    const wp = positionWorld;
    const p2 = vec2(wp.x, wp.z);
    const viewVec = cameraPosition.sub(wp);
    const camDist = length(viewVec);
    const viewDir = normalize(viewVec);
    const aBedY = attribute('aBedY', 'float');

    // Boat yaw = -0.52 rad -> local +X axis = (cos(-0.52), -sin(-0.52)) = (0.8678, 0.4969).
    const evalHullEllipDist = (pt: THREE.Node<'vec2'>) => {
      const d = pt.sub(uBoatCenter);
      const lx = d.x.mul(0.8678).add(d.y.mul(0.4969));
      const lz = d.x.mul(-0.4969).add(d.y.mul(0.8678));
      return length(vec2(lx.div(1.36), lz.div(0.47)));
    };

    const rippleHeightAt = (pt: THREE.Node<'vec2'>) => {
      const swell = evalCoveSwellHeight(pt, uniforms);

      const tW = uTime.mul(0.95);
      const chopGain = float(1.0).add(uWaterSurge.mul(1.15));
      const c1 = sin(pt.x.mul(3.45).add(pt.y.mul(2.18)).add(tW.mul(1.55)))
        .mul(cos(pt.y.mul(3.12).sub(pt.x.mul(1.74)).sub(tW.mul(1.22))))
        .mul(0.0095);
      const c2 = sin(pt.x.mul(-5.82).add(pt.y.mul(4.36)).add(tW.mul(2.18))).mul(0.0056);
      const c3 = cos(pt.x.mul(8.64).add(pt.y.mul(6.92)).sub(tW.mul(2.65)).add(c1.mul(28.0)))
        .mul(sin(pt.x.mul(6.42).sub(pt.y.mul(9.18)).add(tW.mul(2.35))))
        .mul(0.0042);
      const c4 = sin(pt.x.mul(15.4).add(pt.y.mul(11.6)).add(tW.mul(3.15)))
        .mul(cos(pt.x.mul(-12.8).add(pt.y.mul(17.2)).sub(tW.mul(2.75))))
        .mul(0.0024);
      const chopSum = c1.add(c2).add(c3).add(c4).mul(chopGain);

      const surgeWave = sin(pt.x.mul(4.8).add(pt.y.mul(4.1)).sub(uTime.mul(5.4)))
        .mul(cos(pt.x.mul(3.3).sub(pt.y.mul(5.4)).add(uTime.mul(4.1))))
        .mul(uWaterSurge)
        .mul(0.024);

      const fDist = length(pt.sub(uFloatPos));
      const fRing = sin(fDist.mul(22.0).sub(uTime.mul(3.2)))
        .mul(exp(fDist.mul(-2.8)))
        .mul(0.026)
        .mul(uBobberActive);

      const hEllip = evalHullEllipDist(pt);
      const hOut = max(hEllip.sub(0.96), float(0));
      const hullWake = sin(hOut.mul(19.0).sub(uTime.mul(2.35)))
        .mul(exp(hOut.mul(-2.7)))
        .mul(smoothstep(float(0.82), float(1.02), hEllip))
        .mul(0.021)
        .mul(uBoatInWater);

      const evalClick = (rU: (typeof rippleUniforms)[number]) => {
        const rPos = vec2(rU.x, rU.y);
        const age = max(uTime.sub(rU.z), float(0));
        const d = length(pt.sub(rPos));
        const waveFront = age.mul(1.75);
        const band = exp(pow(d.sub(waveFront), float(2)).mul(-2.4));
        const fade = exp(age.mul(-0.74)).mul(rU.w);
        return sin(d.sub(waveFront).mul(11.5)).mul(band).mul(fade).mul(0.085);
      };

      const evalBubbleRipple = (rU: (typeof bubbleRippleUniforms)[number]) => {
        const rPos = vec2(rU.x, rU.y);
        const age = max(uTime.sub(rU.z), float(0));
        const d = length(pt.sub(rPos));
        const waveFront = age.mul(0.84);
        const band = exp(pow(d.sub(waveFront), float(2)).mul(-16.0));
        const fade = exp(age.mul(-2.1)).mul(rU.w);
        return sin(d.sub(waveFront).mul(26.0)).mul(band).mul(fade).mul(0.024);
      };

      return swell
        .add(chopSum)
        .add(surgeWave)
        .add(fRing)
        .add(hullWake)
        .add(evalClick(ripple0))
        .add(evalClick(ripple1))
        .add(evalClick(ripple2))
        .add(evalClick(ripple3))
        .add(evalBubbleRipple(bubbleRipple0))
        .add(evalBubbleRipple(bubbleRipple1))
        .add(evalBubbleRipple(bubbleRipple2));
    };

    const eps = float(0.022);
    const hC = rippleHeightAt(p2);
    const hX = rippleHeightAt(p2.add(vec2(eps, float(0))));
    const hZ = rippleHeightAt(p2.add(vec2(float(0), eps)));
    const gradX = hX.sub(hC).div(eps);
    const gradZ = hZ.sub(hC).div(eps);

    const nWater = normalize(vec3(gradX.mul(-0.44), float(1.0), gradZ.mul(-0.44)));
    const ndotv = clamp(dot(nWater, viewDir), float(0.03), float(1.0));
    const fresnel = mix(float(0.02), float(0.95), pow(float(1.0).sub(ndotv), float(5.0)));

    const depthSpan = cameraFar.sub(cameraNear);
    const surfaceLinD = linearDepth();
    const rawSceneD = viewportDepthTexture(screenUV).r;
    const sceneLinD = linearDepth(rawSceneD);
    const hasOpaqueBehind = step(rawSceneD, float(0.999));
    const bufRayDist = max(sceneLinD.sub(surfaceLinD).mul(depthSpan), float(0.0));
    const bedVertDepth = max(uWaterLevel.sub(aBedY), float(0.0));
    const viewYAbs = max(abs(viewDir.y), float(0.24));
    const bufVertDepth = bufRayDist.mul(viewYAbs);
    const trueDepth = mix(bedVertDepth, min(bufVertDepth, bedVertDepth.add(0.45)), hasOpaqueBehind);

    const warpAtten = smoothstep(float(4.0), float(40.0), camDist).oneMinus();
    const refractFade = smoothstep(float(0.0), float(0.42), trueDepth);
    const refractStrength = float(0.026).add(uWaterSurge.mul(0.014)).mul(warpAtten);
    const candidateUV = clamp(
      screenUV.add(nWater.xz.mul(refractStrength).mul(refractFade)),
      vec2(0.002, 0.002),
      vec2(0.998, 0.998),
    );
    const refRawD = viewportDepthTexture(candidateUV).r;
    const refLinD = linearDepth(refRawD);
    const refIsValid = step(surfaceLinD.add(0.00004), refLinD).mul(step(refRawD, float(0.999)));
    const safeRefractUV = mix(screenUV, candidateUV, refIsValid);
    const refractedBed = viewportSharedTexture(safeRefractUV).rgb;

    const safeLinD = mix(sceneLinD, refLinD, refIsValid);
    const safeRayDist = max(safeLinD.sub(surfaceLinD).mul(depthSpan), float(0.0));
    const opticalDepth = mix(
      bedVertDepth,
      min(safeRayDist.mul(0.68), bedVertDepth.mul(1.3).add(0.24)),
      hasOpaqueBehind,
    );

    const uTurbidity = float(1.48);
    const sigma = vec3(0.48, 0.09, 0.045).mul(uTurbidity);
    const T = exp(sigma.negate().mul(opticalDepth));
    const bodyCol = refractedBed.mul(T).add(uWaterDeep.rgb.mul(vec3(1.0).sub(T)));

    const reflUvOffset = vec2(gradX, gradZ).mul(0.01).mul(warpAtten);
    waterReflection.uvNode = clamp(
      screenUV.flipX().add(reflUvOffset),
      vec2(0.002, 0.002),
      vec2(0.998, 0.998),
    );
    const reflCol = waterReflection.rgb.mul(uReflectionGain);
    const skySheen = uWaterTint.mul(mix(float(0.08), float(0.45), fresnel));

    const moonDirW = normalize(vec3(-7.5, 12.6, 7.2));
    const halfMoonW = normalize(moonDirW.add(viewDir));
    const moonNdotH = max(dot(nWater, halfMoonW), float(0));
    const moonSpecBroad = pow(moonNdotH, float(46.0)).mul(0.28);
    const moonSpecGlint = pow(moonNdotH, float(260.0)).mul(2.15);

    const foamNoise = mx_fractal_noise_float(
      vec3(wp.x.mul(6.2).add(uTime.mul(0.2)), wp.z.mul(6.2).sub(uTime.mul(0.16)), uTime.mul(0.18)),
      2,
      2.1,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const contactBand = float(1.0).sub(
      smoothstep(float(0.008), float(0.11).add(uWaterSurge.mul(0.14)), trueDepth),
    );
    const shoreLace = smoothstep(float(0.42), float(0.78), foamNoise.add(contactBand.mul(0.55)))
      .mul(contactBand)
      .mul(float(0.28).add(uWaterSurge.mul(0.45)));

    const hullEllip = evalHullEllipDist(p2);
    const boatAO = mix(float(1.0), smoothstep(float(0.68), float(1.36), hullEllip), uBoatInWater);
    const hullCollar = exp(pow(hullEllip.sub(1.0).div(0.08), float(2.0)).negate())
      .mul(smoothstep(float(0.36), float(0.76), foamNoise))
      .mul(float(0.32).add(uWaterSurge.mul(0.36)))
      .mul(uBoatInWater);
    const surgeFroth = smoothstep(float(0.58), float(0.88), foamNoise).mul(uWaterSurge).mul(0.24);

    let surfaceCol = mix(bodyCol, reflCol.add(skySheen.mul(0.32)), fresnel)
      .mul(mix(float(0.56), float(1.0), boatAO))
      .add(vec3(0.72, 0.94, 1.0).mul(moonSpecBroad.add(moonSpecGlint)))
      .add(uSnowTint.mul(shoreLace.add(hullCollar).add(surgeFroth)));

    const capillarySparkle = mx_fractal_noise_float(
      vec3(
        p2.x.mul(15.5).add(uTime.mul(0.76)),
        p2.y.mul(15.5).sub(uTime.mul(0.64)),
        uTime.mul(0.4),
      ),
      2,
      2.1,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const addLanternShimmer = (lPos: typeof uLanternPos, gain: number) => {
      const toL = lPos.sub(wp);
      const lDist = length(toL);
      const halfL = normalize(normalize(toL).add(viewDir));
      const ndoth = max(dot(nWater, halfL), float(0));
      const sparkleGlint = pow(ndoth, float(260.0)).mul(
        smoothstep(float(0.48), float(0.82), capillarySparkle),
      );
      const tight = pow(ndoth, float(84.0));
      const broad = pow(ndoth, float(22.0));
      const atten = exp(lDist.mul(-0.48));
      return uLanternColor.mul(
        clamp(
          sparkleGlint
            .mul(2.4)
            .add(tight.mul(1.15))
            .add(broad.mul(0.2))
            .mul(atten)
            .mul(uLanternStrength)
            .mul(gain),
          float(0),
          float(1.9),
        ),
      );
    };

    surfaceCol = surfaceCol
      .add(addLanternShimmer(uLanternPos, 1.0))
      .add(addLanternShimmer(uPierLanternPos, 0.72));

    const edgeProx = smoothstep(
      float(0.0),
      float(0.022),
      float(SLAB_HALF_X)
        .sub(abs(wp.x))
        .min(float(SLAB_HALF_Z).sub(abs(wp.z.sub(float(SLAB_CENTER_Z))))),
    ).oneMinus();
    waterMat.colorNode = mix(surfaceCol, vec3(0.58, 0.88, 0.9), edgeProx.mul(0.14));

    waterMat.opacityNode = smoothstep(float(0.0), float(0.045), trueDepth).mul(
      smoothstep(float(0.002), float(0.04), uWaterFill),
    );
  }

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = WATER_Y;
  waterMesh.renderOrder = 4;
  waterMesh.add(waterReflection.target);
  waterLayerGroup.add(waterMesh);

  const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y);
  let waterTargetEnabled = true;
  let waterFill = 1.0;
  let waterVel = 0.0;
  let currentWaterY = WATER_Y;
  let wetHighWaterY = WATER_Y + 0.24;
  let lastAudioModTime = -1;

  const setTargetEnabled = (enabled: boolean, onDrainStart?: () => void) => {
    if (waterTargetEnabled === enabled) return;
    waterTargetEnabled = enabled;
    if (!enabled) {
      onDrainStart?.();
    }
  };

  const getState = (): RiverWaterState => ({
    waterTargetEnabled,
    waterFill,
    currentWaterY,
  });

  const update = (
    simDt: number,
    elapsed: number,
    shoreIceMat: THREE.MeshPhysicalMaterial,
    soundscape: SoundscapeController,
  ): RiverWaterState => {
    const targetFill = waterTargetEnabled ? 1.0 : 0.0;
    if (simDt > 0) {
      const diff = targetFill - waterFill;
      const maxSpeed = waterTargetEnabled ? 0.44 : 0.46;
      const desiredVel =
        Math.abs(diff) > 0.001
          ? Math.sign(diff) * Math.min(maxSpeed, Math.abs(diff) * 2.8 + 0.14)
          : 0;
      const accelLerp = 1 - Math.exp(-simDt * 6.5);
      waterVel += (desiredVel - waterVel) * accelLerp;
      waterFill = THREE.MathUtils.clamp(waterFill + waterVel * simDt, 0, 1);
      if (Math.abs(targetFill - waterFill) < 0.0008 && Math.abs(waterVel) < 0.025) {
        waterFill = targetFill;
        waterVel = 0;
      }
    }

    const hydraulicLevelT = waterFill * waterFill * (3 - 2 * waterFill) * 0.25 + waterFill * 0.75;
    currentWaterY = THREE.MathUtils.lerp(WATER_FLOOR_Y, WATER_Y, hydraulicLevelT);
    uWaterLevel.value = currentWaterY;
    uWaterFill.value = waterFill;
    const surgeAmt = Math.min(1.0, Math.abs(waterVel) * 2.25);
    uWaterSurge.value +=
      (surgeAmt - uWaterSurge.value) * (1 - Math.exp(-Math.max(simDt, 0.016) * 7.0));

    const liveWetCeiling = currentWaterY + 0.22;
    if (liveWetCeiling >= wetHighWaterY) {
      wetHighWaterY = liveWetCeiling;
    } else if (simDt > 0) {
      wetHighWaterY += (liveWetCeiling - wetHighWaterY) * (1 - Math.exp(-simDt * 0.2));
    }
    uWetHighWater.value = wetHighWaterY;

    waterMesh.position.y = currentWaterY;
    waterPlane.constant = -currentWaterY;
    waterLayerGroup.visible = waterFill > 0.002;
    shoreIceMat.opacity = 0.16 * THREE.MathUtils.smoothstep(waterFill, 0.72, 0.96);
    shoreIceMat.visible = waterFill > 0.72;
    const godRayVis = THREE.MathUtils.smoothstep(waterFill, 0.25, 0.88);
    underwaterGodRays.mesh.visible = godRayVis > 0.01;
    underwaterGodRays.mesh.scale.y = Math.max(0.05, waterFill);
    underwaterGodRays.mesh.position.y = (1 - waterFill) * -1.02;
    underwaterGodRays.uniforms.intensity.value = 0.028 * godRayVis;

    if (elapsed - lastAudioModTime >= 0.06) {
      lastAudioModTime = elapsed;
      soundscape.setLayerGain('river-lap', 0.3 * waterFill, 0.14);
      soundscape.setLayerGain('water-surge', Math.min(0.46, Math.abs(waterVel) * 0.96), 0.12);
    }

    aquariumWalls.update(elapsed);
    underwaterGodRays.update(elapsed);

    return getState();
  };

  return {
    waterLayerGroup,
    waterPlane,
    setAquariumColors: (shallow, deep) => aquariumWalls.setColors(shallow, deep),
    setTargetEnabled,
    getState,
    update,
  };
}
