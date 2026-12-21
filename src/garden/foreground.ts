import * as THREE from "three";
import { Rng, clamp } from "./utils";

/**
 * Soft, out-of-focus leaves framing the bottom corners of the view.
 *
 * T5 promotion: the clusters are now real geometry — textured planes
 * parented to the camera on dedicated layer 2 (so the T1 composite pass
 * can render/blur them as the near-bank foreground layer), positioned in
 * camera space at the frustum corners with pivot sway + pointer parallax.
 * This replaces the former 2D-canvas sprite overlay; the cluster artwork
 * itself (blur baked into the canvas texture) is unchanged.
 */

function drawLeaf(ctx: CanvasRenderingContext2D, len: number, wid: number, fat = 0.36) {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(wid * 1.2, -len * 0.2, wid * 1.5, -len * 0.62, 0, -len);
  ctx.bezierCurveTo(-wid * 1.5, -len * 0.62, -wid * 1.2, -len * 0.2, 0, 0);
  ctx.closePath();
  void fat;
}

function makeCluster(seed: number, side: -1 | 1, far: boolean) {
  const W = 1000;
  const H = 760;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d")!;
  const rng = new Rng(seed);
  const rootX = side < 0 ? W * 0.0 : W * 1.0;
  const rootY = H * 1.02;
  const dir = side < 0 ? 1 : -1;

  // Keep corner darkening softly anchored outside the screen edge without
  // filling straight up to the top/side canvas boundaries.
  const mass = ctx.createRadialGradient(rootX + dir * W * 0.04, H * 0.95, 10, rootX + dir * W * 0.06, H * 0.98, H * 0.48);
  mass.addColorStop(0, "rgba(18,28,16,0.58)");
  mass.addColorStop(0.58, "rgba(22,32,18,0.22)");
  mass.addColorStop(1, "rgba(22,32,18,0)");
  ctx.fillStyle = mass;
  ctx.fillRect(0, 0, W, H);

  const layers = far
    ? [
        { n: 22, blur: 32, len: [0.26, 0.44], sat: 16, light: [11, 17], alpha: 0.82 },
        { n: 20, blur: 25, len: [0.22, 0.4], sat: 20, light: [14, 21], alpha: 0.84 },
        { n: 14, blur: 17, len: [0.2, 0.32], sat: 22, light: [17, 25], alpha: 0.74 },
      ]
    : [
        { n: 22, blur: 29, len: [0.26, 0.48], sat: 17, light: [9, 15], alpha: 0.86 },
        { n: 22, blur: 20, len: [0.22, 0.42], sat: 21, light: [12, 19], alpha: 0.88 },
        { n: 18, blur: 12, len: [0.18, 0.36], sat: 24, light: [15, 24], alpha: 0.82 },
      ];

  for (const L of layers) {
    for (let i = 0; i < L.n; i++) {
      // fan out from the corner, from the bottom edge up to ~65 degrees
      const spread = side < 0 ? rng.range(-0.04, 1.0) : rng.range(-1.0, 0.04);
      const ang = -Math.PI / 2 + spread;
      const len = H * rng.range(L.len[0], L.len[1]);
      const wid = len * rng.range(0.17, 0.3);
      const hue = rng.range(78, 104);
      const sat = L.sat + rng.range(-5, 6);
      const light = rng.range(L.light[0], L.light[1]);
      const px = rootX + Math.cos(ang) * len * rng.range(0.2, 0.62) - dir * 12;
      const py = rootY + Math.sin(ang) * len * rng.range(0.0, 0.22);
      ctx.save();
      ctx.filter = `blur(${L.blur + rng.range(-2, 2)}px)`;
      ctx.globalAlpha = L.alpha * rng.range(0.78, 1);
      ctx.translate(px, py);
      ctx.rotate(ang + Math.PI / 2 + rng.range(-0.5, 0.5));
      const g = ctx.createLinearGradient(0, 0, 0, -len);
      g.addColorStop(0, `hsl(${hue - 9} ${sat - 6}% ${light - 6}%)`);
      g.addColorStop(0.55, `hsl(${hue} ${sat}% ${light + 2}%)`);
      g.addColorStop(1, `hsl(${hue + 8} ${sat + 2}% ${light + 11}%)`);
      ctx.fillStyle = g;
      drawLeaf(ctx, len, wid);
      ctx.fill();
      ctx.restore();
    }
  }
  return cv;
}

export interface Foreground3D {
  group: THREE.Group;
  update: (time: number, pointerX: number, pointerY: number) => void;
  dispose: () => void;
}

/** Distance (m along the view axis) of the foreground planes from the camera. */
const FG_DIST = 3;
/** Cluster canvas aspect (1000×760) — planes keep it so leaves never stretch. */
const FG_ASPECT = 1000 / 760;

export function createForeground3D(camera: THREE.PerspectiveCamera, coarse: boolean): Foreground3D {
  camera.layers.enable(2);
  const group = new THREE.Group();
  group.name = "foreground3d";

  const geo = new THREE.PlaneGeometry(1, 1);
  const disposables: { dispose: () => void }[] = [geo];
  const makeMat = (seed: number, side: -1 | 1, far: boolean, opacity: number) => {
    const tex = new THREE.CanvasTexture(makeCluster(seed, side, far));
    tex.colorSpace = THREE.SRGBColorSpace;
    disposables.push(tex);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    disposables.push(mat);
    return mat;
  };

  // Each cluster hangs from a pivot at its canvas-root corner (bottom-outer),
  // so sway rotates leaves around their stems. Planes live on layer 2.
  const mkCluster = (mat: THREE.Material, side: number) => {
    const pivot = new THREE.Group();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 60;
    mesh.layers.set(2);
    pivot.add(mesh);
    pivot.userData.mesh = mesh;
    pivot.userData.side = side;
    group.add(pivot);
    return pivot;
  };
  const leftPivot = mkCluster(makeMat(7, -1, false, 1), -1);
  const rightPivot = mkCluster(makeMat(23, 1, true, 0.92), 1);
  const bushPivot = mkCluster(makeMat(11, -1, true, 0.26), 0);

  camera.add(group);

  const scaleK = coarse ? 0.78 : 1;
  const update = (time: number, pointerX: number, pointerY: number) => {
    const aspect = Math.max(0.2, camera.aspect || 1.78);
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5) * FG_DIST;
    const halfW = halfH * aspect;
    // Aspect-aware fit (like the old 2D code's width caps): on narrow/portrait
    // screens the clusters shrink so they frame the corners instead of
    // flooding the lower half of the frame.
    const fitK = clamp(aspect / 1.78, 0.4, 1);
    const planeH = halfH * 1.95 * scaleK * fitK;
    const planeW = planeH * FG_ASPECT;

    const place = (pivot: THREE.Group, cx: number, cy: number, w: number, h: number, side: number) => {
      pivot.position.set(cx, cy, -FG_DIST);
      const mesh = pivot.userData.mesh as THREE.Mesh;
      mesh.scale.set(w, h, 1);
      mesh.position.set(side < 0 ? w * 0.5 : side > 0 ? -w * 0.5 : 0, h * 0.5, 0);
    };
    // Pivots sit just outside the bottom-outer frame corners; the texture's
    // root corner coincides with the pivot, leaves fan into the frame.
    place(leftPivot, -halfW - planeW * 0.16, -halfH - planeH * 0.05, planeW, planeH, -1);
    place(rightPivot, halfW + planeW * 0.16, -halfH - planeH * 0.05, planeW, planeH, 1);
    // Low, very faint bush along the bottom centre (wide screens only, like before).
    const bushW = planeW * 0.9;
    const bushH = planeH * 0.66;
    bushPivot.visible = aspect > 1.1;
    place(bushPivot, halfW * 0.12, -halfH - bushH * 0.42, bushW, bushH, 0);
    bushPivot.userData.mesh.position.x = -bushW * 0.5;

    leftPivot.rotation.z = Math.sin(time * 0.42) * 0.012 + Math.sin(time * 0.9) * 0.003;
    rightPivot.rotation.z = Math.sin(time * 0.37 + 1.7) * 0.01 + Math.sin(time * 0.8 + 0.6) * 0.003;
    bushPivot.rotation.z = Math.sin(time * 0.3 + 2.2) * 0.006;
    group.position.set(pointerX * 0.05, pointerY * 0.025, 0);
  };
  update(0, 0, 0);

  return {
    group,
    update,
    dispose() {
      camera.remove(group);
      for (const d of disposables) d.dispose();
    },
  };
}
