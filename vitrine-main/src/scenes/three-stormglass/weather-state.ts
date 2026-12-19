import { MathUtils, Vector3, Vector4 } from 'three/webgpu';
import axes from './config/illuminants.json';

export const SUN = new Vector3().fromArray(axes.sun).normalize();
export const MOON = new Vector3().fromArray(axes.moon).normalize();
const nightStart = 0.105;
const nightEnd = 0.255;

// The cloud march, direct-light cache and lantern shadow camera must agree.
export function climate(rain: number, wind: number, daylight: number, out = new Vector4()) {
  const showers = MathUtils.smoothstep(rain, 0, 1.6);
  const gale = MathUtils.smoothstep(wind, 0.9, 1.37);
  const squall = MathUtils.smoothstep(rain, 0.77, 1.49) * (0.78 + 0.22 * gale);
  const moon = 1 - MathUtils.smoothstep(daylight, nightStart, nightEnd);
  return out.set(showers, squall, moon, MathUtils.clamp(wind, 0.06, 1.45));
}

export function lightDirection(moon: number, out = new Vector3()) {
  return out.copy(SUN).lerp(MOON, moon).normalize();
}

const ray = (v: Vector3) => `vec3f(${v.toArray().join(',')})`;
export const SKY_LIGHT = `
fn lunar(key:vec4f)->f32{
  return 1.-smoothstep(${nightStart},${nightEnd},key.x);
}
fn illuminant(key:vec4f)->vec3f{
  return normalize(mix(${ray(SUN)},${ray(MOON)},lunar(key)));
}`;
