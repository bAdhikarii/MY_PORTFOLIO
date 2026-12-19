import type { PBRTextureSet } from '@engine/three/asset-loader';
import { proceduralBumpNormal } from '@engine/three/procedural-bump';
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
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import {
  createBambooLeafClusterTexture,
  createFernFrondTexture,
  createKyotoSkyTexture,
  createMapleLeafTexture,
  createMossyStonePBR,
  createShrinePlaqueTexture,
  createVermilionLacquerPBR,
} from '../../textures';
import type { TrackDisposable } from '../../types';

export interface KyotoMaterials {
  skyTex: THREE.CanvasTexture;
  leafCrimsonTex: THREE.CanvasTexture;
  leafGoldTex: THREE.CanvasTexture;
  toriiVermilionMat: THREE.MeshStandardNodeMaterial;
  toriiDarkMat: THREE.MeshStandardNodeMaterial;
  stoneMat: THREE.MeshStandardNodeMaterial;
  lanternStoneMat: THREE.MeshStandardNodeMaterial;
  mossGroundMat: THREE.MeshStandardNodeMaterial;
  cedarBarkMat: THREE.MeshStandardNodeMaterial;
  bambooCulmMat: THREE.MeshStandardMaterial;
  bambooNodeMat: THREE.MeshStandardMaterial;
  fernMat: THREE.MeshStandardMaterial;
  barkMat: THREE.MeshStandardMaterial;
  cedarTimberMat: THREE.MeshStandardMaterial;
  bambooRailMat: THREE.MeshStandardMaterial;
  strawRopeMat: THREE.MeshStandardMaterial;
  paperWhiteMat: THREE.MeshStandardMaterial;
  bibCrimsonMat: THREE.MeshStandardMaterial;
  mapleFoliageCrimsonMat: THREE.MeshStandardNodeMaterial;
  mapleFoliageOrangeMat: THREE.MeshStandardNodeMaterial;
  mapleFoliageGoldMat: THREE.MeshStandardNodeMaterial;
  cedarBoughSprayMat: THREE.MeshStandardNodeMaterial;
  hillsideBarkMat: THREE.MeshStandardMaterial;
  bambooLeafMat: THREE.MeshStandardMaterial;
  plaqueMat: THREE.MeshStandardMaterial;
  fireboxMat: THREE.MeshStandardMaterial;
}

export function hashRand(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function isClearOfTrail(x: number, z: number, minPad = 3.45): boolean {
  const ax = Math.abs(x);
  if (z > -18.5 && z < 4.5 && ax < minPad) return false;
  if (z <= -18.5 && z >= -25.2 && ax < Math.max(4.75, minPad)) return false;
  return true;
}

export function trailY(z: number): number {
  if (z > -2.6) return -0.06;
  const dist = Math.min(18.0, -z - 2.6);
  return -0.06 + dist * 0.052;
}

export function kyotoGroundY(x: number, z: number): number {
  const baseTrail = trailY(z);
  const behindT = Math.max(0, Math.min(1, (-z - 0.2) / 3.2));
  const behindMask = behindT * behindT * (3 - 2 * behindT);

  const ax = Math.abs(x);
  const corridorHalf = z < -18.2 && z > -24.8 ? 4.35 : 2.65;
  const sideDist = Math.max(0, ax - corridorHalf);
  const sideRamp = Math.min(1, sideDist / 8.5);
  const sideSmooth = sideRamp * sideRamp * (3 - 2 * sideRamp);
  const sideSlope = sideSmooth * (1.1 + sideDist * 0.22) * behindMask;

  const rearDist = Math.max(0, -z - 25.0);
  const rearSlope = rearDist * 0.26 + Math.min(1, rearDist / 12.0) * 1.25;

  const undul =
    (Math.sin(x * 0.21 + z * 0.16) * 0.62 + Math.cos(x * 0.34 - z * 0.27) * 0.36) *
    Math.min(1, (sideDist + rearDist) / 4.8) *
    behindMask;
  return baseTrail + sideSlope + rearSlope + undul;
}

export function createKyotoMaterials(
  botanicalTexs: { mapleSpray: PBRTextureSet; cedarBough: PBRTextureSet },
  track: TrackDisposable,
): KyotoMaterials {
  const vermilionPBR = track(createVermilionLacquerPBR());
  const mossyStonePBR = track(createMossyStonePBR());
  const plaqueTex = track(createShrinePlaqueTexture());
  const skyTex = track(createKyotoSkyTexture());
  const leafCrimsonTex = track(createMapleLeafTexture('crimson'));
  const leafGoldTex = track(createMapleLeafTexture('gold'));
  const bambooLeafTex = track(createBambooLeafClusterTexture());
  const fernFrondTex = track(createFernFrondTexture());

  // Weathered Flaking-Vermilion Aged Kyoto Cedar Lacquer TSL Shader (peeling paint, cedar grain, base moss & baked AO!)
  const toriiVermilionMat = track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: vermilionPBR.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      metalness: 0.03,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const vAo = clamp(attribute('color', 'vec3').r, float(0.32), float(1.04));
    const lacquerTex = texture(vermilionPBR.map, uv().mul(1.4)).rgb;
    const grain = mx_fractal_noise_float(
      vec3(wp.x.mul(16.0), wp.y.mul(3.2), wp.z.mul(16.0)),
      3,
      2.15,
      0.54,
    )
      .mul(0.5)
      .add(0.5);
    const flakeNoise = mx_fractal_noise_float(wp.mul(4.8).add(vec3(1.3, 2.7, 0.9)), 3, 2.1, 0.52)
      .mul(0.5)
      .add(0.5);
    const sunFade = smoothstep(float(0.3), float(0.92), nw.y).mul(0.18);
    // Subtle peeled/chipped spots revealing warm aged dark Japanese cedar underneath the vermilion lacquer!
    const flakeMask = smoothstep(float(0.74), float(0.87), flakeNoise).mul(0.58);
    const agedCedar = vec3(0.24, 0.14, 0.09).mul(mix(float(0.78), float(1.18), grain));
    const richVerm = lacquerTex
      .mul(vec3(1.06, 0.88, 0.78))
      .mul(mix(float(0.84), float(1.14), grain))
      .add(vec3(0.14, 0.06, 0.02).mul(sunFade));
    // Damp mountain forest moss & rain splash near lower columns
    const lowDamp = smoothstep(float(0.22), float(1.15), wp.y)
      .oneMinus()
      .mul(smoothstep(float(0.42), float(0.76), flakeNoise));
    let col = mix(richVerm, agedCedar, flakeMask);
    col = mix(col, vec3(0.14, 0.24, 0.09), lowDamp.mul(0.48));
    toriiVermilionMat.colorNode = col.mul(vAo);
    toriiVermilionMat.roughnessNode = clamp(
      mix(float(0.68), float(0.92), flakeMask.add(lowDamp.mul(0.4))),
      float(0.54),
      float(0.95),
    );
    toriiVermilionMat.normalNode = proceduralBumpNormal(
      grain.mul(0.55).sub(flakeMask.mul(0.45)),
      0.012,
    );
  }

  // Mossy Weathered Granite Pedestal & Aged Black Lacquered Kasagi / Nemaki TSL Shader
  const toriiDarkMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.08,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const vAo = clamp(attribute('color', 'vec3').r, float(0.3), float(1.04));
    const nRock = mx_fractal_noise_float(wp.mul(6.2), 3, 2.1, 0.52).mul(0.5).add(0.5);
    const moss = smoothstep(float(0.32), float(0.84), nw.y).mul(
      smoothstep(float(0.48), float(0.78), nRock),
    );
    const baseCol = mix(vec3(0.08, 0.08, 0.085), vec3(0.18, 0.175, 0.17), nRock);
    toriiDarkMat.colorNode = mix(baseCol, vec3(0.15, 0.27, 0.1), moss.mul(0.62)).mul(vAo);
    toriiDarkMat.roughnessNode = mix(float(0.62), float(0.94), moss);
    toriiDarkMat.normalNode = proceduralBumpNormal(nRock, 0.014);
  }

  // World-Space Non-Repeating Mossy Granite Material for Steps & Curbs
  const stoneMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.02,
    }),
  );
  {
    const wp = positionWorld;
    const baseTex = texture(mossyStonePBR.map, vec2(wp.x.mul(0.38), wp.z.mul(0.38))).rgb;
    const mossN = mx_fractal_noise_float(wp.mul(0.85).add(vec3(2.1, 0.5, 1.7)), 3, 2.05, 0.5)
      .mul(0.5)
      .add(0.5);
    const grit = mx_fractal_noise_float(wp.mul(7.4), 2, 2.1, 0.5).mul(0.5).add(0.5);
    // Heavier moss along outer step edges (`abs(x) > 1.35`), worn clean stone in center footpath
    const edgeMoss = smoothstep(float(1.15), float(2.15), abs(wp.x)).mul(
      smoothstep(float(0.38), float(0.68), mossN),
    );
    const stoneCol = baseTex.mul(mix(float(0.82), float(1.14), grit));
    const mossCol = vec3(0.2, 0.34, 0.13).mul(mix(float(0.8), float(1.18), grit));
    stoneMat.colorNode = mix(stoneCol, mossCol, edgeMoss.mul(0.85));
    stoneMat.roughnessNode = mix(float(0.82), float(0.95), edgeMoss);
    stoneMat.normalNode = proceduralBumpNormal(grit, 0.015);
  }

  // Weathered Mossy Carved Kyoto Kasuga Granite TSL Material (with baked Vertex AO & lichen!)
  const lanternStoneMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.02,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const vAo = clamp(attribute('color', 'vec3').r, float(0.32), float(1.04));
    const stoneT = texture(mossyStonePBR.map, vec2(wp.x.add(wp.z).mul(0.85), wp.y.mul(0.85))).rgb;
    const nMoss = mx_fractal_noise_float(wp.mul(3.4), 3, 2.1, 0.52).mul(0.5).add(0.5);
    const topMoss = smoothstep(float(0.38), float(0.86), nw.y).mul(
      smoothstep(float(0.44), float(0.76), nMoss),
    );
    const granCol = stoneT.mul(vec3(0.95, 0.92, 0.84)).mul(mix(float(0.82), float(1.16), nMoss));
    lanternStoneMat.colorNode = mix(granCol, vec3(0.17, 0.3, 0.11), topMoss.mul(0.76)).mul(vAo);
    lanternStoneMat.roughnessNode = mix(float(0.86), float(0.96), topMoss);
    lanternStoneMat.normalNode = proceduralBumpNormal(nMoss, 0.016);
  }

  // Rich World-Space TSL Kyoto Mossy Woodland Forest Floor with Fallen Crimson/Gold Maple Leaf Carpet!
  const mossGroundMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.0,
    }),
  );
  {
    const wp = positionWorld;
    const soilN = mx_fractal_noise_float(wp.mul(0.65).add(vec3(1.3, 0.4, 2.7)), 3, 2.05, 0.5)
      .mul(0.5)
      .add(0.5);
    const mossN = mx_fractal_noise_float(wp.mul(1.85).sub(vec3(3.1, 0.2, 1.9)), 3, 2.1, 0.52)
      .mul(0.5)
      .add(0.5);
    const leafPatch = mx_fractal_noise_float(wp.mul(3.4).add(vec3(7.2, 0.0, 4.1)), 3, 2.15, 0.55)
      .mul(0.5)
      .add(0.5);
    const leafSpeck = mx_fractal_noise_float(wp.mul(11.5), 2, 2.1, 0.5).mul(0.5).add(0.5);

    const earthCol = vec3(0.11, 0.085, 0.055).mul(mix(float(0.75), float(1.18), soilN));
    const mossCol = vec3(0.13, 0.24, 0.075).mul(mix(float(0.78), float(1.22), mossN));
    const crimsonLitter = vec3(0.46, 0.12, 0.04);
    const goldLitter = vec3(0.58, 0.34, 0.06);
    const litterCol = mix(crimsonLitter, goldLitter, smoothstep(float(0.35), float(0.72), soilN));

    const mossMask = smoothstep(float(0.32), float(0.68), mossN);
    const litterMask = smoothstep(float(0.54), float(0.78), leafPatch).mul(
      smoothstep(float(0.42), float(0.76), leafSpeck),
    );
    let col = mix(earthCol, mossCol, mossMask);
    col = mix(col, litterCol, litterMask.mul(0.85));
    // Deepen woodland shade further back into the cedar forest
    const depthShade = smoothstep(float(2.4), float(9.5), abs(wp.x)).mul(0.38);
    col = col.mul(float(1.0).sub(depthShade));

    mossGroundMat.colorNode = col;
    mossGroundMat.roughnessNode = mix(float(0.94), float(0.82), litterMask);
    mossGroundMat.normalNode = proceduralBumpNormal(leafSpeck.mul(0.6).add(mossN.mul(0.4)), 0.018);
  }

  // Grooved TSL Kyoto Cryptomeria Cedar Bark Material with Mossy Base Collar!
  const cedarBarkMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.0,
    }),
  );
  {
    const wp = positionWorld;
    const ridge = mx_fractal_noise_float(
      vec3(wp.x.mul(14.0), wp.y.mul(2.4), wp.z.mul(14.0)),
      3,
      2.1,
      0.55,
    )
      .mul(0.5)
      .add(0.5);
    const baseMoss = smoothstep(float(0.18), float(1.65), wp.y)
      .oneMinus()
      .mul(smoothstep(float(0.35), float(0.72), ridge));
    const barkBase = mix(vec3(0.11, 0.075, 0.055), vec3(0.24, 0.16, 0.11), ridge);
    cedarBarkMat.colorNode = mix(barkBase, vec3(0.16, 0.27, 0.09), baseMoss.mul(0.78));
    cedarBarkMat.roughnessNode = float(0.93);
    cedarBarkMat.normalNode = proceduralBumpNormal(ridge, 0.022);
  }
  const bambooCulmMat = track(
    new THREE.MeshStandardMaterial({
      color: '#4f7634',
      roughness: 0.44,
      metalness: 0.04,
    }),
  );
  const bambooNodeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#324a20',
      roughness: 0.62,
      metalness: 0.02,
    }),
  );
  const fernMat = track(
    new THREE.MeshStandardMaterial({
      map: fernFrondTex,
      alphaTest: 0.3,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const barkMat = track(
    new THREE.MeshStandardMaterial({
      color: '#3e2d22',
      roughness: 0.92,
      metalness: 0.0,
      vertexColors: true,
    }),
  );
  const cedarTimberMat = track(
    new THREE.MeshStandardMaterial({
      color: '#4a3222',
      roughness: 0.84,
      metalness: 0.02,
    }),
  );
  const bambooRailMat = track(
    new THREE.MeshStandardMaterial({ color: '#6b6c3e', roughness: 0.52, metalness: 0.04 }),
  );
  const strawRopeMat = track(
    new THREE.MeshStandardMaterial({ color: '#bfa062', roughness: 0.92, metalness: 0.0 }),
  );
  const paperWhiteMat = track(
    new THREE.MeshStandardMaterial({ color: '#f6f2e8', roughness: 0.78, side: THREE.DoubleSide }),
  );
  const bibCrimsonMat = track(
    new THREE.MeshStandardMaterial({ color: '#c4241a', roughness: 0.76, side: THREE.DoubleSide }),
  );

  // Translucent Backlit Layered Japanese Momiji Maple Foliage Spray TSL Materials!
  // Uses crisp 512px alpha-cutout 7-lobed momiji leaf sprays + warm golden sunlight translucency!
  const createMomijiSprayMat = (
    tintRgb: [number, number, number],
    backlitRgb: [number, number, number],
  ) => {
    const m = track(
      new THREE.MeshStandardNodeMaterial({
        normalMap: botanicalTexs.mapleSpray.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughness: 0.64,
        metalness: 0.0,
        alphaTest: 0.3,
        side: THREE.DoubleSide,
      }),
    );
    const wp = positionWorld;
    const vd = normalize(cameraPosition.sub(wp));
    const sunDirK = normalize(vec3(9.5, 13.5, -4.5));
    const spraySample = texture(botanicalTexs.mapleSpray.map, uv());
    const nVar = mx_fractal_noise_float(wp.mul(1.85), 3, 2.05, 0.5).mul(0.5).add(0.5);
    // Warm sunlit subsurface translucency when golden Kyoto sun backlights the thin maple leaves!
    const backlit = pow(clamp(dot(vd.negate(), sunDirK), float(0), float(1)), float(2.2))
      .mul(0.55)
      .add(0.18);
    const baseTint = vec3(tintRgb[0], tintRgb[1], tintRgb[2]).mul(
      mix(float(0.78), float(1.18), nVar),
    );
    const glowTint = vec3(backlitRgb[0], backlitRgb[1], backlitRgb[2]).mul(backlit);
    m.colorNode = spraySample.rgb.mul(baseTint).add(spraySample.rgb.mul(glowTint).mul(0.55));
    m.opacityNode = spraySample.a;
    return m;
  };

  const mapleFoliageCrimsonMat = createMomijiSprayMat([1.05, 0.24, 0.14], [1.15, 0.34, 0.1]);
  const mapleFoliageOrangeMat = createMomijiSprayMat([1.12, 0.48, 0.12], [1.22, 0.56, 0.14]);
  const mapleFoliageGoldMat = createMomijiSprayMat([1.14, 0.78, 0.18], [1.28, 0.88, 0.22]);

  // Feathery alpha-cutout Cryptomeria cedar foliage bough material
  const cedarBoughSprayMat = track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: botanicalTexs.cedarBough.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.78,
      metalness: 0.0,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
    }),
  );
  {
    const wp = positionWorld;
    const bSample = texture(botanicalTexs.cedarBough.map, uv());
    const nC = mx_fractal_noise_float(wp.mul(1.6), 2, 2.0, 0.5).mul(0.5).add(0.5);
    // Warm sunlit Kyoto mountain cedar green (removing any wintry white frost tint from shared atlas!)
    const greenCedar = bSample.rgb
      .mul(vec3(0.46, 0.72, 0.36))
      .mul(mix(float(0.68), float(1.18), nC));
    cedarBoughSprayMat.colorNode = greenCedar;
    cedarBoughSprayMat.opacityNode = bSample.a;
  }
  const hillsideBarkMat = track(
    new THREE.MeshStandardMaterial({
      color: '#3c2a1f',
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const bambooLeafMat = track(
    new THREE.MeshStandardMaterial({
      map: bambooLeafTex,
      alphaTest: 0.32,
      roughness: 0.68,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const plaqueMat = track(
    new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.35, metalness: 0.25 }),
  );
  const fireboxMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffe8b4',
      emissive: '#e89838',
      emissiveIntensity: 1.45,
      roughness: 0.35,
    }),
  );

  return {
    skyTex,
    leafCrimsonTex,
    leafGoldTex,
    toriiVermilionMat,
    toriiDarkMat,
    stoneMat,
    lanternStoneMat,
    mossGroundMat,
    cedarBarkMat,
    bambooCulmMat,
    bambooNodeMat,
    fernMat,
    barkMat,
    cedarTimberMat,
    bambooRailMat,
    strawRopeMat,
    paperWhiteMat,
    bibCrimsonMat,
    mapleFoliageCrimsonMat,
    mapleFoliageOrangeMat,
    mapleFoliageGoldMat,
    cedarBoughSprayMat,
    hillsideBarkMat,
    bambooLeafMat,
    plaqueMat,
    fireboxMat,
  };
}
