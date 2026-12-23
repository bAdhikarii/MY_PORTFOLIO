// Open-water navigation, tour planning and boat wakes for the visitor's
// dinghies. The water map is rasterised from the garden meshes themselves
// (anything between the surface and a seated rower's head blocks a boat), so
// it stays correct when the islands change.
async function buildWaterMap(scene, material, skip) {
  const cell = .4, x0 = -20, z0 = -27, nx = 170, nz = 140, N = nx * nz;
  const solid = new Uint8Array(N);
  const mark = (x, z) => {
    const i = Math.floor((x - x0) / cell), k = Math.floor((z - z0) / cell);
    if (i >= 0 && k >= 0 && i < nx && k < nz) solid[k * nx + i] = 1;
  };
  scene.updateMatrixWorld();
  const meshes = [];
  scene.traverse(o => { if (o.isMesh && (o.material === material || o.material.defines?.HULL) && !skip.has(o) && o.geometry.index) meshes.push(o); });
  // millions of triangles: work in short slices so no frame is held up
  let slice = performance.now();
  for (const o of meshes) {
    const at = o.geometry.attributes.position, idx = o.geometry.index.array, m = o.matrixWorld.elements;
    const inter = at.isInterleavedBufferAttribute;
    const a = inter ? at.data.array : at.array, st = inter ? at.data.stride : 3, off = inter ? at.offset : 0;
    const height = q => m[1] * a[q] + m[5] * a[q + 1] + m[9] * a[q + 2] + m[13];
    const wx = q => m[0] * a[q] + m[4] * a[q + 1] + m[8] * a[q + 2] + m[12];
    const wz = q => m[2] * a[q] + m[6] * a[q + 1] + m[10] * a[q + 2] + m[14];
    for (let t = 0; t < idx.length; t += 3) {
      if (t % 30000 === 0 && performance.now() - slice > 6) {
        await new Promise(done => setTimeout(done));
        slice = performance.now();
      }
      const p = off + idx[t] * st, q = off + idx[t + 1] * st, r = off + idx[t + 2] * st;
      const py = height(p), qy = height(q), ry = height(r);
      if ((py <= .02 && qy <= .02 && ry <= .02) || (py >= 1.15 && qy >= 1.15 && ry >= 1.15)) continue;
      const px = wx(p), pz = wz(p), qx = wx(q), qz = wz(q), rx = wx(r), rz = wz(r);
      const edge = Math.max(Math.abs(qx - px), Math.abs(qz - pz), Math.abs(rx - px), Math.abs(rz - pz));
      const n = Math.max(1, Math.ceil(edge / (cell * .7)));
      for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
        const u = i / n, v = j / n, w = 1 - u - v;
        mark(px * w + qx * u + rx * v, pz * w + qz * u + rz * v);
      }
    }
  }
  // distance (world units) from every cell to the nearest obstacle
  const dist = new Float32Array(N);
  for (let i = 0; i < N; i++) dist[i] = solid[i] ? 0 : 1e4;
  for (const s of [1, -1]) for (let n = 0; n < N; n++) {
    const c = s > 0 ? n : N - 1 - n, i = c % nx, k = (c / nx) | 0;
    for (const [di, dk, w] of [[-s, 0, 1], [0, -s, 1], [-s, -s, 1.414], [s, -s, 1.414]]) {
      const a = i + di, b = k + dk;
      if (a >= 0 && b >= 0 && a < nx && b < nz) dist[c] = Math.min(dist[c], dist[b * nx + a] + w * cell);
    }
  }
  const index = (x, z) => {
    const i = Math.max(0, Math.min(nx - 1, Math.floor((x - x0) / cell))), k = Math.max(0, Math.min(nz - 1, Math.floor((z - z0) / cell)));
    return k * nx + i;
  };
  const centre = c => [x0 + (c % nx + .5) * cell, z0 + (((c / nx) | 0) + .5) * cell];
  const clearance = (x, z) => dist[index(x, z)];
  const NEED = 1.15, WANT = 2.8;
  function openCell(x, z, need) { // nearest cell with room for the oars
    let best = -1, bd = 1e9;
    for (let c = 0; c < N; c++) {
      if (dist[c] < need) continue;
      const [px, pz] = centre(c), d = (px - x) * (px - x) + (pz - z) * (pz - z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function search(from, to, bias) { // A* that prefers open water, bent by this trip's "current"
    const g = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N), heap = [];
    const push = (f, c) => {
      heap.push([f, c]);
      for (let i = heap.length - 1; i > 0;) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]]; i = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0;;) {
          let j = i * 2 + 1;
          if (j >= heap.length) break;
          if (j + 1 < heap.length && heap[j + 1][0] < heap[j][0]) j++;
          if (heap[i][0] <= heap[j][0]) break;
          [heap[i], heap[j]] = [heap[j], heap[i]]; i = j;
        }
      }
      return top[1];
    };
    const tx = to % nx, tz = (to / nx) | 0;
    g[from] = 0; push(0, from);
    while (heap.length) {
      const c = pop();
      if (done[c]) continue; // every cell is expanded once
      done[c] = 1;
      if (c === to) {
        const out = [];
        for (let q = to; q >= 0; q = prev[q]) out.push(centre(q));
        return out.reverse();
      }
      const i = c % nx, k = (c / nx) | 0;
      for (let di = -1; di <= 1; di++) for (let dk = -1; dk <= 1; dk++) {
        const a = i + di, b = k + dk, d = b * nx + a;
        if ((!di && !dk) || a < 0 || b < 0 || a >= nx || b >= nz || done[d] || dist[d] < NEED) continue;
        const cost = g[c] + Math.hypot(di, dk) * (1 + 4 * Math.max(0, WANT - dist[d]) / WANT + bias(a, b));
        if (cost < g[d]) { g[d] = cost; prev[d] = c; push(cost + Math.hypot(a - tx, b - tz), d); }
      }
    }
    return null;
  }
  const clear = (a, b) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / cell) + 1;
    const need = Math.max(NEED, Math.min(WANT, clearance(a[0], a[1]), clearance(b[0], b[1])) - .3);
    for (let i = 1; i < n; i++) if (clearance(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) < need) return false;
    return true;
  };
  function smoothRoute(raw) { // straighten the grid steps, then round the corners
    let pts = [raw[0]];
    for (let i = 0; i < raw.length - 1;) {
      let j = Math.min(raw.length - 1, i + 14);
      while (j > i + 1 && !clear(raw[i], raw[j])) j--;
      pts.push(raw[j]); i = j;
    }
    for (let pass = 0; pass < 3; pass++) {
      const next = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        next.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]);
      }
      next.push(pts[pts.length - 1]);
      pts = next;
    }
    return pts;
  }

  // A new outing every time: from `start`, visit random open water around the
  // two islands and finish at `home`. Returns points plus where to rest.
  const CX = 11, CZ = 1, RX = 23, RZ = 16;
  function around(angle, scale) {
    for (let r = scale; r < 1.5; r += .03) {
      const x = CX + Math.cos(angle) * RX * r, z = CZ + Math.sin(angle) * RZ * r;
      if (clearance(x, z) >= 2) return [x, z];
    }
    return null;
  }
  function tour(start, home, random = Math.random, direct = false) {
    const rnd = (a, b) => a + random() * (b - a);
    const a0 = Math.atan2((start[1] - CZ) / RZ, (start[0] - CX) / RX), dir = random() < .5 ? -1 : 1;
    const kind = random(), way = [];
    const p = rnd(0, 6.3), q = rnd(0, 6.3), f = rnd(.11, .22), g = rnd(.13, .26);
    const bias = (i, k) => 1.3 * Math.max(0, Math.sin(i * f + p) * Math.sin(k * g + q));
    if (kind < .45) { // right round both islands, sometimes close in, sometimes wide
      for (let i = 1; i <= 7; i++) way.push(around(a0 + dir * (i * Math.PI / 4 + rnd(-.25, .25)), rnd(.8, 1.28)));
    } else if (kind < .78) { // a long reach one way, back on a different line
      const reach = rnd(1.8, 3.8), out = rnd(.8, 1.25), back = out > 1.02 ? out - rnd(.25, .4) : out + rnd(.25, .4);
      for (const [f2, r] of [[.35, out + rnd(-.15, .15)], [.7, out + rnd(-.15, .15)], [1, out], [.66, back], [.33, back + rnd(-.1, .1)]])
        way.push(around(a0 + dir * reach * f2, r));
    } else { // potter about, wherever the fancy takes us
      for (let i = 0, n = 3 + (random() * 3 | 0); i < n; i++) way.push(around(a0 + rnd(-2.4, 2.4), rnd(.75, 1.28)));
    }
    const stops = direct ? [start, home] : [start, ...way.filter(Boolean), home];
    let points = [start];
    const rests = [];
    for (let i = 1; i < stops.length; i++) {
      const from = openCell(points[points.length - 1][0], points[points.length - 1][1], NEED);
      const to = openCell(stops[i][0], stops[i][1], NEED);
      const raw = from >= 0 && to >= 0 && search(from, to, bias);
      if (!raw) continue;
      points = points.concat(raw.slice(1));
      if (!direct && i < stops.length - 1 && random() < .4) rests.push({ at: points.length - 1, time: rnd(3, 9) });
    }
    if (points.length < 2) return null;
    // rest spots are remembered as positions: smoothing renumbers the points
    const spots = rests.map(r => ({ x: points[r.at][0], z: points[r.at][1], time: r.time }));
    points.push(home);
    return { points: smoothRoute(points), rests: spots };
  }
  return { clearance, tour, around, solid, dist, cell, x0, z0, nx, nz };
}

// Trail of recent boat positions for the water shader's wake: `points` holds
// SAMPLES vec4(x, z, age, strength) per boat, `boxes` a bounding circle each.
function createWake(points, boxes) {
  const SAMPLES = 12, STEP = .6, trails = [];
  return function update(boats, dt) {
    for (let b = 0; b < boats.length && b < boxes.length; b++) {
      const B = boats[b], k = Math.max(0, Math.min(1, (Math.abs(B.v) - .06) / .6));
      let t = trails[b];
      if (!t) t = trails[b] = { clock: 0, p: Array.from({ length: SAMPLES }, () => [B.x, B.z, 99, 0]) };
      for (const s of t.p) s[2] += dt;
      t.clock += dt;
      // wake leaves the hull a little astern of the centre
      const x = B.x - Math.sin(B.yaw) * .55, z = B.z - Math.cos(B.yaw) * .55;
      if (t.clock >= STEP) { t.clock %= STEP; t.p.pop(); t.p.splice(1, 0, [x, z, 0, k]); }
      t.p[0][0] = x; t.p[0][1] = z; t.p[0][2] = 0; t.p[0][3] = k;
      let lo = 1e9, hi = -1e9, lz = 1e9, hz = -1e9, live = 0;
      t.p.forEach((s, i) => {
        points[b * SAMPLES + i].set(s[0], s[1], Math.min(s[2], 99), s[2] < SAMPLES * STEP ? s[3] : 0);
        if (s[2] < SAMPLES * STEP && s[3] > 0) {
          live = 1;
          lo = Math.min(lo, s[0]); hi = Math.max(hi, s[0]); lz = Math.min(lz, s[1]); hz = Math.max(hz, s[1]);
        }
      });
      if (live) boxes[b].set((lo + hi) / 2, (lz + hz) / 2, Math.hypot(hi - lo, hz - lz) / 2 + 3.4, 0);
      else boxes[b].set(0, 0, -1, 0);
    }
  };
}
