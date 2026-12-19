import { cos, exp, float, length, max, pow, sin, uniform, vec2 } from 'three/tsl';
import * as THREE from 'three/webgpu';

/**
 * Shared 3-wave directional swell height evaluator so the water surface and cutaway
 * aquarium side walls deform in lockstep along the meniscus edge.
 */
export function evalSharedWaveHeight(
  xz: THREE.Node<'vec2'>,
  timeNode: THREE.Node<'float'>,
  ampNode: THREE.Node<'float'>,
  freq: number,
  speedNode: THREE.Node<'float'>,
): THREE.Node<'float'> {
  const t = timeNode.mul(speedNode);
  const w1 = sin(
    xz.x
      .mul(freq * 1.15)
      .add(xz.y.mul(freq * 0.55))
      .add(t.mul(1.45)),
  ).mul(0.52);
  const w2 = cos(
    xz.x
      .mul(freq * -0.82)
      .add(xz.y.mul(freq * 1.28))
      .sub(t.mul(1.12)),
  ).mul(0.32);
  const w3 = sin(
    xz.x
      .mul(freq * 2.1)
      .sub(xz.y.mul(freq * 1.85))
      .add(t.mul(2.15)),
  ).mul(0.16);
  return w1.add(w2).add(w3).mul(ampNode);
}

export interface RippleSystem {
  readonly evalSurfaceHeight: (pt: THREE.Node<'vec2'>) => THREE.Node<'float'>;
  readonly trigger: (worldX: number, worldZ: number, elapsed: number, strength?: number) => void;
}

export function createRippleSystem(
  uTime: THREE.UniformNode<'float'>,
  uWaveAmp: THREE.UniformNode<'float'>,
  waveFrequency: number,
  uWaveSpeed: THREE.UniformNode<'float'>,
  rippleSlots: number,
): RippleSystem {
  const count = Math.max(1, Math.min(6, Math.floor(rippleSlots)));
  const rippleUniforms = Array.from({ length: count }, () =>
    uniform(new THREE.Vector4(0, 0, -999, 0)),
  );
  let nextRippleIndex = 0;

  const evalSurfaceHeight = (pt: THREE.Node<'vec2'>): THREE.Node<'float'> => {
    const swell = evalSharedWaveHeight(pt, uTime, uWaveAmp, waveFrequency, uWaveSpeed);
    const tW = uTime.mul(uWaveSpeed);
    // Irrational-ratio analytic wavelets avoid 3-tap 3D fBM finite-difference cost
    const capAmpA = max(uWaveAmp.mul(0.58), float(0.0085));
    const capAmpB = max(uWaveAmp.mul(0.28), float(0.0042));
    const c1 = sin(pt.x.mul(3.45).add(pt.y.mul(2.18)).add(tW.mul(1.55)))
      .mul(cos(pt.y.mul(3.12).sub(pt.x.mul(1.74)).sub(tW.mul(1.22))))
      .mul(capAmpA);
    const c2 = sin(pt.x.mul(-5.82).add(pt.y.mul(4.36)).add(tW.mul(2.18))).mul(capAmpA.mul(0.55));
    const c3 = cos(pt.x.mul(8.64).add(pt.y.mul(6.92)).sub(tW.mul(2.65)))
      .mul(sin(pt.x.mul(6.42).sub(pt.y.mul(9.18)).add(tW.mul(2.35))))
      .mul(capAmpB);

    let height: THREE.Node<'float'> = swell.add(c1).add(c2).add(c3);
    for (const rU of rippleUniforms) {
      const rPos = vec2(rU.x, rU.y);
      const age = max(uTime.sub(rU.z), float(0));
      const d = length(pt.sub(rPos));
      const waveFront = age.mul(1.8);
      const band = exp(pow(d.sub(waveFront), float(2)).mul(-2.4));
      const fade = exp(age.mul(-0.78)).mul(rU.w);
      height = height.add(sin(d.sub(waveFront).mul(12.0)).mul(band).mul(fade).mul(0.08));
    }
    return height;
  };

  return {
    evalSurfaceHeight,
    trigger(worldX: number, worldZ: number, elapsed: number, strength = 1.0) {
      const slot = rippleUniforms[nextRippleIndex % rippleUniforms.length];
      if (slot) {
        slot.value.set(worldX, worldZ, elapsed, strength);
      }
      nextRippleIndex = (nextRippleIndex + 1) % rippleUniforms.length;
    },
  };
}
