// Lossless draw trimming: skip triangles the garden vertex shader is already
// guaranteed to collapse to zero area, so the picture does not change.
//  - zero-area in rest pose: two corners share position, origin and traits,
//    so every animation moves them together;
//  - grass (kind 5) in a sun pass, or beyond the grassCull far distance, where
//    `uc` sets p=origin. Fans/fronds of kind 9 also collapse in sun passes.
// Each index range is only reordered ([solid | kind 9 | grass | zero-area]),
// never shortened: picking/flex code (Im) still sees every triangle. Keep the
// distances below in step with gHi in the `uc` shader.
function trimInvisibleTriangles(scene, material, grassCull) {
  const done = new WeakSet();
  scene.traverse(mesh => {
    const geo = mesh.isMesh && mesh.material === material && mesh.geometry;
    if (!geo || !geo.index || done.has(geo)) return;
    const { position: P, origin: O, traits: T } = geo.attributes;
    const index = geo.index.array, range = geo.drawRange;
    if (!P || !O || !T || range.start !== 0 || range.count < index.length) return;
    done.add(geo);
    const same = (a, i, j) => a.getX(i) === a.getX(j) && a.getY(i) === a.getY(j) && a.getZ(i) === a.getZ(j);
    const twin = (i, j) => same(P, i, j) && same(O, i, j) && same(T, i, j);
    const solid = [], fans = [], grass = [], empty = [];
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2];
      const k = T.getX(a), uniform = T.getX(b) === k && T.getX(c) === k;
      let list = solid;
      if (twin(a, b) || twin(b, c) || twin(a, c)) list = empty;
      // Corners collapse onto their own origin, so all three must share it.
      else if (uniform && (k === 5 || k === 9) && same(O, a, b) && same(O, a, c)) {
        list = k === 5 ? grass : fans;
        if (k === 5) [O.getX(a), O.getY(a), O.getZ(a)].forEach((v, n) => {
          if (v < min[n]) min[n] = v;
          if (v > max[n]) max[n] = v;
        });
      }
      list.push(a, b, c);
    }
    let at = 0;
    for (const list of [solid, fans, grass, empty]) { index.set(list, at); at += list.length; }
    geo.index.needsUpdate = true;
    const nSolid = solid.length, nNear = nSolid + fans.length, nAll = nNear + grass.length;
    if (nSolid === index.length) return;
    mesh.onBeforeRender = (renderer, sc, camera, geometry, used) => {
      let count = nAll;
      if (used.defines && used.defines.SUN_PASS) count = nSolid;
      else if (grass.length && grassCull.value > 0) {
        const far = grassCull.value > 1.5 ? 120 : 40, e = camera.matrixWorld.elements;
        let d2 = 0;
        for (let n = 0; n < 3; n++) {
          const d = Math.max(min[n] - e[12 + n], 0, e[12 + n] - max[n]);
          d2 += d * d;
        }
        if (d2 > (far + .01) * (far + .01)) count = nNear;
      }
      geometry.drawRange.count = count;
    };
  });
}
