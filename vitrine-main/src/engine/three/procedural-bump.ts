import {
  abs,
  cross,
  dFdx,
  dFdy,
  dot,
  faceDirection,
  float,
  length,
  max,
  normalize,
  normalView,
  positionView,
  sign,
} from 'three/tsl';
import type * as THREE from 'three/webgpu';

/**
 * View-space shading normal from a procedural height field (Mikkelsen, 2010).
 * reliefMeters scales the slope of a unit-height field in a metric scene.
 * Filter unresolved frequencies in the field before taking derivatives.
 */
export function proceduralBumpNormal(
  heightNode: THREE.Node<'float'>,
  reliefMeters: number | THREE.Node<'float'> = 0.012,
): THREE.Node<'vec3'> {
  const scale = typeof reliefMeters === 'number' ? float(reliefMeters) : reliefMeters;
  const dPx = dFdx(positionView);
  const dPy = dFdy(positionView);
  const vN = normalize(normalView);

  const r1 = cross(dPy, vN);
  const r2 = cross(vN, dPx);
  const fDet = dot(dPx, r1).mul(faceDirection);

  const dHdx = dFdx(heightNode).mul(scale);
  const dHdy = dFdy(heightNode).mul(scale);
  const vGrad = sign(fDet).mul(r1.mul(dHdx).add(r2.mul(dHdy)));

  // Both terms scale with pixel area. A fixed area floor erases relief in macro views.
  const divisor = max(abs(fDet), length(vGrad).div(1.1));
  const slope = vGrad.div(divisor.equal(0).select(float(1), divisor));
  return normalize(vN.sub(slope));
}
