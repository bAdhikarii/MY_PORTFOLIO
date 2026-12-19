import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  abs,
  clamp,
  exp,
  float,
  mix,
  mx_fractal_noise_float,
  positionWorld,
  sin,
  smoothstep,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { createTokyoCrosswalkRoadPBR } from '../../textures';
import type { FloatUniformNode, TrackDisposable } from '../../types';

export interface TokyoRoadMaterials {
  roadMat: THREE.MeshStandardNodeMaterial;
  crossRoadMat: THREE.MeshStandardNodeMaterial;
  sidewalkMat: THREE.MeshStandardNodeMaterial;
}

export function createTokyoRoadMaterials(
  uRealmTime: FloatUniformNode,
  track: TrackDisposable,
): TokyoRoadMaterials {
  const roadPBR = track(createTokyoCrosswalkRoadPBR());

  // 1. World-Space TSL Rain-Slicked Reflective Neon Asphalt Street Material
  //    with Authentic Japanese Road Markings (edge curb gutters, center lane line,
  //    single logical T-junction zebra crosswalk `横断歩道` + white stop line `停止線`!)
  const roadMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.16,
    }),
  );
  {
    const wp = positionWorld;
    // Pure asphalt aggregate tiling (ZERO baked crosswalk repetition!)
    const roadUV = vec2(wp.x.mul(0.28), wp.z.mul(0.28));
    const texCol = texture(roadPBR.map, roadUV).rgb;
    const asphaltGrit = mx_fractal_noise_float(
      vec3(wp.x.mul(5.8), wp.z.mul(5.8), float(0.4)),
      3,
      2.1,
      0.55,
    )
      .mul(0.5)
      .add(0.5);
    const puddleNoise = mx_fractal_noise_float(
      vec3(wp.x.mul(0.42).add(1.7), wp.z.mul(0.32).sub(0.9), float(1.3)),
      3,
      2.05,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const wetMask = smoothstep(float(0.38), float(0.66), puddleNoise);
    const ripple = sin(wp.z.mul(4.5).add(uRealmTime.mul(2.4)).add(asphaltGrit.mul(4.0)))
      .mul(0.5)
      .add(0.5);

    // --- Authentic Japanese Approach Street Markings (World-Space TSL) ---
    // (a) Solid white curb-side gutter lines (`車道外側線`) at |x| = 3.44, stopping before corner radii
    const edgeLineX = smoothstep(float(0.055), float(0.085), abs(abs(wp.x).sub(3.44))).oneMinus();
    const edgeLineZ = smoothstep(float(-17.45), float(-17.28), wp.z);
    const edgeGutterMask = edgeLineX.mul(edgeLineZ);

    // (b) Center lane divider (`中央線`) along x = 0 stopping cleanly BEFORE the stop line (`z > -13.10`)
    const centerLineX = smoothstep(float(0.055), float(0.088), abs(wp.x)).oneMinus();
    const beforeStopZ = smoothstep(float(-13.18), float(-13.02), wp.z);
    // Solid amber-yellow no-passing line (`追い越し禁止黄線`) approaching intersection (`z ∈ [-13.1, -6.8]`)
    const solidYellowZ = beforeStopZ.mul(smoothstep(float(-6.95), float(-6.65), wp.z).oneMinus());
    const yellowCenterMask = centerLineX.mul(solidYellowZ);
    // Crisp white dashed center line further back (`z > -6.8`)
    const dashFracZ = wp.z.mul(0.24).fract();
    const dashPatternZ = smoothstep(float(0.18), float(0.23), dashFracZ).mul(
      smoothstep(float(0.77), float(0.82), dashFracZ).oneMinus(),
    );
    const whiteCenterMask = centerLineX
      .mul(smoothstep(float(-6.95), float(-6.65), wp.z))
      .mul(dashPatternZ);

    // (c) Single logical Japanese Zebra Crosswalk (`横断歩道`) at T-junction mouth (`z ∈ [-17.45, -14.35]`, 3.1m deep!)
    //     Spanning curb-to-curb (`x ∈ [-3.34, +3.34]`), 7 crisp rectangular bars!
    const inZebraZ = smoothstep(float(-17.5), float(-17.4), wp.z).mul(
      smoothstep(float(-14.4), float(-14.3), wp.z).oneMinus(),
    );
    const inZebraX = smoothstep(float(3.28), float(3.38), abs(wp.x)).oneMinus();
    // Periodic stripes every 0.94m centered at x = 0, ±0.94, ±1.88, ±2.82 (each bar 0.48m wide)
    const stripeCell = abs(wp.x.div(0.94).add(0.5).fract().sub(0.5));
    const zebraBar = smoothstep(float(0.24), float(0.27), stripeCell).oneMinus();
    const zebraMask = inZebraZ.mul(inZebraX).mul(zebraBar);

    // (d) Single logical White Stop Line (`停止線`) on left approach lane (`x ∈ [-3.40, -0.08]`, `z ∈ [-13.68, -13.24]`)
    //     Well ahead of the parked police car (`z = -7.8`) and cleanly before the 3.1m crosswalk!
    const stopZ = smoothstep(float(-13.72), float(-13.64), wp.z).mul(
      smoothstep(float(-13.28), float(-13.2), wp.z).oneMinus(),
    );
    const stopX = smoothstep(float(-3.44), float(-3.36), wp.x).mul(
      smoothstep(float(-0.12), float(-0.04), wp.x).oneMinus(),
    );
    const stopLineMask = stopZ.mul(stopX);

    // (e) Authentic Japanese Crosswalk-Ahead Diamond (`◇` `横断歩道あり`) in left approach lane (`x = -1.72, z = -11.55`)
    const diaX = abs(wp.x.add(1.72)).div(0.58);
    const diaZ = abs(wp.z.add(11.55)).div(1.18);
    const diaDist = abs(diaX.add(diaZ).sub(1.0));
    const diamondMask = smoothstep(float(0.11), float(0.18), diaDist).oneMinus();

    // Subtle thermoplastic road-paint tire wear & asphalt micro-grain modulation
    const paintWear = mix(float(0.8), float(1.0), asphaltGrit);
    const whitePaintMask = clamp(
      edgeGutterMask.add(whiteCenterMask).add(zebraMask).add(stopLineMask).add(diamondMask),
      float(0),
      float(1),
    ).mul(paintWear);
    const yellowPaintMask = yellowCenterMask.mul(paintWear);

    // Subtle animated neon puddle reflections rippling across the wet Tokyo avenue
    const leftCyanGlow = exp(abs(wp.x.add(2.2)).mul(-0.55))
      .mul(smoothstep(float(-18.0), float(-1.0), wp.z).oneMinus())
      .mul(0.38);
    const rightMagentaGlow = exp(abs(wp.x.sub(2.2)).mul(-0.55))
      .mul(smoothstep(float(-18.0), float(-2.0), wp.z).oneMinus())
      .mul(0.34);
    const warmLanternGlow = exp(abs(abs(wp.x).sub(3.3)).mul(-0.9))
      .mul(smoothstep(float(-14.0), float(-1.5), wp.z).oneMinus())
      .mul(0.32);

    const neonRefl = vec3(0.16, 0.78, 1.0)
      .mul(leftCyanGlow)
      .add(vec3(1.0, 0.24, 0.58).mul(rightMagentaGlow))
      .add(vec3(1.0, 0.48, 0.16).mul(warmLanternGlow))
      .mul(wetMask.mul(0.65).add(0.35))
      .mul(mix(float(0.76), float(1.18), ripple));

    const roadBase = texCol
      .mul(mix(float(0.66), float(0.44), wetMask))
      .mul(mix(float(0.84), float(1.14), asphaltGrit));

    const whitePaintCol = vec3(0.84, 0.87, 0.92).mul(mix(float(0.92), float(0.76), wetMask));
    const yellowPaintCol = vec3(0.92, 0.68, 0.16).mul(mix(float(0.94), float(0.78), wetMask));

    let roadCol = mix(roadBase, whitePaintCol, whitePaintMask.mul(0.94));
    roadCol = mix(roadCol, yellowPaintCol, yellowPaintMask.mul(0.95));

    roadMat.colorNode = roadCol.add(neonRefl.mul(0.38));
    roadMat.roughnessNode = mix(float(0.72), float(0.42), wetMask).add(asphaltGrit.mul(0.08));
    roadMat.normalNode = proceduralBumpNormal(
      asphaltGrit.mul(float(1.0).sub(wetMask.mul(0.75))).add(ripple.mul(wetMask).mul(0.1)),
      0.008,
    );
  }

  // Dedicated wet cross-avenue asphalt material for the wide perpendicular Tokyo T-junction (`丁字路口`)
  const crossRoadMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.16,
    }),
  );
  {
    const wp = positionWorld;
    const asphaltGrit = mx_fractal_noise_float(
      vec3(wp.x.mul(5.8), wp.z.mul(5.8), float(1.7)),
      3,
      2.1,
      0.55,
    )
      .mul(0.5)
      .add(0.5);
    const puddleNoise = mx_fractal_noise_float(
      vec3(wp.x.mul(0.36).add(0.9), wp.z.mul(0.42).sub(1.1), float(2.4)),
      3,
      2.05,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const wetMask = smoothstep(float(0.35), float(0.65), puddleNoise);
    const ripple = sin(wp.x.mul(4.2).add(uRealmTime.mul(2.3)).add(asphaltGrit.mul(4.0)))
      .mul(0.5)
      .add(0.5);

    // Crisp horizontal white dashed lane divider along center of perpendicular cross-avenue (`z = -21.7`)
    // Pausing cleanly through the T-junction box (`|x| > 8.6`) and flanking crosswalks (`|x| ∈ [4.6, 7.6]`)
    const centerLineZ = smoothstep(float(0.055), float(0.095), abs(wp.z.add(21.7))).oneMinus();
    const outsideJunctionX = smoothstep(float(8.5), float(8.8), abs(wp.x));
    const dashX = smoothstep(float(0.38), float(0.44), wp.x.mul(0.24).fract()).mul(
      smoothstep(float(0.88), float(0.94), wp.x.mul(0.24).fract()).oneMinus(),
    );
    const centerDashPaint = centerLineZ.mul(dashX).mul(outsideJunctionX);

    // Side cross-avenue zebra crosswalks flanking left & right mouths of the T-junction (`|x| ∈ [4.6, 7.6]`, `z ∈ [-25.25, -18.15]`)
    const inSideZebraX = smoothstep(float(4.55), float(4.65), abs(wp.x)).mul(
      smoothstep(float(7.55), float(7.65), abs(wp.x)).oneMinus(),
    );
    const inSideZebraZ = smoothstep(float(-25.3), float(-25.2), wp.z).mul(
      smoothstep(float(-18.2), float(-18.1), wp.z).oneMinus(),
    );
    const sideStripeCell = abs(wp.z.add(21.7).div(0.96).add(0.5).fract().sub(0.5));
    const sideZebraMask = inSideZebraX
      .mul(inSideZebraZ)
      .mul(smoothstep(float(0.23), float(0.26), sideStripeCell).oneMinus());

    // Curb-side white edge gutter lines along far curb (`z = -25.45`) and near curb outside T-opening (`|x| > 4.2`)
    const farGutterZ = smoothstep(float(0.05), float(0.085), abs(wp.z.add(25.45))).oneMinus();
    const nearGutterZ = smoothstep(float(0.05), float(0.085), abs(wp.z.add(17.85)))
      .oneMinus()
      .mul(smoothstep(float(4.15), float(4.35), abs(wp.x)));
    const lanePaint = clamp(
      centerDashPaint.add(farGutterZ).add(nearGutterZ).add(sideZebraMask),
      float(0),
      float(1),
    ).mul(mix(float(0.78), float(0.94), asphaltGrit));

    // Subtle far storefront & neon shimmer on the wet cross-avenue
    const farShopWash = exp(abs(wp.z.add(25.2)).mul(-0.45)).mul(0.38);
    const nearShopWash = exp(abs(wp.z.add(18.0)).mul(-0.5))
      .mul(smoothstep(float(5.5), float(10.0), abs(wp.x)))
      .mul(0.28);
    const baseAsphalt = vec3(0.052, 0.06, 0.076)
      .mul(mix(float(0.75), float(0.46), wetMask))
      .mul(mix(float(0.84), float(1.16), asphaltGrit));
    const paintCol = vec3(0.72, 0.76, 0.82).mul(mix(float(0.88), float(0.68), wetMask));
    const crossCol = mix(baseAsphalt, paintCol, lanePaint.mul(0.82))
      .add(
        vec3(0.42, 0.58, 0.88)
          .mul(farShopWash)
          .mul(mix(float(0.78), float(1.18), ripple)),
      )
      .add(
        vec3(0.86, 0.36, 0.62)
          .mul(nearShopWash)
          .mul(mix(float(0.78), float(1.18), ripple)),
      );

    crossRoadMat.colorNode = crossCol;
    crossRoadMat.roughnessNode = mix(float(0.7), float(0.38), wetMask).add(asphaltGrit.mul(0.08));
    crossRoadMat.normalNode = proceduralBumpNormal(
      asphaltGrit.mul(float(1.0).sub(wetMask.mul(0.75))).add(ripple.mul(wetMask).mul(0.1)),
      0.008,
    );
  }

  // World-Space TSL Granite Paving Sidewalk Material (beveled Tokyo footpath slabs!)
  const sidewalkMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.08,
    }),
  );
  {
    const wp = positionWorld;
    const gx = abs(wp.x.mul(1.8).fract().sub(0.5));
    const gz = abs(wp.z.mul(1.8).fract().sub(0.5));
    const joint = smoothstep(float(0.46), float(0.495), gx.max(gz));
    const wet = mx_fractal_noise_float(
      vec3(wp.x.mul(0.65), wp.z.mul(0.65), float(2.1)),
      3,
      2.0,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const grit = mx_fractal_noise_float(vec3(wp.x.mul(9.0), wp.z.mul(9.0), float(0.7)), 2, 2.0, 0.5)
      .mul(0.5)
      .add(0.5);
    const tileCol = vec3(0.14, 0.165, 0.21)
      .mul(mix(float(0.82), float(1.12), grit))
      .mul(float(1.0).sub(joint.mul(0.55)));
    sidewalkMat.colorNode = tileCol;
    sidewalkMat.roughnessNode = mix(
      float(0.58),
      float(0.18),
      smoothstep(float(0.45), float(0.72), wet),
    );
    sidewalkMat.normalNode = proceduralBumpNormal(grit.sub(joint.mul(0.75)), 0.011);
  }

  return { roadMat, crossRoadMat, sidewalkMat };
}
