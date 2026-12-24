// The companion island uses the same meshes, shader attributes and procedural
// vegetation as the original garden. The shader expects world-space vertices,
// so transformed copies are baked into independent geometry, not Object3D poses.
//
// Its house is a courtyard compound -- two-storey north range, west and
// east wings and a front pavilion before a dry stream garden -- built from the same parts
// kit as the first island's monument: stone terrace and column drums,
// tapered vermilion columns with collars, stacked bracket clusters,
// lattice shoji, curved tile hip-and-gable roofs with ridge ornaments and
// swinging eave chimes -- each component tagged with the builder's finish
// delay (stone/column/slate/metal/chime) so the shader shades it like the
// corresponding monument part.
function createSecondIsland({ scene, terrain, tree, planting, Builder, DetailedBuilder, point, color, material, groundHeight, grassBlade, flower, grassScale = 1 }) {
  const X = 20.8, scale = .82, islandSize = 1.16;
  const grassChunks = []; // kind-5 (grass) chunks, distance-culled per frame in Wt
  const canopyChunks = []; // kind-4 (canopy) chunks: distance-culled + excluded from reflection
  // Scale every world-space vertex and wind origin around the island centre,
  // keeping the house, shore, vegetation, visitor and dock in proportion.
  // Direct typed-array XYZ mapping (interleaved-aware). Writing the
  // backing arrays directly is much faster than per-vertex
  // getX/setXYZ calls over ~1M-vertex geometries; the arithmetic and
  // resulting floats are identical.
  const _xyz = [0, 0, 0];
  function mapXYZ(attr, fn) {
    if (attr.isInterleavedBufferAttribute) {
      const arr = attr.data.array, st = attr.data.stride, off = attr.offset;
      for (let i = 0; i < attr.count; i++) {
        const o = off + i * st;
        fn(arr[o], arr[o + 1], arr[o + 2], _xyz);
        arr[o] = _xyz[0]; arr[o + 1] = _xyz[1]; arr[o + 2] = _xyz[2];
      }
    } else {
      const arr = attr.array, is = attr.itemSize;
      for (let i = 0; i < attr.count; i++) {
        const o = i * is;
        fn(arr[o], arr[o + 1], arr[o + 2], _xyz);
        arr[o] = _xyz[0]; arr[o + 1] = _xyz[1]; arr[o + 2] = _xyz[2];
      }
    }
    attr.needsUpdate = true;
  }
  function enlargeIsland(geometry) {
    for (const name of ['position', 'origin']) {
      mapXYZ(geometry.getAttribute(name), (x, y, z, o) => {
        o[0] = X + (x - X) * islandSize;
        o[1] = y * islandSize;
        o[2] = z * islandSize;
      });
    }
    geometry.computeBoundingSphere();
    if (geometry.boundingSphere) geometry.boundingSphere.radius += 2;
  }
  // Split a baked builder mesh into spatial chunks (XZ cells) so frustum
  // culling skips off-screen parts instead of drawing whole meshes.
  // Round 5: chunk geometries SHARE the source attribute buffers (one GPU
  // upload; three caches by attribute object) with partitioned indices, so
  // boundary vertices are stored once instead of per-chunk copies — the old
  // path de-interleaved and copied every attribute per chunk (measured
  // ~1.3–1.6× vertex storage duplication, optimize.md §12 R5-8). Rendered
  // result is identical; only submission/storage changes.
  function addChunked(mesh, cell) {
    const geometry = mesh.geometry;
    const index = geometry && geometry.index;
    if (!index || !index.array || geometry.isInstancedBufferGeometry || index.count < 24000) { scene.add(mesh); return mesh; }
    const srcIndex = index.array;
    const pos = geometry.getAttribute('position');
    const pInter = pos.isInterleavedBufferAttribute;
    const pArr = pInter ? pos.data.array : pos.array;
    const pOff = pInter ? pos.offset : 0;
    const pStride = pInter ? pos.data.stride : pos.itemSize;
    const trA = geometry.getAttribute('traits');
    const tInter = !!(trA && trA.isInterleavedBufferAttribute);
    const tArr = trA ? (tInter ? trA.data.array : trA.array) : null;
    const tOff = tInter ? trA.offset : 0;
    const tStride = trA ? (tInter ? trA.data.stride : trA.itemSize) : 0;
    const buckets = new Map();
    const triCount = index.count / 3;
    for (let t = 0; t < triCount; t++) {
      const a = srcIndex[t * 3], b = srcIndex[t * 3 + 1], c = srcIndex[t * 3 + 2];
      const cx = (pArr[pOff + a * pStride] + pArr[pOff + b * pStride] + pArr[pOff + c * pStride]) / 3;
      const cz = (pArr[pOff + a * pStride + 2] + pArr[pOff + b * pStride + 2] + pArr[pOff + c * pStride + 2]) / 3;
      const ka = tArr ? tArr[tOff + a * tStride] : 0, kb = tArr ? tArr[tOff + b * tStride] : 0, kc = tArr ? tArr[tOff + c * tStride] : 0;
      const gr = (ka === 5 && kb === 5 && kc === 5) ? 1 : ((ka === 4 && kb === 4 && kc === 4) ? 2 : 0);
      const key = Math.floor(cx / cell) + ',' + Math.floor(cz / cell) + ',' + gr;
      let bucket = buckets.get(key);
      if (!bucket) buckets.set(key, bucket = []);
      bucket.push(a, b, c);
    }
    if (buckets.size <= 1) { scene.add(mesh); return mesh; }
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const BA = index.constructor;
    for (const [key, bucket] of buckets) {
      const cg = new geometry.constructor();
      for (const name of Object.keys(geometry.attributes)) cg.setAttribute(name, geometry.getAttribute(name));
      cg.setIndex(new BA(Uint32Array.from(bucket), 1));
      // Per-chunk bounds from its own vertices (+2.5 margin, as before).
      let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1e9, mxy = -1e9, mxz = -1e9;
      for (const vi of new Set(bucket)) {
        const o = pOff + vi * pStride;
        const vx = pArr[o], vy = pArr[o + 1], vz = pArr[o + 2];
        if (vx < mnx) mnx = vx; if (vx > mxx) mxx = vx;
        if (vy < mny) mny = vy; if (vy > mxy) mxy = vy;
        if (vz < mnz) mnz = vz; if (vz > mxz) mxz = vz;
      }
      cg.boundingSphere = geometry.boundingSphere.clone();
      cg.boundingSphere.center.set((mnx + mxx) / 2, (mny + mxy) / 2, (mnz + mxz) / 2);
      const ddx = (mxx - mnx) / 2, ddy = (mxy - mny) / 2, ddz = (mxz - mnz) / 2;
      cg.boundingSphere.radius = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz) + 2.5;
      const chunk = new mesh.constructor(cg, mesh.material);
      chunk.castShadow = mesh.castShadow;
      chunk.receiveShadow = mesh.receiveShadow;
      chunk.frustumCulled = true;
      if (key.endsWith(',1')) {
        chunk.userData.gc = [(mnx + mxx) / 2, (mny + mxy) / 2, (mnz + mxz) / 2];
        grassChunks.push(chunk);
      } else if (key.endsWith(',2')) {
        chunk.userData.gc = [(mnx + mxx) / 2, (mny + mxy) / 2, (mnz + mxz) / 2];
        canopyChunks.push(chunk);
      }
      scene.add(chunk);
    }
    return mesh;
  }
  // ---- the island ground itself, built the way the first island's N1/Cm
  // are: its own heightfield (ellipse falloff + value noise + bank bumps),
  // a heightfield grid with height/noise vertex colour cut at the waterline,
  // noise-deformed flat-shaded rocks, and planting generated on that ground
  // with rock clearances — not a stretched copy of the first island's mesh.
  let rngState = 918273645;
  const prng = () => ((rngState = (Math.imul(1664525, rngState) + 1013904223) >>> 0) / 4294967296);
  const prange = (a, b) => a + (b - a) * prng();
  const hash3 = (x, y, z) => {
    let i = Math.imul(x, 1619) + Math.imul(y, 31337) + Math.imul(z, 6971);
    i = i << 13 ^ i;
    return ((Math.imul(i, Math.imul(Math.imul(i, i), 15731) + 789221) + 1376312589) & 2147483647) / 1073741824 - 1;
  };
  const sm01 = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const clamp01 = t => Math.max(0, Math.min(1, t));
  const lerpN = (a, b, t) => a + (b - a) * t;
  function noise3(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const sx = sm01(x - ix), sy = sm01(y - iy), sz = sm01(z - iz);
    return lerpN(
      lerpN(lerpN(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), sx), lerpN(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), sx), sy),
      lerpN(lerpN(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), sx), lerpN(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), sx), sy), sz);
  }
  const noise2 = (x, y, s = 0) => noise3(x, y, s);
  const gauss = (dx, dz, a, b) => Math.exp(-(dx * dx) / (a * a) - (dz * dz) / (b * b));
  const smoothDown = (a, b, x) => sm01((x - a) / (b - a));
  const mixCol = (c1, c2, t) => [lerpN(c1[0], c2[0], t), lerpN(c1[1], c2[1], t), lerpN(c1[2], c2[2], t)];
  const scaleCol = (c, s) => [c[0] * s, c[1] * s, c[2] * s];

  // Natural island height (house-local pre-enlarge coords), shaped like
  // Nn: ellipse shore falloff with noise, bank bumps, capped at 2.29.
  function naturalHeight(lx, lz) {
    const erx = lx < -.4 ? 8.8 : 9.3;
    let e = Math.sqrt(((lx + .4) / erx) ** 2 + ((lz + .3) / 6.1) ** 2);
    e += .076 * noise2(lx * .85, lz * .85, 4) + .035 * noise2(lx * 2, lz * 2, 0) + .032 * Math.sin(lx * 1.7 + lz * .4);
    e += .48 * gauss(lx + .65, lz - 3.65, 2.03, 1.65) - .18 * gauss(lx - 3.2, lz - 3.3, 1.5, 1.75);
    e += .10 * gauss(lx - 6, lz - 2.3, 1, 1.2);
    let h = -.38 + .85 * smoothDown(1.102, .83, e);
    h += smoothDown(1.1, .74, e) * (.125 * noise2(lx * 1.2, lz * 1.1, 0) + .046 * noise2(lx * 3, lz * 3, 0) + .145 * Math.cos(lx * 1.06 + lz * .6) + .13 * Math.sin(lz * 1.5 - lx * .7));
    h += .28 * gauss(lx + 6, lz + .9, 1.6, 2.3) + .34 * gauss(lx - 4, lz + .6, 1.55, 1.82);
    h += 1.18 * gauss(lx + .16, lz + 1.34, 2.25, 1.65) + .37 * gauss(lx - .25, lz + 1.22, 1.04, .95);
    return Math.min(h, 2.29);
  }
  // The house clearing: natural ground blended to the .78 terrace level
  // inside the compound's plateau (west edge pulled in so real water
  // separates the two islands at the bridge), plus the descending dock path.
  function plateauWeight(lx, lz) {
    const dz = lz + .3;
    let rz = dz > 0 ? 5.6 : 5.3;
    if (dz > 0) rz += .75 * (1 - sm01((Math.abs(lx + 1.1) - 2.6) / 1.3)); // expanded front apron
    const ax = Math.abs(lx + .4), hw = lx < -.4 ? 6.8 : 6.9; // west terrace reaches the bridge landing
    return (1 - sm01((ax - hw) / 1.4)) * (1 - sm01((Math.abs(dz) - rz) / 1.4));
  }
  function gradedGroundY(lx, lz) {
    const und = .06 * noise2(lx * .45 + 9, lz * .45 - 3, 5) * sm01((Math.hypot(lx + .4, lz + .3) - 3) / 3);
    let h = lerpN(naturalHeight(lx, lz), .78 + und, plateauWeight(lx, lz));
    if (lz > 4.2 && lz < 7.6) {
      // the ramp spans the whole width of the steps and stays below their treads
      const cw = (1 - sm01(Math.max(-1.8 - lx, lx - .3) / .5)) * sm01((lz - 4.2) / .5) * (1 - sm01((lz - 7.1) / .5));
      h = lerpN(h, lerpN(.78, .16, sm01((lz - 4.6) / 2)), cw);
    }
    return h;
  }
  const dockTopY = Math.min(gradedGroundY(-1.1, 6.45) + .39, .36);

  // Terrain grid like N1: sandy-to-grey vertex colour by height + noise.
  // The full sheet is emitted and its perimeter is skirted below the
  // waterline, so the lakebed edge never opens a see-through gap.
  // Path corridors (local coords), the island-2 counterpart of N1's `go`
  // point list: every stepping-stone route is registered here so the
  // grass/flower/fern scatter rejects seeds on the path (N1's io() rule),
  // and gravel grit is scattered along the beds. eastBackPts is the single
  // source for both the exclusion corridor and the stone boxes below.
  const eastBackPts = [[2.30,4.90],[3.10,4.85],[3.85,4.60],[4.45,4.15],[4.90,3.55],[5.15,2.85],[5.25,2.05],[5.25,1.20],[5.20,0.35],[5.10,-0.55],[5.00,-1.45],[4.90,-2.35],[4.80,-3.25],[4.55,-4.05],[4.05,-4.70],[3.35,-5.15],[2.55,-5.45],[1.75,-5.60],[1.05,-5.68],[0.55,-5.68]];
  const pathLines = [
    [[-1.1,2.95],[-1.1,3.55],[-1.1,4.15],[-1.08,4.75],[-1.06,5.30],[-1.08,5.80],[-1.1,6.35],[-1.1,6.9]], // courtyard -> straight south path -> front dock
    [[-1.06,5.30],[-0.35,5.18],[0.35,5.08],[1.05,5.00],[1.70,4.92],[2.30,4.90]], // dock path -> garden -> back path
    [[-6.55,1.22],[-6.05,1.55],[-5.3,1.95],[-4.45,2.3],[-3.45,2.55],[-2.65,2.64],[-1.9,2.82],[-1.38,3.02],[-1.1,3.2]], // bridge landing -> courtyard path
    eastBackPts, // garden east edge -> east side -> gate -> back fishing dock
  ];
  const segDist2 = (x, z, ax, az, bx, bz) => { const dx = bx-ax, dz = bz-az, L = dx*dx+dz*dz; let t = L ? ((x-ax)*dx+(z-az)*dz)/L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = ax+dx*t-x, ez = az+dz*t-z; return ex*ex+ez*ez; };
  const distPath = (x, z) => { let m = 1e9; for (const line of pathLines) for (let i = 0; i < line.length-1; i++) { const d = segDist2(x, z, line[i][0], line[i][1], line[i+1][0], line[i+1][1]); if (d < m) m = d; } return Math.sqrt(m); };
  const rockCentres = []; // [x, z, sx, sz, topY] planting clearances, like N1's n0
  // paving that must stay walkable [x0, x1, z0, z1]: no rocks or plants on it
  const walkways = [
    [-3.75, 1.55, 2.05, 3.66],   // courtyard behind the gate
    [-1.78, -.42, 3.6, 4.2],     // paved crossing up to the gate
    [-1.85, -.35, 5.9, 6.75],    // steps down to the boat yard
  ];
  const onWalkway = (x, z, pad = 0) => walkways.some(r => x > r[0] - pad && x < r[1] + pad && z > r[2] - pad && z < r[3] + pad);
  {
    const tb = new Builder();
    tb.kind = 1;
    const cols = 240, rows = 156, x0 = -10.8, x1 = 10.8, z0 = -7.0, z1 = 7.0;
    const heights = new Float32Array((cols + 1) * (rows + 1));
    for (let rI = 0; rI <= rows; rI++) for (let cI = 0; cI <= cols; cI++)
      heights[rI * (cols + 1) + cI] = gradedGroundY(x0 + (x1 - x0) * cI / cols, z0 + (z1 - z0) * rI / rows);
    const sand = color(13811615), rockGrey = color(5792297);
    for (let rI = 0; rI <= rows; rI++) for (let cI = 0; cI <= cols; cI++) {
      const lx = x0 + (x1 - x0) * cI / cols, lz = z0 + (z1 - z0) * rI / rows;
      const i = rI * (cols + 1) + cI, h = heights[i];
      const hl = heights[rI * (cols + 1) + Math.max(cI - 1, 0)], hr = heights[rI * (cols + 1) + Math.min(cI + 1, cols)];
      const hu = heights[Math.max(rI - 1, 0) * (cols + 1) + cI], hd = heights[Math.min(rI + 1, rows) * (cols + 1) + cI];
      const nrm = point(hl - hr, .12, hu - hd).normalize();
      const ct = clamp01((h + noise2(lx * 3, lz * 3, 0) * .128 - .072) / .19);
      const colr = scaleCol(mixCol(sand, rockGrey, ct), .92 + .25 * noise2(lx * 2, lz * 2, 0));
      const f = tb.vert(point(X + lx, h, lz), nrm, colr);
      if (cI > 0 && rI > 0) tb.quad(f - cols - 2, f - 1, f, f - cols - 1);
    }
    // Perimeter skirt: the sheet edge drops well below the waterline so no
    // see-through gap opens between the lakebed edge and the shore at
    // grazing camera angles (the old -.28 contour cut left an open edge).
    {
      const skirtCol = scaleCol(color(0x5a6058), .88);
      const strip = idxs => {
        let prev = null;
        for (const vi of idxs) {
          const lx = x0 + (x1 - x0) * (vi % (cols + 1)) / cols;
          const lz = z0 + (z1 - z0) * Math.floor(vi / (cols + 1)) / rows;
          const h = heights[vi];
          const nrm = point(lx + .4, .08, lz + .3).normalize();
          const top = tb.vert(point(X + lx, h, lz), nrm, skirtCol);
          const bot = tb.vert(point(X + lx, Math.min(h, -1.05), lz), nrm, skirtCol);
          if (prev) tb.quad(prev[0], prev[1], bot, top);
          prev = [top, bot];
        }
      };
      const topRow = [], botRow = [], leftCol = [], rightCol = [];
      for (let cI = 0; cI <= cols; cI++) { topRow.push(cI); botRow.push(rows * (cols + 1) + cI); }
      for (let rI = 0; rI <= rows; rI++) { leftCol.push(rI * (cols + 1)); rightCol.push(rI * (cols + 1) + cols); }
      strip(topRow); strip(rightCol); strip(botRow.reverse()); strip(leftCol.reverse());
    }
    // Rocks ported from the first island's real qn/N1 construction in app.txt:
    // unit icosphere triangle soups (F1 = IcosahedronGeometry(1,[0,1,2,4,8,12])),
    // signed-power shaping |v|^f (f .53-.94, .29 when flat), per-rock shear,
    // three-octave value-noise displacement (Ae/Xs), crease crumple for large
    // rocks, face normals lerped .36 toward the sphere normal, one pigment
    // per rock from the zi palette. Placements mirror N1's rules.
    tb.kind = 2; tb.delay = 0;
    const rockPalette = [10527379, 10392708, 11643552, 9278098, 8947064, 12235943, 10590867];
    const pickRockCol = () => rockPalette[Math.floor(prng() * rockPalette.length)];
    // === ROCKPORT START === (mirrored in .preview/rock-compare.mjs)
    const rockHash = (n2, t2, e2) => {
      let i = Math.imul(n2, 1619) + Math.imul(t2, 31337) + Math.imul(e2, 6971);
      i = i << 13 ^ i;
      return (Math.imul(i, Math.imul(Math.imul(i, i), 15731) + 789221) + 1376312589 & 2147483647) / 1073741824 - 1;
    };
    const rockNoise = (x, y, z = 0) => {
      const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
      const fx = x - i, fy = y - j, fz = z - k;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
      const L = (a, b, t) => a + (b - a) * t;
      const c = (u) => L(L(rockHash(i, j, u), rockHash(i + 1, j, u), sx),
        L(rockHash(i, j + 1, u), rockHash(i + 1, j + 1, u), sx), sy);
      return L(c(k), c(k + 1), sz);
    };
    const rockSoups = [];
    {
      const t = (1 + Math.sqrt(5)) / 2;
      const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
        .map(v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; });
      const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
                 [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
      const soupFor = (detail) => {
        const n = detail + 1, out = [];
        const gridPt = (A, B, C, i, j) => {
          let x = A[0] + (B[0] - A[0]) * i / n + (C[0] - A[0]) * j / n;
          let y = A[1] + (B[1] - A[1]) * i / n + (C[1] - A[1]) * j / n;
          let z = A[2] + (B[2] - A[2]) * i / n + (C[2] - A[2]) * j / n;
          const l = Math.hypot(x, y, z) || 1;
          return [x / l, y / l, z / l];
        };
        const pushTri = (a, b, c) => {
          const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
          const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
          const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
          const gx = a[0] + b[0] + c[0], gy = a[1] + b[1] + c[1], gz = a[2] + b[2] + c[2];
          if (cx * gx + cy * gy + cz * gz < 0) out.push(...a, ...c, ...b);
          else out.push(...a, ...b, ...c);
        };
        for (const [ia, ib, ic] of F) {
          const A = V[ia], B = V[ib], C = V[ic];
          for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
            const p00 = gridPt(A, B, C, i, j), p10 = gridPt(A, B, C, i + 1, j), p01 = gridPt(A, B, C, i, j + 1);
            pushTri(p00, p10, p01);
            if (j < n - i - 1) pushTri(p10, gridPt(A, B, C, i + 1, j + 1), p01);
          }
        }
        return out;
      };
      for (const d of [0, 1, 2, 4, 8, 12]) rockSoups.push(soupFor(d));
    }
    function rockQn(b, cen, e, rot, hex, disp = .18, level = 3, flat = false) {
      const soup = rockSoups[level];
      const c = prange(0, 100), u = prange(-.18, .18), f = flat ? .29 : prange(.53, .94);
      const hcol = color(hex, prange(.84, 1.09));
      const shap = v => Math.sign(v) * Math.pow(Math.abs(v), f);
      const crumple = e.x > .39 && !flat;
      const cs = Math.cos(rot), sn = Math.sin(rot);
      const P = [], N = [];
      for (let m = 0; m < soup.length; m += 3) {
        const gx = soup[m], gy = soup[m + 1], gz = soup[m + 2];
        const d = 1 + disp * (rockNoise(gx * 1.8 + c, gy * 1.85, gz * 1.8)
          + .52 * rockNoise(gx * 4, gy * 4 + c, gz * 4)
          + .25 * rockNoise(gx * 9, gy * 8, gz * 9 + c));
        let mx = (shap(gx) + u * gy) * d;
        let my = (shap(gy) + gx * u * (flat ? 0 : .72)) * d;
        let mz = shap(gz) * d;
        if (crumple) {
          const S = my - .19 * mx + .14 * mz;
          const yy = rockNoise(mx * 3.3, S * 7.1 + c, mz * 3.6);
          const A = Math.abs(rockNoise(mx * 2.6 + c, S * 3.6, mz * 2.5));
          const pin = clamp01((.17 - A) / .17), ps = pin * pin * (3 - 2 * pin);
          const D = 1 - .096 * ps + .075 * yy + .039 * rockNoise(mx * 13, S * 19, mz * 12);
          const nx2 = (mx + .107 * S + .045 * yy) * D;
          const nz2 = (mz + .023 * yy) * D;
          const ny2 = (my + .045 * rockNoise(mx * 6, S * 3, mz * 5)) * D;
          mx = nx2; my = ny2; mz = nz2;
        }
        const px = mx * e.x, py = my * e.y, pz = mz * e.z;
        P.push(point(cen.x + px * cs + pz * sn, cen.y + py, cen.z - px * sn + pz * cs));
        let nx = gx / e.x, ny = gy / e.y, nz = gz / e.z;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        N.push([nx * cs + nz * sn, ny, -nx * sn + nz * cs]);
        if (P.length === 3) {
          const ax = P[1].x - P[0].x, ay = P[1].y - P[0].y, az = P[1].z - P[0].z;
          const bx = P[2].x - P[0].x, by = P[2].y - P[0].y, bz = P[2].z - P[0].z;
          let fx = ay * bz - az * by, fy = az * bx - ax * bz, fz = ax * by - ay * bx;
          const fl = Math.hypot(fx, fy, fz) || 1;
          fx /= fl; fy /= fl; fz /= fl;
          const base = b.n, blend = flat ? .12 : .36;
          for (let k = 0; k < 3; k++) {
            let vx = fx + (N[k][0] - fx) * blend, vy = fy + (N[k][1] - fy) * blend, vz = fz + (N[k][2] - fz) * blend;
            const vl = Math.hypot(vx, vy, vz) || 1;
            b.vert(P[k], point(vx / vl, vy / vl, vz / vl), hcol);
          }
          b.tri(base, base + 1, base + 2);
          P.length = 0; N.length = 0;
        }
      }
    }
    // === ROCKPORT END ===
    function rockAt(lx, cy, lz, sx, sy, sz, rot, hex, disp, level, flat, register = false) {
      // fine gravel may lie on a path; anything bigger must not
      const size = Math.max(sx, sz);
      if (size > .08 && onWalkway(lx, lz, size * .8)) return;
      rockQn(tb, point(X + lx, cy, lz), { x: sx, y: sy, z: sz }, rot, hex, disp, level, flat);
      if (register) rockCentres.push([lx, lz, sx, sz, cy + sy * 1.15]);
    }
    // hand-placed feature rocks clustered the way N1 clusters its placed
    // list (monument base, west-shore group, path rocks): two detail-5
    // backdrop giants, the rest .45-.95 like N1's sx distribution, grouped
    // at the NW shore, the bridge landing and the east/north banks --
    // none inside the house clearing
    for (const [fx, fz, fsx, fsy, fsz, lvl] of [
      [-8.1, -3.4, 1.25, .95, 1.1, 5], [-7.4, -2.2, .8, .6, .75, 4], [-8.5, -1.6, .65, .5, .6, 4],
      [-7.9, 3.05, .9, .65, .8, 4], [-7.3, 3.2, .6, .45, .6, 4], [-8.15, -.55, .55, .5, .55, 4],
      [8.35, -2.7, 1.2, .85, 1.0, 5], [7.55, 3.55, .62, .44, .55, 4],
      [8.4, -.4, .7, .55, .65, 4], [7.6, -3.1, .55, .42, .55, 4],
      [5.5, -5.4, .8, .52, .7, 4], [-1.8, -5.0, .7, .5, .65, 4], [-5.2, -4.6, .8, .55, .7, 4],
      [3.85, 2.95, .5, .38, .45, 4], [-2.5, 6.3, .5, .35, .5, 4],
    ]) rockAt(fx, gradedGroundY(fx, fz) + fsy * .15, fz, fsx, fsy, fsz, prange(0, 6.28), pickRockCol(), .215, lvl, false, true);
    // shoreline ring on the far arc only, like N1 (its 67 ring rocks cover
    // the far half; the near shore is sand, path and pebbles meeting the
    // water naturally). Count scaled by shore length at lower density so
    // the edge stays mostly terrain, rocks in broken clusters.
    for (let k = 0; k < 54; k++) {
      const a = prange(Math.PI, Math.PI * 2); // sin(a) <= 0: far half
      const rr = prange(.88, Math.cos(a) < 0 ? 1.0 : 1.04);
      const px = -.4 + Math.cos(a) * (Math.cos(a) < 0 ? 8.4 : 9.3) * rr;
      const pz = -.3 + Math.sin(a) * 6.1 * rr;
      const s = prange(.18, .73);
      if (distPath(px, pz) < .65) continue;
      rockAt(px, gradedGroundY(px, pz) - s * .2, pz, s, s * prange(.56, 1.3), s * prange(.5, 1.1), a, pickRockCol(), .215, 2, false, true);
    }
    // keep loose pebbles out of the house footprint/courtyard gravel, the
    // same clearances Cm's planting uses (plantRects are defined below)
    const rockClearRects = [[-4.6, 3.4, -4.05, -1.45], [-4.6, -2.6, -1.95, 2.55], [1.5, 3.4, -1.95, 1.05], [0.3, 3.4, 1.5, 3.65], [-3.1, 2.0, -1.95, 2.7], [0.15, 3.65, 3.4, 4.9], [-4.15, 1.95, 4.05, 6.15]];
    const inRockRect = (x, z) => rockClearRects.some(r => x > r[0] && x < r[1] && z > r[2] && z < r[3]);
    // pebbles in the shallows band, N1's exact rejection rule (450 -> 700 attempts)
    for (let k = 0; k < 700; k++) {
      const px = prange(-9.6, 9.6), pz = prange(-6.3, 6.3);
      const h = gradedGroundY(px, pz);
      if (h < -.18 || h > .30 || (h > .14 && prng() < .76) || inRockRect(px, pz) || distPath(px, pz) < .28) continue;
      const s = prange(.05, .26);
      rockAt(px, h, pz, s, s * prange(.35, .82), s * prange(.46, .95), prange(0, 6), pickRockCol(), .24, 1, false);
    }
    // flat-topped path-edge slabs (N1's 15): small fixed sy, detail 3
    const slabCols = [12169885, 14075818, 10064258];
    const slabAt = (x, z) => {
      const gy = gradedGroundY(x, z);
      if (gy < .02) return;
      rockAt(x, gy - .068, z, prange(.149, .238), .126, prange(.156, .227), prange(-.43, .43),
        slabCols[Math.floor(prng() * 3)], .125, 3, false, true);
    };
    for (let z = 3.1; z < 6.2; z += .5) {
      slabAt(-1.1 - prange(.55, .85), z + prange(-.1, .1));
      slabAt(-1.1 + prange(.55, .85), z + prange(-.1, .1));
    }
    for (let t = 0; t <= 1.001; t += .2) {
      slabAt(-6.55 + 2.1 * t - .5, 1.22 + 1.08 * t - .4);
      slabAt(-6.55 + 2.1 * t + .45, 1.22 + 1.08 * t + .45);
    }
    // flattened bank boulders (N1's moss list): sy .21-.36 of sx, detail 3
    for (const [mx, mz, ms] of [[-7.7, 2.9, .7], [6.15, -3.75, .72], [-8.3, -2.7, .65], [4.5, -5.7, .6], [-2.6, -5.5, .65], [7.1, -.6, .6], [6.05, 4.85, .55], [7.45, 4.95, .6]])
      rockAt(mx, gradedGroundY(mx, mz) + ms * .1, mz, ms, ms * prange(.21, .36), ms * .56, prange(0, 6.28), pickRockCol(), .191, 3, false, true);
    // grey-green shore slabs (N1's west-shore list palette), detail 3
    for (const [mx, mz, ms] of [[-7.6, .1, .32], [-7.8, 2.2, .26], [-7.3, 3.0, .3], [-7.9, -.9, .28], [-7.6, -1.9, .24], [-7.4, 3.4, .27], [5.8, 3.4, .3], [6.3, -2.2, .26]])
      rockAt(mx, gradedGroundY(mx, mz) + ms * .2, mz, ms, ms * prange(.5, .8), ms * prange(.7, 1.1), prange(0, 6.28),
        [9607053, 9803666, 11775910][Math.floor(prng() * 3)], .25, 3, false);
    // pebble clusters (N1's 11 sites x 25, detail 1): size .035+.199*rand^3
    for (const [cx2, cz2] of [[-8.0, -2.3], [-7.7, -.3], [-7.6, 3.9], [4.6, 2.8], [6.2, 3.2], [5.6, -3.8], [-1.8, 6.0], [3.2, -5.4]])
      for (let k = 0; k < 25; k++) {
        const px = cx2 + prange(-.56, .56), pz = cz2 + prange(-.31, .42);
        if (inRockRect(px, pz) || distPath(px, pz) < .45) continue;
        const s = .035 + .199 * Math.pow(prng(), 3);
        rockAt(px, Math.max(gradedGroundY(px, pz), -s * .48), pz, s, s * prange(.42, .92), s * .73, prange(0, 6), pickRockCol(), .16, 1, false);
      }
    // path grit (N1's 175 detail-0 pebbles along the south path)
    for (let k = 0; k < 160; k++) {
      const px = prange(-1.9, -.3), pz = prange(4.3, 7.2);
      const h = gradedGroundY(px, pz);
      if (h < -.09 || h > .24 || inRockRect(px, pz)) continue;
      const s = .011 + .069 * Math.pow(prng(), 3);
      rockAt(px, h, pz, s, s * .52, s * .773, prange(0, 6), pickRockCol(), .09, 0, false);
    }
    // gravel grit along the path beds (N1's south-path grit, on the lines)
    for (const line of pathLines) for (let si = 0; si < line.length - 1; si++) {
      const [ax, az] = line[si], [bx, bz] = line[si + 1];
      const cnt = Math.max(2, Math.round(Math.hypot(bx - ax, bz - az) * 10));
      for (let k = 0; k < cnt; k++) {
        const t = prng();
        const px = ax + (bx - ax) * t + prange(-.3, .3), pz = az + (bz - az) * t + prange(-.3, .3);
        const h = gradedGroundY(px, pz);
        if (h < -.05 || h > 1.2) continue;
        const s = prange(.02, .075);
        rockAt(px, h, pz, s, s * prange(.4, .8), s * prange(.5, .9), prange(0, 6), pickRockCol(), .16, 1, false);
      }
    }
    const terrainMesh = tb.mesh(material);
    enlargeIsland(terrainMesh.geometry);
    addChunked(terrainMesh, 7);
  }

  // The flowering tree: the first island's tree mirrored to the house's
  // east bank, re-seated so its trunk base sits .08 under the new ground.
  // G16 (Round 5): share the island-1 tree GEOMETRY instead of baking a
  // ~66 MB clone — the whole baked chain (mirror+scale+shift, then
  // enlargeIsland) collapses to one mesh transform:
  //   world = T(X + shift[0]*S, height*S, shift[1]*S) ∘ Scale(-s, s, s),
  //   s = factor * islandSize.
  // Chunked like addChunked (world XZ cells) but chunk geometries SHARE the
  // source attribute buffers (one GPU upload) with partitioned indices, so
  // culling granularity is preserved. Known artifact: the shared `flex`
  // attribute means island-1 stem bending mirrors on island 2 (optimize.md
  // §12, R5-3). Sway offsets are object-space in the garden shader, so the
  // mirror reproduces the baked clone's motion exactly.
  function copyGardenMesh(source, factor, height, shift) {
    const s = factor * islandSize;
    const px = X + shift[0] * islandSize, py = height * islandSize, pz = shift[1] * islandSize;
    const srcGeo = source.geometry;
    const srcPos = srcGeo.getAttribute('position');
    const pInter = srcPos.isInterleavedBufferAttribute;
    const pArr = pInter ? srcPos.data.array : srcPos.array;
    const pOff = pInter ? srcPos.offset : 0;
    const pStride = pInter ? srcPos.data.stride : srcPos.itemSize;
    const srcIndex = srcGeo.index.array;
    const cell = 6;
    const buckets = new Map();
    const triCount = srcIndex.length / 3;
    for (let t = 0; t < triCount; t++) {
      const a = srcIndex[t * 3], b = srcIndex[t * 3 + 1], c = srcIndex[t * 3 + 2];
      const cx = px - ((pArr[pOff + a * pStride] + pArr[pOff + b * pStride] + pArr[pOff + c * pStride]) / 3) * s;
      const cz = pz + ((pArr[pOff + a * pStride + 2] + pArr[pOff + b * pStride + 2] + pArr[pOff + c * pStride + 2]) / 3) * s;
      const key = Math.floor(cx / cell) + ',' + Math.floor(cz / cell);
      let bucket = buckets.get(key);
      if (!bucket) buckets.set(key, bucket = []);
      bucket.push(a, b, c);
    }
    if (!srcGeo.boundingSphere) srcGeo.computeBoundingSphere();
    const ChunkGeo = srcGeo.constructor;
    for (const tris of buckets.values()) {
      const g = new ChunkGeo();
      for (const name of Object.keys(srcGeo.attributes)) g.setAttribute(name, srcGeo.getAttribute(name));
      g.setIndex(tris);
      // Local-space bounds from this chunk's vertices (mesh transform does the rest).
      let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1e9, mxy = -1e9, mxz = -1e9;
      for (const vi of new Set(tris)) {
        const o = pOff + vi * pStride;
        const vx = pArr[o], vy = pArr[o + 1], vz = pArr[o + 2];
        if (vx < mnx) mnx = vx; if (vx > mxx) mxx = vx;
        if (vy < mny) mny = vy; if (vy > mxy) mxy = vy;
        if (vz < mnz) mnz = vz; if (vz > mxz) mxz = vz;
      }
      g.boundingSphere = srcGeo.boundingSphere.clone();
      g.boundingSphere.center.set((mnx + mxx) / 2, (mny + mxy) / 2, (mnz + mxz) / 2);
      const ddx = (mxx - mnx) / 2, ddy = (mxy - mny) / 2, ddz = (mxz - mnz) / 2;
      g.boundingSphere.radius = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz) + 2;
      const mesh = new source.constructor(g, source.material);
      mesh.scale.set(-s, s, s);
      mesh.position.set(px, py, pz);
      mesh.castShadow = source.castShadow;
      mesh.receiveShadow = source.receiveShadow;
      scene.add(mesh);
    }
    return source;
  }
  copyGardenMesh(tree, scale, gradedGroundY(6.7, -2.9) - .08 - 1.22 * scale, [5.55, -1.57]);

  // Planting generated like Cm on the new ground: dense grass tufts with a
  // noise tint field and rock clearances, curated + random flower clusters,
  // fern fans, and lily pads in the shallows.
  const garden = new DetailedBuilder();
  let gardenSeed = 927341;
  const gardenRandom = () => ((gardenSeed = (gardenSeed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const grange = (a, b) => a + (b - a) * gardenRandom();
  const plantRects = [
    [-4.6, 3.4, -4.05, -1.45],   // north range + terrace
    [-4.6, -2.6, -1.95, 2.55],   // west wing
    [1.5, 3.4, -1.95, 1.05],     // east wing
    [0.3, 3.4, 1.5, 3.65],       // pavilion + deck
    [-3.1, 2.0, -1.95, 2.7],     // courtyard + south walk
    [0.15, 3.65, 3.4, 4.9],      // dry stream gravel
    [-4.15, 1.95, 4.05, 6.15],   // front gate apron
    [5.45, 7.55, 2.95, 4.85],      // sakura garden base
  ];
  const inPlantRect = (x, z) => onWalkway(x, z) || plantRects.some(r => x > r[0] && x < r[1] && z > r[2] && z < r[3]);
  const inRock = (x, z, y) => rockCentres.some(([rx, rz, rsx, rsz, top]) =>
    top > y + .06 && ((x - rx) / rsx) ** 2 + ((z - rz) / rsz) ** 2 < .63);
  const tintA = color(6128677), tintB = color(11843144);
  garden.kind = 5;
  for (let i = 0, grassAttempts = Math.round(155000 * grassScale); i < grassAttempts; i++) {
    const lx = grange(-9.7, 9.7), lz = grange(-6.3, 6.3);
    const y = gradedGroundY(lx, lz);
    if (y < .006 || y > 1.78 || inPlantRect(lx, lz)) continue;
    if (distPath(lx, lz) < .38) continue;   // keep every path corridor clean, like N1's io() rule
    if (lx > -9.4 && lx < -6.6 && Math.abs(lz - 1.16) < .85) continue;   // under the bridge span
    if (inRock(lx, lz, y)) continue;
    const bh = grange(.095, .235) + noise2(lx * 2.6, lz * 2.6, 0) * .079;
    const tint = mixCol(tintA, tintB, clamp01((noise2(lx * 1.38, lz * 1.38, 2) + .7) / 1.6) * .6);
    const f0 = gardenRandom() * Math.PI * 2;
    for (let j = 0; j < 6; j++) {
      const m = j * 2.39 + f0;
      grassBlade(garden, point(X + lx + Math.cos(m) * grange(.006, .062), y - .021, lz + Math.sin(m) * grange(.006, .062)),
        bh * grange(.41, 1.32), m, scaleCol(tint, grange(.73, 1.13)));
    }
  }
  // curated dense tufts along garden edges (island-1 density, kept
  // natural): taller blades in loose patches at path borders, terrace
  // corners and under the trees, kept off paths and stone
  {
    const tuftSpots = [[5.2,3.4],[7.8,4.4],[6.3,5.3],[-5.2,3.5],[-6.0,-2.0],[-5.9,-3.0],[4.4,-4.5],[-4.9,-4.2],[2.7,-5.3],[-3.4,4.5],[1.6,4.4],[-4.5,5.6],[3.2,3.9],[-1.8,-4.6],[5.6,-1.8]];
    for (const [tx, tz] of tuftSpots) for (let i = 0; i < 30; i++) {
      const lx = tx + grange(-.85, .85), lz = tz + grange(-.85, .85);
      const y = gradedGroundY(lx, lz);
      if (y < .006 || y > 1.78 || inPlantRect(lx, lz) || inRock(lx, lz, y) || distPath(lx, lz) < .34) continue;
      const bh = grange(.16, .34) + noise2(lx * 2.6, lz * 2.6, 0) * .06;
      const tint = mixCol(tintA, tintB, clamp01((noise2(lx * 1.38, lz * 1.38, 2) + .7) / 1.6) * .6);
      const f0 = gardenRandom() * Math.PI * 2;
      for (let j = 0; j < 8; j++) {
        const m = j * 2.39 + f0;
        grassBlade(garden, point(X + lx + Math.cos(m) * grange(.006, .07), y - .021, lz + Math.sin(m) * grange(.006, .07)),
          bh * grange(.45, 1.3), m, scaleCol(tint, grange(.7, 1.18)));
      }
    }
  }
  // flower clusters: curated along the paths and banks, plus random drifts
  const gc = [16734085, 16751535, 16767592, 16775398, 16775935, 15418755, 16757556, 15392767];
  const flowerCentres = [[-4.9, 1.9], [-4.4, 2.7], [-3.2, 3.1], [-1.8, 3.3], [3.9, 2.9], [4.3, -1.2], [4.0, -3.4], [-5.4, -2.2], [-5.2, 3.2], [2.2, 5.2], [-1.9, 4.9], [5.6, .6], [-6.3, -.6], [1.5, -4.6], [3.9, 4.3], [-5.0, -3.6], [5.5, 2.2], [6.8, 3.4], [-6.0, 3.0], [4.6, 4.6], [-2.6, 6.3], [0.8, 6.6], [3.4, -5.3], [-5.8, -4.4], [6.2, -.8], [-3.8, -4.9]];
  for (let i = 0; i < 84; i++) flowerCentres.push([grange(-8.5, 8.5), grange(-5.2, 5.2)]);
  for (const [fx, fz] of flowerCentres) {
    const n = Math.floor(grange(8, 22));
    for (let o = 0; o < n; o++) {
      const a = gardenRandom() * Math.PI * 2, rr = grange(.01, .58);
      const px = fx + Math.cos(a) * rr, pz = fz + Math.sin(a) * rr;
      const y = gradedGroundY(px, pz);
      if (y < .028 || y > 1.61 || inPlantRect(px, pz) || inRock(px, pz, y) || distPath(px, pz) < .38) continue;
      if (px > -9.4 && px < -6.6 && Math.abs(pz - 1.16) < .9) continue;   // under the bridge span
      flower(garden, point(X + px, y - .028, pz), grange(.145, .41), grange(.026, .066),
        gc[Math.floor(gardenRandom() * gc.length)]);
    }
  }
  // fern fans: curated at the terrace corners, then scattered like Cm's 330
  function fernFan(lx, lz) {
    const y = gradedGroundY(lx, lz);
    if (y < -.016 || y > 1.7 || inPlantRect(lx, lz) || inRock(lx, lz, y) || distPath(lx, lz) < .48) return;
    if (lx > -9.4 && lx < -6.6 && Math.abs(lz - 1.16) < .9) return;   // under the bridge span
    const root = point(X + lx, y - .014, lz);
    garden.kind = 5; garden.root = root;
    const lcol = color([9480503, 5472040, 4878117, 9808168][Math.floor(gardenRandom() * 4)], grange(.74, 1.09));
    for (let c = 0; c < 11; c++) {
      const u = c * 2.4, w = grange(.029, .066);
      garden.leaf(root, point(Math.sin(u) * grange(.12, .39), grange(.11, .3), Math.cos(u) * grange(.12, .39)),
        point(Math.cos(u) * w, grange(.029, .066), -Math.sin(u) * w), scaleCol(lcol, .46), lcol, grange(.073, .128));
    }
  }
  for (const [fx, fz] of [[-4.75, -1.2], [-4.75, 2.2], [3.6, -2.0], [3.8, 1.35], [-1.3, 5.3], [1.3, 5.4], [-4.95, 2.5], [3.9, 2.6], [-5.9, -3.4], [5.3, 4.6], [6.9, 5.2], [-5.3, -3.8], [2.8, -5.0], [-6.2, 1.2]]) fernFan(fx, fz);
  for (let i = 0; i < 470; i++) fernFan(grange(-9.2, 9.2), grange(-5.9, 5.9));
  // mushrooms in the damp shade, like Cm's o0 fans near the waterline:
  // pale fan caps clustered at tree bases and the north bank
  function mushroom(lx, lz, s) {
    const y = gradedGroundY(lx, lz);
    if (y < -.03 || y > 1.6 || inPlantRect(lx, lz) || inRock(lx, lz, y) || distPath(lx, lz) < .4) return;
    const base = point(X + lx, y - .012, lz);
    garden.root = base; garden.kind = 8;
    const up = point(grange(-.11, .11), 1, grange(-.1, .1)).normalize();
    const a0 = gardenRandom() * Math.PI * 2;
    const mcol = scaleCol(color([8232511, 9087288, 5802819, 8361780, 9743438][Math.floor(gardenRandom() * 5)]), grange(.83, 1.23));
    const centre = garden.vert(base, up, scaleCol(mcol, .76));
    let prev = -1;
    for (let o = 0; o <= 18; o++) {
      const ang = a0 + o / 18 * Math.PI * 2, rr = s * grange(.94, 1.065);
      const px = base.x + Math.cos(ang) * rr, pz = base.z + Math.sin(ang) * rr;
      const py = base.y + s * grange(.024, .139) - ((px - base.x) * up.x + (pz - base.z) * up.z) * up.y;
      const c = garden.vert(point(px, py, pz), up, scaleCol(mcol, grange(.92, 1.12)), 1);
      if (prev >= 0) garden.tri(centre, prev, c);
      prev = c;
    }
    garden.kind = 5;
  }
  for (const [mx, mz] of [[5.9,3.3],[6.8,4.3],[5.7,4.7],[-5.3,3.2],[-5.8,-2.8],[-3.6,-4.3],[1.2,-4.9],[4.2,-4.4],[-4.6,-3.5],[2.2,5.9]])
    for (let i = 0; i < 4; i++) mushroom(mx + grange(-.5, .5), mz + grange(-.5, .5), grange(.05, .16));
  for (let i = 0; i < 46; i++) mushroom(grange(-8.6, 8.6), grange(-5.6, 5.6), grange(.04, .15));
  // lily pads in the shallows, like Cm's o0 fans at the waterline points
  function lilyPad(base, r) {
    garden.root = base; garden.kind = 8;
    const greens = [8232511, 9087288, 5802819, 8361780, 9743438];
    const s = scaleCol(color(greens[Math.floor(gardenRandom() * greens.length)]), grange(.63, 1.02));
    const up = point(grange(-.11, .11), 1, grange(-.1, .1)).normalize();
    const a0 = gardenRandom() * Math.PI * 2;
    const centre = garden.vert(base, up, scaleCol(s, .76));
    let prev = -1;
    for (let o = 0; o <= 18; o++) {
      const ang = a0 + o / 18 * Math.PI * 2, rr = r * grange(.94, 1.065);
      const px = base.x + Math.cos(ang) * rr, pz = base.z + Math.sin(ang) * rr;
      const py = base.y + r * grange(.024, .139) - ((px - base.x) * up.x + (pz - base.z) * up.z) * up.y;
      const c = garden.vert(point(px, py, pz), up, scaleCol(s, grange(.92, 1.12)), 1);
      if (prev >= 0) garden.tri(centre, prev, c);
      prev = c;
    }
  }
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2 + grange(-.18, .18);
    let px = 0, pz = 0, ok = false;
    for (let s2 = 1; s2 > .72; s2 -= .02) {
      px = Math.cos(a) * 9.6 * s2; pz = Math.sin(a) * 6.3 * s2;
      const y = gradedGroundY(px, pz);
      if (y <= .01 && y >= -.3) { ok = true; break; }
    }
    if (!ok || distPath(px, pz) < .8 || (px > -.3 && px < 2.9 && pz < -4.2)) continue;
    lilyPad(point(X + px, grange(.012, .031), pz), grange(.042, .178));
    if (gardenRandom() < .105)
      flower(garden, point(X + px, .02, pz), grange(.04, .147), grange(.073, .133),
        [16745643, 16757454, 16774382][Math.floor(gardenRandom() * 3)], true);
  }
  // Curated lotus clusters in the front shallows, placed exactly as
  // Cm places island 1's: at waterline points, 17 pad attempts each
  // (o0 pads of radius .042-.178 at y .012-.031, skipped where the
  // ground is above water), with oa's 21-petal lotus bud at the same
  // 10.5% rate, the same stem/head ranges and the same palette.
  // Clusters sit in open water clear of the boat yard's sightlines.
  for (const [cx3, cz3] of [[7.4, 8.9], [8.2, 9.7], [6.9, 9.9], [8.8, 8.6], [-5.6, 8.8], [-6.2, 9.5]])
    for (let a3 = 0; a3 < 17; a3++) {
      const lx = cx3 + grange(-.93, .93), lz = cz3 + grange(-.53, .53);
      if (gradedGroundY(lx, lz) > .008) continue;
      const base = point(X + lx, grange(.012, .031), lz);
      lilyPad(base, grange(.042, .178));
      if (gardenRandom() < .105)
        flower(garden, base, grange(.04, .147), grange(.073, .133),
          [16745643, 16757454, 16774382][Math.floor(gardenRandom() * 3)], true);
    }
  const gardenMesh = garden.mesh(material);
  enlargeIsland(gardenMesh.geometry);
  addChunked(gardenMesh, 6);

  const b = new Builder(), P = point, C = color;
  let B = b; // the builder the helpers draw into (the rowboats swap in their own)
  const V = (x,y,z) => P(X+x,y,z);
  const box = (x,y,z,w,h,d,c,angle=0) => B.box(V(x,y,z),w,h,d,c,angle);
  const line = (x,y,z,xx,yy,zz,r,c,end=r) => B.line(V(x,y,z),V(xx,yy,zz),r,c,7,end);
  const ball = (x,y,z,w,h,d,c,segments=12) => B.ball(V(x,y,z),P(w,h,d),c,segments,8);
  const face = (pts,c) => B.face(...pts.map(p=>V(...p)),c);
  const timber=C(0x765139), timberLight=C(0x9a704d), timberDark=C(0x49372d);
  const stone=C(0x949589), darkStone=C(0x646d63), rope=C(0xd0b995);
  const lantern=C(0xf4d99d), ink=C(0x303735), skin=C(0xd8ac8c);

  // The house is now the courtyard compound of the reference diorama,
  // rebuilt in the monument's parts language: a two-storey north range
  // across the back, single-storey west and east wings closing the sides
  // of a gravel courtyard, and a low front pavilion (lighter wood-shingle
  // roof, noren curtain, moon door) opening onto a boardwalk deck before
  // a dry stream garden. Stone terrace and column drums, tapered vermilion
  // columns,
  // stacked bracket clusters, shoji/plaster walls, curved tile hip roofs
  // with gablets, ridge ornaments and swinging eave chimes are shared by
  // every range; each component carries the monument finish delay
  // (0 beam, 1 column, 2 slate, 3 stone, 4 metal, 5 chime, 6 soffit).
  function buildHouse() {
    const hb = new DetailedBuilder(); // curved leaf blades, like the first island
    const box = (x,y,z,w,h,d,c,angle=0) => hb.box(V(x,y,z),w,h,d,c,angle);
    const line = (x,y,z,xx,yy,zz,r,c,end=r) => hb.line(V(x,y,z),V(xx,yy,zz),r,c,5,end);
    const ball = (x,y,z,w,h,d,c,segments=10) => hb.ball(V(x,y,z),P(w,h,d),c,segments,6);
    const face = (pts,c) => hb.face(...pts.map(p=>V(...p)),c);
    const tube = (pts,r,c,seg=8) => hb.tube(pts.map(p=>V(...p)),r,c,seg);
    const rnd = i => { const v = Math.sin(i*127.1+311.7)*43758.5453; return v-Math.floor(v); };
    const sc = (c,s) => [c[0]*s,c[1]*s,c[2]*s];
    const verm=C(0xa33b23), beam=C(0x722d1b), dark=C(0x51221b), redBr=C(0x924228);
    const brass=C(0xc38f54), stoneC=C(0xaca999), stonePale=C(0xc9c4b1);
    const plaster=C(0xd8cbb0), plaster2=C(0xcbb894), paper=C(0xe9dcc0), paperWarm=C(0xf2e3ba);
    const slate=C(0x2c3743), slateMid=C(0x55606a), slateDark=C(0x212932), slateTile=C(0x39434f);
    const soffitA=C(0x823c26), soffitB=C(0x48251f), bronze=C(0x706b4f), bronzeL=C(0xb1945b);
    const bamboo=C(0x7a7d4a), water=C(0x39555c), moss=C(0x728365);
    const floorA=C(0x8a6844), floorB=C(0x9a704d);
    const interiorDark=C(0x211712), tatami=C(0xb3a173);
    const woodRoof={a:C(0x8a6844),b:C(0x9a704d),rib:C(0x6d4c30),mid:C(0xb08a5e)};
    const slateRoof={a:slate,b:slateTile,rib:slateDark,mid:slateMid};
    const delay = d => { hb.delay = d; };
    let seed = 0, bayTone = 0, shojiTone = 0;
    const colSet = new Set(), bracketSet = new Set();

    // ---- columns: stone drum, tapered vermilion shaft, collars ----
    function column(x,z,top,baseY,sd) {
      delay(3);
      tube([[x,baseY,z],[x,baseY+.05,z],[x,baseY+.09,z],[x,baseY+.14,z],[x,baseY+.19,z],[x,baseY+.24,z],[x,baseY+.30,z]],
        [.138,.128,.111,.119,.103,.115,.09], sc(stoneC,.94+rnd(sd*3.1)*.12), 10);
      delay(1);
      const hs = top-baseY;
      tube([[x,baseY+.26,z],[x,baseY+hs*.32,z],[x,baseY+hs*.52,z],[x,baseY+hs*.74,z],[x,top-.10,z],[x,top,z]],
        [.069,.066,.063,.060,.057,.055], sc(C(0xa33b23),.93+rnd(sd)*.14), 10);
      tube([[x,baseY+.29,z],[x,baseY+.325,z],[x,baseY+.35,z],[x,baseY+.375,z]],[.070,.089,.093,.072],dark,10);
      tube([[x,top-.115,z],[x,top-.09,z],[x,top-.065,z],[x,top-.035,z]],[.068,.086,.089,.068],dark,10);
    }
    function columnOnce(x,z,top,baseY) {
      const key = x.toFixed(3)+'|'+z.toFixed(3)+'|'+top+'|'+baseY;
      if(colSet.has(key)) return;
      colSet.add(key);
      column(x,z,top,baseY,seed++);
    }
    // stacked bracket cluster outside a column head (out = face normal axis)
    function bracket(x,z,topY,ox,oz) {
      delay(0);
      box(x,topY+.15,z,.30,.07,.30,beam);
      if(oz !== 0) {
        box(x,topY+.22,z,.44,.06,.17,redBr);
        box(x,topY+.29,z,.17,.06,.44,beam);
        box(x,topY+.38,z+oz*.10,.15,.07,.66,dark);
        box(x-.17,topY+.22,z,.09,.12,.09,dark); box(x+.17,topY+.22,z,.09,.12,.09,dark);
      } else {
        box(x,topY+.22,z,.17,.06,.44,redBr);
        box(x,topY+.29,z,.44,.06,.17,beam);
        box(x+ox*.10,topY+.38,z,.66,.07,.15,dark);
        box(x,topY+.22,z-.17,.09,.12,.09,dark); box(x,topY+.22,z+.17,.09,.12,.09,dark);
      }
      box(x,topY+.435,z,.20,.05,.20,dark,Math.PI/4);
    }
    function bracketOnce(x,z,topY,ox,oz) {
      const key = x.toFixed(3)+'|'+z.toFixed(3)+'|'+topY+'|'+ox+'|'+oz;
      if(bracketSet.has(key)) return;
      bracketSet.add(key);
      bracket(x,z,topY,ox,oz);
    }

    // ---- shoji panels and round (moon) windows ----
    function shoji(cx,cy,cz,w,h,dir,sgn=1) {
      const alongX = dir===0;
      const pd = hb.delay;
      delay(0);
      box(cx,cy,cz, alongX?w:.03, h, alongX?.03:w, sc(paperWarm,.92+rnd(shojiTone++*2.39)*.15));
      hb.delay = pd;
      for(let k=-4;k<=4;k++) {
        if(alongX) box(cx+k*w/8,cy,cz+sgn*.022,k===0?.026:.021,h,.018,dark);
        else box(cx+sgn*.022,cy,cz+k*w/8,.018,h,k===0?.026:.021,dark);
      }
      for(let k=-2;k<=2;k++) {
        if(alongX) box(cx,cy+k*h/6,cz+sgn*.022,w,.02,.018,dark);
        else box(cx+sgn*.022,cy+k*h/6,cz,.018,.02,w,dark);
      }
      if(alongX) {
        box(cx,cy+h/2,cz+sgn*.01,w+.05,.045,.035,dark); box(cx,cy-h/2,cz+sgn*.01,w+.05,.045,.035,dark);
        box(cx-w/2,cy,cz+sgn*.01,.045,h,.035,dark); box(cx+w/2,cy,cz+sgn*.01,.045,h,.035,dark);
      } else {
        box(cx+sgn*.01,cy+h/2,cz,.035,.045,w+.05,dark); box(cx+sgn*.01,cy-h/2,cz,.035,.045,w+.05,dark);
        box(cx+sgn*.01,cy,cz-w/2,.035,h,.045,dark); box(cx+sgn*.01,cy,cz+w/2,.035,h,.045,dark);
      }
    }
    function roundWindow(cx,cy,cz,r,dir) {
      const sideWall = dir===1||dir===3;
      const pts=[];
      for(let k=0;k<=12;k++) {
        const a=k/12*Math.PI*2, ca=Math.cos(a)*r, sa=Math.sin(a)*r;
        pts.push(sideWall ? [cx,cy+sa,cz+ca] : [cx+ca,cy+sa,cz]);
      }
      tube(pts,.04,dark,8);
      if(sideWall) ball(cx,cy,cz,.018,r*.94,r*.94,paperWarm,20);
      else ball(cx,cy,cz,r*.94,r*.94,.018,paperWarm,20);
      if(sideWall) {
        const o = dir===1?.032:-.032;
        line(cx+o,cy-r,cz,cx+o,cy+r,cz,.014,dark);
        line(cx+o,cy,cz-r,cx+o,cy,cz+r,.014,dark);
      } else {
        const o = dir===0?.032:-.032;
        line(cx-r,cy,cz+o,cx+r,cy,cz+o,.014,dark);
        line(cx,cy-r,cz+o,cx,cy+r,cz+o,.014,dark);
      }
    }

    // ---- one rectangular hall: perimeter columns, sills, top beams,
    // brackets, frieze, and per-bay walls. faces[side](bay,n) picks the
    // bay style; skip[side] omits a face shared with a neighbouring range.
    function buildHall(o) {
      const cx=o.cx, cz=o.cz, hx=o.hx, hz=o.hz;
      const baseY=o.baseY!==undefined?o.baseY:.96, topY=o.topY;
      const sillY=baseY+(o.sillOff!==undefined?o.sillOff:.18);
      const boardY=baseY+(o.boardOff!==undefined?o.boardOff:.35), boardH=o.boardH||.42;
      const panelY=baseY+(o.panelOff!==undefined?o.panelOff:.94), panelH=o.panelH||.76;
      const friezeOff=o.friezeOff!==undefined?o.friezeOff:.22, friezeH=o.friezeH||.17;
      const beamOff=o.beamOff!==undefined?o.beamOff:.04;
      const skip=o.skip||{};
      const xs=[], zs=[];
      for(let i=0;i<=o.nX;i++) xs.push(cx-hx+i*(2*hx/o.nX));
      for(let i=0;i<=o.nZ;i++) zs.push(cz-hz+i*(2*hz/o.nZ));
      function drawBay(style,face,along,fixed,w) {
        const alongX = face==='S'||face==='N';
        const sgn = (face==='S'||face==='E') ? 1 : -1;
        const dir = face==='S'?0:face==='N'?2:face==='E'?1:3;
        const at=(a,y,c,aw,ah,cw,col)=>{ if(alongX) box(a,y,c,aw,ah,cw,col); else box(c,y,a,cw,ah,aw,col); };
        const atShoji=(a,y,c,ww,hh)=>{ if(alongX) shoji(a,y,c,ww,hh,0,sgn); else shoji(c,y,a,ww,hh,1,sgn); };
        if(style==='open') return;
        if(style==='door') {
          const doorH=topY-baseY-.10, doorCY=baseY+.18+doorH/2;
          at(along,doorCY,fixed,w-.05,doorH,.06,dark);
          for(const s of [-1,1]) {
            const off=s*w*.235, pw=w*.42;
            at(along+off,baseY+.74,fixed+sgn*.035,pw,doorH-.26,.025, s<0?paperWarm:paper);
            at(along+off,baseY+.37,fixed+sgn*.05,pw,.34,.02,redBr);
            for(let k=-1;k<=1;k++) at(along+off+k*pw/3,baseY+1.03,fixed+sgn*.055,.016,.52,.018,dark);
            for(let k=0;k<3;k++) at(along+off,baseY+.84+k*.17,fixed+sgn*.055,pw,.016,.018,dark);
          }
          at(along-w/2+.04,doorCY,fixed+sgn*.02,.055,doorH+.02,.09,dark);
          at(along+w/2-.04,doorCY,fixed+sgn*.02,.055,doorH+.02,.09,dark);
          at(along,baseY+.18+doorH+.01,fixed,w-.02,.06,.09,dark);
          at(along,baseY+.145,fixed+sgn*.03,w+.02,.07,.14,stonePale);
          ball(along-w*.05,baseY+.66,fixed+sgn*.08,.042,.042,.025,brass,10);
          ball(along+w*.05,baseY+.66,fixed+sgn*.08,.042,.042,.025,brass,10);
          return;
        }
        if(style==='fullShoji' || style==='fullShojiOpen') {
          const y0=sillY+.02, y1=topY-.07, ym=(y0+y1)/2, fh=y1-y0;
          const jamb=(a)=>at(a,ym,fixed+sgn*.018,.05,fh,.075,dark);
          jamb(along-w/2+.035); jamb(along+w/2-.035);
          at(along,y1+.015,fixed,w-.02,.05,.08,dark);
          const leaf=(a,lw)=>{
            at(a,y0+.15,fixed,lw-.05,.30,.055, bayTone++%2?C(0x7c4230):C(0x6e3a2a));
            const ph=fh-.30;
            atShoji(a,y0+.30+ph/2,fixed,lw-.06,ph);
          };
          if(style==='fullShoji') {
            leaf(along,w);
            at(along+w*.30,y0+.48,fixed+sgn*.05,.15,.035,.03,dark);
          } else {
            const ow=w*.40, cw=w-ow;
            leaf(along-w/2+cw/2,cw);
            const oa=along+w/2-ow/2;
            at(oa,ym,fixed-sgn*.55,ow-.03,fh,.03,interiorDark);
            at(oa,baseY+.10,fixed-sgn*.16,ow-.05,.06,.26,tatami);
            at(along-w/2+cw,ym,fixed+sgn*.03,.045,fh,.07,dark);
            at(along-w/2+cw-.12,y0+.48,fixed+sgn*.05,.15,.035,.03,dark);
          }
          return;
        }
        if(style==='koshi') {
          const y0=boardY-boardH/2, y1=boardY+boardH/2, pTop=panelY+panelH/2;
          at(along,boardY,fixed-sgn*.02,w-.07,boardH-.03,.035,interiorDark);
          for(let off=-(w/2-.10); off<=w/2-.09; off+=.085)
            at(along+off,boardY,fixed+sgn*.042,.024,boardH-.05,.018,dark);
          at(along,y0+.04,fixed+sgn*.045,w-.06,.055,.025,dark);
          at(along,boardY,fixed+sgn*.045,w-.06,.04,.025,dark);
          at(along,y1-.04,fixed+sgn*.045,w-.06,.055,.025,dark);
          atShoji(along,panelY,fixed,w-.07,panelH-.02);
          const ym2=(y0+pTop)/2;
          at(along-w/2+.035,ym2,fixed+sgn*.015,.05,pTop-y0,.07,dark);
          at(along+w/2-.035,ym2,fixed+sgn*.015,.05,pTop-y0,.07,dark);
          at(along,y1+.01,fixed+sgn*.02,w-.03,.045,.07,dark);
          return;
        }
        if(style==='shadow') {
          at(along,boardY,fixed,w-.03,boardH,.07, bayTone++%2?C(0x8a4a30):C(0x7c4230));
          atShoji(along,panelY,fixed,w-.07,panelH-.02);
          const sil=C(0x6e4f3a);
          at(along,panelY-.10,fixed+sgn*.021,.20,.36,.012,sil);
          at(along,panelY+.17,fixed+sgn*.021,.13,.16,.012,sil);
          at(along+w*.27,panelY-.14,fixed+sgn*.021,.10,.26,.012,sil);
          return;
        }
        at(along,boardY,fixed,w-.03,boardH,.07, bayTone++%2?C(0x8a4a30):C(0x7c4230));
        if(style==='shoji') {
          atShoji(along,panelY,fixed,w-.07,panelH-.02);
        } else if(style==='plaster') {
          at(along,panelY,fixed,w-.03,panelH,.06, bayTone%2?plaster:plaster2);
        } else if(style==='plasterShoji') {
          at(along,panelY,fixed,w-.03,panelH,.06, bayTone%2?plaster2:plaster);
          atShoji(along,panelY+.02,fixed+sgn*.04,(w-.07)*.62,panelH*.66);
        } else if(style==='moon') {
          at(along,panelY,fixed,w-.03,panelH,.06, bayTone%2?plaster:plaster2);
          const r=Math.max(.17,Math.min(.30,panelH*.27));
          if(alongX) roundWindow(along,panelY+.04,fixed+sgn*.045,r,dir);
          else roundWindow(fixed+sgn*.045,panelY+.04,along,r,dir);
        }
      }
      function wallFace(face) {
        if(face==='S'||face==='N') {
          const fixed = face==='S' ? cz+hz : cz-hz;
          for(let i=0;i<o.nX;i++) {
            const along = cx-hx+(i+.5)*(2*hx/o.nX);
            drawBay(o.faces[face](i,o.nX), face, along, fixed, 2*hx/o.nX);
          }
        } else {
          const fixed = face==='E' ? cx+hx : cx-hx;
          for(let i=0;i<o.nZ;i++) {
            const along = cz-hz+(i+.5)*(2*hz/o.nZ);
            drawBay(o.faces[face](i,o.nZ), face, along, fixed, 2*hz/o.nZ);
          }
        }
      }
      function edgeFrame(face) {
        const alongX = face==='S'||face==='N';
        const sgn = (face==='S'||face==='E') ? 1 : -1;
        const fixed = face==='S'?cz+hz:face==='N'?cz-hz:face==='E'?cx+hx:cx-hx;
        const len = alongX ? 2*hx+.3 : 2*hz+.3;
        delay(0);
        if(alongX) {
          box(cx,sillY,fixed,len,.10,.13,dark);
          box(cx,topY+beamOff,fixed,len,.13,.16,beam);
          box(cx,topY+friezeOff,fixed,len-.1,friezeH,.09,dark);
          box(cx,topY+friezeOff,fixed+sgn*.052,len-.15,.02,.014,brass);
        } else {
          box(fixed,sillY,cz,.13,.10,len,dark);
          box(fixed,topY+beamOff,cz,.16,.13,len,beam);
          box(fixed,topY+friezeOff,cz,.09,friezeH,len-.1,dark);
          box(fixed+sgn*.052,topY+friezeOff,cz,.014,.02,len-.15,brass);
        }
      }
      function edgeColumns(face) {
        const sgn = (face==='S'||face==='E') ? 1 : -1;
        if(face==='S') for(const x of xs) { columnOnce(x,cz+hz,topY,baseY); bracketOnce(x,cz+hz,topY,0,1); }
        if(face==='N') for(const x of xs) { columnOnce(x,cz-hz,topY,baseY); bracketOnce(x,cz-hz,topY,0,-1); }
        if(face==='E') for(const z of zs) { columnOnce(cx+hx,z,topY,baseY); bracketOnce(cx+hx,z,topY,1,0); }
        if(face==='W') for(const z of zs) { columnOnce(cx-hx,z,topY,baseY); bracketOnce(cx-hx,z,topY,-1,0); }
      }
      for(const face of ['S','N','E','W']) {
        if(skip[face]) continue;
        edgeColumns(face);
        edgeFrame(face);
      }
      // corner columns belonging to a skipped face still come from the
      // adjoining edges above; walls follow once the frame stands.
      delay(0);
      for(const face of ['S','N','E','W']) if(!skip[face]) wallFace(face);
      // gablets (irimoya triangles) closing the hip-roof ends
      for(const g of (o.gablets||[])) {
        const {axis,sign,apexY,gBase} = g;
        const bY = gBase!==undefined ? gBase : topY;
        const friezeTop = topY+friezeOff+friezeH/2;
        const vh = Math.max(.10, Math.min(.20,(apexY-friezeTop)*.62));
        const vy = friezeTop+vh/2+.015;
        if(axis==='x') {
          const gx = cx+sign*hx, half = hz-.02;
          const pts = sign>0
            ? [[gx,bY,cz+half],[gx,bY,cz-half],[gx,apexY,cz],[gx,apexY,cz]]
            : [[gx,bY,cz-half],[gx,bY,cz+half],[gx,apexY,cz],[gx,apexY,cz]];
          face(pts,plaster);
          tube([[gx+sign*.03,bY+(apexY-bY)*.45,cz-half*.62],[gx+sign*.03,apexY-.05,cz],[gx+sign*.03,bY+(apexY-bY)*.45,cz+half*.62]],.026,dark,8);
          box(gx+sign*.02,vy,cz,.035,vh,.26,dark);
          box(gx+sign*.038,vy,cz,.02,vh*.72,.20,paper);
          for(let k=-1;k<=1;k++) box(gx+sign*.05,vy,cz+k*.066,.015,vh*.72,.014,dark);
        } else {
          const gz = cz+sign*hz, half = hx-.02;
          const pts = sign>0
            ? [[cx-half,bY,gz],[cx+half,bY,gz],[cx,apexY,gz],[cx,apexY,gz]]
            : [[cx+half,bY,gz],[cx-half,bY,gz],[cx,apexY,gz],[cx,apexY,gz]];
          face(pts,plaster);
          tube([[cx-half*.62,bY+(apexY-bY)*.45,gz+sign*.03],[cx,apexY-.05,gz+sign*.03],[cx+half*.62,bY+(apexY-bY)*.45,gz+sign*.03]],.026,dark,8);
          box(cx,vy,gz+sign*.02,.26,vh,.035,dark);
          box(cx,vy,gz+sign*.038,.20,vh*.72,.02,paper);
          for(let k=-1;k<=1;k++) box(cx+k*.066,vy,gz+sign*.05,.014,vh*.72,.015,dark);
        }
      }
      // an upper storey on a deep mid slab, inset on all sides
      if(o.upper) {
        delay(0);
        box(cx,2.60,cz,2*hx+.15,.09,2*hz+.25,dark);
        buildHall({
          cx,cz,hx:hx-o.upper.inset,hz:hz-o.upper.inset,nX:o.nX,nZ:o.nZ,
          baseY:o.upper.baseY,topY:o.upper.topY,sillOff:.045,boardOff:.295,boardH:.42,
          panelOff:1.075,panelH:1.06,friezeOff:.36,friezeH:.34,beamOff:0,
          faces:o.upper.faces,skip:o.skip,gablets:o.upper.gablets,
        });
      }
    }

    // ---- curved tile hip roof, ridge along X or Z ----
    function hipRoof(cx,cz,hx,hz,eaveY,ridgeY,ridgeHalf,lift,wallHX,wallHZ,alongZ,pal) {
      pal = pal||slateRoof;
      const rows=14;
      const colsS=Math.max(6,Math.min(22,Math.round(hx*5.0)));
      const colsE=Math.max(6,Math.min(22,Math.round(hz*5.0)));
      function pt(fc,s,t) {
        let ex,ez,rx,rz;
        if(fc==='S') { ex=cx+s*hx; ez=cz+hz; rx=cx+(alongZ?0:s*ridgeHalf); rz=cz+(alongZ?ridgeHalf:0); }
        else if(fc==='N') { ex=cx+s*hx; ez=cz-hz; rx=cx+(alongZ?0:s*ridgeHalf); rz=cz-(alongZ?ridgeHalf:0); }
        else if(fc==='E') { ex=cx+hx; ez=cz+s*hz; rx=cx+(alongZ?0:ridgeHalf); rz=cz+(alongZ?s*ridgeHalf:0); }
        else { ex=cx-hx; ez=cz+s*hz; rx=cx-(alongZ?0:ridgeHalf); rz=cz+(alongZ?s*ridgeHalf:0); }
        return [ex+(rx-ex)*t,
          eaveY+(ridgeY-eaveY)*Math.pow(t,2.2)+lift*Math.pow(Math.abs(s),4)*Math.pow(1-t,1.5),
          ez+(rz-ez)*t];
      }
      delay(2);
      for(const [fc,flip,cols] of [['S',false,colsS],['N',true,colsS],['E',true,colsE],['W',false,colsE]]) {
        for(let i=0;i<rows;i++) {
          const t0=i/rows, t1=(i+1)/rows;
          for(let j=0;j<cols;j++) {
            const f0=-1+2*j/cols, f1=-1+2*(j+1)/cols;
            const quad=[pt(fc,f0,t0),pt(fc,f1,t0),pt(fc,f1,t1),pt(fc,f0,t1)];
            face(flip?[quad[1],quad[0],quad[3],quad[2]]:quad, sc(j%2?pal.b:pal.a,.87+rnd(i*23.7+j*11.3+cx*7.1+cz*13.7)*.26));
          }
        }
        for(let j=0;j<=cols;j++) {
          const f=-1+2*j/cols;
          tube([0,.25,.5,.75,1].map(t=>{ const q=pt(fc,f,t); return [q[0],q[1]+.012,q[2]]; }),.016,pal.rib,6);
        }
        for(let j=0;j<cols;j++) {
          const f=-1+2*(j+.5)/cols, p=pt(fc,f,0);
          const capC = sc(pal.rib,.9+rnd(j*3.7+cx*5.3)*.2);
          if(fc==='S') box(p[0],p[1]+.012,p[2]+.05,.075,.03,.13,capC);
          else if(fc==='N') box(p[0],p[1]+.012,p[2]-.05,.075,.03,.13,capC);
          else if(fc==='E') box(p[0]+.05,p[1]+.012,p[2],.13,.03,.075,capC);
          else box(p[0]-.05,p[1]+.012,p[2],.13,.03,.075,capC);
        }
      }
      const longFaces = alongZ ? ['E','W'] : ['S','N'];
      for(const fc of longFaces) {
        const cols = (fc==='S'||fc==='N') ? colsS : colsE;
        for(const t of [.3,.55,.8]) for(let j=0;j<cols;j++) {
          const a=pt(fc,-1+2*j/cols,t), b=pt(fc,-1+2*(j+1)/cols,t);
          line(a[0],a[1]+.006,a[2],b[0],b[1]+.006,b[2],.0100,pal.mid);
        }
        const out = fc==='S'?[0,1]:fc==='N'?[0,-1]:fc==='E'?[1,0]:[-1,0];
        for(let j=0;j<6;j++) {
          const a=pt(fc,-1+2*j/6,0), b=pt(fc,-1+2*(j+1)/6,0);
          line(a[0]+out[0]*.03,a[1]-.05,a[2]+out[1]*.03,b[0]+out[0]*.03,b[1]-.05,b[2]+out[1]*.03,.02,pal.mid);
        }
      }
      for(const sx of [-1,1]) for(const sz of [-1,1]) {
        const rx = alongZ ? cx : cx+sx*ridgeHalf;
        const rz = alongZ ? cz+sz*ridgeHalf : cz;
        tube([0,.33,.66,1].map(u=>[cx+sx*hx+(rx-(cx+sx*hx))*u,
          eaveY+(ridgeY-eaveY)*Math.pow(u,2.2)+lift*Math.pow(1-u,1.5),
          cz+sz*hz+(rz-(cz+sz*hz))*u]),.04,pal.rib,6);
      }
      const edge=[];
      for(let j=0;j<=6;j++) edge.push(pt('S',-1+2*j/6,0));
      for(let j=1;j<=6;j++) edge.push(pt('E',1-2*j/6,0));
      for(let j=1;j<=6;j++) edge.push(pt('N',1-2*j/6,0));
      for(let j=1;j<6;j++) edge.push(pt('W',-1+2*j/6,0));
      edge.push(edge[0]);
      tube(edge,.045,pal.rib,6);
      const r0 = alongZ ? [cx,cz-ridgeHalf] : [cx-ridgeHalf,cz];
      const r1 = alongZ ? [cx,cz+ridgeHalf] : [cx+ridgeHalf,cz];
      line(r0[0],ridgeY+.02,r0[1],r1[0],ridgeY+.02,r1[1],.07,pal.rib);
      for(let d=0,k=0;d<ridgeHalf*2;d+=.24,k++) {
        const u0=-ridgeHalf+d, u1=Math.min(u0+.24,ridgeHalf);
        const p0 = alongZ ? [cx,cz+u0] : [cx+u0,cz];
        const p1 = alongZ ? [cx,cz+u1] : [cx+u1,cz];
        line(p0[0],ridgeY+.045,p0[1],p1[0],ridgeY+.045,p1[1],.082, sc(k%2?pal.a:pal.mid,.9+rnd(k*7.7)*.18));
      }
      // soffit strips and exposed rafter tails under the eaves
      delay(6);
      const soffitY=eaveY-.12;
      function innerPt(fc,f) {
        if(fc==='S') return [cx+f*wallHX,soffitY,cz+wallHZ];
        if(fc==='N') return [cx+f*wallHX,soffitY,cz-wallHZ];
        if(fc==='E') return [cx+wallHX,soffitY,cz+f*wallHZ];
        return [cx-wallHX,soffitY,cz+f*wallHZ];
      }
      for(const [fc,cols,rev] of [['S',colsS,false],['N',colsS,true],['E',colsE,true],['W',colsE,false]]) {
        for(let j=0;j<cols;j++) {
          const f0=-1+2*j/cols, f1=-1+2*(j+1)/cols;
          const ea=pt(fc,f0,0), eb=pt(fc,f1,0), ia=innerPt(fc,f0), ib=innerPt(fc,f1);
          const ea2=[ea[0],ea[1]-.03,ea[2]], eb2=[eb[0],eb[1]-.03,eb[2]];
          face(rev?[[ea2[0],ea2[1],ea2[2]],[eb2[0],eb2[1],eb2[2]],[ib[0],ib[1],ib[2]],[ia[0],ia[1],ia[2]]]
                  :[[eb2[0],eb2[1],eb2[2]],[ea2[0],ea2[1],ea2[2]],[ia[0],ia[1],ia[2]],[ib[0],ib[1],ib[2]]],
               j%2?soffitB:soffitA);
        }
      }
      for(const side of [-1,1]) {
        for(let x=-hx+.1;x<hx;x+=.19) {
          const liftAt=lift*Math.pow(Math.abs(x/hx),4);
          line(cx+x,eaveY-.04+liftAt,cz+side*(hz-.04),cx+x,soffitY+.02,cz+side*(wallHZ+.04),.018,dark);
        }
        for(let z=-hz+.1;z<hz;z+=.19) {
          const liftAt=lift*Math.pow(Math.abs(z/hz),4);
          line(cx+side*(hx-.04),eaveY-.04+liftAt,cz+z,cx+side*(wallHX+.04),soffitY+.02,cz+z,.018,dark);
        }
      }
      delay(0);
    }
    function ridgeOrnaments(cx,cz,ridgeY,ridgeHalf,alongZ,ribColor) {
      const rc = ribColor||slate;
      delay(2);
      for(const sign of [-1,1]) {
        const ex = alongZ ? cx : cx+sign*ridgeHalf;
        const ez = alongZ ? cz+sign*ridgeHalf : cz;
        const ox = alongZ ? 0 : sign, oz = alongZ ? sign : 0;
        tube([[ex,ridgeY-.02,ez],[ex+ox*.12,ridgeY+.05,ez+oz*.12],[ex+ox*.18,ridgeY+.14,ez+oz*.18],[ex+ox*.15,ridgeY+.22,ez+oz*.15]],
          [.08,.06,.042,.016],rc,10);
        ball(ex+ox*.13,ridgeY+.045,ez+oz*.13,.055,.03,.055,rc,10);
        delay(4);
        ball(ex+ox*.15,ridgeY+.24,ez+oz*.15,.032,.04,.032,bronzeL,10);
        delay(2);
      }
      delay(4);
      tube([[cx,ridgeY,cz],[cx,ridgeY+.08,cz],[cx,ridgeY+.13,cz],[cx,ridgeY+.19,cz]],[.042,.026,.036,.014],bronzeL,10);
      ball(cx,ridgeY+.22,cz,.026,.032,.026,brass,10);
      delay(0);
    }
    function chime(x,pinY,z) {
      const pin = P(X+x,pinY,z);
      hb.root = pin;
      delay(5);
      line(x,pinY,z,x,pinY+.06,z,.008,dark);
      tube([[x,pinY,z],[x,pinY-.05,z],[x,pinY-.09,z],[x,pinY-.13,z],[x,pinY-.165,z],[x,pinY-.19,z],[x,pinY-.205,z]],
        [.014,.026,.036,.043,.046,.038,.030],bronze,10);
      tube([[x,pinY-.125,z],[x,pinY-.16,z]],[.047,.0485],bronzeL,10);
      line(x,pinY-.215,z,x,pinY-.33,z,.006,dark);
      face([[x+.035,pinY-.27,z],[x-.035,pinY-.27,z],[x-.035,pinY-.39,z],[x+.03,pinY-.39,z]],paperWarm);
      hb.root = P(0,0,0);
      delay(0);
    }
    function andon(x,z,baseY) {
      delay(0);
      box(x,baseY+.025,z,.20,.03,.20,dark);
      box(x,baseY+.195,z,.16,.26,.16,paperWarm);
      box(x,baseY+.195,z,.175,.018,.175,dark);
      for(const dx of [-.085,.085]) for(const dz of [-.085,.085])
        box(x+dx,baseY+.195,z+dz,.025,.30,.025,dark);
      box(x,baseY+.365,z,.23,.035,.23,dark);
      ball(x,baseY+.41,z,.02,.02,.02,brass,8);
    }

    // ---- stone terrace: abutting strips under each range, pale slab
    // tops, segmented faces, then timber floorboards per range ----
    delay(3);
    box(-0.6,.80,-2.65,7.9,.36,2.6,stoneC);     // north range + veranda
    box(-3.55,.80,.30,2.0,.36,4.1,stoneC);      // west wing (lengthened south)
    box(2.425,.80,-0.45,1.85,.36,2.7,stoneC);   // east wing (lengthened south)
    box(1.85,.80,2.45,3.0,.36,1.6,stoneC);      // pavilion + deck terrace
    box(-1.1,.80,2.35,2.9,.36,.5,stoneC);       // south walk between wings
    box(-0.6,.995,-2.65,7.68,.05,2.38,stonePale);
    box(-3.55,.995,.30,1.78,.05,3.88,stonePale);
    box(2.425,.995,-0.45,1.63,.05,2.48,stonePale);
    box(1.85,.995,2.45,2.78,.05,1.38,stonePale);
    box(-1.1,.995,2.35,2.68,.05,.32,stonePale);
    for(let x=.47;x<3.3;x+=.47) box(x,.83,3.27,.43,.30,.07, Math.round(x*10)%2?stonePale:stoneC);
    for(let x=-2.45;x<.35;x+=.47) box(x,.83,2.62,.43,.30,.07, Math.round(x*10)%2?stoneC:stonePale);
    for(let z=-3.7;z<.9;z+=.47) box(3.37,.83,z,.07,.30,.43, Math.round(z*10)%2?stoneC:stonePale);
    for(let z=1.75;z<3.25;z+=.47) box(3.37,.83,z,.07,.30,.43, Math.round(z*10)%2?stonePale:stoneC);
    for(let x=-4.4;x<3.3;x+=.47) box(x,.83,-1.33,.43,.30,.07, Math.round(x*10)%2?stonePale:stoneC);
    for(let z=-1.2;z<2.2;z+=.47) box(-2.53,.83,z,.07,.30,.43, Math.round(z*10)%2?stonePale:stoneC);
    for(let z=-1.2;z<.75;z+=.47) box(1.48,.83,z,.07,.30,.43, Math.round(z*10)%2?stonePale:stoneC);
    // stepped plinth band proud of the terrace faces (lathe-profile rings)
    for(let x=.47;x<3.3;x+=.47) box(x,.81,3.285,.43,.15,.07, sc(Math.round(x*10)%2?stonePale:stoneC,.93+rnd(x*13.1)*.14));
    for(let x=-2.45;x<.35;x+=.47) box(x,.81,2.635,.43,.15,.07, sc(Math.round(x*10)%2?stoneC:stonePale,.93+rnd(x*17.3)*.14));
    for(let z=-3.7;z<.9;z+=.47) box(3.385,.81,z,.07,.15,.43, sc(Math.round(z*10)%2?stoneC:stonePale,.93+rnd(z*19.7)*.14));
    for(let z=1.75;z<3.25;z+=.47) box(3.385,.81,z,.07,.15,.43, sc(Math.round(z*10)%2?stonePale:stoneC,.93+rnd(z*23.3)*.14));
    for(let x=-4.4;x<3.3;x+=.47) box(x,.81,-1.345,.43,.15,.07, sc(Math.round(x*10)%2?stonePale:stoneC,.93+rnd(x*29.1)*.14));
    for(let z=-1.2;z<2.2;z+=.47) box(-2.545,.81,z,.07,.15,.43, sc(Math.round(z*10)%2?stonePale:stoneC,.93+rnd(z*31.7)*.14));
    for(let z=-1.2;z<.75;z+=.47) box(1.465,.81,z,.07,.15,.43, sc(Math.round(z*10)%2?stonePale:stoneC,.93+rnd(z*37.9)*.14));
    delay(0);
    function floorRect(x0,x1,z0,z1,alongZ) {
      if(alongZ) { let i=0; for(let x=x0+.07;x<x1;x+=.145,i++) box(x,1.045,(z0+z1)/2,.132,.055,z1-z0, i%4?floorA:floorB); }
      else { let i=0; for(let z=z0+.07;z<z1;z+=.145,i++) box((x0+x1)/2,1.045,z,x1-x0,.055,.132, i%4?floorB:floorA); }
    }
    floorRect(-4.3,3.1,-3.75,-1.4,true);
    floorRect(-4.3,-2.6,-1.6,2.25,false);
    floorRect(1.55,3.1,-1.6,.75,true);
    floorRect(.4,3.1,1.7,2.95,true);
    floorRect(-2.5,.3,2.2,2.6,true);

    // gravel courtyard between the wings, with a stepping-stone path
    delay(3);
    box(-0.55,.79,.35,4.4,.07,3.4,C(0xb7ab8e));
    let stoneFlip=0;
    for(const [sx,sz] of [[-1.5,.75],[-1.1,.25],[-1.35,-.3],[-.95,-.85],[-.75,-1.2],[0,.35],[.1,.8],[-.8,1.3],[-.3,1.7]]) {
      box(sx,.845,sz,.55,.04,.38, stoneFlip++%2?stonePale:stoneC);
    }
    delay(0);

    // ---- the four ranges ----
    const northS=['fullShoji','fullShoji','plasterShoji','fullShojiOpen','fullShoji','plasterShoji','fullShoji','fullShoji'];
    const northN=['shoji','plasterShoji','plaster','koshi','moon','plaster','plasterShoji','shoji'];
    buildHall({cx:-0.6,cz:-2.75,hx:3.75,hz:1.05,nX:8,nZ:2,topY:2.30,
      faces:{
        S:i=>northS[i], N:i=>northN[i],
        E:i=>i===0?'moon':'shoji', W:i=>i===0?'shoji':'plaster',
      },
      upper:{inset:.28,baseY:2.645,topY:4.32,faces:{
        S:i=> i===5?'shadow':'shoji',
        N:i=> i===4?'moon':(i===1||i===6?'plasterShoji':'plaster'),
        E:i=> i===0?'moon':'plasterShoji', W:i=> i===0?'plasterShoji':'shoji',
      },gablets:[{axis:'x',sign:-1,apexY:5.05},{axis:'x',sign:1,apexY:5.05}]},
    });
    hipRoof(-0.6,-2.75,4.15,1.50,5.02,5.85,2.45,.24,3.47,.77,false,slateRoof);
    ridgeOrnaments(-0.6,-2.75,5.85,2.45,false);
    for(const x of [-3.2,-0.6,2.0]) chime(x,4.90,-1.50);
    andon(-1.35,-2.75,2.65); andon(0.15,-2.75,2.65);
    andon(-3.05,-2.75,2.65); andon(1.95,-2.75,2.65);
    andon(-1.78,-1.47,1.07); andon(0.58,-1.47,1.07);

    buildHall({cx:-3.6,cz:0.3,hx:.75,hz:2.0,nX:2,nZ:4,topY:2.62,panelOff:1.08,panelH:1.04,skip:{N:true},
      faces:{
        S:i=> i===0?'fullShojiOpen':'koshi',
        E:i=> i===2?'fullShoji':'shoji',
        W:i=> i===1?'plasterShoji':(i===2?'koshi':'plaster'),
      },
      gablets:[{axis:'z',sign:1,apexY:3.36}],
    });
    hipRoof(-3.6,0.45,1.20,2.15,3.30,4.02,1.45,.16,.75,1.85,true,slateRoof);
    ridgeOrnaments(-3.6,0.45,4.02,1.45,true);
    chime(-3.6,3.16,2.25);
    // red banner across the west wing's south face
    box(-3.6,2.66,2.36,1.25,.16,.03,redBr);
    box(-3.6,2.66,2.385,1.25,.035,.02,paperWarm);

    buildHall({cx:2.45,cz:-0.45,hx:.7,hz:1.25,nX:2,nZ:3,topY:2.62,panelOff:1.08,panelH:1.04,skip:{N:true},
      faces:{
        S:i=> i===1?'moon':'koshi',
        E:i=> i===1?'door':(i===2?'koshi':'plaster'),
        W:i=> i===0?'plasterShoji':'shoji',
      },
      gablets:[{axis:'z',sign:1,apexY:3.24}],
    });
    hipRoof(2.45,-0.38,1.15,1.40,3.30,3.98,0.75,.15,.7,1.25,true,slateRoof);
    ridgeOrnaments(2.45,-0.38,3.98,0.75,true);

    // front pavilion: open south face under a lighter wood-shingle roof,
    // noren curtain, and a moon door in the interior back wall
    buildHall({cx:1.85,cz:2.35,hx:1.3,hz:.6,nX:4,nZ:2,topY:2.52,panelOff:1.02,panelH:.94,
      faces:{
        S:()=>'open',
        N:i=> (i===1||i===2)?'shoji':'plaster',
        E:i=> i===1?'moon':'plaster',
        W:()=>'shoji',
      },
      gablets:[{axis:'x',sign:-1,apexY:3.24},{axis:'x',sign:1,apexY:3.24}],
    });
    hipRoof(1.85,2.42,1.68,0.95,3.22,3.82,.78,.20,1.3,.53,false,woodRoof);
    ridgeOrnaments(1.85,2.42,3.82,.78,false,woodRoof.rib);
    chime(0.75,3.08,3.09); chime(2.95,3.08,3.09);
    delay(0);
    box(1.85,1.31,2.20,2.34,.42,.07,C(0x8a4a30));
    box(1.85,2.06,2.20,2.34,1.02,.06,plaster);
    box(1.85,1.84,2.245,.98,1.48,.05,dark);
    box(1.63,1.55,2.275,.36,.78,.025,paperWarm);
    box(2.07,1.55,2.275,.36,.78,.025,paper);
    box(1.63,1.20,2.285,.36,.18,.02,redBr);
    box(2.07,1.20,2.285,.36,.18,.02,redBr);
    shoji(1.05,2.06,2.235,.5,.92,0,1); shoji(2.65,2.06,2.235,.5,.92,0,1);
    roundWindow(1.85,2.24,2.29,.30,0);
    andon(1.12,2.58,1.07); andon(2.72,2.08,1.07);
    // noren strips across the open front, centre left open
    for(let i=0;i<8;i++) {
      if(i===3||i===4) continue;
      const x=.71+i*.325;
      box(x,2.31,3.00,.30,.42,.03, i%2?C(0xd8cbb0):redBr);
      if(i%2===0) box(x,2.17,3.025,.30,.05,.035,paperWarm);
    }
    box(1.85,2.52,3.00,2.6,.07,.035,dark);
    // (the pavilion's north wall is built by buildHall now that it stands
    // detached from the east wing, closing its interior room)

    // ---- boardwalk deck before the pavilion, steps and shore path ----
    delay(0);
    for(let i=0,x=.47;x<3.3;x+=.145,i++)
      box(x,1.03,3.40,.132,.055,.48, i%4?floorA:floorB);
    box(1.85,.92,3.22,2.9,.12,.12,dark);
    box(1.85,.92,3.58,2.9,.12,.12,dark);
    for(const [px,pz] of [[.5,3.55],[1.85,3.58],[3.2,3.55],[.5,3.25],[3.2,3.25]])
      box(px,.86,pz,.11,.22,.11,dark);
    function railRun(x0,z0,x1,z1) {
      delay(0);
      const alongX = z0===z1;
      const len = alongX ? Math.abs(x1-x0) : Math.abs(z1-z0);
      const mx=(x0+x1)/2, mz=(z0+z1)/2;
      if(alongX) {
        box(mx,1.70,mz,len,.06,.07,beam);
        box(mx,1.36,mz,len,.045,.05,redBr);
        for(let x=Math.min(x0,x1)+.08;x<Math.max(x0,x1);x+=.17) line(x,1.12,z0,x,1.67,z0,.015,redBr);
      } else {
        box(mx,1.70,mz,.07,.06,len,beam);
        box(mx,1.36,mz,.05,.045,len,redBr);
        for(let z=Math.min(z0,z1)+.08;z<Math.max(z0,z1);z+=.17) line(x0,1.12,z,x0,1.67,z,.015,redBr);
      }
      const nPost = Math.max(2,Math.round(len/1.1)+1);
      for(let k=0;k<nPost;k++) {
        const t=k/(nPost-1), px=x0+(x1-x0)*t, pz=z0+(z1-z0)*t;
        box(px,1.40,pz,.07,.64,.07,dark);
        ball(px,1.75,pz,.05,.04,.05,brass,10);
      }
    }
    railRun(.45,3.62,1.65,3.62);
    railRun(2.25,3.62,3.28,3.62);
    railRun(3.28,3.22,3.28,3.62);
    railRun(.45,3.32,.45,3.62);
    // steps from the deck down to the dry stream garden
    box(1.95,.94,3.74,.6,.06,.18,floorB);
    box(1.95,.88,3.92,.6,.06,.18,floorA);
    box(1.95,.83,4.10,.6,.06,.18,floorB);
    // stepping stones along the south shore to the dock approach
    delay(3);
    let shoreFlip=0;
    for(const [sx,sz] of [[2.45,1.28],[1.95,4.22],[2.0,4.58],[1.95,4.90],[1.70,4.92],[1.05,5.00],[0.35,5.08],[-0.35,5.18],[-1.06,5.30],[-1.08,4.75],[-1.1,4.15],[-1.1,3.55],[-1.1,2.95],[-1.08,5.80]])
      box(sx,gradedGroundY(sx,sz)+.045,sz,.58,.07,.40, shoreFlip++%2?stonePale:stoneC,(shoreFlip%3-1)*.16);
    // stepping stones from the bridge landing, through the fence gate and
    // around the west wing's south end, to the south walk steps
    for(const [sx,sz] of [[-6.55,1.22],[-6.05,1.55],[-5.3,1.95],[-4.45,2.3],[-3.45,2.55],[-2.65,2.64],[-1.9,2.82],[-1.38,3.02]])
      box(sx,gradedGroundY(sx,sz)+.04,sz,.42,.06,.30, stoneC);
    delay(0);

    // ---- dry stream garden south of the deck: raked gravel, boulders ----
    delay(3);
    box(1.9,.795,4.15,3.0,.05,1.05,C(0xcfc9b8));
    // real qn rocks clustered at the garden ends, clear of the path
    rockQn(hb, point(X+.82,.80,4.38), {x:.42,y:.30,z:.38}, .7, 10527379, .2, 3);
    rockQn(hb, point(X+1.24,.80,4.55), {x:.26,y:.20,z:.26}, 2.4, 8947064, .2, 3);
    rockQn(hb, point(X+1.22,.80,3.90), {x:.24,y:.18,z:.24}, 1.8, 10064258, .2, 3);
    // raked furrows across the gravel
    for(let fz=3.78;fz<4.55;fz+=.155) box(1.9,.832,fz,2.86,.02,.055,C(0x9c8f74));
    // moss tucked at the rock bases
    for(const [mx,mz] of [[1.02,4.58],[1.38,4.38],[1.05,3.78]])
      ball(mx,.835,mz,.17,.045,.12,C(0x67784f),8);
    for(const [mx,mz] of [[1.2,3.95],[2.5,4.30],[1.7,4.45]])
      ball(mx,.825,mz,.3,.04,.2,C(0x6d8a5a),10);
    delay(0);
    // rain chain from the pavilion's south-east eave corner to its basin
    delay(2);
    for(let i=0;i<30;i++) {
      const t=i/29;
      ball(3.53+(3.45-3.53)*t, 3.38-(3.38-1.02)*t, 3.37+(3.80-3.37)*t,
        i%2?.034:.026,.07,.034, i%2?slateMid:slateDark, 8);
    }
    const basinY=gradedGroundY(3.45,3.8);
    delay(3);
    ball(3.45,basinY+.08,3.8,.26,.16,.26,stoneC,14);
    delay(0);
    ball(3.45,basinY+.155,3.8,.18,.02,.18,water,14);

    // ---- lanterns: traditional stone tōrō (kasuga-gata) after the bridge
    // street lanterns: base, shaft, platform, lattice firebox with a warm
    // paper core, tiered cap and jewel. Stone parts take finish 3 and the
    // glowing core finish 0, exactly like the bridge lanterns.
    function toroLantern(x,z,baseY) {
      delay(3);
      tube([[x,baseY,z],[x,baseY+.10,z]],[.27,.255],stoneC,8);
      tube([[x,baseY+.10,z],[x,baseY+.19,z]],[.24,.215],stonePale,8);
      tube([[x,baseY+.19,z],[x,baseY+.25,z],[x,baseY+.31,z]],[.185,.178,.16],stoneC,14);
      tube([[x,baseY+.31,z],[x,baseY+.68,z]],[.095,.088],stoneC,14);
      tube([[x,baseY+.475,z],[x,baseY+.525,z]],[.108,.108],brass,14);
      tube([[x,baseY+.68,z],[x,baseY+.72,z],[x,baseY+.76,z]],[.21,.245,.20],stonePale,16);
      box(x,baseY+.785,z,.24,.045,.24,dark);
      delay(0);
      box(x,baseY+.875,z,.165,.20,.165,paperWarm);
      delay(3);
      for(const dx of [-.088,.088]) for(const dz of [-.088,.088])
        box(x+dx,baseY+.875,z+dz,.033,.23,.033,dark);
      for(const dz of [-1,1]) for(const ox of [-.045,.045])
        box(x+ox,baseY+.875,z+dz*.09,.024,.20,.015,dark);
      for(const dx of [-1,1]) for(const oz of [-.045,.045])
        box(x+dx*.09,baseY+.875,z+oz,.015,.20,.024,dark);
      box(x,baseY+.985,z,.26,.04,.26,dark);
      hipRoof(x,z,.36,.36,baseY+1.005,baseY+1.255,.075,.05,.125,.125,false,slateRoof);
      for(const dx of [-1,1]) for(const dz of [-1,1])
        ball(x+dx*.325,baseY+1.045,z+dz*.325,.024,.03,.024,brass,8);
      delay(4);
      ball(x,baseY+1.30,z,.042,.052,.042,brass,10);
      tube([[x,baseY+1.32,z],[x,baseY+1.44,z]],[.03,.004],brass,10);
      delay(0);
    }
    // gate flanking lanterns: deluxe toro on a square pedestal, twin brass
    // shaft bands, double-lattice firebox, corner-jewelled tile roof.
    function gateLantern(x,z,baseY) {
      delay(3);
      box(x,baseY+.07,z,.62,.14,.62,stoneC);
      box(x,baseY+.17,z,.52,.06,.52,stonePale);
      tube([[x,baseY+.20,z],[x,baseY+.34,z]],[.24,.225],stoneC,8);
      tube([[x,baseY+.34,z],[x,baseY+.40,z]],[.205,.19],stonePale,8);
      tube([[x,baseY+.40,z],[x,baseY+.88,z]],[.105,.098],stoneC,14);
      tube([[x,baseY+.58,z],[x,baseY+.615,z]],[.12,.12],brass,14);
      tube([[x,baseY+.74,z],[x,baseY+.775,z]],[.117,.117],brass,14);
      tube([[x,baseY+.88,z],[x,baseY+.93,z],[x,baseY+.99,z]],[.26,.275,.235],stonePale,16);
      box(x,baseY+1.015,z,.27,.045,.27,dark);
      delay(0);
      box(x,baseY+1.145,z,.19,.24,.19,paperWarm);
      delay(3);
      for(const dx of [-.10,.10]) for(const dz of [-.10,.10])
        box(x+dx,baseY+1.145,z+dz,.04,.27,.04,dark);
      for(const dz of [-1,1]) for(const ox of [-.052,.052])
        box(x+ox,baseY+1.145,z+dz*.103,.028,.24,.018,dark);
      for(const dx of [-1,1]) for(const oz of [-.052,.052])
        box(x+dx*.103,baseY+1.145,z+oz,.018,.24,.028,dark);
      box(x,baseY+1.28,z,.30,.045,.30,dark);
      hipRoof(x,z,.44,.44,baseY+1.305,baseY+1.575,.09,.06,.16,.16,false,slateRoof);
      delay(4);
      for(const dx of [-1,1]) for(const dz of [-1,1])
        ball(x+dx*.40,baseY+1.35,z+dz*.40,.028,.034,.028,brass,8);
      ball(x,baseY+1.615,z,.045,.055,.045,brass,10);
      tube([[x,baseY+1.64,z],[x,baseY+1.78,z]],[.032,.004],brass,10);
      delay(0);
    }
    toroLantern(.82,3.00,1.02);    // pavilion deck corners
    toroLantern(2.88,3.00,1.02);
    gateLantern(-3.15,5.55,.93);   // gate flanks, on the front apron
    gateLantern(.95,5.55,.93);
    toroLantern(-2.12,9.85,.302);  // front boat-yard landing corners
    toroLantern(-0.12,9.85,.302);
    toroLantern(5.85,1.55,gradedGroundY(5.85,1.55)); // back fishing-dock path, garden end
    toroLantern(5.45,-2.75,gradedGroundY(5.45,-2.75)); // back path, north-east bend
    toroLantern(.55,-5.60,gradedGroundY(.55,-5.60)); // back dock pier head
    toroLantern(.10,-10.62,.302);  // back landing corners
    toroLantern(2.30,-10.62,.302);

    // ---- front gate: ryōbu torii with tiled hip roof, standing forward
    // of the house on its own stone apron at the island's expanded front
    // edge. A grass strip with a paved crossing separates it from the
    // house terrace; the south path runs through it to the front dock.
    delay(3);
    box(-1.1,.75,2.85,5.2,.36,1.5,stoneC);               // house terrace pad (south edge z3.6)
    box(-1.1,gradedGroundY(-1.1,3.9)+.035,3.9,1.2,.07,.62,stonePale); // paved crossing in the grass gap
    box(-1.1,.22,5.1,5.8,1.42,1.8,stoneC);               // gate apron: expanded island front
    for(const jz of [4.65,5.15,5.65]) box(-1.1,.936,jz,5.7,.012,.05,C(0x8f8a7a)); // paving joints
    rockQn(hb, point(X-4.15,.05,6.05), {x:.55,y:.50,z:.55}, .7, 10527379, .2, 3);
    rockQn(hb, point(X-4.20,-.05,5.00), {x:.45,y:.40,z:.45}, 2.2, 8947064, .2, 3);
    rockQn(hb, point(X+1.95,.00,6.05), {x:.50,y:.45,z:.50}, 1.4, 10064258, .2, 3);
    rockQn(hb, point(X+1.90,.00,5.10), {x:.40,y:.35,z:.40}, 2.9, 12169885, .2, 3);
    box(-2.92,.945,5.92,2.16,.05,.16,stonePale);         // apron coping, south edge
    box(0.72,.945,5.92,2.16,.05,.16,stonePale);
    box(-1.1,.78,3.66,1.5,.15,.12,stonePale);            // step down from the house pad
    box(-1.1,.78,4.14,1.5,.15,.12,stonePale);            // step up onto the gate apron
    for(let si=0;si<3;si++) {                            // steps down to the dock abutment
      const topY = .93 - (.93-dockTopY)*(si+1)/3;
      box(-1.1,topY-.25,6.06+si*.12,1.3,.5,.13,si%2?stoneC:stonePale);
    }
    const gatePillars = [[-2.4,5.55,.93],[0.2,5.55,.93],[-2.4,4.55,.93],[0.2,4.55,.93]];
    for(const [gx,gz,gb] of gatePillars) {
      tube([[gx,gb,gz],[gx,gb+.06,gz],[gx,gb+.12,gz],[gx,gb+.18,gz],[gx,gb+.24,gz]],[.30,.28,.24,.26,.22],stonePale,16);
      tube([[gx,gb+.22,gz],[gx,gb+.30,gz]],[.205,.195],verm,16);
    }
    delay(1);
    for(const [gx,gz,gb] of gatePillars) {
      tube([[gx,gb+.26,gz],[gx,2.3,gz],[gx,3.1,gz],[gx,3.86,gz]],[.165,.158,.152,.145],verm,10);
      tube([[gx,gb+.30,gz],[gx,gb+.40,gz]],[.17,.158],dark,10);
      tube([[gx,3.76,gz],[gx,3.90,gz]],[.158,.148],dark,10);
    }
    delay(0);
    // shimaki beams built from plank segments over a dark core, so the
    // vermilion work reads as grained wood rather than a flat slab
    box(-1.1,3.98,5.55,3.57,.32,.28,dark);
    box(-1.1,3.98,4.55,3.57,.32,.28,dark);
    for(let gi=0;gi<6;gi++){
      const gx2=-2.575+gi*.59;
      const gc=sc(verm,.9+((gi*37)%5)*.05);
      box(gx2,3.98,5.55,.565,.32,.30,gc);
      box(gx2,3.98,4.55,.565,.32,.30,sc(gc,.94));
    }
    for(const gx of [-2.4,0.2]) box(gx,3.98,5.05,.30,.32,1.20,verm);   // side beams
    box(-1.1,3.42,5.55,3.30,.20,.22,verm);              // upper nuki lintels
    box(-1.1,3.42,4.55,3.30,.20,.22,verm);
    box(-1.1,3.08,5.55,3.45,.20,.22,redBr);             // lower nuki lintels
    box(-1.1,3.08,4.55,3.45,.20,.22,redBr);
    for(const gx of [-2.4,0.2]) box(gx,3.25,5.05,.22,.20,1.15,verm);   // side nuki
    // wood-grain streaks down the pillars, iron bands, bolt heads and
    // lintel grain seams (texture built from geometry, like the roof tiles)
    delay(1);
    for(const [gx,gz,gb] of gatePillars) {
      for(const ga of [.7,2.5,4.4]) {
        const ox=Math.cos(ga)*.163, oz=Math.sin(ga)*.163;
        line(gx+ox,gb+.35,gz+oz,gx+ox*.92,3.8,gz+oz*.92,.007,sc(verm,.68));
      }
      for(const [by,br] of [[1.45,.17],[3.55,.158]]) {
        const pts=[];
        for(let k=0;k<=10;k++){const a=k/10*Math.PI*2;pts.push([gx+Math.cos(a)*br,by,gz+Math.sin(a)*br]);}
        tube(pts,pts.map(()=>.013),ink,8);
      }
    }
    for(const bz2 of [5.55,4.55]) for(const gx of [-2.4,-1.1,0.2]) for(const by of [3.9,4.06])
      ball(gx,by,bz2+(bz2>5?.16:-.16),.026,.026,.016,ink,8);
    for(const [ly,lz2] of [[3.42,5.55],[3.42,4.55],[3.08,5.55],[3.08,4.55]])
      box(-1.1,ly+.055,lz2+(lz2>5?.115:-.115),3.3,.016,.012,sc(verm,.7));
    delay(0);
    // gaku board: framed dark plaque carrying Bikram in Chinese characters
    // (\u{6bd4}\u{514b}\u{62c9}\u{59c6} stroke-built in gilt tubes on the face)
    box(-1.1,3.62,5.72,1.86,.54,.09,C(0x4a3421));
    box(-1.1,3.62,5.74,1.72,.42,.03,C(0x2e2015));
    for(const [bx22,by22] of [[-1.99,3.83],[-.21,3.83],[-1.99,3.41],[-.21,3.41]])
      ball(bx22,by22,5.775,.028,.028,.018,brass,8);
    const gakuGold=C(0xd8b36a);
    const gakuChars=[
      [[[.12,.10],[.88,.10]],[[.50,.10],[.50,.80]],[[.18,.42],[.82,.42]],[[.50,.42],[.14,.86]],[[.50,.66],[.86,.46]]],
      [[[.18,.12],[.82,.12]],[[.48,.12],[.16,.52]],[[.62,.12],[.62,.82]],[[.22,.80],[.84,.80]],[[.66,.40],[.86,.58]]],
      [[[.08,.36],[.40,.36]],[[.24,.36],[.24,.86]],[[.08,.64],[.40,.64]],[[.52,.14],[.94,.14]],[[.73,.14],[.73,.70]],[[.56,.20],[.68,.36]],[[.52,.48],[.94,.48]],[[.73,.48],[.54,.80]],[[.50,.84],[.96,.84]]],
      [[[.10,.30],[.56,.30]],[[.22,.30],[.22,.58]],[[.22,.58],[.44,.46]],[[.34,.30],[.14,.72]],[[.08,.56],[.60,.56]],[[.66,.20],[.96,.20]],[[.81,.20],[.81,.84]],[[.62,.84],[.98,.84]],[[.98,.84],[.98,.72]]],
    ];
    for(let ci=0;ci<4;ci++){
      const cx0=-1.885+ci*.41, cw2=.34, ch2=.34, cy0=3.62+ch2/2;
      for(const seg of gakuChars[ci])
        tube([[cx0+seg[0][0]*cw2, cy0-seg[0][1]*ch2, 5.772],[cx0+seg[1][0]*cw2, cy0-seg[1][1]*ch2, 5.772]],[.016,.016],gakuGold,5);
    }
    hipRoof(-1.1,5.05,2.50,1.22,4.20,4.80,1.45,.20,2.25,.95,false,slateRoof);
    ridgeOrnaments(-1.1,5.05,4.80,1.45,false);
    delay(0);

    // ---- courtyard: tsukubai basin, flower vases, corner trees ----
    // tsukubai water basin in the gravel court
    delay(3);
    ball(-1.65,.88,-.55,.30,.16,.30,stoneC,14);
    delay(0);
    ball(-1.65,.945,-.55,.17,.02,.17,water,14);
    line(-1.92,.83,-.72,-1.92,1.22,-.72,.025,bamboo);
    line(-1.92,1.22,-.72,-1.70,.99,-.57,.03,bamboo);
    // ikebana flower vases (hanaire) as the courtyard's few accents. The
    // flowers are built petal by petal: cupped, shaded blades on curved stems.
    const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k];
    const unit=a=>{const l=Math.hypot(...a)||1;return[a[0]/l,a[1]/l,a[2]/l];};
    const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    // one petal or leaf: from base along dir, its face toward up; cup lifts the
    // edges and curl bends the tip (negative curl droops)
    function blade(base,dir,up,len,wide,c0,c1,cup=.3,curl=.2,point=.5) {
      const side=unit(cross(dir,up)), N=6, grid=[];
      for(let i=0;i<=N;i++) {
        const t=i/N, w=wide*Math.pow(Math.sin(Math.PI*Math.min(.98,.06+t*(.94-.06*point))),point+.25);
        for(let j=-2;j<=2;j++) { const u=j/2;
          grid.push(add(add(add(base,dir,len*t),side,w*u),up,cup*w*u*u+curl*len*t*t)); }
      }
      let first=null;
      grid.forEach((q,k)=>{
        const i=k/5|0, j=k%5, t=i/N;
        const along=add(grid[Math.min(N,i+1)*5+j],grid[Math.max(0,i-1)*5+j],-1);
        let n=unit(cross(along,side));
        if(n[0]*up[0]+n[1]*up[1]+n[2]*up[2]<0) n=[-n[0],-n[1],-n[2]];
        n=unit(add(n,side,(j-2)*.22*cup));
        const m=Math.min(1,t*1.25), rib=j===2?1.1:j===1||j===3?1:.93;
        const v=hb.vert(V(...q),V(...n).sub(V(0,0,0)),[0,1,2].map(e=>(c0[e]+(c1[e]-c0[e])*m)*rib),t);
        if(first===null) first=v;
        if(i&&j) hb.quad(v-6,v-5,v,v-1);
      });
    }
    // a head of petals round an axis: rings of [count, opening angle, length, width]
    function bloom(at,axis,size,c0,c1,rings,cup,curl,turn=0) {
      const a=unit(axis), e1=unit(cross(a,Math.abs(a[1])<.9?[0,1,0]:[1,0,0])), e2=cross(a,e1);
      rings.forEach(([n,open,len,wide],r)=>{
        for(let i=0;i<n;i++) {
          const k=rnd(i*3.1+r*17.3+turn*5.7), th=(i+r*.5+k*.3)*6.283/n+turn, op=open+(k-.5)*.22;
          const out=add([e1[0]*Math.cos(th),e1[1]*Math.cos(th),e1[2]*Math.cos(th)],e2,Math.sin(th));
          const dir=unit(add([out[0]*Math.sin(op),out[1]*Math.sin(op),out[2]*Math.sin(op)],a,Math.cos(op)));
          const up=unit(add([a[0]*Math.sin(op),a[1]*Math.sin(op),a[2]*Math.sin(op)],out,-Math.cos(op)));
          blade(add(at,a,r*size*.045),dir,up,size*len*(.92+k*.16),size*wide,sc(c0,1-.04*r),sc(c1,.96+k*.1),cup,curl,.15);
        }
      });
    }
    function seeds(at,size,c,n,lift) {
      for(let i=0;i<n;i++) { const th=i*2.4, r=size*Math.sqrt((i+.5)/n);
        ball(at[0]+Math.cos(th)*r,at[1]+lift*(1-r/size*.5),at[2]+Math.sin(th)*r,size*.17,size*.2,size*.17,sc(c,.85+rnd(i)*.3),6); }
    }
    function flowerVase(x,z,baseY,seedOff) {
      delay(3);
      hb.kind=0;
      tube([[x,baseY,z],[x,baseY+.05,z],[x,baseY+.13,z],[x,baseY+.23,z],[x,baseY+.32,z],[x,baseY+.39,z],[x,baseY+.45,z]],
        [.075,.105,.13,.125,.088,.072,.092], C(0x4a3830), 24);
      delay(0);
      ball(x,baseY+.435,z,.075,.012,.075,water,16);
      const mouth=[x,baseY+.40,z], stem=C(0x4f7338), green=C(0x3f6a30), pale=C(0x7c9c48), gold=C(0xf2b632);
      const turn=seedOff*1.9+.4;
      // a stem that leaves the neck upright and leans out to its head
      function reach(out,h,th,leaves,r=.009) {
        const dx=Math.cos(th+turn), dz=Math.sin(th+turn);
        const pts=[0,.25,.5,.75,1].map(t=>[x+dx*out*t*t,mouth[1]+h*(t*1.25-t*t*.25),z+dz*out*t*t]);
        tube(pts,[r,r*.92,r*.84,r*.76,r*.68],stem,6);
        for(let i=0;i<leaves;i++) {
          const q=pts[1+i%3], b=th+turn+(i%2?1.7:-1.7)+i*.35, d=unit([Math.cos(b),.45,Math.sin(b)]);
          blade(q,d,unit([-d[0]*.4,1,-d[2]*.4]),.17+rnd(i+th*9)*.07,.038,sc(green,.9),pale,.5,-.35,.9);
        }
        return {tip:pts[4],axis:unit([dx*(.35+out),1,dz*(.35+out)])};
      }
      const tones=[[C(0xc4446f),C(0xf6b8cb)],[C(0x9e1f33),C(0xe2606a)],[C(0xd9913f),C(0xf8d9a0)]];
      // two full peony-like blooms, one high and one spilling forward
      [[.11,.47,0,.135,seedOff?1:0],[.23,.24,2.5,.115,seedOff?2:0]].forEach(([o,h,th,size,tone],i)=>{
        const {tip,axis}=reach(o,h,th,3,.011);
        bloom(tip,axis,size,...tones[tone],[[8,1.42,1,.52],[7,1.05,.88,.45],[6,.68,.7,.34],[5,.34,.52,.24]],.55,.16,i+seedOff);
        seeds(tip,size*.2,gold,10,size*.34);
      });
      // white and cream daisies
      [[.2,.55,4.1,.085],[.27,.33,5.3,.075],[.14,.3,1.3,.07]].forEach(([o,h,th,size],i)=>{
        const {tip,axis}=reach(o,h,th,1,.007);
        bloom(tip,axis,size,C(0xd9d3a8),C(seedOff&&i?0xfbe9c4:0xfbf7ee),[[11,1.45,1,.17],[9,1.2,.82,.15]],.35,.1,i+2);
        seeds(tip,size*.27,gold,14,size*.1);
      });
      // a closed bud or two
      [[.24,.52,3.3],[.3,.16,.7]].forEach(([o,h,th])=>{
        const {tip,axis}=reach(o,h,th,2,.006);
        bloom(tip,axis,.07,...tones[0],[[5,.42,.95,.4],[4,.16,.82,.3]],.8,.22,th);
        bloom(tip,axis,.05,green,pale,[[5,.62,.85,.2]],.5,.1,th);
      });
      // the tall line of the arrangement: a woody plum spray
      const top=reach(.13,.86,3.9+seedOff*.3,0,.012);
      [.5,.64,.77,.9,1].forEach((t,i)=>{
        const th=3.9+seedOff*.3+turn, q=[x+Math.cos(th)*.13*t*t,mouth[1]+.86*(t*1.25-t*t*.25),z+Math.sin(th)*.13*t*t];
        const g=th+i*2.4, e=i===4?top.tip:[q[0]+Math.cos(g)*.08,q[1]+.05,q[2]+Math.sin(g)*.08];
        tube([q,e],[.006,.003],C(0x5a4032),5);
        bloom(e,[Math.cos(g),.6,Math.sin(g)],.043,C(0xd86a90),C(0xfbe3ea),[[5,1.28,1,.55]],.45,.12,i);
        seeds(e,.008,gold,4,.012);
        if(i<4) ball(q[0]-Math.cos(g)*.022,q[1]+.02,q[2]-Math.sin(g)*.022,.012,.015,.012,C(0xc9557c),6);
      });
      // leaves breaking the rim
      for(let i=0;i<7;i++) {
        const th=i*.9+turn, d=unit([Math.cos(th),.5+rnd(i+seedOff)*.5,Math.sin(th)]);
        blade([x+d[0]*.05,baseY+.44,z+d[2]*.05],d,unit([-d[0]*.5,1,-d[2]*.5]),.2+rnd(i*5+seedOff)*.08,.047,sc(green,.82),sc(pale,.9),.45,-.45,.9);
      }
      // a few petals let fall
      for(let i=0;i<6;i++) {
        const th=rnd(i*7+seedOff)*6.283, r=.18+rnd(i*11+seedOff)*.2, d=[Math.cos(th*3),0,Math.sin(th*3)];
        blade([x+Math.cos(th)*r,baseY+.012,z+Math.sin(th)*r],d,[0,1,0],.06,.026,...tones[seedOff?1:0],.4,.1,.15);
      }
    }
    flowerVase(-1.30,-0.28,.825,0);
    flowerVase(-0.35,0.62,.825,2);
    function maple(x,z,baseY,s,seedOff) {
      delay(0);
      hb.kind=0;
      const bark=C(0x4c3a2e);
      tube([[x,baseY,z],[x+.08*s,baseY+.8*s,z],[x-.05*s,baseY+1.5*s,z+.05*s],[x+.08*s,baseY+1.95*s,z]],
        [.09*s,.07*s,.05*s,.03*s],bark,8);
      let li=0;
      const R=()=>rnd((li+=1)*7.31+seedOff*17.7);
      const tones=[C(0xc65a2e),C(0xd97b36),C(0xb23a26),C(0xe0a458)];
      const darks=[C(0xa34a28),C(0xbc622c),C(0x8e2f20),C(0xc98a44)];
      const twigBark=sc(bark,1.15);
      const twigs=[];
      function addTwig(base,cen) {
        const a=R()*Math.PI*2, b=(R()-.5)*1.5, rr=(.13+R()*.27)*s;
        const end=[cen[0]+Math.cos(a)*Math.cos(b)*rr,
                   cen[1]+Math.sin(b)*rr*.72,
                   cen[2]+Math.sin(a)*Math.cos(b)*rr];
        const mid=[base[0]+(end[0]-base[0])*.55+(R()-.5)*.05*s,
                   base[1]+(end[1]-base[1])*.55+(.02+R()*.05)*s,
                   base[2]+(end[2]-base[2])*.55+(R()-.5)*.05*s];
        tube([base,mid,end],[.013*s,.0085*s,.0032*s],twigBark,5);
        let dx=end[0]-mid[0], dy=end[1]-mid[1], dz=end[2]-mid[2];
        const dl=Math.hypot(dx,dy,dz)||1;
        twigs.push({end,dir:[dx/dl,dy/dl,dz/dl],ti:Math.floor(R()*4)%4});
      }
      const branchTop=[x,baseY+1.5*s,z];
      const trunkTop=[x+.08*s,baseY+1.95*s,z];
      const topCen=[x+.08*s,baseY+2.35*s,z];
      for(let t=0;t<15;t++) addTwig(trunkTop,topCen);
      for(let k=0;k<5;k++) {
        const a=k*1.256+seedOff;
        const cen=[x+Math.cos(a)*.62*s, baseY+(2.15+(k%3)*.22)*s, z+Math.sin(a)*.55*s];
        const midB=[branchTop[0]+(cen[0]-branchTop[0])*.5,
                    branchTop[1]+(cen[1]-branchTop[1])*.5+(.03+R()*.04)*s,
                    branchTop[2]+(cen[2]-branchTop[2])*.5];
        tube([branchTop,midB,cen],[.022*s,.016*s,.0095*s],bark,6);
        for(let t=0;t<13;t++) {
          const u=.30+R()*.5;
          const base = u<.5
            ? [branchTop[0]+(midB[0]-branchTop[0])*u*2, branchTop[1]+(midB[1]-branchTop[1])*u*2, branchTop[2]+(midB[2]-branchTop[2])*u*2]
            : [midB[0]+(cen[0]-midB[0])*(u-.5)*2, midB[1]+(cen[1]-midB[1])*(u-.5)*2, midB[2]+(cen[2]-midB[2])*(u-.5)*2];
          addTwig(base,cen);
        }
      }
      // leaves clustered at twig ends in spiralled sprays (Am's c() recipe),
      // same orange/yellow palette, finer and far denser than before
      hb.kind=9;
      hb.root=P(X+x,baseY,z);
      for(const tw of twigs) {
        const ang0=R()*Math.PI*2;
        for(let j=0;j<6;j++) {
          const ang=ang0+j*2.4;
          for(let m=0;m<5;m++) {
            let fx=tw.dir[0]*(.75+R()*.8)+Math.cos(ang)*(.4+R()*.55)+(R()-.5)*.3;
            let fy=tw.dir[1]*(.75+R()*.8)+(-.18+R()*.75);
            let fz=tw.dir[2]*(.75+R()*.8)+Math.sin(ang)*(.4+R()*.55)+(R()-.5)*.3;
            const fl=Math.hypot(fx,fy,fz)||1; fx/=fl; fy/=fl; fz/=fl;
            const len=(.16+R()*.09)*s;
            const along=len*(.06+R()*.5);
            const px=tw.end[0]+fx*along, py=tw.end[1]+fy*along, pz=tw.end[2]+fz*along;
            let sx=-fz, sz=fx;
            const sl=Math.hypot(sx,sz);
            if(sl<1e-4) { sx=1; sz=0; } else { sx/=sl; sz/=sl; }
            const hw=len*(.20+R()*.09);
            const bright=.95+R()*.10;
            hb.leaf(P(X+px,py,pz),
              P(fx*len,fy*len,fz*len),
              P(sx*hw,(R()-.5)*.3*hw,sz*hw),
              sc(darks[tw.ti],bright), sc(tones[tw.ti],bright), .016+R()*.02);
          }
        }
      }
      hb.kind=0;
      hb.root=P(0,0,0);
      delay(0);
    }
    maple(-5.45,3.35,gradedGroundY(-5.45,3.35),0.95,3);
    maple(-5.6,-2.6,gradedGroundY(-5.6,-2.6),0.8,5);

    // Sakura rebuilt on the first island's Am tree architecture, and scaled
    // past it so it is the largest tree in the scene: densified Catmull-Rom
    // trunk/limbs (36/24 rings, rugose bark), spiral root flares plus ground
    // roots crawling to the base rocks, seven primary limbs leaving the
    // trunk at different heights, seven secondary limbs, and 29 blossom
    // clusters. Each cluster is Am's u() recipe: a drooping mid-twig, then
    // 40-84 individual twigs arcing out to their own tips, each carrying
    // six 6-leaf sprays only at its far end -- no ellipsoid leaf blob, so
    // the branch structure stays visible through and under the blossom.
    // Reference pinks, deep-pink flower foci, vivid pink base tufts.
    function sakura(x, z, baseY, s, seedOff) {
      delay(0);
      hb.kind = 0;
      hb.root = P(0, 0, 0);
      const bark = C(0x58402c), darkBark = C(0x42301f);
      let li = 0;
      const R = () => rnd((li += 1) * 7.31 + seedOff * 17.7);
      const Pt = (dx, dy, dz) => [x + dx * s, baseY + dy * s, z + dz * s];
      // Catmull-Rom sampler: wn.tube does not interpolate its points, so
      // every curve is densified here first (Am's $c.getPoints step).
      function crP(pts, t) {
        const n = pts.length - 1, f = Math.max(0, Math.min(t, .999999)) * n;
        const i = Math.floor(f), u = f - i;
        const p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, n)];
        const u2 = u * u, u3 = u2 * u, out = [];
        for (let k = 0; k < 3; k++)
          out.push(.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * u +
            (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 +
            (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3));
        return out;
      }
      function curveTube(pts, radii, col, seg, rug, nSeg) {
        const P2 = [], RR = [];
        for (let i = 0; i <= nSeg; i++) {
          const t = i / nSeg;
          P2.push(crP(pts, t));
          const f = t * (radii.length - 1), si = Math.min(Math.floor(f), radii.length - 2), su = f - si;
          RR.push((radii[si] + (radii[si + 1] - radii[si]) * su) * s);
        }
        hb.tube(P2.map(p => V(p[0], p[1], p[2])), RR, col, seg, rug);
      }
      // Trunk: gnarled S with an east knee low down, swaying back as it
      // rises (Am's s[] spine), base radius .335 tapering to .048.
      const trunk = [Pt(0, -.08, 0), Pt(.05, .4, .03), Pt(.18, 1.0, .05), Pt(.15, 1.6, .02),
                     Pt(-.03, 2.2, -.07), Pt(.09, 2.8, -.17), Pt(-.11, 3.3, -.3), Pt(-.26, 3.75, -.43)];
      curveTube(trunk, [.335, .315, .265, .21, .165, .125, .09, .048], bark, 16, .17, 48);
      // Spiral root flares hugging the lower trunk (Am's 9-root loop).
      const rootCols = [C(0x66492f), C(0x4a3823), C(0x5d4630)];
      for (let k = 0; k < 12; k++) {
        const a = k * Math.PI * 2 / 12 + seedOff;
        const rp = trunk.slice(0, 6).map((p, i) => {
          const off = .34 * (1 - i * .105) * s, ang = a + i * .4;
          return [p[0] + Math.cos(ang) * off, p[1], p[2] + Math.sin(ang) * off];
        });
        curveTube(rp, [.115, .088, .06, .038, .02, .008], rootCols[k % 3], 8, .24, 30);
      }
      // Ground roots crawling out over the soil toward the base rocks.
      for (const [dx, dz, rl, sy] of [[-.85, -.5, .95, .18], [1.0, -.25, .8, .42], [-.35, .9, .85, .3],
                                     [.8, .65, .9, .55], [-1.05, .3, .75, .22], [.25, -1.0, .7, .38],
                                     [-.6, .75, 1.05, .48], [.95, .45, .65, .15]]) {
        const ex = x + dx * rl * s, ez = z + dz * rl * s;
        const mx2 = x + dx * rl * .5 * s, mz2 = z + dz * rl * .5 * s;
        const my2 = gradedGroundY(mx2, mz2);
        const lift = sy > .3 ? .16 * s : .05;
        curveTube([[x, baseY + sy * s, z],
                   [mx2, Math.max(my2 + lift, baseY + sy * s * .55), mz2],
                   [ex, gradedGroundY(ex, ez) - .03, ez]],
          [.08, .045, .012], darkBark, 8, .2, 12);
      }
      // Limbs and forks are grown after cluster() is defined, below.
      // Blossom palettes: reference pinks with deep-pink foci.
      const tones = [C(0xf9c3d4), C(0xf6a8c1), C(0xfde0e9), C(0xf293b5)];
      const darks = [C(0xef8fb4), C(0xe573a4), C(0xf6b1c9), C(0xec6fa0)];
      const deepTones = [C(0xd6336c), C(0xf06ba0), C(0xe7548c), C(0xd6336c)];
      const pale = C(0xfff1f4);
      // Am's u(): drooping mid-branch, then arcing twigs to individual
      // tips, six golden-angle leaf sprays at each twig's far end. Half the
      // twigs also fork a branchlet from their mid-point (dichotomous
      // twig branching like a real sakura shoot) with its own sprays.
      const toneArr = tones, darkArr = darks;
      function cluster(base, tip, spread, droop, depth, cnt, M, toneIdx) {
        const a0 = R() * Math.PI * 2;
        const cen = [base[0] + (tip[0] - base[0]) * .55 + Math.cos(a0) * .16 * s,
                     base[1] + (tip[1] - base[1]) * .55 - droop * .46 * s,
                     base[2] + (tip[2] - base[2]) * .55 + Math.sin(a0) * .16 * s];
        curveTube([base, cen, tip], [spread * .065, .03, .011], bark, 6, .06, 8);
        const tone = toneArr[toneIdx % 4], dark = darkArr[toneIdx % 4];
        function spray(I, MM, bright, baseCol, nS, nL) {
          let U = R() * Math.PI * 2;
          for (let j = 0; j < nS; j++) {
            U += 2.4;
            const fh = MM * s * (.64 + R() * 1.3), fy = MM * s * (R() * 2.04 - .46);
            const F = [Math.cos(U) * fh, fy, Math.sin(U) * fh];
            for (let m = 0; m < nL; m++) {
              const along = .05 + R() * .95;
              const px = I[0] + F[0] * along, py = I[1] + F[1] * along, pz = I[2] + F[2] * along;
              const len = MM * s * (.9 + R() * 1.05);
              const xa = R() * Math.PI * 2, hr = (R() * 1.13 - .36) * len;
              const dir = [Math.cos(xa) * len + F[0] * .12, hr * .7 + F[1] * .12, Math.sin(xa) * len + F[2] * .12];
              const hw2 = (.22 + R() * .12) * len;
              const wid = [Math.cos(xa + 1.57) * hw2, len * (R() * .3 - .1), Math.sin(xa + 1.57) * hw2];
              hb.leaf(P(X + px, py, pz), P(dir[0], dir[1], dir[2]), P(wid[0], wid[1], wid[2]),
                baseCol, bright, len * (.07 + R() * .16));
            }
          }
        }
        for (let tc = 0; tc < cnt; tc++) {
          const L = R() * Math.PI * 2, S = Math.sqrt(R());
          const ox = Math.cos(L) * spread * s * S, oz = Math.sin(L) * depth * s * S;
          const oy = ((R() * 1.82 - .74) - S * .43) * droop * s + ox * .13;
          const I = [tip[0] + ox, tip[1] + oy, tip[2] + oz];
          const mid = [cen[0] + (I[0] - cen[0]) * .53 - Math.cos(L) * droop * .23 * s,
                       cen[1] + (I[1] - cen[1]) * .53 + .04 * s,
                       cen[2] + (I[2] - cen[2]) * .53 - Math.sin(L) * droop * .23 * s];
          hb.kind = 0;
          curveTube([cen, mid, I], [M * .105, M * .08, M * .02], sc(bark, 1.12), 4, .03, 5);
          const deep = R() < .16;
          let bright = deep ? sc(deepTones[toneIdx % 4], .95 + R() * .2) : sc(tone, .92 + R() * .3);
          if (oy > 0) bright = mixCol(bright, pale, Math.min(.3, oy * 1.4));
          const baseCol = sc(deep ? deepTones[toneIdx % 4] : dark, .9 + R() * .2);
          hb.kind = 9;
          spray(I, M, bright, baseCol, 6, 6);
          if (R() < .65) {
            const ba = R() * Math.PI * 2, bl = M * s * (2.1 + R() * 1.1);
            const I2 = [I[0] + Math.cos(ba) * bl * .55, I[1] + (R() * .3 - .08) * s, I[2] + Math.sin(ba) * bl * .55];
            const m2 = [mid[0] + (I2[0] - mid[0]) * .55, mid[1] + (I2[1] - mid[1]) * .55 + .03 * s,
                        mid[2] + (I2[2] - mid[2]) * .55];
            hb.kind = 0;
            curveTube([mid, m2, I2], [M * .055, M * .04, M * .012], sc(bark, 1.2), 4, .02, 4);
            hb.kind = 9;
            spray(I2, M * .82, bright, baseCol, 3, 5);
          }
          if (R() < .08) {
            hb.kind = 0;
            const r = M * s * (.2 + R() * .12);
            ball(I[0], I[1] + .015 * s, I[2], r, r * .7, r, deepTones[toneIdx % 3], 6);
          }
        }
        hb.kind = 0;
      }
      // A real crown is a hierarchy, not a set of copies: six limbs that
      // differ in height, reach and girth, each forking at uneven places into
      // thinner, crooked branches, which fork once more. Blossom gathers on
      // the ends, leaving gaps where the wood shows. All points are offsets
      // from the trunk foot.
      const pads = [];
      const keep = p => [Math.max(p[0], -2.45), Math.min(Math.max(p[1], 1.9), 4.95), p[2]];
      function grow(pts, r0, r1, depth) {
        curveTube(pts.map(p => Pt(p[0], p[1], p[2])), [r0, r0 * .5 + r1 * .5, r0 * .2 + r1 * .8, r1],
          bark, depth > 1 ? 10 : depth ? 7 : 5, depth ? .14 : .08, depth > 1 ? 32 : depth ? 16 : 9);
        const end = pts[pts.length - 1];
        const len = pts.reduce((n, p, i) => i ? n + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]) : 0, 0);
        pads.push({ base: crP(pts, .68), tip: end, spread: [.3, .39, .52][depth] * (.8 + R() * .4) });
        if (!depth) return;
        let side = R() < .5 ? 1 : -1, t = .24 + R() * .2;
        for (let c = 0; c < (depth > 1 ? 3 : 2); c++, side = -side) {
          const from = crP(pts, t), u = crP(pts, t - .08), v = crP(pts, t + .08);
          let az = Math.atan2(v[2] - u[2], v[0] - u[0]) + side * (.55 + R() * .75);
          const cl = len * (.3 + R() * .22) * (1.15 - t * .4), rise = cl * (R() * .7 - .08);
          const path = [from];
          let q = from;
          for (const [step, up] of [[.4, .6], [.34, .34], [.28, .06]]) {
            q = keep([q[0] + Math.cos(az) * cl * step, q[1] + rise * up + (R() - .5) * cl * .2, q[2] + Math.sin(az) * cl * step]);
            path.push(q);
            az += (R() - .5) * 1.1;
          }
          const cr = (r0 + (r1 - r0) * t) * (.56 + R() * .14);
          grow(path, cr, cr * .3, depth - 1);
          t = Math.min(.86, t + .17 + R() * .17);
        }
      }
      // west sweep (the long low one), heavy east, west-back, leader,
      // back-east, short front limb
      grow([[.15, 1.55, .02], [-.42, 2.12, .18], [-1.18, 2.24, .66], [-1.62, 2.72, .62], [-2.3, 2.7, 1.08]], .17, .035, 2);
      grow([[-.02, 2.15, -.07], [.66, 2.58, -.02], [1.02, 3.1, .46], [1.86, 3.14, .52], [2.42, 2.9, 1.06]], .145, .032, 2);
      grow([[.09, 2.78, -.17], [-.52, 3.28, -.58], [-1.08, 3.38, -.5], [-1.5, 3.95, -1.1], [-2.1, 3.9, -1.34]], .12, .028, 2);
      grow([[-.25, 3.72, -.43], [.1, 4.22, -.22], [-.12, 4.64, .2], [.26, 4.95, .46]], .06, .022, 2);
      grow([[-.11, 3.28, -.3], [.42, 3.66, -.82], [.98, 3.78, -1.02], [1.22, 4.36, -1.66]], .095, .024, 2);
      grow([[.13, 2.45, .04], [.04, 2.9, .62], [.46, 3.1, 1.14], [.24, 3.42, 1.78]], .085, .022, 2);
      // Share the blossom twigs by crown area, so the total stays the same.
      const area = pads.reduce((n, p) => n + p.spread * p.spread, 0);
      pads.forEach((p, i) => {
        const tip = keep([p.tip[0] * 1.03, p.tip[1] + .07, p.tip[2] * 1.03]);
        cluster(Pt(p.base[0], p.base[1], p.base[2]), Pt(tip[0], tip[1], tip[2]), p.spread, p.spread * .46,
          p.spread * .8, Math.round(2230 * p.spread * p.spread / area), .098 + p.spread * .048, i);
      });
      // Vivid pink grass tufts among the base rocks, as in the reference.
      hb.kind = 0;
      const tuftCols = [C(0xe7548c), C(0xf06292), C(0xd6336c)];
      for (let k = 0; k < 16; k++) {
        const a = R() * Math.PI * 2, rr = (.45 + R() * .75) * s;
        const bx = x + Math.cos(a) * rr, bz = z + Math.sin(a) * rr * .8 + .18 * s;
        const by = gradedGroundY(bx, bz);
        if (by < .1) continue;
        const col = tuftCols[Math.floor(R() * 3) % 3];
        for (let q = 0; q < 7; q++) {
          const aa = q * .9 + R() * .5, lean = (.1 + R() * .16) * s, hh = (.2 + R() * .16) * s;
          curveTube([[bx, by - .02, bz],
                     [bx + Math.cos(aa) * lean * .5, by + hh * .6, bz + Math.sin(aa) * lean * .5],
                     [bx + Math.cos(aa) * lean, by + hh, bz + Math.sin(aa) * lean]],
            [.012, .008, .0015], col, 4, .02, 4);
        }
      }
      hb.kind = 0;
      hb.root = P(0, 0, 0);
      delay(0);
    }
    sakura(6.35, 3.8, gradedGroundY(6.35, 3.8), 1, 5);

    // ---- lived-in details: veranda pots, firewood, bamboo blinds ----
    delay(0);
    for(const [px,pz,pb] of [[3.02,3.40,1.06],[-1.9,-1.45,1.02],[.78,2.76,1.02]]) {
      tube([[px,pb,pz],[px,pb+.18,pz],[px,pb+.30,pz]],[.13,.165,.125],redBr,12);
      ball(px,pb+.42,pz,.17,.13,.17,C(0x556f45),10);
      ball(px-.07,pb+.36,pz+.05,.11,.09,.11,C(0x5d7d4a),10);
    }
    for(const [ly,lz] of [[1.12,-1.58],[1.12,-1.50],[1.12,-1.42],[1.21,-1.54],[1.21,-1.46],[1.30,-1.50]])
      line(-2.72,ly,lz,-2.22,ly,lz,.045,floorB);
    for(const bx of [-2.94,1.75]) {
      box(bx,1.95,-1.60,.78,.72,.015,C(0xbfa77e));
      for(let k=0;k<5;k++) box(bx,1.68+k*.14,-1.585,.78,.018,.02,dark);
      box(bx,1.58,-1.60,.82,.04,.03,dark);
      line(bx-.36,2.32,-1.62,bx-.36,1.60,-1.62,.008,dark);
      line(bx+.36,2.32,-1.62,bx+.36,1.60,-1.62,.008,dark);
    }
    // ---- water barrel by the west wing, bamboo fences, east plaster wall ----
    delay(0);
    tube([[-2.72,.98,1.15],[-2.72,1.18,1.15],[-2.72,1.38,1.15],[-2.72,1.56,1.15]],[.17,.205,.195,.16],redBr,12);
    delay(4);
    tube([[-2.72,1.15,1.15],[-2.72,1.23,1.15]],[.212,.212],slateDark,12);
    tube([[-2.72,1.40,1.15],[-2.72,1.48,1.15]],[.202,.202],slateDark,12);
    delay(0);
    ball(-2.72,1.52,1.15,.145,.018,.145,water,14);
    delay(0);
    // west fence with a gate opening where the island bridge lands
    for(let z=-1.3;z<=2.35;z+=.9) { if(z>.6&&z<1.8) continue; line(-7.05,.74,z,-7.05,1.62,z,.032,bamboo); }
    line(-7.05,.74,1.85,-7.05,1.62,1.85,.032,bamboo);
    for(let z=-1.3;z<2.35;z+=.18) { if(z>.5&&z<1.8) continue; line(-7.05,.78,z,-7.05,1.58,z,.014,bamboo); }
    for(const [z0,z1] of [[-1.35,.5],[1.8,2.4]]) {
      line(-7.02,1.18,z0,-7.02,1.18,z1,.024,bamboo);
      line(-7.02,1.52,z0,-7.02,1.52,z1,.024,bamboo);
    }
    for(let x=-4.5;x<=3.3;x+=.9) { if(x>1.7&&x<3.1) continue; const gy=gradedGroundY(x,-4.15); line(x,gy-.05,-4.15,x,gy+.85,-4.15,.032,bamboo); }
    for(const gx of [2.15,3.05]) { const gy=gradedGroundY(gx,-4.15); line(gx,gy-.08,-4.15,gx,gy+1.18,-4.15,.045,bamboo); }
    line(2.15,1.90,-4.15,3.05,1.90,-4.15,.035,bamboo);
    line(-4.55,.95,-4.12,2.15,.95,-4.12,.024,bamboo);
    line(3.05,.95,-4.12,3.35,.95,-4.12,.024,bamboo);
    line(-4.55,1.30,-4.12,2.15,1.30,-4.12,.024,bamboo);
    line(3.05,1.30,-4.12,3.35,1.30,-4.12,.024,bamboo);
    delay(3);
    box(3.55,.88,.65,.18,.22,2.2,stoneC);
    delay(0);
    box(3.55,1.42,.65,.14,1.28,2.2,plaster);
    box(3.63,1.42,.65,.03,.06,2.2,dark);
    for(let wz=-0.3;wz<=1.61;wz+=.5) box(3.64,1.42,wz,.04,1.24,.07,dark);
    delay(2);
    box(3.55,2.10,.65,.22,.09,2.3,slateDark);
    delay(0);

    // ---- doors, openings and lived-in details (structure unchanged) ----
    delay(0);
    // pavilion front door: framed sliding leaf, open side to the lamplit
    // interior, stone threshold on the deck axis, geta and umbrella stand
    {
      const dy0=1.10, dy1=2.36, dym=(dy0+dy1)/2;
      box(1.905,dym,2.95,.045,dy1-dy0,.09,dark);
      box(2.445,dym,2.95,.045,dy1-dy0,.09,dark);
      box(2.175,dy1+.02,2.95,.60,.07,.10,dark);
      box(2.175,dy0+.01,2.95,.60,.05,.12,dark);
      box(2.07,dy0+.17,2.95,.30,.34,.045,C(0x7c4230));
      shoji(2.07,(dy0+.34+dy1)/2,2.975,.28,dy1-dy0-.34,0,1);
      box(2.22,dym,2.96,.04,dy1-dy0,.07,dark);
      box(2.15,1.62,3.01,.14,.03,.03,dark);
      box(2.325,dym,2.62,.20,dy1-dy0,.03,interiorDark);
      box(2.325,1.095,2.79,.20,.05,.28,tatami);
      box(2.175,1.045,3.04,.52,.06,.16,stonePale);
      for(const gx of [2.08,2.25]) {
        box(gx,1.075,3.30,.075,.035,.20,floorB);
        box(gx,1.103,3.30,.022,.022,.13,C(0x51617e));
      }
      tube([[2.63,1.03,3.03],[2.63,1.38,3.03]],[.065,.07],C(0x6d4c30),10);
      tube([[2.62,1.34,3.02],[2.57,1.68,3.00],[2.52,1.98,2.98]],[.012,.052,.015],C(0x3f4a63),10);
      andon(2.28,2.72,1.07);
    }
    // lamplit pavilion interior: low tea table, cushions, hanging scroll
    box(1.32,1.285,2.32,.66,.05,.44,floorB);
    for(const [lx,lz] of [[1.06,2.16],[1.58,2.16],[1.06,2.48],[1.58,2.48]])
      box(lx,1.17,lz,.05,.19,.05,dark);
    ball(1.22,1.355,2.26,.11,.085,.11,slate,10);
    line(1.30,1.37,2.22,1.40,1.42,2.18,.016,slate,.008);
    ball(1.18,1.325,2.40,.045,.035,.045,paperWarm,8);
    ball(1.42,1.325,2.42,.045,.035,.045,paperWarm,8);
    box(1.50,1.322,2.22,.17,.028,.12,paperWarm,.45);
    box(1.32,1.10,1.96,.44,.055,.40,C(0x3f4a63));
    box(1.32,1.10,2.68,.44,.055,.40,C(0x7a3b36));
    box(.95,1.98,1.795,.34,.98,.018,paperWarm);
    box(.95,2.48,1.80,.40,.035,.03,dark);
    box(.95,1.48,1.80,.40,.035,.03,dark);
    box(.90,2.12,1.812,.025,.30,.006,C(0x39434f));
    box(.99,2.04,1.812,.02,.22,.006,C(0x39434f));
    // lamps glowing inside the half-open sliding doors
    andon(-0.72,-2.02,1.07);
    andon(-3.55,1.95,1.07);
    // thresholds and steps at the new doors
    box(-1.07,.92,-1.38,.70,.07,.24,stonePale);
    box(-3.975,1.04,2.36,1.20,.06,.12,stonePale);
    box(-3.975,.86,2.62,1.00,.07,.40,stoneC);
    box(3.40,.95,-0.45,.18,.08,.52,stonePale);
    box(3.54,.87,-0.45,.18,.08,.52,stoneC);
    // geta left on the engawa by the open north door
    for(const gx of [-1.16,-0.99]) {
      box(gx,1.09,-1.50,.07,.03,.18,floorB);
      box(gx,1.115,-1.50,.02,.02,.11,C(0x7a3b36));
    }
    // veranda bench
    box(1.55,1.235,-1.55,.78,.05,.27,floorB);
    for(const bx of [1.24,1.86]) box(bx,1.15,-1.55,.06,.16,.22,dark);
    // futon aired over the pavilion deck rail (tagged cloth, finish 6:
    // the hanging panels breathe gently in the wind, pinned at the rail)
    box(1.05,1.765,3.62,.56,.06,.20,C(0xd9d2bd));
    const futonRoot = hb.root;
    delay(6); hb.root = V(1.05, 1.80, 3.62);
    box(1.05,1.50,3.745,.56,.46,.045,C(0xd9d2bd));
    box(1.05,1.50,3.495,.56,.46,.045,C(0xcabfa5));
    box(1.05,1.60,3.77,.56,.07,.014,C(0x51617e));
    delay(0); hb.root = futonRoot;
    box(1.05,1.82,3.62,.56,.05,.15,C(0xcabfa5));
    // bamboo blind lowered over the west wing south window
    box(-3.225,2.02,2.375,.92,.84,.015,C(0xbfa77e));
    for(let sy=1.66;sy<2.42;sy+=.11) box(-3.225,sy,2.39,.92,.016,.02,C(0x8a7a52));
    box(-3.225,1.58,2.39,.96,.035,.03,dark);
    // broom leaning by the west wing south door
    line(-4.22,1.90,2.34,-4.36,.92,2.56,.015,bamboo);
    tube([[-4.36,.92,2.56],[-4.40,.82,2.61]],[.022,.05],C(0xbfa77e),8);
    // moss at the wall bases where terrace meets plaster
    delay(3);
    for(const [mx,my,mz] of [[.62,1.03,3.00],[3.05,1.03,3.00],[-4.30,1.03,2.38],[-2.90,1.03,2.38],[3.22,1.03,-1.20],[3.22,1.03,.55],[-2.62,.85,-1.45]])
      ball(mx,my,mz,.10,.055,.075,C(0x67784f),8);
    delay(0);
    const houseMesh = hb.mesh(material);
    enlargeIsland(houseMesh.geometry);
    addChunked(houseMesh, 4.5);
    return houseMesh;
  }
  buildHouse();

  // stone abutment where the shore path lands on the dock head
  box(-1.1,dockTopY-.19,6.45,1.35,.38,.85,stone);
  box(-1.1,.205,7.24,1.58,.09,.13,timberDark);
  for(const x of [-1.57,-.63]) box(x,.20,7.02,.10,.14,.55,timberDark);
  // Individually spaced, weathered planks laid on two structural stringers.
  // Their near end meets the original island's stepping-stone approach.
  for (let i=0; i<15; i++) {
    const z=6.72+i*.145, y=.295-(i/14)*.04;
    box(-1.1,y,z,1.28,.085,.133,i%4===0?timberLight:timber);
    if(i%3===0) for(const x of [-1.63,-.57]) ball(x,y+.047,z,.018,.008,.018,timberDark,6);
  }
  for(const x of [-1.57,-.63]) {
    box(x,.2,8.0,.10,.14,1.9,timberDark);
    for(const z of [6.6,7.3,8.0,8.7]) {
      line(x,-.55,z,x,.35,z,.065,timberDark);
      box(x,.36,z,.16,.06,.16,timberLight);
    }
  }
  // ---- expanded front boat yard (bigger than the back fishing yard):
  // main landing 3.4 x 2.45 m, east finger pier 5 m, every deck carried
  // on piles driven through the water to the lakebed (algae band at the
  // waterline, cross-bracing between piles) -- nothing floats.
  const tube = (pts, r, c, seg = 10) => B.tube(pts.map(q => Array.isArray(q) ? V(q[0], q[1], q[2]) : q), r, c, seg);
  function pile(x, z, top) {
    line(x, -.55, z, x, top, z, .075, timberDark);
    line(x, -.05, z, x, .1, z, .082, C(0x4c5a3a)); // algae band at the waterline
    box(x, top + .03, z, .17, .06, .17, timberLight);
  }
  function bollard(x, z, topY) {
    line(x, topY - .22, z, x, topY, z, .07, timberDark);
    ball(x, topY + .01, z, .1, .045, .1, timberLight);
  }
  for (let i = 0; i < 17; i++) box(-.9, .265, 8.92 + i * .145, 3.4, .08, .133, i % 3 ? timber : timberLight);
  for (const x of [-2.35, -.9, .55]) box(x, .205, 10.0, .11, .13, 2.5, timberDark);
  for (const px of [-2.45, -.9, .65]) for (const pz of [9.0, 10.15, 11.25]) pile(px, pz, .27);
  for (const pz of [9.0, 11.25]) {
    tube([V(-2.45, -.08, pz), V(-.9, .24, pz)], [.035, .035], timberDark, 6);
    tube([V(-.9, -.08, pz), V(.65, .24, pz)], [.035, .035], timberDark, 6);
  }
  bollard(-2.45, 9.35, .52); bollard(-2.45, 10.75, .52);
  bollard(.65, 9.2, .52); bollard(.65, 11.2, .52);
  // connector deck filling the landing-to-finger gap at the south end
  for (let i = 0; i < 4; i++) box(1.05, .27, 10.55 + i * .145, 1.15, .07, .133, i % 2 ? timber : timberLight);
  // east finger pier: the houseboat berth, 1.2 wide x 5.0 long on piles
  for (let i = 0; i < 35; i++) box(1.9, .275, 7.55 + i * .145, 1.2, .08, .133, i % 4 ? timber : timberLight);
  for (const x of [1.42, 2.38]) box(x, .215, 9.9, .1, .13, 5.0, timberDark);
  for (const pz of [7.7, 9.1, 10.5, 12.35]) for (const px of [1.42, 2.38]) pile(px, pz, .28);
  for (const pz of [7.7, 12.35]) tube([V(1.42, -.06, pz), V(2.38, .25, pz)], [.032, .032], timberDark, 6);
  bollard(2.45, 8.3, .5); bollard(2.45, 10.9, .5); bollard(2.45, 12.2, .5);
  box(1.05, .33, 9.05, .95, .05, .3, timberLight, .12);   // gangplank to the finger pier
  // small rocks armoring the walkway post bases at the waterline
  rockQn(b, point(X - 1.57, -.02, 8.70), {x: .30, y: .22, z: .30}, .7, 11643552, .2, 2);
  rockQn(b, point(X - .63, -.04, 8.70), {x: .26, y: .20, z: .28}, 2.1, 12169885, .2, 2);
  rockQn(b, point(X - 2.00, .02, 7.05), {x: .22, y: .16, z: .24}, 1.2, 14075818, .2, 2);
  rockQn(b, point(X - .18, .00, 7.10), {x: .20, y: .15, z: .22}, 3.0, 10064258, .2, 2);

  // ---- rowboats (reference dinghy): sea-green bottom strake, weathered
  // grey topsides, red-brown cap rail, green inner boards, floorboards,
  // thwarts, ribs, rope lashings on the gunwale, hanging rope loops and
  // teal-capped stern posts. Drawn at 0.6 of the reference size, which
  // makes them true dinghies for the garden's visitors (seat, stretcher and
  // rowlocks sit where a rower of the visitor's height needs them). Each
  // boat is its own mesh, built in its own frame (centre at the waterline,
  // bow +z) then placed, so a visitor can take it out on the lake; its oars
  // and mooring lines are separate meshes for the same reason.
  function rowboatParts(strakeCols, inner) {
    const RX = -3.55, RZ = 9.9, L = 2.9;
    const stat = [[0, .44, .50, .10], [.36, .53, .47, .02], [.72, .58, .45, -.02], [1.09, .58, .45, -.02],
                  [1.45, .55, .47, .03], [1.81, .48, .52, .10], [2.17, .37, .58, .20], [2.53, .22, .66, .33], [2.9, .045, .74, .50]];
    const syz = zo => RZ - L / 2 + zo;
    const ff = [.45, .68, .84, .95, 1.02];
    const hullPt = (side, si, j) => {
      const [zo, w, sh, ke] = stat[si];
      return [RX + side * w * ff[j], ke + (sh - ke) * Math.pow(j / 4, 1.15), syz(zo)];
    };
    for (let si = 0; si < stat.length - 1; si++) {
      for (const side of [-1, 1]) {
        for (let j = 0; j < 4; j++) {
          face([hullPt(side, si, j), hullPt(side, si + 1, j), hullPt(side, si + 1, j + 1), hullPt(side, si, j + 1)],
            scaleCol(strakeCols[j], .92 + ((si * 7 + j * 3) % 4) * .04));
          if (j === 3) face([hullPt(side, si, 3), hullPt(side, si + 1, 3), hullPt(side, si + 1, 4), hullPt(side, si, 4)],
            scaleCol(strakeCols[4], .94 + (si % 3) * .04));
          if (j >= 2) { // green / dark inner lining boards, inset
            const ip = (sj) => { const q = hullPt(side, si, sj); return [RX + (q[0] - RX) * .93, q[1] + .015, q[2]]; };
            const ip1 = (sj) => { const q = hullPt(side, si + 1, sj); return [RX + (q[0] - RX) * .93, q[1] + .015, q[2]]; };
            face([ip(j), ip1(j), ip1(j + 1), ip(j + 1)], j === 2 ? C(0x6b4a33) : inner);
          }
        }
      }
      face([[RX - stat[si][1] * .45, stat[si][3], syz(stat[si][0])], [RX + stat[si][1] * .45, stat[si][3], syz(stat[si][0])],
            [RX + stat[si + 1][1] * .45, stat[si + 1][3], syz(stat[si + 1][0])], [RX - stat[si + 1][1] * .45, stat[si + 1][3], syz(stat[si + 1][0])]],
        C(0x59776a));
    }
    // transom: horizontal plank bands closing the stern
    for (let j = 0; j < 4; j++) {
      const a = hullPt(1, 0, j), b2 = hullPt(-1, 0, j), c2 = hullPt(-1, 0, j + 1), d2 = hullPt(1, 0, j + 1);
      face([b2, a, d2, c2], scaleCol(strakeCols[j], .95));
    }
    // clinker seams: a dark shadow line along every strake boundary,
    // following the stations just proud of the hull surface
    for (const side of [-1, 1]) for (const sj of [1, 2, 3]) {
      const pts = [];
      for (let si = 0; si < stat.length; si++) {
        const q = hullPt(side, si, sj);
        pts.push(V(RX + (q[0] - RX) * 1.012, q[1] + .004, q[2]));
      }
      tube(pts, pts.map(() => .009), C(0x4a3b2c), 5);
    }
    for (const ty of [.22, .36]) tube([V(RX - .4, ty, RZ - L / 2 - .005), V(RX + .4, ty, RZ - L / 2 - .005)], [.008, .008], C(0x4a3b2c), 4);
    // cap rail along both sheers + bow/stern joins, bow stem post
    for (const side of [-1, 1]) {
      tube(stat.map(s2 => V(RX + side * s2[1] * 1.02, s2[2], syz(s2[0]))), stat.map(() => .042), C(0x8a4a30), 8);
      tube([V(RX + side * .44, .5, syz(0)), V(RX + side * .2, .56, syz(2.9))], [.042, .04], C(0x8a4a30), 8);
    }
    tube([V(RX, .28, RZ + L / 2 - .04), V(RX, .6, RZ + L / 2 + .02), V(RX, .84, RZ + L / 2 + .05)], [.055, .048, .04], timberDark, 8);
    // stern posts with teal caps (the reference's near corner post)
    for (const side of [-1, 1]) {
      box(RX + side * .4, .68, RZ - L / 2, .09, .44, .09, timberDark);
      box(RX + side * .4, .93, RZ - L / 2, .13, .07, .13, C(0x3f6b6b));
    }
    // floorboards lengthwise, thwarts, ribs, oar, bucket, rope coil in bow
    for (const [fx, fl] of [[-.3, 1.5], [-.15, 1.95], [0, 2.2], [.15, 1.95], [.3, 1.5]])
      box(RX + fx, .055, RZ - .08, .13, .035, fl, fx === 0 ? timberLight : timber);
    box(RX, .34, RZ - .55, 1.02, .05, .3, timberLight);
    box(RX, .36, RZ + .5, .92, .05, .28, timberLight);
    for (const rz2 of [-1.0, -.4, .25, .85])
      tube([V(RX - .44, .17, RZ + rz2), V(RX - .3, .05, RZ + rz2), V(RX, .02, RZ + rz2), V(RX + .3, .05, RZ + rz2), V(RX + .44, .17, RZ + rz2)],
        [.018, .018, .018, .018, .018], timberDark, 6);
    // thwart knees down to the floorboards, stern sheets bench, two
    // more bent ribs toward the bow, oarlocks on the gunwale and a
    // shipped oar resting inside along the starboard side
    for (const [kz, ky] of [[RZ - .55, .34], [RZ + .5, .36]]) for (const sx of [-1, 1])
      box(RX + sx * .42, ky - .14, kz, .06, .26, .09, timberDark);
    box(RX, .4, RZ - 1.12, .82, .05, .3, timberLight);
    for (const sx of [-1, 1]) box(RX + sx * .36, .24, RZ - 1.12, .06, .3, .08, timberDark);
    for (const rz2 of [-.72, .58])
      tube([V(RX - .46, .2, RZ + rz2), V(RX - .31, .07, RZ + rz2), V(RX, .04, RZ + rz2), V(RX + .31, .07, RZ + rz2), V(RX + .46, .2, RZ + rz2)],
        [.016, .016, .016, .016, .016], timberDark, 6);
    // rowlocks a hand's breadth aft of the rowing thwart (the rower sits on
    // the forward thwart facing the stern), and the foot stretcher the
    // rower braces against, on two blocks off the floorboards
    for (const sx of [-1, 1]) {
      box(RX + sx * .49, .585, RZ + .22, .07, .05, .1, timberDark);
      for (const dz of [-.03, .03]) box(RX + sx * .49, .64, RZ + .22 + dz, .022, .09, .022, C(0x3a3f42));
    }
    box(RX, .2, RZ - .13, .4, .05, .15, timberLight, 0);
    for (const sx of [-1, 1]) box(RX + sx * .15, .125, RZ - .13, .05, .11, .05, timberDark);
    // little foredeck triangle at the bow with a cleat, rope fender
    // loops on both quarters, and a painter coil by the stern thwart
    face([[RX - .26, .66, RZ + 1.05], [RX + .26, .66, RZ + 1.05], [RX + .02, .76, RZ + 1.36], [RX - .02, .76, RZ + 1.36]], timber);
    box(RX, .7, RZ + 1.18, .16, .04, .05, timberDark);
    for (const sx of [-1, 1]) {
      tube([V(RX + sx * .55, .5, RZ - .9), V(RX + sx * .62, .22, RZ - .78), V(RX + sx * .55, .5, RZ - .66)], [.02, .02, .02], rope, 6);
      tube([V(RX + sx * .48, .55, RZ + 1.1), V(RX + sx * .54, .28, RZ + 1.22), V(RX + sx * .48, .55, RZ + 1.34)], [.02, .02, .02], rope, 6);
    }
    for (let i = 0; i < 2; i++) {
      const pts = [];
      for (let k = 0; k <= 10; k++) { const a = k / 10 * Math.PI * 2, rr = .13 - i * .04; pts.push(V(RX - .2 + Math.cos(a) * rr, .4 + i * .025, RZ - .62 + Math.sin(a) * rr)); }
      tube(pts, pts.map(() => .016), rope, 6);
    }
    tube([V(RX - .12, .07, RZ + .95), V(RX - .12, .24, RZ + .95)], [.085, .1], timberDark, 10);
    for (let i = 0; i < 2; i++) {
      const pts = [];
      for (let k = 0; k <= 10; k++) { const a = k / 10 * Math.PI * 2, rr = .17 - i * .05; pts.push(V(RX + Math.cos(a) * rr, .09 + i * .025, RZ + .78 + Math.sin(a) * rr)); }
      tube(pts, pts.map(() => .017), rope, 6);
    }
    // rope lashings wrapped round the cap rail, hanging loops on the west side
    for (const si of [1, 3, 5, 7]) for (const side of [-1, 1]) {
      const [zo, w, sh] = stat[si], cx2 = RX + side * w * 1.02;
      const pts = [];
      for (let k = 0; k <= 8; k++) { const a = k / 8 * Math.PI * 2; pts.push(V(cx2 + Math.cos(a) * .014, sh + Math.sin(a) * .056, syz(zo) + Math.cos(a) * .05)); }
      tube(pts, pts.map(() => .013), rope, 5);
    }
    tube([V(RX - .56, .5, RZ - 1.1), V(RX - .74, .12, RZ - .72), V(RX - .5, .48, RZ - .3)], [.022, .022, .022], rope, 6);
    tube([V(RX - .4, .9, RZ - L / 2), V(RX - .64, .42, RZ - 1.18), V(RX - .48, .5, RZ - .85)], [.02, .02, .02], rope, 6);
  }

  const ROWBOAT = { scale: .6, x: -3.55, z: 9.9 };
  const boats = [];
  function placeRigid(mesh, x, z, yaw, k) {
    const c = Math.cos(yaw), sn = Math.sin(yaw), ox = X + ROWBOAT.x, oz = ROWBOAT.z;
    for (const name of ['position', 'origin', 'normal']) {
      const attr = mesh.geometry.getAttribute(name);
      if (!attr) continue;
      const n = name === 'normal';
      mapXYZ(attr, (px, py, pz, o) => {
        const dx = n ? px : (px - ox) * k, dz = n ? pz : (pz - oz) * k;
        o[0] = (n ? 0 : X + x) + c * dx + sn * dz;
        o[1] = n ? py : py * k;
        o[2] = (n ? 0 : z) - sn * dx + c * dz;
      });
    }
    enlargeIsland(mesh.geometry);
    return mesh;
  }
  function rowboat(x, z, yaw, strakeCols, inner, moor) {
    const k = ROWBOAT.scale, saved = B;
    const hull = new Builder(), oars = new Builder(), ropes = new Builder();
    B = hull; rowboatParts(strakeCols, inner);
    // two oars shipped fore-and-aft on the thwarts while the boat is moored
    B = oars;
    for (const sx of [-1, 1]) {
      tube([V(ROWBOAT.x + sx * .3, .4, ROWBOAT.z - 1.25), V(ROWBOAT.x + sx * .34, .42, ROWBOAT.z + .9)], [.022, .018], timberLight, 6);
      box(ROWBOAT.x + sx * .35, .425, ROWBOAT.z + 1.1, .1, .02, .42, timberLight);
    }
    B = saved;
    const meshes = { hull: placeRigid(hull.mesh(material), x, z, yaw, k), oars: placeRigid(oars.mesh(material), x, z, yaw, k) };
    // mooring lines: bollard top -> sag -> cleat on the boat (boat frame)
    const c = Math.cos(yaw), sn = Math.sin(yaw);
    const onBoat = (dx, y, dz) => V(x + (c * dx + sn * dz) * k, y * k, z + (-sn * dx + c * dz) * k);
    B = ropes;
    for (const [bx, by, bz, sx2, sy2, sz2, dx, dy, dz] of moor)
      tube([V(bx, by, bz), V(sx2, sy2, sz2), onBoat(dx, dy, dz)], [.016, .014, .016], rope, 6);
    B = saved;
    meshes.ropes = ropes.mesh(material);
    enlargeIsland(meshes.ropes.geometry);
    for (const m of Object.values(meshes)) scene.add(m);
    // world frame: centre at the waterline, heading (bow) = yaw, metres = k*islandSize
    boats.push({ ...meshes, x: X + x * islandSize, z: z * islandSize, yaw, unit: k * islandSize });
  }
  // front boat yard, west berth along the landing, bow south (the reference boat)
  rowboat(-3.02, 10.4, 0, [C(0x66897a), C(0x8b968a), C(0xa39a8b), C(0x8f7f6d), C(0xa85f3c)], C(0x527a5c), [
    [-2.45, .52, 9.35, -2.7, .4, 9.45, .48, .48, -1.25],
    [-2.45, .52, 10.75, -2.68, .42, 10.95, .42, .56, 1.2],
  ]);
  // back fishing dock, east side, bow north: faded blue and ochre
  rowboat(2.52, -8.13, Math.PI, [C(0x5d7488), C(0x8f9696), C(0xa49c8c), C(0x8c7c69), C(0xb08a3e)], C(0x5f7480), [
    [1.95, .45, -7.2, 2.2, .3, -7.25, .44, .5, -1.25],
    [1.95, .45, -8.5, 2.2, .32, -8.65, .4, .56, 1.2],
  ]);

  // ---- houseboat (reference yagura-bune), east berth along the finger
  // pier, bow south: upswept hull, thatched cabin with lattice windows,
  // pleated cloth curtains billowing at the front opening, swan-neck
  // corner brackets, carved dragon prow with a hanging lantern, glowing
  // eave lanterns, rope fenders and a cormorant perched at the stern.
  { // the seat under the blossom, facing the lake
    const sx = 4.9, sz = 1.2, g = gradedGroundY(sx, sz);
    box(sx, g + .29, sz, .26, .05, .66, timberLight);
    for (const dz of [-.26, .26]) box(sx, g + .12, sz + dz, .22, .29, .07, timberDark);
  }
  const hullMark = B, hullB = new Builder();
  B = hullB;
  {
    const HX = 3.95, HZ = 10.35;
    const whull = C(0x6b4a33), whull2 = C(0x7d5f3f), wdark = C(0x4c3826);
    const hstat = [[-3.4, .30, 1.02, .52], [-2.55, .68, .88, .10], [-1.7, .88, .80, -.18], [-.85, .95, .76, -.26],
                   [0, .97, .76, -.27], [.85, .94, .78, -.22], [1.7, .86, .84, -.05], [2.55, .66, .96, .28], [3.4, .20, 1.22, .72]];
    const hz2 = zo => HZ + zo;
    const hf = [.5, .75, .9, 1.0];
    const hPt = (side, si, j) => {
      const [zo, w, sh, ke] = hstat[si];
      return [HX + side * w * hf[j], ke + (sh - ke) * (j / 3), hz2(zo)];
    };
    const hCols = [C(0x5d4630), C(0x6e5236), C(0x7d5f3f), C(0x8a6844)];
    for (let si = 0; si < hstat.length - 1; si++) {
      for (const side of [-1, 1]) {
        for (let j = 0; j < 3; j++)
          face([hPt(side, si, j), hPt(side, si + 1, j), hPt(side, si + 1, j + 1), hPt(side, si, j + 1)],
            scaleCol(hCols[j], .92 + ((si * 5 + j * 3) % 4) * .045));
        // seam lines along every strake boundary, plus a proud rubbing
        // strake at the turn of the bilge, all following the hull surface
        for (const sj of [1, 2, 3]) {
          const jp = hPt(side, si, sj), jp1 = hPt(side, si + 1, sj), off = sj === 1 ? 1.02 : 1.008;
          tube([V(HX + (jp[0] - HX) * off, jp[1] + .004, jp[2]), V(HX + (jp1[0] - HX) * off, jp1[1] + .004, jp1[2])],
            [sj === 1 ? .022 : .011, sj === 1 ? .022 : .011], sj === 1 ? C(0x54402c) : wdark, 5);
        }
      }
      face([[HX - hstat[si][1] * .5, hstat[si][3], hz2(hstat[si][0])], [HX + hstat[si][1] * .5, hstat[si][3], hz2(hstat[si][0])],
            [HX + hstat[si + 1][1] * .5, hstat[si + 1][3], hz2(hstat[si + 1][0])], [HX - hstat[si + 1][1] * .5, hstat[si + 1][3], hz2(hstat[si + 1][0])]],
        C(0x54402c));
    }
    for (const side of [-1, 1]) {
      tube(hstat.map(s2 => V(HX + side * s2[1], s2[2], hz2(s2[0]))), hstat.map(() => .05), C(0x7a5233), 8); // gunwale rail
      tube(hstat.map(s2 => V(HX + side * s2[1] * .93, s2[2] - .07, hz2(s2[0]))), hstat.map(() => .028), C(0x5d4630), 7); // inner cap rail
      for (const fz3 of [-1.5, .2, 1.8]) // rope fenders hanging along both hull sides
        tube([V(HX + side * .93, .8, HZ + fz3), V(HX + side * 1.06, .34, HZ + fz3 + .12), V(HX + side * .93, .8, HZ + fz3 + .26)], [.028, .028, .028], rope, 6);
    }
    // fore deck (south of cabin) and stern deck planks
    const foreW = [1.7, 1.64, 1.52, 1.34, 1.1, .78];
    for (let i = 0; i < 6; i++) box(HX, .84 + i * .035, HZ + 1.32 + i * .34, foreW[i], .05, .32, i % 2 ? timber : timberLight);
    const aftW = [1.05, 1.4, 1.62];
    for (let i = 0; i < 3; i++) box(HX, .88 + i * .02, HZ - 2.12 - i * .33, aftW[i], .05, .31, i % 2 ? timberLight : timber);
    // low deck rails on the fore and stern decks: tapered posts and a
    // handrail following the deck edge, with a gap at the cabin front
    for (const sx of [-1, 1]) {
      for (const [rz5, ox5] of [[1.45, .8], [2.1, .7], [2.75, .52]])
        tube([[HX + sx * ox5, .86, HZ + rz5], [HX + sx * ox5, 1.22, HZ + rz5]], [.024, .022], wdark, 6);
      tube([V(HX + sx * .8, 1.23, HZ + 1.3), V(HX + sx * .7, 1.24, HZ + 2.05), V(HX + sx * .5, 1.26, HZ + 2.8)], [.02, .02, .018], timber, 6);
      for (const rz5 of [-2.3, -2.85])
        tube([[HX + sx * .45, .9, HZ + rz5], [HX + sx * .45, 1.24, HZ + rz5]], [.024, .022], wdark, 6);
      tube([V(HX + sx * .45, 1.25, HZ - 2.15), V(HX + sx * .45, 1.25, HZ - 2.95)], [.02, .02], timber, 6);
    }
    // fore-deck hatch: framed coaming with its lid propped ajar
    box(HX - .28, .95, HZ + 2.05, .52, .1, .52, timberDark);
    box(HX - .28, 1.03, HZ + 1.86, .46, .04, .3, timberLight, .5);
    // stern bench and water jar on the after deck
    box(HX + .25, 1.02, HZ - 2.5, .6, .06, .3, timberLight);
    for (const sx of [-1, 1]) box(HX + .25 + sx * .24, .9, HZ - 2.5, .07, .2, .24, timberDark);
    tube([V(HX - .45, .92, HZ - 2.3), V(HX - .45, 1.08, HZ - 2.3), V(HX - .45, 1.2, HZ - 2.3)], [.11, .13, .07], C(0x8a6a4a), 8);
    // rudder blade hung at the stern with its tiller shipped over the deck
    box(HX, .30, HZ - 3.52, .07, .74, .3, wdark, .1);
    box(HX, .52, HZ - 3.44, .1, .05, .22, C(0x2e2a26));
    box(HX, .24, HZ - 3.44, .1, .05, .22, C(0x2e2a26));
    tube([V(HX, .62, HZ - 3.45), V(HX, .95, HZ - 2.7)], [.03, .024], timberDark, 6);
    // cabin: corner posts, glowing paper walls with lattice, open front
    const CZ0 = HZ - 1.95, CZ1 = HZ + 1.15, CM = (CZ0 + CZ1) / 2;
    box(HX, .58, CM, 1.2, .07, 3.0, C(0x3d2c1e)); // cabin floor, visible through the front opening
    for (const sx of [-1, 1]) for (const sz of [CZ0, CZ1]) {
      tube([[HX + sx * .56, .85, sz], [HX + sx * .56, 1.95, sz]], [.055, .05], wdark, 8);
      box(HX + sx * .56, .88, sz, .17, .09, .17, timberDark);   // post foot block
      box(HX + sx * .56, 1.97, sz, .15, .08, .15, timberDark);   // post cap block
    }
    const paperH = C(0xf2e3ba);
    for (const sx of [-1, 1]) {
      box(HX + sx * .56, 1.40, CM, .035, 1.04, 2.95, paperH);
      for (let i = 0; i < 9; i++) box(HX + sx * .585, 1.40, CZ0 + .18 + i * .335, .03, 1.04, .04, wdark);
      for (const ly of [1.02, 1.40, 1.78]) box(HX + sx * .585, ly, CM, .03, .055, 2.95, wdark);
      box(HX + sx * .58, 1.90, CM, .05, .09, 3.05, timberDark);   // heavy top/bottom frame rails
      box(HX + sx * .58, .90, CM, .05, .09, 3.05, timberDark);
    }
    box(HX, 1.40, CZ0, 1.12, 1.04, .035, paperH); // back wall
    for (let i = 0; i < 4; i++) box(HX - .42 + i * .28, 1.40, CZ0 - .025, .05, 1.04, .03, wdark);
    for (const ly of [1.02, 1.40, 1.78]) box(HX, ly, CZ0 - .025, 1.12, .055, .03, wdark);
    box(HX, 1.40, CZ0 - .045, .5, 1.0, .03, C(0x6b4a33));      // cabin door on the back wall
    box(HX, 1.40, CZ0 - .065, .4, .9, .015, C(0x7d5f3f));
    ball(HX + .17, 1.40, CZ0 - .09, .03, .03, .03, C(0xd8b36a), 7); // brass door knob
    box(HX, 1.98, CZ0 - .04, .56, .12, .03, wdark);                // gilt name board over the door
    for (let i = 0; i < 3; i++) ball(HX - .14 + i * .14, 1.98, CZ0 - .06, .026, .026, .012, C(0xd8b36a), 7);
    box(HX, 1.42, CZ0 + .18, 1.04, 1.02, .03, paperH); // interior glow panel seen through curtains
    // lived-in interior glimpsed through the curtain gap: a low table
    // with iron teapot, zabuton cushions either side
    box(HX, 1.12, CM + .3, .7, .07, .6, timberDark);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(HX + sx * .26, .94, CM + .3 + sz * .22, .08, .18, .08, timberDark);
    box(HX - .36, .93, CM + .3, .3, .06, .3, C(0x7a4a3a));
    box(HX + .36, .93, CM + .3, .3, .06, .3, C(0x51617e));
    ball(HX, 1.2, CM + .3, .07, .055, .07, C(0x3a3f42), 8);
    tube([V(HX, 1.24, CM + .3), V(HX + .02, 1.3, CM + .26)], [.014, .008], C(0x3a3f42), 5);
    // andon lamp standing on the cabin floor, lighting the home room
    box(HX - .38, .70, CM - .7, .15, .16, .15, paperH);
    box(HX - .38, .80, CM - .7, .19, .03, .19, timberDark);
    box(HX - .38, .845, CM - .7, .06, .03, .06, timberDark);
    box(HX, 1.90, CZ1, 1.18, .09, .07, wdark);     // front top rail the curtains hang from
    box(HX, .9, CZ1, 1.18, .1, .07, wdark);        // front sill
    // front-left shoji sliding door, closed: paper panel, lattice and
    // a wooden pull, so the cabin reads as an enclosed home room
    box(HX - .29, 1.40, CZ1 + .01, .54, 1.04, .03, paperH);
    for (let i = 0; i < 3; i++) box(HX - .5 + i * .21, 1.40, CZ1 + .035, .045, 1.04, .025, wdark);
    for (const ly of [1.02, 1.40, 1.78]) box(HX - .29, ly, CZ1 + .035, .54, .05, .025, wdark);
    box(HX - .07, 1.40, CZ1 + .06, .05, .16, .03, timberDark);
    // swan-neck brackets from the front corner posts down to the gunwale
    for (const sx of [-1, 1]) {
      tube([V(HX + sx * .56, 1.84, CZ1 + .02), V(HX + sx * .97, 1.52, CZ1 + .55), V(HX + sx * .9, 1.02, CZ1 + .95)], [.05, .045, .035], wdark, 7);
      tube([V(HX + sx * .56, 1.58, CZ1 + .02), V(HX + sx * .88, 1.32, CZ1 + .4), V(HX + sx * .84, 1.05, CZ1 + .62)], [.032, .028, .02], wdark, 6);
    }
    // cloth curtains: pleated panels on a rod under the front rail,
    // tagged as cloth (finish 6) with their origin at the rail, so the
    // wind shader breathes through them -- pinned at the top, free at
    // the hem, gentle rather than wild. The baked billow is kept small
    // now that the shader does the moving.
    const clothA = C(0xdde3d6), clothB = C(0xcdd5c6);
    tube([V(HX - .60, 1.94, CZ1 + .1), V(HX, 1.96, CZ1 + .12), V(HX + .60, 1.94, CZ1 + .1)], [.016, .016, .016], wdark, 6); // curtain rod
    for (const sx of [-1, 1]) ball(HX + sx * .62, 1.94, CZ1 + .1, .035, .035, .035, C(0xd8b36a), 7); // rod finials
    const prevRoot = b.root;
    for (const side of [1]) {
      const x0c = HX + .02, nu = 10, nv = 7, ph = side * 1.7;
      const cPt = (u, v) => {
        const hemWave = .02 * Math.sin(u * 7 + ph) * Math.pow(v, 3);
        return [x0c + u * .54,
                1.92 - v * .78 + hemWave,
                CZ1 + .07 + v * (.07 * Math.sin(Math.PI * v) * Math.sin(Math.PI * (u * .9 + .08)) + .028 * Math.sin(u * 18 + ph) * v + .04 * v * v * v * Math.sin(u * Math.PI))];
      };
      B.delay = 6; B.root = V(x0c + .27, 1.94, CZ1 + .07);
      for (let iu = 0; iu < nu; iu++) for (let iv = 0; iv < nv; iv++) {
        const shade = .97 + .05 * (0.5 + 0.5 * Math.sin(iu / nu * Math.PI * 6 + ph));
        face([cPt(iu / nu, iv / nv), cPt((iu + 1) / nu, iv / nv), cPt((iu + 1) / nu, (iv + 1) / nv), cPt(iu / nu, (iv + 1) / nv)],
          scaleCol(iu % 2 ? clothA : clothB, shade));
      }
      for (let iu = 0; iu < nu; iu++) // darker header tape along the rod
        face([cPt(iu / nu, 0), cPt((iu + 1) / nu, 0), cPt((iu + 1) / nu, .09), cPt(iu / nu, .09)], C(0xb9c2ae));
      for (const ru of [.12, .5, .88]) { // brass rings tying panel to rod
        const rp = cPt(ru, .02);
        tube([V(rp[0], rp[1] + .05, rp[2]), V(rp[0], rp[1] + .11, rp[2])], [.012, .012], C(0xd8b36a), 5);
      }
      const hem = [];
      for (let iu = 0; iu <= nu; iu++) hem.push(V(...cPt(iu / nu, 1)));
      tube(hem, hem.map(() => .012), clothB, 5);
      B.delay = 0;
      const tc = cPt(1, .82); // tie-back cord to the corner post
      tube([V(...tc), V(HX + .58, 1.30, CZ1 + .04)], [.011, .011], rope, 5);
    }
    B.root = prevRoot;
    // thatched hip roof: straw strips over a flare, rolled eave edge,
    // upturned corners, ridge finials at both ends
    {
      const eY = 2.02, rY = 2.46, eX = .74, eZ0 = CZ0 - .15, eZ1 = CZ1 + .3, rX = .24, rZ0 = CZ0 + .45, rZ1 = CZ1 - .45;
      const straw = [C(0xa8925f), C(0x97855a), C(0xb09a68)];
      function roofStrip(pa, pb, pc, pd, tone) { // quad corners a-b (top), d-c (bottom)
        for (let i = 0; i < 3; i++) {
          const t0 = i / 3, t1 = (i + 1) / 3;
          const L0 = pa.map((v, k) => v + (pd[k] - v) * t0), L1 = pa.map((v, k) => v + (pd[k] - v) * t1);
          const R0 = pb.map((v, k) => v + (pc[k] - v) * t0), R1 = pb.map((v, k) => v + (pc[k] - v) * t1);
          face([L0, R0, R1, L1], scaleCol(straw[(tone + i) % 3], .94 + (i % 2) * .08));
        }
      }
      roofStrip([HX - rX, rY, rZ1], [HX + rX, rY, rZ1], [HX + eX, eY, eZ1], [HX - eX, eY, eZ1], 0);       // south slope
      roofStrip([HX + rX, rY, rZ0], [HX - rX, rY, rZ0], [HX - eX, eY, eZ0], [HX + eX, eY, eZ0], 1);       // north slope
      roofStrip([HX + rX, rY, rZ0], [HX + rX, rY, rZ1], [HX + eX, eY, eZ1], [HX + eX, eY, eZ0], 2);       // east slope
      roofStrip([HX - rX, rY, rZ1], [HX - rX, rY, rZ0], [HX - eX, eY, eZ0], [HX - eX, eY, eZ1], 0);       // west slope
      const eave = [];
      for (const [ex2, ez2] of [[-eX, eZ0], [eX, eZ0], [eX, eZ1], [-eX, eZ1], [-eX, eZ0]]) eave.push(V(HX + ex2, eY, ez2));
      tube(eave, eave.map(() => .045), C(0x77683f), 7);
      for (const sx of [-1, 1]) for (const ez2 of [eZ0, eZ1])
        tube([V(HX + sx * eX, eY, ez2), V(HX + sx * (eX + .1), eY + .09, ez2 + (ez2 > CM ? .1 : -.1))], [.042, .02], C(0x77683f), 6);
      box(HX, rY + .02, (rZ0 + rZ1) / 2, .56, .1, rZ1 - rZ0 + .3, C(0x8a7648)); // ridge cap roll
      box(HX, rY + .09, (rZ0 + rZ1) / 2, .36, .07, rZ1 - rZ0 + .16, C(0x77683f));
      for (const rz3 of [rZ1, rZ0]) {
        ball(HX, rY + .1, rz3, .09, .1, .09, wdark, 8);
        tube([V(HX, rY + .14, rz3), V(HX, rY + .3, rz3 + (rz3 > CM ? .05 : -.05))], [.035, .008], wdark, 6);
      }
  
      // rafter tails under the eaves, dark soffit strips front and back,
      // straw bundle lines running down both long slopes, cord bands
      // over the ridge, and tassels at the four eave corners
      for (const sx of [-1, 1]) for (let i = 0; i < 7; i++) {
        const rz6 = eZ0 + .25 + i * ((eZ1 - eZ0 - .5) / 6);
        box(HX + sx * (eX - .02), eY - .05, rz6, .16, .045, .07, timberDark);
      }
      box(HX, eY - .03, eZ1 - .02, 2 * eX, .05, .1, C(0x5d4a33));
      box(HX, eY - .03, eZ0 + .02, 2 * eX, .05, .1, C(0x5d4a33));
      for (const lx6 of [-.6, -.3, 0, .3, .6]) {
        tube([V(HX + lx6 * .6, rY + .01, rZ1), V(HX + lx6, eY + .02, eZ1 - .04)], [.011, .011], C(0x8a7648), 4);
        tube([V(HX + lx6 * .6, rY + .01, rZ0), V(HX + lx6, eY + .02, eZ0 + .04)], [.011, .011], C(0x8a7648), 4);
      }
      for (const rz6 of [rZ0 + .3, (rZ0 + rZ1) / 2, rZ1 - .3])
        box(HX, rY + .06, rz6, .84, .13, .07, C(0x6b5732));
      for (const sx of [-1, 1]) for (const ez2 of [eZ0, eZ1])
        tube([V(HX + sx * eX, eY - .02, ez2), V(HX + sx * eX, eY - .16, ez2)], [.016, .005], C(0xa33b23), 5);
    }
    // hanging lanterns: paper body, caps, ribs, cord and tassel
    function hangLantern(x, y, z, topY) {
      tube([[x, topY, z], [x, y + .17, z]], [.011, .011], ink, 5);
      tube([[x, y + .15, z], [x, y + .1, z]], [.07, .095], ink, 9);
      tube([[x, y + .1, z], [x, y - .1, z]], [.098, .098], lantern, 10);
      tube([[x, y - .1, z], [x, y - .16, z]], [.075, .045], ink, 9);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + .4;
        line(x + Math.cos(a) * .099, y + .09, z + Math.sin(a) * .099, x + Math.cos(a) * .099, y - .09, z + Math.sin(a) * .099, .006, ink);
      }
      tube([[x, y - .16, z], [x, y - .3, z]], [.014, .006], C(0xa33b23), 5);
    }
    hangLantern(HX - .74, 1.84, CZ1 + .22, 2.10);
    hangLantern(HX + .74, 1.84, CZ1 + .22, 2.10);
    hangLantern(HX - .74, 1.84, CZ0 - .22, 2.10);
    hangLantern(HX + .74, 1.84, CZ0 - .22, 2.10);
    // carved dragon prow (south bow) with its own hanging lantern arm:
    // upswept stem neck, defined head and snout, swept-back horns, small
    // crest spikes down the neck, whisker curls at the jaw
    tube([V(HX, .5, HZ + 3.22), V(HX, .92, HZ + 3.52), V(HX, 1.28, HZ + 3.64), V(HX, 1.44, HZ + 3.6)], [.075, .06, .05, .04], wdark, 8);
    for (const [sy, sz5] of [[.78, 3.42], [1.05, 3.55], [1.3, 3.62]]) // iron straps binding the neck
      box(HX, sy, HZ + sz5, .15, .05, .12, C(0x2e2a26));
    for (const [sy2, sz6] of [[.92, 3.56], [1.16, 3.62], [1.38, 3.66]]) // scale plates down the throat
      box(HX, sy2, HZ + sz6 + .03, .11, .09, .05, C(0x6b4a33));
    ball(HX, 1.5, HZ + 3.66, .155, .125, .24, wdark, 9);
    box(HX, 1.44, HZ + 3.88, .12, .09, .2, C(0x5d4630));
    box(HX, 1.34, HZ + 3.84, .1, .045, .16, C(0x6b4a33));
    ball(HX, 1.56, HZ + 3.8, .045, .04, .045, C(0x8a6844), 7);
    ball(HX, 1.56, HZ + 3.8, .045, .04, .045, C(0x8a6844), 7);
    for (const sx of [-1, 1]) {
      tube([V(HX + sx * .07, 1.58, HZ + 3.56), V(HX + sx * .12, 1.76, HZ + 3.38), V(HX + sx * .1, 1.9, HZ + 3.3)], [.024, .015, .005], C(0x8a6844), 6);
      tube([V(HX + sx * .09, 1.5, HZ + 3.78), V(HX + sx * .17, 1.44, HZ + 3.9), V(HX + sx * .14, 1.36, HZ + 3.96)], [.013, .011, .005], wdark, 5);
      ball(HX + sx * .09, 1.54, HZ + 3.74, .032, .032, .032, C(0xd8b36a), 7);
    }
    for (const [cz4, cy4, ch4] of [[3.52, 1.32, .16], [3.38, 1.12, .13], [3.26, .92, .1]])
      tube([V(HX, cy4, HZ + cz4), V(HX, cy4 + ch4, HZ + cz4 - .09)], [.026, .004], C(0x6b4a33), 6);
    tube([V(HX, 1.4, HZ + 3.6), V(HX, 1.58, HZ + 3.88), V(HX, 1.62, HZ + 4.04)], [.024, .02, .016], wdark, 6);
    hangLantern(HX, 1.28, HZ + 4.02, 1.6);
    // cormorant perched at the stern tip, rope coil and bucket on foredeck
    {
      const bx4 = HX - .12, bz4 = HZ - 3.3;
      tube([[bx4, .95, bz4], [bx4, 1.12, bz4]], [.03, .026], timberDark, 6); // perch post under the cormorant
      ball(bx4, 1.16, bz4, .13, .11, .3, C(0x2e2a26), 9);
      ball(bx4, 1.12, bz4 + .05, .1, .07, .2, C(0x3a352e), 8);
      tube([V(bx4, 1.2, bz4 + .18), V(bx4, 1.38, bz4 + .26), V(bx4, 1.5, bz4 + .3)], [.035, .028, .024], C(0x2e2a26), 7);
      ball(bx4, 1.52, bz4 + .31, .055, .05, .075, C(0x2e2a26), 8);
      tube([V(bx4, 1.5, bz4 + .36), V(bx4, 1.44, bz4 + .55)], [.014, .002], C(0x8a7a4a), 6);
      box(bx4, 1.12, bz4 - .3, .12, .03, .24, C(0x2e2a26), .25);
    }
    for (let i = 0; i < 3; i++) {
      const pts = [];
      for (let k = 0; k <= 10; k++) { const a = k / 10 * Math.PI * 2, rr = .2 - i * .055; pts.push(V(HX - .35 + Math.cos(a) * rr, .94 + i * .03, HZ + 2.1 + Math.sin(a) * rr)); }
      tube(pts, pts.map(() => .02), rope, 6);
    }
    tube([V(HX + .45, .92, HZ + 1.7), V(HX + .45, 1.1, HZ + 1.7)], [.09, .105], timberDark, 10);
    tube([V(HX - .72, .95, HZ + 1.3), V(HX - .78, 1.0, HZ + 2.9)], [.028, .022], timberLight, 7); // long pole along the west rail
    // mooring ropes from the finger pier bollards, sagging over the water
    tube([V(2.45, .5, 8.3), V(2.7, .34, 8.55), V(HX - .88, .84, HZ - 1.8)], [.016, .014, .016], rope, 6);
    tube([V(2.45, .5, 12.2), V(2.72, .36, 12.5), V(HX - .82, .9, HZ + 2.2)], [.016, .014, .016], rope, 6);
    tube([V(2.45, .5, 10.9), V(2.62, .38, 11.1), V(HX - .85, .82, HZ - .4)], [.015, .013, .015], rope, 6);
    for (const bz2 of [8.3, 10.9, 12.2]) // rope wraps wound on the bollards
      tube([V(2.45, .48, bz2), V(2.45, .56, bz2)], [.085, .07], rope, 8);
  }
  B = hullMark;
  const houseboat = hullB.mesh(new material.constructor({
    uniforms: material.uniforms, vertexShader: material.vertexShader, fragmentShader: material.fragmentShader,
    side: material.side, defines: { ...material.defines, HULL: 1 },
  }));
  enlargeIsland(houseboat.geometry);
  scene.add(houseboat);

  // boat-yard stores on the west shore: crates and a barrel
  {
    box(-0.30,1.14,5.85,.42,.42,.42,timber);
    box(-0.30,1.05,6.06,.44,.06,.03,timberDark);
    box(-0.30,1.24,6.06,.44,.06,.03,timberDark);
    box(-0.28,1.56,5.83,.40,.42,.40,timberLight,.16);
    b.tube([V(-2.02,.93,5.85),V(-2.02,1.21,5.85),V(-2.02,1.48,5.85)],[.15,.185,.15],timber,12);
    b.tube([V(-2.02,1.06,5.85),V(-2.02,1.12,5.85)],[.19,.19],timberDark,12);
    b.tube([V(-2.02,1.31,5.85),V(-2.02,1.37,5.85)],[.185,.185],timberDark,12);
  }
  // coiled rope and a bucket on the landing; oars racked on its west edge
  for(const [ccx,ccz] of [[-1.57,9.80]]) {
    for(let rI=0;rI<3;rI++) {
      const rr=.16-rI*.05, pts=[];
      for(let k=0;k<=10;k++) { const a=k/10*Math.PI*2; pts.push(V(ccx+Math.cos(a)*rr,.318+rI*.022,ccz+Math.sin(a)*rr)); }
      b.tube(pts,pts.map(()=>.018),rope,6);
    }
  }
  b.tube([V(-.40,.305,9.95),V(-.40,.52,9.95)],[.09,.105],timberDark,10);
  for(const pz of [9.80,9.10]) box(-1.85,.81,pz,.07,1.0,.07,timberDark);
  line(-1.85,1.28,9.80,-1.85,1.28,9.10,.03,timberDark);
  for(const oz of [-.12,.12])
    b.tube([V(-1.75,.34,9.45+oz),V(-1.89,.82,9.42+oz),V(-1.95,1.30,9.40+oz)],[.018,.015,.045],timberLight,8);


  // ---- east garden path to the back fishing yard ----
  // route: dry garden east edge -> east side, clear of the plaster wall,
  // the east door steps and the east maple site -> west along the front of the
  // feature rock at (4.2,-4.6) -> through the north fence gate -> to the
  // fishing dock head in the clear gap of the back shore. The west and
  // north-west approaches are blocked by placed rocks and the terrace
  // corner, so the path goes the long way round the east side.
  let backFlip = 0;
  for(const [sx,sz] of eastBackPts)
    box(sx,gradedGroundY(sx,sz)+.04,sz,.52,.07,.36, backFlip++%2?stone:darkStone, ((backFlip*37)%5-2)*.16);
  // ---- fishing dock: longer and wider than the front boat dock ----
  box(1.30,gradedGroundY(1.30,-5.80)+.05,-5.80,1.25,.12,.45,stone);
  box(1.30,gradedGroundY(1.30,-5.62)+.05,-5.62,1.20,.11,.40,stone);
  // two stone steps from the shore slab down onto the deck
  for(const [sz,top] of [[-6.08,.681],[-6.22,.509]]) box(1.30,(top+.33)/2,sz,1.0,top-.33,.14,stone);
  for(let i=0,z=-5.72; z>-9.30; z-=0.145, i++) {
    const y=.30+(z+5.72)*.009;
    box(1.2,y,z,1.70,.08,.133, i%4?timber:timberLight);
    if(i%4===0) for(const nx of [.5,1.9]) ball(nx,y+.047,z,.018,.008,.018,timberDark,6);
  }
  for(let i=0,z=-9.37; z>-10.85; z-=0.145, i++)
    box(1.2,.262,z,2.70,.08,.133, i%3?timber:timberLight);
  for(const x of [.55,1.85]) box(x,.19,-7.70,.10,.13,3.40,timberDark);
  for(const x of [.05,2.35]) box(x,.185,-10.05,.10,.13,1.70,timberDark);
  box(1.2,.20,-5.95,1.95,.09,.12,timberDark);
  box(1.2,.185,-10.78,2.75,.09,.12,timberDark);
  for(const z of [-5.90,-7.20,-8.50]) for(const x of [.45,1.95]) {
    line(x,-.50,z,x,.40,z,.07,timberDark);
    box(x,.42,z,.15,.05,.15,timberLight);
  }
  for(const [x,z] of [[.02,-9.50],[2.38,-9.50],[.02,-10.70],[2.38,-10.70],[1.20,-10.75]]) {
    line(x,-.50,z,x,.44,z,.075,timberDark);
    box(x,.46,z,.16,.05,.16,timberLight);
  }
  for(const [x,z] of [[.18,-10.00],[2.22,-10.00]]) {
    line(x,-.35,z,x,.52,z,.075,timberDark);
    ball(x,.53,z,.105,.045,.105,timberLight);
  }
  // benches: two on the landing facing the water, one in the yard
  for(const [bx2,bz2,by] of [[0.75,-10.42,.302],[1.95,-10.42,.302],[1.30,-4.60,gradedGroundY(1.30,-4.60)]]) {
    box(bx2,by+.30,bz2,1.15,.06,.34,timberLight);
    for(const lx of [-.48,.48]) {
      box(bx2+lx,by+.15,bz2,.08,.30,.28,timberDark);
      box(bx2+lx,by+.55,bz2+.185,.07,.55,.07,timberDark);
    }
    box(bx2,by+.58,bz2+.20,1.15,.16,.05,timber);
  }
  // fish drying rack down the landing west edge
  for(const pz of [-10.30,-9.62]) line(0.02,.30,pz,0.02,1.85,pz,.03,timberDark);
  line(0.02,1.78,-10.30,0.02,1.78,-9.62,.022,timber);
  for(let k=0;k<6;k++)
    box(0.02,1.52,-10.18+k*.13,.025,.34,.13, k%2?C(0xb9c2b8):C(0xa8b4ac), (k%2?.12:-.12));
  // rope coils, a bucket and a crate on the landing
  for(const [ccx,ccz] of [[0.55,-9.75],[1.80,-9.70]]) {
    for(let rI=0;rI<3;rI++) {
      const rr=.16-rI*.05, pts=[];
      for(let k=0;k<=10;k++) { const a=k/10*Math.PI*2; pts.push(V(ccx+Math.cos(a)*rr,.325+rI*.022,ccz+Math.sin(a)*rr)); }
      b.tube(pts,pts.map(()=>.018),rope,6);
    }
  }
  b.tube([V(1.35,.302,-9.60),V(1.35,.52,-9.60)],[.09,.105],timberDark,10);
  box(2.28,.51,-9.50,.42,.42,.42,timber);
  box(2.28,.42,-9.72,.44,.06,.03,timberDark);
  box(2.28,.60,-9.72,.44,.06,.03,timberDark);
  // oars leaning on the east bollard
  for(const ox of [0,.10])
    b.tube([V(2.30-ox,.32,-9.82),V(2.40-ox,.72,-10.02),V(2.44-ox,1.05,-10.18)],[.018,.015,.04],timberLight,8);
  // small rocks armoring the back dock post bases
  rockQn(b, point(X+.45,-.05,-7.20), {x:.28,y:.20,z:.28}, .9, 11643552, .2, 2);
  rockQn(b, point(X+1.95,-.05,-7.20), {x:.26,y:.19,z:.26}, 2.2, 12169885, .2, 2);
  rockQn(b, point(X+.02,-.05,-10.70), {x:.27,y:.20,z:.27}, 1.4, 14075818, .2, 2);
  rockQn(b, point(X+2.38,-.05,-10.70), {x:.27,y:.20,z:.27}, 2.9, 10064258, .2, 2);
  // ---- fishing yard stores on the shore behind the fence ----
  // net drying rack
  {
    const gyN = gradedGroundY(0.70,-4.85);
    for(const px of [0.10,1.30]) {
      const gy = gradedGroundY(px,-4.85);
      line(px,gy-.05,-4.85,px,gy+1.78,-4.85,.035,timberDark);
    }
    line(0.10,gyN+1.72,-4.85,1.30,gyN+1.72,-4.85,.025,timberDark);
    box(0.70,gyN+.95,-4.85,1.20,1.30,.015,C(0x8a9078));
    for(let nx=0.22;nx<1.25;nx+=.15) box(nx,gyN+.95,-4.832,.015,1.30,.018,darkStone);
    for(let k=0;k<5;k++) box(0.70,gyN+.45+k*.26,-4.832,1.20,.015,.018,darkStone);
  }
  // fish crates and barrels
  {
    const gyC = gradedGroundY(0.15,-4.55);
    box(0.15,gyC+.21,-4.55,.42,.42,.42,timber);
    box(0.15,gyC+.12,-4.325,.44,.06,.03,timberDark);
    box(0.15,gyC+.31,-4.325,.44,.06,.03,timberDark);
    box(0.17,gyC+.63,-4.53,.40,.42,.40,timberLight,.15);
    for(const [bx3,bz3] of [[0.45,-5.50],[0.85,-5.45]]) {
      const gy = gradedGroundY(bx3,bz3);
      b.tube([V(bx3,gy,bz3),V(bx3,gy+.28,bz3),V(bx3,gy+.55,bz3)],[.15,.185,.15],timber,12);
      b.tube([V(bx3,gy+.14,bz3),V(bx3,gy+.20,bz3)],[.19,.19],timberDark,12);
      b.tube([V(bx3,gy+.39,bz3),V(bx3,gy+.45,bz3)],[.185,.185],timberDark,12);
    }
  }
  const extra=b.mesh(material);
  enlargeIsland(extra.geometry);
  addChunked(extra, 5);
  // World-space ground height of this island (the terrain sheet before
  // planting), for visitors walking its paths.
  const groundAt = (wx, wz) => islandSize * gradedGroundY((wx - X) / islandSize, wz / islandSize);
  return { extra, grassChunks, canopyChunks, groundAt, boats, houseboat };
}
