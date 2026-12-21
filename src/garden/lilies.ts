import * as THREE from "three";
import { envFields } from "./envFields";
import { growthCurve, flowerAmount } from "./growth";
import { ISLAND, windDirection } from "./config";
import { Rng, clamp, smoothstep, TAU } from "./utils";
import { islandHeight } from "./terrain";
import { buildLotus, makeLotusMesh, type LotusInst } from "./lotus";
import { sampleFloatSlope, type FloatSlopeSample } from "./water";

/**
 * Lily pads and lotus blossoms ringing the pavilion island's shallows —
 * matching the reference scene's shoreline lily colonies. Pads bob gently
 * on the swell; lotuses open with the growing season and fade in winter.
 *
 * Blossoms are built the way the reference reads up close: a star of
 * pointed petals in three nested rings around a gold stamen cluster,
 * plus closed buds — one instanced mesh, per-instance colour.
 */

const RX = ISLAND.rx;
const RZ = ISLAND.rz;

export interface LiliesApi {
  group: THREE.Group;
  update: (time: number, seasonW: number[], wind: number, growth: number, daylight?: number) => void;
}

interface PadRec {
  x: number;
  z: number;
  s: number;
  ph: number;
  rot: number;
}

interface LotusRec {
  x: number;
  z: number;
  s: number;
  ph: number;
  retain: number;
  order: number;
  white: boolean;
  bud: boolean;
}

/** Pad texture: pale luminance field with radial veins — hue comes from the
 *  per-instance colour, the texture only carries the detail. */
function padTexture() {
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 128;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 128, 128);
  // soft radial shading: slightly darker toward the rim
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.72, "rgba(238,244,232,1)");
  grad.addColorStop(1, "rgba(206,220,196,1)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  // radial veins from the notch centre to the rim
  ctx.strokeStyle = "rgba(146,168,120,0.85)";
  ctx.lineCap = "round";
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * TAU + 0.2;
    ctx.lineWidth = 1.6 + (i % 3) * 0.7;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * 5, 64 + Math.sin(a) * 5);
    const mid = a + Math.sin(i * 2.1) * 0.14;
    ctx.quadraticCurveTo(
      64 + Math.cos(mid) * 34,
      64 + Math.sin(mid) * 34,
      64 + Math.cos(a) * 60,
      64 + Math.sin(a) * 60
    );
    ctx.stroke();
    // faint branch veins
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(160,182,134,0.6)";
    const b = a + 0.24;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * 30, 64 + Math.sin(a) * 30);
    ctx.lineTo(64 + Math.cos(b) * 52, 64 + Math.sin(b) * 52);
    ctx.stroke();
    ctx.strokeStyle = "rgba(146,168,120,0.85)";
  }
  // gentle mottling
  const rng = new Rng(771);
  for (let i = 0; i < 46; i++) {
    const x = rng.range(6, 122);
    const y = rng.range(6, 122);
    ctx.fillStyle = `rgba(120,140,96,${rng.range(0.04, 0.1).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, rng.range(1.5, 5), 0, TAU);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createLilies(detail = 1): LiliesApi {
  const group = new THREE.Group();
  group.name = "lilies";
  const rng = new Rng(31415);

  /* ---------------------------- pad field ---------------------------- */

  // Collect shallow-water candidates hugging the shoreline. The wet band is
  // narrow (~0.4 m), so march each ray to its first shallow sample and step
  // outward along the same ray instead of scattering a box jitter.
  const candidates: [number, number][] = [];
  const ANGLES = 128;
  for (let i = 0; i < ANGLES; i++) {
    const th = (i / ANGLES) * TAU;
    let crossed = false;
    for (let k = 0.78; k <= 1.14; k += 0.008) {
      const x = Math.cos(th) * RX * k;
      const z = Math.sin(th) * RZ * k;
      const h = islandHeight(x, z);
      if (!crossed && h < 0.05) crossed = true;
      if (crossed && h < 0.05 && h > -1.1) {
        candidates.push([x, z]);
        if (candidates.length > 260) break;
      }
      if (crossed && h <= -1.1) break;
    }
  }

  // Cluster pads around anchors spread along the ring.
  const anchors: [number, number][] = [];
  const wanted = Math.round(22 * detail);
  let guard = 0;
  while (anchors.length < wanted && guard++ < 600 && candidates.length > 0) {
    const c = candidates[Math.floor(rng.next() * candidates.length)];
    // keep clear of the stair landing and the moored boat
    if (Math.hypot(c[0] - 6.3, c[1] - 4.9) < 2.3) continue;
    if (Math.hypot(c[0] - 9.4, c[1] - 3.4) < 1.8) continue;
    if (anchors.every((a) => Math.hypot(a[0] - c[0], a[1] - c[1]) > 3.0)) anchors.push(c);
  }

  const padData: PadRec[] = [];
  for (const a of anchors) {
    const L = Math.hypot(a[0], a[1]) || 1;
    const ux = a[0] / L;
    const uz = a[1] / L;
    const tx = -uz;
    const tz = ux;
    const n = Math.round(rng.range(4, 7) * detail);
    for (let i = 0; i < n; i++) {
      // jitter mostly ALONG the shore (tangential); tiny radial nudge keeps
      // pads inside the narrow wet band
      const tang = rng.range(-0.95, 0.95);
      const rad = rng.range(-0.17, 0.17);
      const x = a[0] + tx * tang + ux * rad;
      const z = a[1] + tz * tang + uz * rad;
      const h = islandHeight(x, z);
      if (h > 0.1 || h < -1.1) continue;
      padData.push({
        x,
        z,
        s: rng.range(0.24, 0.5),
        ph: rng.range(0, TAU),
        rot: rng.range(0, TAU),
      });
    }
  }

  const padGeo = new THREE.CircleGeometry(1, 18, 0.28, TAU - 0.56);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: padTexture(),
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const padMesh = new THREE.InstancedMesh(
    padGeo,
    padMat,
    Math.max(1, padData.length)
  );
  padMesh.count = padData.length;
  padMesh.frustumCulled = false;
  padMesh.receiveShadow = true;
  group.add(padMesh);

  const PAD_COLS = ["#4c6a37", "#57783f", "#415c30", "#5f8246", "#4a6b43"].map(
    (h) => new THREE.Color(h)
  );
  const _pc = new THREE.Color();
  for (let i = 0; i < padData.length; i++) {
    _pc.copy(PAD_COLS[i % PAD_COLS.length]);
    padMesh.setColorAt(i, _pc);
  }
  if (padMesh.instanceColor) padMesh.instanceColor.needsUpdate = true;

  /* ---------------------------- lotus blooms ---------------------------- */

  const lotuses: LotusRec[] = [];
  const lotusTarget = Math.max(1, Math.round(padData.length * 0.62));
  let tries = 0;
  while (lotuses.length < lotusTarget && tries < 1400 && padData.length > 0) {
    tries++;
    const p = padData[Math.floor(rng.next() * padData.length)];
    if (lotuses.some((l) => Math.hypot(l.x - p.x, l.z - p.z) < 0.95)) continue;
    lotuses.push({
      x: p.x + rng.range(-0.1, 0.1),
      z: p.z + rng.range(-0.1, 0.1),
      s: rng.range(0.8, 1.3),
      ph: rng.range(0, TAU),
      retain: rng.next(),
      order: rng.next() * 0.5,
      white: rng.next() < 0.42,
      bud: rng.next() < 0.26,
    });
  }

  const insts: LotusInst[] = [];
  for (let fi = 0; fi < lotuses.length; fi++) {
    const l = lotuses[fi];
    buildLotus(insts, fi, { x: l.x, z: l.z, s: l.s, ph: l.ph, white: l.white, bud: l.bud }, rng);
  }

  const bloomMesh = makeLotusMesh(insts);
  group.add(bloomMesh);

  /* ---------------------------- painting ---------------------------- */

  const _m4 = new THREE.Matrix4();
  const _sc = new THREE.Vector3();
  const _pos = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _bc = new THREE.Color();
  const SNOW = new THREE.Color("#dfe8ee");
  const SNOW_FLOWER = new THREE.Color("#e8edf2");
  // growthCurve: shared from ./growth

  let lastW = [0, 1, 0, 0];
  let lastGrowth = 1;
  let lastDaylight = 1;

  function paint(seasonW: number[], growth: number, winter: number, daylight = 1) {
    const flowerAmt = flowerAmount(seasonW, growth, { summer: 0.95, autumn: 0.45 }, 0.2, 0.85);

    for (let i = 0; i < padData.length; i++) {
      const p = padData[i];
      _pos.set(p.x, 0.045, p.z);
      _e.set(0, p.rot, 0);
      _q.setFromEuler(_e);
      _sc.set(p.s, p.s, p.s);
      _m4.compose(_pos, _q, _sc);
      padMesh.setMatrixAt(i, _m4);
      if (winter > 0.01) {
        _pc.copy(PAD_COLS[i % PAD_COLS.length]).lerp(SNOW, winter * 0.45);
        padMesh.setColorAt(i, _pc);
      }
    }
    padMesh.instanceMatrix.needsUpdate = true;
    if (padMesh.instanceColor) padMesh.instanceColor.needsUpdate = true;

    // gate every blossom instance by its flower's season/growth envelope
    const gates = new Float32Array(lotuses.length);
    for (let i = 0; i < lotuses.length; i++) {
      const l = lotuses[i];
      let f = l.s * smoothstep(l.retain - 0.16, l.retain + 0.02, flowerAmt) * growthCurve(growth, l.order);
      if (f < 0.004) f = 0;
      gates[i] = f;
    }
    // Night closing: petals draw inward and the cup narrows into a bud.
    const close = 1 - smoothstep(0.03, 0.4, daylight);
    for (let k = 0; k < insts.length; k++) {
      const it = insts[k];
      const f = gates[it.fi];
      const l = lotuses[it.fi];
      _pos.set(l.x + it.ox * f * (1 - close * 0.7), it.yb + it.oy * f * (1 + close * 0.3), l.z + it.oz * f * (1 - close * 0.7));
      _sc.set(it.sx * f * (1 - close * 0.4), it.sy * f * (1 + close * 0.15), it.sz * f * (1 - close * 0.4));
      _m4.compose(_pos, it.q, _sc);
      bloomMesh.setMatrixAt(k, _m4);
      if (winter > 0.01) {
        _bc.copy(it.col).lerp(SNOW_FLOWER, winter * 0.4);
        bloomMesh.setColorAt(k, _bc);
      }
    }
    bloomMesh.instanceMatrix.needsUpdate = true;
    if (bloomMesh.instanceColor) bloomMesh.instanceColor.needsUpdate = true;
  }

  paint(lastW, 1, 0);

  const _tiltQ = new THREE.Quaternion();
  const _padBuoy: FloatSlopeSample = { heave: 0, slopeX: 0, slopeZ: 0 };
  const _euler = new THREE.Euler();
  function update(time: number, seasonW: number[], wind: number, growth: number, daylight = 1) {
    const winter = seasonW[3];
    let d = 0;
    for (let s = 0; s < 4; s++) d += Math.abs(seasonW[s] - lastW[s]);
    if (d > 0.002 || Math.abs(growth - lastGrowth) > 0.003 || Math.abs(daylight - lastDaylight) > 0.03) {
      lastW = seasonW.slice();
      lastGrowth = growth;
      lastDaylight = daylight;
      paint(seasonW, growth, winter, daylight);
    }
    // Bob on the swell, lean and drift a little with the shared wind.
    // Compose fresh from base pad data every frame (pure f(time)): the old
    // code decomposed the previous matrix and accumulated += drift and
    // *= tilt with no dt, so pads spun/drifted at a frame-rate-dependent
    // rate (60 Hz ≠ 144 Hz) until the next paint() reset them.
    const wd = windDirection(time);
    const windAmt = clamp(wind, 0.4, 2.6);
    for (let i = 0; i < padData.length; i++) {
      const p = padData[i];
      const drift = Math.sin(time * 0.11 + p.ph * 1.7) * windAmt * 0.05;
      const px = p.x + wd.x * drift;
      const pz = p.z + wd.z * drift;
      // Ride the shared CPU wave field: heave + surface-slope tilt (+ wind lean).
      sampleFloatSlope(px, pz, Math.max(0.16, p.s * 0.8), _padBuoy);
      _pos.set(px, 0.045 + _padBuoy.heave * 0.8 * (1 - envFields.iceAt(px, pz) * 0.9) - windAmt * 0.003, pz);
      _q.setFromEuler(_euler.set(0, p.rot, 0));
      const lean = windAmt * 0.05;
      _tiltQ.setFromEuler(
        _euler.set(
          -Math.atan(_padBuoy.slopeZ) * 0.75 + lean * wd.z,
          0,
          Math.atan(_padBuoy.slopeX) * 0.75 - lean * wd.x
        )
      );
      _q.multiply(_tiltQ);
      _sc.set(p.s, p.s, p.s);
      _m4.compose(_pos, _q, _sc);
      padMesh.setMatrixAt(i, _m4);
    }
    padMesh.instanceMatrix.needsUpdate = true;
  }

  return { group, update };
}
