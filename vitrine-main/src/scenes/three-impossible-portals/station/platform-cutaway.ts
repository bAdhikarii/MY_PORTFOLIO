import {
  abs,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  mx_fractal_noise_float,
  normalize,
  positionWorld,
  pow,
  reflector,
  screenUV,
  smoothstep,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../types';
import type { StationAssets } from './assets';
import type { StationPlatformBaseMaterials } from './platform-materials';
import type { StationTrackAndSteelMaterials } from './track-and-steel-materials';

export function addStationPlatformCutaway(
  stationScene: THREE.Scene,
  assets: StationAssets,
  baseMats: StationPlatformBaseMaterials,
  steelMats: StationTrackAndSteelMaterials,
  track: TrackDisposable,
  disposables: (() => void)[],
): { puddleMesh: THREE.Mesh } {
  const {
    cutawayEmbankmentGeo,
    cutawayCobblesGeo,
    cutawayPipesGeo,
    tracksideFernsGeo,
    tracksideMossGeo,
    chippedCopingGeo,
  } = assets;
  const {
    uTime,
    uTokyoSpillPos,
    uKyotoSpillPos,
    evalCellularRainRipples,
    concreteMat,
    concreteEdgeMat,
    strataMat,
  } = baseMats;
  const {
    cutawayCobbleMat,
    cutawayPipeMat,
    tracksideFernMat,
    tracksideMossMat,
    footingBasaltMat,
    tactileMat,
  } = steelMats;

  // 4a. Sculpted Organic Fractured Cutaway Embankment, Embedded Granite Cobbles,
  //     Protruding Rusted Cast-Iron Drainage Pipes, Dangling Subsoil Root Tendrils & Chipped Concrete Coping!
  const embankment = new THREE.Mesh(cutawayEmbankmentGeo, strataMat);
  embankment.castShadow = true;
  embankment.receiveShadow = true;
  stationScene.add(embankment);

  const cutawayCobbles = new THREE.Mesh(cutawayCobblesGeo, cutawayCobbleMat);
  cutawayCobbles.castShadow = true;
  cutawayCobbles.receiveShadow = true;
  stationScene.add(cutawayCobbles);

  const cutawayPipes = new THREE.Mesh(cutawayPipesGeo, cutawayPipeMat);
  cutawayPipes.castShadow = true;
  cutawayPipes.receiveShadow = true;
  stationScene.add(cutawayPipes);

  const tracksideFerns = new THREE.Mesh(tracksideFernsGeo, tracksideFernMat);
  tracksideFerns.castShadow = true;
  tracksideFerns.receiveShadow = true;
  stationScene.add(tracksideFerns);

  const tracksideMoss = new THREE.Mesh(tracksideMossGeo, tracksideMossMat);
  tracksideMoss.castShadow = true;
  tracksideMoss.receiveShadow = true;
  stationScene.add(tracksideMoss);

  const platformSlab = new THREE.Mesh(track(new THREE.BoxGeometry(9.75, 0.45, 9.44)), [
    concreteEdgeMat,
    concreteEdgeMat,
    concreteMat,
    footingBasaltMat,
    concreteEdgeMat,
    concreteEdgeMat,
  ]);
  platformSlab.position.set(1.425, -0.225, 0);
  platformSlab.receiveShadow = true;
  stationScene.add(platformSlab);

  // Sculpted beveled individual concrete coping slabs along trackside edge (from Blender scene.glb!)
  const copingLip = new THREE.Mesh(chippedCopingGeo, concreteEdgeMat);
  copingLip.castShadow = true;
  copingLip.receiveShadow = true;
  stationScene.add(copingLip);

  const weepGeo = track(new THREE.BoxGeometry(0.06, 0.12, 0.18));
  for (let wz = -3.8; wz <= 3.8; wz += 1.52) {
    const weep = new THREE.Mesh(weepGeo, footingBasaltMat);
    weep.position.set(-3.46, -0.36, wz);
    stationScene.add(weep);
  }

  // Yellow tactile braille warning strip along platform edge (`X = -2.92`)
  const tactileStrip = new THREE.Mesh(track(new THREE.PlaneGeometry(0.36, 9.36)), tactileMat);
  tactileStrip.rotation.x = -Math.PI / 2;
  tactileStrip.position.set(-2.92, 0.003, 0);
  tactileStrip.receiveShadow = true;
  stationScene.add(tactileStrip);

  // =========================================================================
  // 4b. True 1:1 Real-Time `TSL reflector()` Wet Mirror Puddles & Full Exposed Rain Sheen
  //     with Dense 3-Layer Cellular Raindrop Ripples!
  // =========================================================================
  const puddleReflection = reflector({ resolutionScale: 0.48, bounces: false });
  disposables.push(() => puddleReflection.dispose());

  // Spans the full concrete platform surface (`X: [-3.41, 6.26]`, `Z: [-4.68, 4.68]`) with zero clipped rectangle edges!
  const puddleGeo = track(new THREE.PlaneGeometry(9.68, 9.36, 1, 1));
  const puddleMat = track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
    }),
  );
  {
    const wp = positionWorld;
    const p2 = vec2(wp.x, wp.z);
    const viewDir = normalize(cameraPosition.sub(wp));

    // Broad organic rainwater puddle pools across the ENTIRE exposed platform + wet mirror film everywhere rain falls!
    const basinNoise = mx_fractal_noise_float(
      vec3(p2.x.mul(0.34).add(1.4), p2.y.mul(0.34).sub(0.8), float(0.2)),
      3,
      2.05,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const heroPool1 = exp(length(p2.sub(vec2(0.05, 1.85))).mul(-0.3));
    const heroPool2 = exp(length(p2.sub(vec2(3.55, 0.35))).mul(-0.32));
    const heroPool3 = exp(length(p2.sub(vec2(-1.45, -0.15))).mul(-0.36));
    const heroPool4 = exp(length(p2.sub(vec2(2.65, 3.05))).mul(-0.34));
    const rawPool = max(
      basinNoise.mul(0.95),
      max(heroPool1, max(heroPool2, max(heroPool3, heroPool4))),
    );

    // Crisp natural dry/wet drip-line boundary right under the canopy eave (`X ∈ [-2.68, 5.58]`, `Z < -1.60`)
    const dripWarp = mx_fractal_noise_float(
      vec3(wp.x.mul(1.8), wp.z.mul(1.8), float(3.1)),
      2,
      2.0,
      0.5,
    ).mul(0.16);
    const dryCanopyX = smoothstep(float(-2.74), float(-2.36), wp.x.add(dripWarp)).mul(
      smoothstep(float(5.32), float(5.68), wp.x.sub(dripWarp)).oneMinus(),
    );
    const dryCanopyZ = smoothstep(float(-1.82), float(-1.46), wp.z.add(dripWarp)).oneMinus();
    const canopyExposedMask = float(1.0).sub(dryCanopyX.mul(dryCanopyZ));

    // Gentle edge feather only in the outermost 12cm of the cutaway slab (no clipped interior box!)
    const edgeMaskX = smoothstep(float(-3.4), float(-3.12), wp.x).mul(
      smoothstep(float(6.02), float(6.26), wp.x).oneMinus(),
    );
    const edgeMaskZ = smoothstep(float(4.46), float(4.68), abs(wp.z)).oneMinus();
    // Softly attenuate mirror opacity directly over the raised yellow tactile braille blocks so they stay readable
    const tactileAtten = float(1.0).sub(
      smoothstep(float(0.14), float(0.24), abs(wp.x.sub(-2.92)))
        .oneMinus()
        .mul(0.55),
    );

    const deepPuddle = smoothstep(float(0.46), float(0.74), rawPool);
    // Natural organic puddles with crisp damp concrete between them (ZERO neon mirror-rink flood!)
    const wetnessCoverage = mix(float(0.1), float(0.92), deepPuddle)
      .mul(canopyExposedMask)
      .mul(edgeMaskX)
      .mul(edgeMaskZ)
      .mul(tactileAtten);

    // Subtle physical normal-warped raindrop ripples across wet puddles (NO cartoon white bullseye rings!)
    const rip = evalCellularRainRipples(p2);
    const microCap = mx_fractal_noise_float(
      vec3(p2.x.mul(5.8), p2.y.mul(5.8), uTime.mul(0.75)),
      2,
      2.0,
      0.5,
    ).mul(0.0022);

    const uvOffset = vec2(rip.x.mul(0.022).add(microCap), rip.y.mul(0.022).sub(microCap));
    puddleReflection.uvNode = clamp(
      screenUV.flipX().add(uvOffset),
      vec2(0.002, 0.002),
      vec2(0.998, 0.998),
    );

    const ndotv = clamp(dot(vec3(0, 1, 0), viewDir), float(0.08), float(1.0));
    const fresnel = mix(float(0.32), float(0.92), pow(float(1.0).sub(ndotv), float(2.4)));

    const wetBase = vec3(0.018, 0.024, 0.036);
    // Soft Reinhard-style highlight compression on mirror reflections so overhead station clock/lamps
    // reflect naturally with warm tonal roll-off instead of stark clipped white blobs beside the Wet Floor sign!
    const reflRaw = max(puddleReflection.rgb, vec3(0, 0, 0)).mul(0.84);
    const reflRgb = reflRaw.div(vec3(1.0, 1.0, 1.0).add(reflRaw.mul(0.72)));
    const toTokyo = exp(length(p2.sub(vec2(uTokyoSpillPos.x, uTokyoSpillPos.z))).mul(-0.34));
    const toKyoto = exp(length(p2.sub(vec2(uKyotoSpillPos.x, uKyotoSpillPos.z))).mul(-0.34));
    const ringTint = vec3(0.55, 0.78, 1.0)
      .add(vec3(0.25, 0.72, 0.95).mul(toTokyo).mul(0.55))
      .add(vec3(1.0, 0.65, 0.25).mul(toKyoto).mul(0.65));
    // Whisper-subtle physical specular ring crest (0.065)
    const ringCrest = max(rip.z, float(0)).mul(0.065);
    const ringTrough = max(rip.z.negate(), float(0)).mul(0.12);

    puddleMat.colorNode = mix(wetBase, reflRgb, fresnel)
      .mul(float(1.0).sub(ringTrough))
      .add(ringTint.mul(ringCrest));
    puddleMat.opacityNode = clamp(
      wetnessCoverage
        .mul(mix(float(0.4), float(0.84), fresnel))
        .add(ringCrest.mul(canopyExposedMask).mul(edgeMaskX).mul(edgeMaskZ).mul(0.16)),
      float(0),
      float(0.88),
    );
  }

  const puddleMesh = new THREE.Mesh(puddleGeo, puddleMat);
  puddleMesh.rotation.x = -Math.PI / 2;
  puddleMesh.position.set(1.425, 0.0045, 0.0);
  puddleMesh.renderOrder = 1;
  puddleMesh.add(puddleReflection.target);
  stationScene.add(puddleMesh);

  return { puddleMesh };
}
