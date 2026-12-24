// A visitor strolls the garden: the Motionlab studio character (Xbot rig,
// "Alex" in the Everyday look), packed by scripts/build-character.py into
// assets/visitor.bin and streamed in after the first frame. The vendored
// three.js is tree-shaken (no Skeleton/AnimationMixer), so skinning and clip
// sampling live here: the CPU samples the clips into 67 bone matrices per
// frame and a float texture carries them to a skinned copy of the garden
// vertex stage. The figure is shaded by the unchanged garden fragment shader
// (kind 0, finish 6, the same path as atlas-textured architecture), so it
// takes the sun, tree shadows, weather, night lamps and lake mist exactly
// like the rest of the scene. It lives on layer 3: drawn by the main and
// mirror cameras, skipped by the static sun-shadow pass (which only re-renders
// when the sun moves); a soft contact shadow grounds it instead.
//
// Now and then the visitor takes one of the two dinghies out (picked at
// random): walks down to its dock, steps in (the boat dips and rocks), sits,
// unships the oars and rows a freshly planned tour of the lake (boating.js),
// resting or gliding as the mood takes them, comes back, spins the boat and backs it into its berth, ships the oars, climbs
// out and walks back up to the house. The rowing stroke is the studio's IK
// rig baked against these boats' rowlocks (scripts/export-studio-clips.mjs);
// each oar is drawn from the rower's hand through its rowlock, so the blades
// enter the water on the drive (rings spread from each catch) and clear it,
// feathered, on the recovery. The boat surges with every drive, pitches,
// rolls and bobs on the swell, and settles lower with the rower aboard.
function createVisitors({ scene, makeMaterial, Mesh, Geometry, Attribute, DataTexture, groundAt, boats = [], ripple = null, material = null, wake = null, wakeBox = null, scare = null, env = () => ({ rain: 0, snow: 0, winter: 0, night: 0 }), sound = null, watch = null, feed = null, fliers = () => [], birds = () => [], lamps = null, voice = () => {}, url = "assets/visitor.bin" }) {
  const api = { visitors: [], boats: [], water: null, update() {} };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  if (typeof fetch !== "function" || typeof DecompressionStream === "undefined") return api;
  const waterReady = material ? buildWaterMap(scene, material, new Set(boats.flatMap(bt => [bt.hull, bt.oars, bt.ropes]))) : Promise.resolve(null);
  waterReady.catch(() => {}); // handled below; silences early rejection. Rowing starts only once api.water lands.

  const VARY = `centroid varying vec2 vGlbUv;
centroid varying vec4 vGlbRect;
centroid varying float vGlbTex;
centroid varying vec3 vWorld;
centroid varying vec3 vNormal;
centroid varying vec3 vColor;
centroid varying vec3 vData;`;
  const VS = `uniform sampler2D boneTex;
attribute vec3 pigment;
attribute vec4 aJoint;
attribute vec4 aWeight;
${VARY}
mat4 bone(float j){
  int y=int(j+.5);
  return mat4(texelFetch(boneTex,ivec2(0,y),0),texelFetch(boneTex,ivec2(1,y),0),
              texelFetch(boneTex,ivec2(2,y),0),texelFetch(boneTex,ivec2(3,y),0));
}
void main(){
  mat4 S=bone(aJoint.x)*aWeight.x+bone(aJoint.y)*aWeight.y+bone(aJoint.z)*aWeight.z+bone(aJoint.w)*aWeight.w;
  vec3 p=(S*vec4(position,1.)).xyz;
  vNormal=normalize(mat3(S)*normal);
  vWorld=p;vColor=pigment;vData=vec3(0.,0.,6.);
  vGlbUv=vec2(0.);vGlbRect=vec4(0.);vGlbTex=0.;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
  // Rigid props (boats, oars): the garden vertex stage with a model matrix.
  const RIGID_VS = `attribute vec3 pigment;
attribute vec3 traits;
${VARY}
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  vWorld=w.xyz;vNormal=normalize(mat3(modelMatrix)*normal);vColor=pigment;vData=traits;
  vGlbUv=vec2(0.);vGlbRect=vec4(0.);vGlbTex=0.;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

  // ---------------------------------------------------------------- math
  const mul = (a, b, o) => { // column-major 4x4: o = a*b
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  };
  const compose = (t, ti, q, qi, s, si, o) => {
    const x = q[qi], y = q[qi + 1], z = q[qi + 2], w = q[qi + 3];
    const sx = s[si], sy = s[si + 1], sz = s[si + 2];
    o[0] = (1 - 2 * (y * y + z * z)) * sx; o[1] = 2 * (x * y + z * w) * sx; o[2] = 2 * (x * z - y * w) * sx; o[3] = 0;
    o[4] = 2 * (x * y - z * w) * sy; o[5] = (1 - 2 * (x * x + z * z)) * sy; o[6] = 2 * (y * z + x * w) * sy; o[7] = 0;
    o[8] = 2 * (x * z + y * w) * sz; o[9] = 2 * (y * z - x * w) * sz; o[10] = (1 - 2 * (x * x + y * y)) * sz; o[11] = 0;
    o[12] = t[ti]; o[13] = t[ti + 1]; o[14] = t[ti + 2]; o[15] = 1;
    return o;
  };
  // o = T(x,y,z) * RotY(yaw) * RotX(pitch) * RotZ(roll) * scale
  function pose(o, x, y, z, yaw, pitch = 0, roll = 0, s = 1) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    o[0] = (cy * cr + sy * sp * sr) * s; o[1] = cp * sr * s; o[2] = (-sy * cr + cy * sp * sr) * s; o[3] = 0;
    o[4] = (-cy * sr + sy * sp * cr) * s; o[5] = cp * cr * s; o[6] = (sy * sr + cy * sp * cr) * s; o[7] = 0;
    o[8] = sy * cp * s; o[9] = -sp * s; o[10] = cy * cp * s; o[11] = 0;
    o[12] = x; o[13] = y; o[14] = z; o[15] = 1;
    return o;
  }
  const apply = (m, x, y, z, o, w = 1) => {
    o[0] = m[0] * x + m[4] * y + m[8] * z + m[12] * w;
    o[1] = m[1] * x + m[5] * y + m[9] * z + m[13] * w;
    o[2] = m[2] * x + m[6] * y + m[10] * z + m[14] * w;
    return o;
  };
  const smooth = (a, b, k) => a + (b - a) * k;
  const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
  const norm3 = v => { const n = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= n; v[1] /= n; v[2] /= n; return v; };
  const keys = (k, p) => { // piecewise-linear [[p, v], ...] eased between keys
    if (p <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) if (p <= k[i][0]) return smooth(k[i - 1][1], k[i][1], ease((p - k[i - 1][0]) / (k[i][0] - k[i - 1][0])));
    return k[k.length - 1][1];
  };
  function eachXYZ(attr, fn) {
    const inter = attr.isInterleavedBufferAttribute;
    const arr = inter ? attr.data.array : attr.array, st = inter ? attr.data.stride : attr.itemSize, off = inter ? attr.offset : 0;
    const o = [0, 0, 0];
    for (let i = 0; i < attr.count; i++) {
      const k = off + i * st;
      fn(arr[k], arr[k + 1], arr[k + 2], o);
      arr[k] = o[0]; arr[k + 1] = o[1]; arr[k + 2] = o[2];
    }
    if (inter) attr.data.needsUpdate = true; else attr.needsUpdate = true;
  }
  function makePath(points) { // [[x, z, y?], ...]; y omitted = walk on the ground
    const pts = points.map(([x, z, y]) => ({ x, z, y }));
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const total = cum[cum.length - 1];
    return {
      pts, cum, total,
      at(s, o) {
        s = Math.max(0, Math.min(total, s));
        let i = 1;
        while (i < cum.length - 1 && cum[i] < s) i++;
        const a = pts[i - 1], b = pts[i], t = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
        o.x = smooth(a.x, b.x, t); o.z = smooth(a.z, b.z, t);
        o.y = a.y !== undefined && b.y !== undefined ? smooth(a.y, b.y, t) : groundAt(o.x, o.z);
        o.dx = b.x - a.x; o.dz = b.z - a.z;
        return o;
      },
    };
  }

  // ---------------------------------------------------------------- footing
  // groundAt is only the lie of the land: the slabs, steps and planks are drawn
  // on top of it. Index the upward faces along the walking lines, once, so feet
  // can stand on what is actually there.
  let footing = null;
  const stand = (x, z, y) => footing ? footing(x, z, y) ?? y : y;
  async function buildFooting(lines) {
    const C = .25, key = (i, k) => (i + 2048) * 4096 + k + 2048, cells = new Map(), o = {};
    for (const path of lines) for (let at = 0; ; at += .2) {
      path.at(at, o);
      const i = Math.floor(o.x / C), k = Math.floor(o.z / C);
      for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { // and how high the path runs there
        let cell = cells.get(key(i + a, k + b));
        if (!cell) cells.set(key(i + a, k + b), cell = { lo: o.y, hi: o.y, faces: [] });
        cell.lo = Math.min(cell.lo, o.y); cell.hi = Math.max(cell.hi, o.y);
      }
      if (at >= path.total) break;
    }
    scene.updateMatrixWorld();
    const meshes = [];
    scene.traverse(m => { if (m.isMesh && m.material === material && m.geometry.index && m.geometry.attributes.traits) meshes.push(m); });
    const v = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    let slice = performance.now();
    for (const mesh of meshes) {
      const P = mesh.geometry.attributes.position, T = mesh.geometry.attributes.traits, idx = mesh.geometry.index.array, m = mesh.matrixWorld.elements;
      for (let t = 0; t < idx.length; t += 3) {
        if (t % 30000 === 0 && performance.now() - slice > 6) { await new Promise(done => setTimeout(done)); slice = performance.now(); }
        if (T.getX(idx[t]) > 2) continue; // building, land and stones (kinds 0-2): no leaves, grass or water
        for (let c = 0; c < 3; c++) {
          const n = idx[t + c], x = P.getX(n), y = P.getY(n), z = P.getZ(n);
          for (let e = 0; e < 3; e++) v[c * 3 + e] = m[e] * x + m[4 + e] * y + m[8 + e] * z + m[12 + e];
        }
        const low = Math.min(v[1], v[4], v[7]), high = Math.max(v[1], v[4], v[7]);
        if (high < -.2 || low > 3) continue;
        const ux = v[3] - v[0], uy = v[4] - v[1], uz = v[5] - v[2], wx = v[6] - v[0], wy = v[7] - v[1], wz = v[8] - v[2];
        const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        if (ny * ny <= .36 * (nx * nx + ny * ny + nz * nz)) continue; // too steep to stand on
        const i1 = Math.floor(Math.max(v[0], v[3], v[6]) / C), k1 = Math.floor(Math.max(v[2], v[5], v[8]) / C);
        let tri = null;
        for (let i = Math.floor(Math.min(v[0], v[3], v[6]) / C); i <= i1; i++)
          for (let k = Math.floor(Math.min(v[2], v[5], v[8]) / C); k <= k1; k++) {
            const cell = cells.get(key(i, k));
            if (cell && high > cell.lo - .4 && low < cell.hi + .5) cell.faces.push(tri = tri || v.slice());
          }
      }
    }
    const height = (x, z, lo, hi) => { // the highest face at (x, z) between lo and hi
      let best = null;
      const cell = cells.get(key(Math.floor(x / C), Math.floor(z / C)));
      for (const q of cell ? cell.faces : []) {
        const det = (q[5] - q[8]) * (q[0] - q[6]) + (q[6] - q[3]) * (q[2] - q[8]);
        if (Math.abs(det) < 1e-9) continue;
        const a = ((q[5] - q[8]) * (x - q[6]) + (q[6] - q[3]) * (z - q[8])) / det, b = ((q[8] - q[2]) * (x - q[6]) + (q[0] - q[6]) * (z - q[8])) / det;
        if (a < -1e-4 || b < -1e-4 || a + b > 1.0001) continue;
        const h = a * q[1] + b * q[4] + (1 - a - b) * q[7];
        if (h >= lo && h <= hi && (best === null || h > best)) best = h;
      }
      return best;
    };
    // a foot is not a point: the highest of a few spots under it, within a step
    // of the lie of the land (so never up onto a bench or a rail)
    const R = .06, SPOTS = [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]];
    footing = (x, z, y) => {
      let best = null;
      for (const [dx, dz] of SPOTS) { const h = height(x + dx, z + dz, y - .2, y + .26); if (h !== null && (best === null || h > best)) best = h; }
      return best;
    };
  }

  // ---------------------------------------------------------------- asset
  function parse(buf) {
    const dv = new DataView(buf);
    if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== "ISV1") throw new Error("visitor: bad asset");
    const hl = dv.getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
    const base = 8 + hl;
    const blob = (name, T) => { const [o, n] = head.blobs[name]; return new T(buf, base + o, n / T.BYTES_PER_ELEMENT); };
    const J = head.joints;
    const clips = {};
    for (const c of head.clips) {
      const rot = blob(c.name + ".rot", Int16Array), tra = blob(c.name + ".tra", Float32Array);
      const rOff = new Int32Array(J), tOff = new Int32Array(J);
      let ro = 0, to = 0;
      for (let j = 0; j < J; j++) {
        rOff[j] = ro; ro += (c.rotMask[j] ? c.keys : 1) * 4;
        tOff[j] = to; to += (c.traMask[j] ? c.keys : 1) * 3;
      }
      clips[c.name] = { ...c, rot, tra, rOff, tOff };
    }
    return { head, J, clips, blob };
  }

  function buildGeometry(a) {
    const { head, blob } = a, n = head.vertices;
    const pq = blob("pos", Uint16Array), mn = head.posMin, mx = head.posMax;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) { const k = i % 3; pos[i] = mn[k] + (mx[k] - mn[k]) * pq[i] / 65535; }
    const cb = blob("col", Uint8Array), col = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) col[i] = Math.pow(cb[i] / 255, 2.2);
    const g = new Geometry();
    g.setAttribute("position", new Attribute(pos, 3));
    g.setAttribute("normal", new Attribute(blob("nrm", Int8Array), 3, true));
    g.setAttribute("pigment", new Attribute(col, 3));
    g.setAttribute("aJoint", new Attribute(blob("jnt", Uint8Array), 4));
    g.setAttribute("aWeight", new Attribute(blob("wgt", Uint8Array), 4, true));
    g.setIndex(new Attribute(blob("idx", Uint16Array), 1));
    // GPU-only attributes: drop the CPU copies after first upload.
    for (const n of ["normal", "pigment", "aJoint", "aWeight"]) { const a = g.getAttribute(n); if (a) a.onUpload(() => { a.array = null; }); }
    return g;
  }

  // Soft contact shadow: a small dark disc under the feet, layer 3 like the figure.
  function contactShadow() {
    const seg = 20, pos = [0, 0, 0], idx = [];
    for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2; pos.push(Math.cos(a), 0, Math.sin(a)); }
    const g = new Geometry();
    g.setAttribute("position", new Attribute(new Float32Array(pos), 3));
    for (let i = 0; i < seg; i++) idx.push(0, 1 + (i + 1) % seg, 1 + i);
    g.setIndex(new Attribute(new Uint16Array(idx), 1));
    const m = makeMaterial();
    m.vertexShader = `centroid varying float vEdge;
void main(){vEdge=length(position.xz);gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`;
    m.fragmentShader = `uniform vec4 lumens;centroid varying float vEdge;
void main(){float a=(1.-smoothstep(.0,1.,vEdge))*(.22+.2*lumens.w);gl_FragColor=vec4(0.,0.,0.,a);}`;
    m.transparent = true; m.depthWrite = false; m.side = 0;
    m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
    return new Mesh(g, m);
  }

  // ---------------------------------------------------------------- boats
  // A sculling oar in its own frame: +X from the handle end to the blade
  // tip, blade width along Y, thickness along Z. World units (1.3 long:
  // about 1.9 m for the visitor's 1.25 = 1.82 m).
  const OAR = { length: 1.3, grip: .05, blade: 1.15 };
  function oarGeometry() {
    const P = [], N = [], C = [], I = [];
    const lin = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map(c => Math.pow(c / 255, 2.2));
    function cyl(x0, x1, r0, r1, col) {
      const seg = 7, base = P.length / 3, c = lin(col);
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * Math.PI * 2, cy = Math.cos(a), cz = Math.sin(a);
        P.push(x0, cy * r0, cz * r0, x1, cy * r1, cz * r1); N.push(0, cy, cz, 0, cy, cz); C.push(...c, ...c);
      }
      for (let i = 0; i < seg; i++) { const a = base + i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    function box(x0, x1, hy, hz, col) {
      const c = lin(col), cx = (x0 + x1) / 2, hx = (x1 - x0) / 2;
      for (const [n, u, v] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
        [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]]) {
        const base = P.length / 3, h = [hx, hy, hz];
        for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          P.push(cx + (n[0] + su * u[0] + sv * v[0]) * h[0], (n[1] + su * u[1] + sv * v[1]) * h[1], (n[2] + su * u[2] + sv * v[2]) * h[2]);
          N.push(...n); C.push(...c);
        }
        I.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    cyl(0, .1, .013, .013, 0x6b4a33);          // handle, darkened by hands
    cyl(.1, .27, .016, .017, 0xc9a77c);        // loom
    cyl(.27, .33, .021, .021, 0x4a3426);       // leather collar at the rowlock
    cyl(.33, .99, .017, .013, 0xc9a77c);       // shaft
    box(.97, 1.3, .042, .006, 0xb38d62);       // blade
    box(1.2, 1.3, .0425, .0065, 0x3f6b6b);     // painted tip, like the stern-post caps
    const g = new Geometry();
    g.setAttribute("position", new Attribute(new Float32Array(P), 3));
    g.setAttribute("normal", new Attribute(new Float32Array(N), 3));
    g.setAttribute("pigment", new Attribute(new Float32Array(C), 3));
    g.setAttribute("traits", new Attribute(new Float32Array(P.length).fill(0).map((_, i) => i % 3 === 2 ? 6 : 0), 3));
    g.setIndex(new Attribute(new Uint16Array(I), 1));
    return g;
  }
  function setFrame(mesh, o, ax, wd) { // oar frame: X = ax, Y = blade width (wd made orthogonal)
    const d = wd[0] * ax[0] + wd[1] * ax[1] + wd[2] * ax[2];
    const y = norm3([wd[0] - ax[0] * d, wd[1] - ax[1] * d, wd[2] - ax[2] * d]);
    const z = [ax[1] * y[2] - ax[2] * y[1], ax[2] * y[0] - ax[0] * y[2], ax[0] * y[1] - ax[1] * y[0]];
    const e = mesh.matrix.elements;
    e[0] = ax[0]; e[1] = ax[1]; e[2] = ax[2]; e[3] = 0;
    e[4] = y[0]; e[5] = y[1]; e[6] = y[2]; e[7] = 0;
    e[8] = z[0]; e[9] = z[1]; e[10] = z[2]; e[11] = 0;
    e[12] = o[0]; e[13] = o[1]; e[14] = o[2]; e[15] = 1;
    mesh.matrixWorldNeedsUpdate = true;
  }

  // Boat frame (from second-island.js): centre at the waterline, bow +z,
  // design units x unit = world. The visitor drives the boat's pose.
  function makeBoat(b, i, oarGeo) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    for (const name of ["position", "origin", "normal"]) {
      const at = b.hull.geometry.getAttribute(name);
      if (!at) continue;
      const n = name === "normal";
      eachXYZ(at, (x, y, z, o) => {
        const dx = n ? x : x - b.x, dz = n ? z : z - b.z;
        o[0] = c * dx - s * dz; o[1] = y; o[2] = s * dx + c * dz;
      });
    }
    const material = makeMaterial();
    material.vertexShader = RIGID_VS;
    const hull = b.hull;
    hull.material = material; hull.layers.set(3); hull.matrixAutoUpdate = false; hull.frustumCulled = false;
    b.oars.visible = false;
    const oars = [0, 1].map(() => {
      const m = new Mesh(oarGeo, material);
      m.layers.set(3); m.matrixAutoUpdate = false; m.frustumCulled = false;
      scene.add(m);
      return m;
    });
    const u = b.unit;
    return {
      hull, ropes: b.ropes, oars, unit: u,
      home: { x: b.x, z: b.z, yaw: b.yaw },
      x: b.x, z: b.z, yaw: b.yaw, v: 0, rider: null, M: new Float64Array(16),
      heave: 0, hv: 0, roll: 0, rv: 0, pitch: 0, pv: 0, load: 0, thrust: 0, t: i * 3.7,
      moored: true, rowing: false, w: 0,
      // the rower's left oar works the lock on the boat's -x side (rower faces the stern)
      locks: [[-.49 * u, .61 * u, .22 * u], [.49 * u, .61 * u, .22 * u]],
      shipped: [[-.2, .29, -.86], [.2, .29, -.86]],
      seatTop: .385 * u, seatZ: .5 * u, floor: .0725 * u,
    };
  }
  const v3 = () => [0, 0, 0];
  const _a = v3(), _b = v3(), _c = v3();
  function shipOar(B, k, out) { // resting fore-and-aft on the thwarts
    const s = B.shipped[k];
    apply(B.M, s[0], s[1], s[2], out.o);
    apply(B.M, k ? .015 : -.015, .012, 1, out.ax, 0); norm3(out.ax);
    apply(B.M, 1, 0, 0, out.wd, 0);
    return out;
  }
  function stepBoat(B, dt) {
    B.t += dt;
    const t = B.t;
    for (const o of api.boats) {
      if (o === B || Math.abs(o.v) < .1) continue;
      const near = 1 - Math.hypot(o.x - B.x, o.z - B.z) / 7;
      if (near > 0) { const push = near * Math.abs(o.v) * dt; B.rv += .5 * push * Math.sin(t * 4.7); B.hv += .25 * push * Math.sin(t * 6.1); }
    }
    const heaveT = -.024 * B.load + .005 * Math.sin(t * 1.31) + .003 * Math.sin(t * 2.17 + 1);
    B.hv += (-30 * (B.heave - heaveT) - 3.4 * B.hv) * dt; B.heave += B.hv * dt;
    const rollT = .011 * Math.sin(t * .93 + .5) + .004 * Math.sin(t * 1.7);
    B.rv += (-17 * (B.roll - rollT) - 1.5 * B.rv) * dt; B.roll += B.rv * dt;
    const pitchT = .007 * Math.sin(t * 1.07 + 2) - .022 * B.thrust; // the bow lifts as each drive pulls
    B.pv += (-22 * (B.pitch - pitchT) - 3.2 * B.pv) * dt; B.pitch += B.pv * dt;
    pose(B.M, B.x, B.heave, B.z, B.yaw, B.pitch, B.roll);
    const e = B.hull.matrix.elements;
    for (let k = 0; k < 16; k++) e[k] = B.M[k];
    B.hull.matrixWorldNeedsUpdate = true;
    B.ropes.visible = B.moored;
    if (!B.rowing) for (let k = 0; k < 2; k++) { const f = shipOar(B, k, OF[k]); setFrame(B.oars[k], f.o, f.ax, f.wd); }
  }
  const OF = [0, 1].map(() => ({ o: v3(), ax: v3(), wd: v3() }));
  const OR = [0, 1].map(() => ({ o: v3(), ax: v3(), wd: v3() }));

  // a small bronze bell on a timber frame by the courtyard path
  function bellStand(x, z) {
    const floor = 1.079, parts = [
      [-.3, 0, -.3, .62, .028, ".2,.07,.04"], [.3, 0, .3, .62, .028, ".2,.07,.04"], [-.36, .62, .36, .62, .032, ".12,.05,.03"],
      [0, .6, 0, .5, .006, ".1,.08,.05"],
    ];
    const rings = [[.5, .02], [.49, .07], [.44, .095], [.3, .105], [.24, .13], [.215, .128]];
    const P = [], C = [], I = [], seg = 10;
    const tube = (x0, y0, x1, y1, r, rgb) => {
      const c = rgb.split(",").map(Number), base = P.length / 3, dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      for (let i = 0; i < seg; i++) {
        const t = i / seg * Math.PI * 2, u = Math.cos(t), v = Math.sin(t), shade = .75 + .3 * u;
        P.push(x0 + nx * u * r, y0 + ny * u * r, v * r, x1 + nx * u * r, y1 + ny * u * r, v * r);
        C.push(c[0] * shade, c[1] * shade, c[2] * shade, c[0] * shade, c[1] * shade, c[2] * shade);
      }
      for (let i = 0; i < seg; i++) { const a2 = base + i * 2, b = base + (i + 1) % seg * 2; I.push(a2, a2 + 1, b, b, a2 + 1, b + 1); }
    };
    for (const [x0, y0, x1, y1, r, rgb] of parts) tube(x0, y0, x1, y1, r, rgb);
    const base = P.length / 3;
    for (const [y, r] of rings) for (let i = 0; i < seg; i++) {
      const t = i / seg * Math.PI * 2, s = .7 + .45 * Math.max(0, Math.sin(t + .6));
      P.push(Math.cos(t) * r, y, Math.sin(t) * r); C.push(.42 * s, .27 * s, .08 * s);
    }
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < seg; i++) {
      const p = base + k * seg + i, q = base + k * seg + (i + 1) % seg;
      I.push(p, q, p + seg, q, q + seg, p + seg);
    }
    const g = new Geometry();
    g.setAttribute("position", new Attribute(new Float32Array(P), 3));
    g.setAttribute("pigment", new Attribute(new Float32Array(C), 3));
    g.setIndex(new Attribute(new Uint16Array(I), 1));
    const m = makeMaterial();
    m.vertexShader = `attribute vec3 pigment;centroid varying vec3 vC;\nvoid main(){vC=pigment;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`;
    m.fragmentShader = `uniform vec4 lightCycle;centroid varying vec3 vC;\nvoid main(){gl_FragColor=vec4(vC*mix(1.,.4,lightCycle.w),1.);}`;
    m.side = 2;
    const o = new Mesh(g, m);
    o.position.set(x, floor, z); o.layers.set(3); o.frustumCulled = false;
    scene.add(o);
  }

  // ---------------------------------------------------------------- visitor
  function makeVisitor(a, geometry, spec) {
    const { head, J, clips } = a;
    const parents = head.parents;
    const rest = a.blob("rest", Float32Array);
    const ibm = a.blob("ibm", Float32Array);
    const root = Float64Array.from(head.root);
    const scale = spec.height / head.height;
    const walk = clips.walk, idle = clips.idle, sitDown = clips.sit_down, row = clips.row;
    const nominal = head.stride.walk / walk.duration * scale; // world units / second
    const data = new Float32Array(J * 16);
    const tex = new DataTexture(data, 4, J, 1023, 1015);
    tex.needsUpdate = true;
    const material = makeMaterial({ boneTex: { value: tex } });
    material.vertexShader = VS;
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false; mesh.layers.set(3); mesh.renderOrder = 1;
    const shadow = contactShadow();
    shadow.frustumCulled = false; shadow.layers.set(3);
    scene.add(mesh, shadow);
    const joint = n => (head.names || []).findIndex(x => x.split(":").pop().replace(/^mixamorig/, "") === n);
    const hands = [joint("LeftHand"), joint("RightHand")];

    const ARMS = ["Left", "Right"].map(s2 => ["Shoulder", "Arm", "ForeArm", "Hand"].map(n => joint(s2 + n)).filter(j => j >= 0));

    // a paper lantern, carried after dark
    const lantern = (() => {
      const P = [], I = [], seg = 8, ring = [[0, .045], [.03, .075], [.09, .075], [.12, .045]];
      for (const [y, r] of ring) for (let i = 0; i < seg; i++) { const a2 = i / seg * Math.PI * 2; P.push(Math.cos(a2) * r, y - .06, Math.sin(a2) * r); }
      for (let k2 = 0; k2 < ring.length - 1; k2++) for (let i = 0; i < seg; i++) {
        const p = k2 * seg + i, q = k2 * seg + (i + 1) % seg;
        I.push(p, q, p + seg, q, q + seg, p + seg);
      }
      const g = new Geometry();
      g.setAttribute("position", new Attribute(new Float32Array(P), 3));
      g.setIndex(new Attribute(new Uint16Array(I), 1));
      const m = makeMaterial();
      m.vertexShader = `centroid varying float vH;\nvoid main(){vH=position.y;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`;
      m.fragmentShader = `centroid varying float vH;\nvoid main(){gl_FragColor=vec4(mix(vec3(1.35,.72,.24),vec3(.3,.14,.08),step(.045,abs(vH))),1.);}`;
      m.side = 2;
      const o = new Mesh(g, m);
      o.frustumCulled = false; o.layers.set(3); o.visible = false; o.matrixAutoUpdate = false;
      scene.add(o);
      return o;
    })();

    const main = makePath(spec.route);
    const stops = (spec.stops || []).map(st => ({ ...st, s: main.cum[st.at] }));
    const trips = (spec.trips || []).filter(t => api.boats[t.boat] && sitDown && row && hands[0] >= 0 && hands[1] >= 0).map(t => {
      const B = api.boats[t.boat];
      // push off: the course starts (and the back-in ends) clear of the dock,
      // so the dock-side oar never sweeps the planks
      const end = t.path[t.path.length - 1], nx = B.home.x - end[0], nz = B.home.z - end[1], nl = Math.hypot(nx, nz) || 1;
      const off = { x: B.home.x + nx / nl * .75, z: B.home.z + nz / nl * .75 };
      const water = [[off.x, off.z], ...t.water.slice(1)];
      return { ...t, B, off, land: makePath([spec.route[t.junction], ...t.path]), goal: water[t.turn], channel: makePath(water.slice(0, t.turn + 1)), back: makePath(water.slice(0, t.turn + 1).reverse()) };
    });

    const T = new Float32Array(J * 3), Q = new Float32Array(J * 4), S = new Float32Array(J * 3);
    const T2 = new Float32Array(J * 3), Q2 = new Float32Array(J * 4);
    for (let j = 0; j < J; j++) S.set(rest.subarray(j * 10 + 7, j * 10 + 10), j * 3);
    const W = Array.from({ length: J }, () => new Float64Array(16));
    const L = new Float64Array(16), M = new Float64Array(16), PR = new Float64Array(16), B16 = new Float64Array(16), SB = new Float64Array(16);
    const ib = Array.from({ length: J }, (_, j) => Float64Array.from(ibm.subarray(j * 16, j * 16 + 16)));

    function sample(c, time, oT, oQ, loop = true) {
      const tt = loop ? (time % c.duration + c.duration) % c.duration : Math.max(0, Math.min(c.duration, time));
      const f = tt / c.duration * (c.keys - 1);
      const k0 = Math.min(c.keys - 1, Math.floor(f)), k1 = Math.min(c.keys - 1, k0 + 1), u = f - k0;
      for (let j = 0; j < J; j++) {
        const r = c.rOff[j];
        if (c.rotMask[j]) {
          const a0 = r + k0 * 4, a1 = r + k1 * 4;
          for (let e = 0; e < 4; e++) oQ[j * 4 + e] = smooth(c.rot[a0 + e], c.rot[a1 + e], u) / 32767;
        } else for (let e = 0; e < 4; e++) oQ[j * 4 + e] = c.rot[r + e] / 32767;
        const t = c.tOff[j];
        if (c.traMask[j]) {
          const a0 = t + k0 * 3, a1 = t + k1 * 3;
          for (let e = 0; e < 3; e++) oT[j * 3 + e] = smooth(c.tra[a0 + e], c.tra[a1 + e], u);
        } else for (let e = 0; e < 3; e++) oT[j * 3 + e] = c.tra[t + e];
      }
    }
    function blend(w) { // T,Q <- mix(T,Q ; T2,Q2 ; w)
      if (w <= 0) return;
      for (let j = 0; j < J; j++) {
        for (let e = 0; e < 3; e++) T[j * 3 + e] = smooth(T[j * 3 + e], T2[j * 3 + e], w);
        const o = j * 4;
        const d = Q[o] * Q2[o] + Q[o + 1] * Q2[o + 1] + Q[o + 2] * Q2[o + 2] + Q[o + 3] * Q2[o + 3] < 0 ? -1 : 1;
        for (let e = 0; e < 4; e++) Q[o + e] = smooth(Q[o + e], Q2[o + e] * d, w);
      }
    }
    // Additive gesture (nod / head shake) relative to the clip's first key,
    // applied to the spine chain and everything above it (not the legs).
    const upper = new Uint8Array(J);
    for (let j = 1; j < J; j++) upper[j] = parents[j] === 0 ? (j === 1 ? 1 : 0) : upper[parents[j]];
    const k = 1 / 32767;
    function additive(c, time, w) {
      if (w <= 1e-3) return;
      const f = Math.min(time, c.duration - 1e-3) / c.duration * (c.keys - 1);
      const k0 = Math.floor(f), k1 = Math.min(c.keys - 1, k0 + 1), u = f - k0;
      for (let j = 1; j < J; j++) {
        if (!upper[j] || !c.rotMask[j]) continue;
        const r = c.rOff[j], a0 = r + k0 * 4, a1 = r + k1 * 4, R = c.rot;
        const qx = smooth(R[a0], R[a1], u) * k, qy = smooth(R[a0 + 1], R[a1 + 1], u) * k;
        const qz = smooth(R[a0 + 2], R[a1 + 2], u) * k, qw = smooth(R[a0 + 3], R[a1 + 3], u) * k;
        const rx = -R[r] * k, ry = -R[r + 1] * k, rz = -R[r + 2] * k, rw = R[r + 3] * k; // conj(first key)
        let dx = rw * qx + rx * qw + ry * qz - rz * qy, dy = rw * qy - rx * qz + ry * qw + rz * qx;
        let dz = rw * qz + rx * qy - ry * qx + rz * qw, dw = rw * qw - rx * qx - ry * qy - rz * qz;
        if (dw < 0) { dx = -dx; dy = -dy; dz = -dz; dw = -dw; }
        dx *= w; dy *= w; dz *= w; dw = 1 - w + w * dw; // nlerp from identity, normalised below
        const o = j * 4, bx = Q[o], by = Q[o + 1], bz = Q[o + 2], bw = Q[o + 3];
        Q[o] = bw * dx + bx * dw + by * dz - bz * dy; Q[o + 1] = bw * dy - bx * dz + by * dw + bz * dx;
        Q[o + 2] = bw * dz + bx * dy - by * dx + bz * dw; Q[o + 3] = bw * dw - bx * dx - by * dy - bz * dz;
      }
    }

    const st = {
      route: null, rests: [], slip: null, effort: 1, effortT: 1, effortClock: 0, glide: 0, glideAt: 10, stuck: 0, best: 0,
      pace: 1, paceT: 1, paceClock: 0, idleAt: rnd(6, 20), turnAt: rnd(20, 70),
      mode: "stroll", s: rnd(0, main.total), dir: Math.random() < .5 ? -1 : 1, v: 0, yaw: 0, y: null, x: 0, z: 0,
      walkT: 0, idleT: Math.random() * 3, pause: 0, stop: null, gestureT: 0, gesture: null, done: new Set(),
      clock: 0, benchAt: rnd(0, 60), tripAt: rnd(15, 90), trip: null, pending: null,
      t: 0, ls: 0, rowT: 0, rowW: 0, prevP: 0, ws: 0, rest: 0, restDone: false, sitT: 0,
      from: { x: 0, y: 0, z: 0, yaw: 0 }, to: { x: 0, y: 0, z: 0, yaw: 0 },
      eye: null, eyeAt: 0, eyeSide: 0, eyeUp: 0, headYaw: 0, headPitch: 0, stretch: 0, stretchAt: 0, wave: 0,
      errandAt: rnd(8, 25), last: "", queue: [], home: null, step: null, leg: null, face: null, boatNext: false, inBucket: false, hung: false, act: null, actFor: 0, bite: 0, caught: false, ringAt: 0, tossed: false, side: rnd(0, 9),
      orders: [], order: null, job: null, benchJob: null, rush: false, recall: false, skipAfter: false, react: 0, yes: true, fish: 0, noteAt: 0, struck: false, prevS: 0,
    };
    const P0 = {};

    // ---- places to go and things to do
    const back = (spec.trips || []).find(t => t.boat === 1), front = (spec.trips || []).find(t => t.boat === 0);
    // (the sitting clip moves the hips .41 back, so he stands that far in front of the seat)
    const bench = [21.67, -12.25, .35], over = [21.67, -11.86, .7];
    const errand = (o) => {
      const from = spec.route[o.junction];
      return { ...o, land: makePath([from, ...(o.path.length ? o.path : [[from[0], from[1] + .2]])]) };
    };
    const errands = [
      // up the monument stair to sit by the first island's pavilion
      { id: "pavilion", junction: 0, act: "look", dur: [14, 30], face: [6, 9], night: true,
        path: [[2.78, 1.4, .66], [2.62, .95, .86], [2.5, .55, 1.1], [2.35, .2, 1.36], [2.1, -.1, 1.62], [1.8, -.3, 1.87], [1.55, -.45, 2.05], [1.25, -.65, 2.32], [.95, -.55, 2.4]] },
      { id: "flowers1", junction: 2, path: [[4.45, 1.98]], act: "smell", dur: [5, 9], face: [4.5, 3] },
      { id: "flowers2", junction: 30, path: [[24.45, 6.15]], act: "smell", dur: [5, 9], face: [24.5, 7.4] },
      { id: "sweep", junction: 17, path: [[18.55, 2.55, 1.079]], act: "sweep", dur: [18, 34], face: [18.5, .5] },
      { id: "sunset", junction: 8, path: [], act: "look", dur: [20, 40], face: [9.4, 30], night: true },
      front && { id: "feed", junction: front.junction, path: front.path, act: "feed", dur: [14, 24], face: [15, 12.1] },
      back && { id: "fishing", junction: back.junction, path: [...back.path, [22.95, -10.4, .35], [22.5, -11.4, .35], [21.67, -11.45, .35], over, bench], act: "fish", dur: [40, 80], face: [21.67, -16], seat: true, night: true },
      back && { id: "net", junction: back.junction, path: [...back.path.slice(0, 10), [22.2, -6.15], [21.6, -5.12]], act: "mend", dur: [14, 26], face: [21.6, -5.63] },
      { id: "water", junction: 2, path: [[4.45, 1.98]], act: "water", dur: [7, 10], face: [4.5, 3] },
      { id: "water2", junction: 30, path: [[24.45, 6.15]], act: "water", dur: [7, 10], face: [24.5, 7.4] },
      { id: "bell", junction: 16, path: [[17.55, 2.86, 1.079]], act: "bell", dur: [6, 8], face: [17.55, 2.3], night: true },
      { id: "door", junction: 19, path: [[19.55, 2.6, 1.079], [19.58, .8, 1.079], [19.58, -.9, 1.079], [19.58, -1.5, 1.25]], act: "sleep", dur: [50, 80], face: [19.58, -4], night: true, free: false },
    ].filter(Boolean).map(errand);
    if (errands.some(o => o.id === "bell")) bellStand(17.55, 2.36);
    // after a catch: hang it on the drying rack
    const inner = [21.55, -11.45, .35], atBucket = [22.05, -11.15, .35], atRack = [21.15, -11.35, .35];
    const sea = [21.67, -16], BUCKET = [22.34, -10.93], HOOK = [20.83, 1.55, -11.35];
    // after the line comes in: bucket, drying rack, a handful for the koi, then
    // a rest on the bench or out in the boat. Some days steps get skipped.
    function afterFishing() {
      const steps = [];
      if (st.caught) {
        steps.push({ path: [bench, over, inner, atBucket], home: [atBucket, inner, over, bench], act: "stow", dur: [3, 3.8], face: BUCKET });
        if (Math.random() < .85) steps.push({ path: [atBucket, atRack], home: [atRack, inner, over, bench], act: "hang", dur: [4, 5.5], face: [20, -11.35] },
          { path: [atRack, inner, over, bench] });
        else steps.push({ path: [atBucket, inner, over, bench] });
      }
      if (Math.random() < (st.caught ? .85 : .4)) steps.push({ act: "feed", dur: [9, 15], face: sea });
      const boat = env().night < .5 && env().winter < .5 && Math.random() < .35;
      if (boat) st.boatNext = true;
      else if (Math.random() < .7) steps.push({ act: "rest", dur: [12, 28], face: sea });
      return steps;
    }
    function next() {
      if (foul()) { st.queue = []; st.boatNext = false; }
      if (st.skipAfter) st.queue = [];
      let q = st.queue.shift();
      if (!q && st.home) q = { path: st.home };
      if (!q) { st.mode = "goBack"; st.ls = 0; st.v = 0; return; }
      st.home = q.home || null;
      st.step = q;
      if (q.path) { st.leg = makePath(q.path); st.mode = "leg"; st.ls = 0; st.v = 0; }
      else { st.face = q.face; begin(q.act, rnd(q.dur[0], q.dur[1])); }
    }

    // a stick between two points (rod, broom, line)
    function prop(colour, seg = 5) {
      const P = [], I = [];
      for (let i = 0; i < seg; i++) { const q = i / seg * Math.PI * 2; P.push(Math.cos(q), 0, Math.sin(q), Math.cos(q), 1, Math.sin(q)); }
      for (let i = 0; i < seg; i++) { const u = i * 2, v = (i + 1) % seg * 2; I.push(u, u + 1, v, v, u + 1, v + 1); }
      const g = new Geometry();
      g.setAttribute("position", new Attribute(new Float32Array(P), 3));
      g.setIndex(new Attribute(new Uint16Array(I), 1));
      const m = makeMaterial();
      m.vertexShader = `void main(){gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`;
      m.fragmentShader = `uniform vec4 lightCycle;void main(){gl_FragColor=vec4(vec3(${colour})*mix(1.,.35,lightCycle.w),1.);}`;
      m.side = 2;
      const o = new Mesh(g, m);
      o.frustumCulled = false; o.layers.set(3); o.visible = false; o.matrixAutoUpdate = false;
      scene.add(o);
      return o;
    }
    function lay(o, p, q, r, deep = r) {
      const y = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], n = norm3([y[0], y[1], y[2]]);
      const x = norm3(Math.abs(n[1]) > .95 ? [0, -n[2], n[1]] : [n[2], 0, -n[0]]);
      const z = [x[1] * n[2] - x[2] * n[1], x[2] * n[0] - x[0] * n[2], x[0] * n[1] - x[1] * n[0]];
      const e = o.matrix.elements;
      e[0] = x[0] * r; e[1] = x[1] * r; e[2] = x[2] * r; e[3] = 0;
      e[4] = y[0]; e[5] = y[1]; e[6] = y[2]; e[7] = 0;
      e[8] = z[0] * deep; e[9] = z[1] * deep; e[10] = z[2] * deep; e[11] = 0;
      e[12] = p[0]; e[13] = p[1]; e[14] = p[2]; e[15] = 1;
      o.matrixWorldNeedsUpdate = true; o.visible = true;
    }
    const rod = prop(".36,.22,.1"), thread = prop(".85,.87,.82"), bob = prop(".95,.2,.08"), catchFish = prop(".55,.66,.72"),
      broom = prop(".42,.27,.13"), bristles = prop(".74,.58,.24"),
      stored = prop(".55,.66,.72"), hung = prop(".55,.66,.72"),
      cup = prop(".82,.86,.88", 9), tea = prop(".33,.2,.04", 9), cover = prop(".36,.05,.07", 4), page = prop(".93,.88,.74", 4),
      flute = prop(".52,.34,.12", 7), can = prop(".16,.34,.33", 8), spout = prop(".16,.34,.33"), mallet = prop(".34,.18,.08"), malletHead = prop(".5,.12,.06", 7),
      drops = Array.from({ length: 6 }, () => prop(".62,.8,.95", 4));
    const props = [rod, thread, bob, catchFish, broom, bristles, stored, hung, cup, tea, cover, page, flute, can, spout, mallet, malletHead, ...drops];

    // ---- turning single joints, so head, arms and back can act on any clip
    const bone = n => joint(n);
    const SPINE = bone("Spine"), CHEST = bone("Spine2"), NECK = bone("Neck"), HEAD = bone("Head");
    const limbs = ["Right", "Left"].map(s2 => [bone(s2 + "Arm"), bone(s2 + "ForeArm"), bone(s2 + "Hand")]);
    function skeleton() {
      mul(M, root, PR);
      for (let j = 0; j < J; j++) {
        compose(T, j * 3, Q, j * 4, S, j * 3, L);
        mul(parents[j] < 0 ? PR : W[parents[j]], L, W[j]);
      }
    }
    const qmul = (p, q) => [p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1], p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0],
      p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3], p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2]];
    const axis = (v, t) => { const s = Math.sin(t / 2); return [v[0] * s, v[1] * s, v[2] * s, Math.cos(t / 2)]; };
    function rotationOf(m) {
      const x = norm3([m[0], m[1], m[2]]), y = norm3([m[4], m[5], m[6]]), z = norm3([m[8], m[9], m[10]]), t = x[0] + y[1] + z[2];
      if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
      if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
      if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
      const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
    }
    // apply a world-space rotation to one joint (skeleton() must be current)
    function turnJoint(j, qw) {
      if (j < 0) return;
      const pr = rotationOf(parents[j] < 0 ? PR : W[parents[j]]), o = j * 4;
      const q = qmul(qmul(qmul([-pr[0], -pr[1], -pr[2], pr[3]], qw), pr), [Q[o], Q[o + 1], Q[o + 2], Q[o + 3]]);
      Q[o] = q[0]; Q[o + 1] = q[1]; Q[o + 2] = q[2]; Q[o + 3] = q[3];
    }
    // point the bone j -> child along dir (character frame: right, up, ahead)
    function aim(j, child, dir, w) {
      if (j < 0 || child < 0 || w <= .001) return;
      skeleton();
      const c = Math.cos(st.yaw), s = Math.sin(st.yaw);
      const to = norm3([-c * dir[0] + s * dir[2], dir[1], s * dir[0] + c * dir[2]]);
      const from = norm3([W[child][12] - W[j][12], W[child][13] - W[j][13], W[child][14] - W[j][14]]);
      const x = [from[1] * to[2] - from[2] * to[1], from[2] * to[0] - from[0] * to[2], from[0] * to[1] - from[1] * to[0]], l = Math.hypot(x[0], x[1], x[2]);
      if (l < 1e-4) return;
      turnJoint(j, axis([x[0] / l, x[1] / l, x[2] / l], Math.atan2(l, from[0] * to[0] + from[1] * to[1] + from[2] * to[2]) * w));
    }
    function arm(side, upper, fore, w) { // side 0 right, 1 left; x is outward
      const m = side ? -1 : 1, l = limbs[side];
      aim(l[0], l[1], [upper[0] * m, upper[1], upper[2]], w);
      aim(l[1], l[2], [fore[0] * m, fore[1], fore[2]], w);
    }
    function nod(j, yaw, pitch) {
      if (j < 0) return;
      skeleton();
      turnJoint(j, qmul(axis([0, 1, 0], yaw), axis([-Math.cos(st.yaw), 0, Math.sin(st.yaw)], pitch)));
    }
    const hand = side => { const h = W[limbs[side][2]]; return [h[12], h[13], h[14]]; };

    // what the eyes are on: something that moves nearby, changed now and then
    function glance(dt) {
      if (st.clock > st.eyeAt) {
        st.eyeAt = st.clock + rnd(2, 7);
        const t = watch && Math.random() < .7 && watch(st.x, st.z);
        st.eye = t || null;
        st.eyeSide = rnd(-.6, .6); st.eyeUp = rnd(-.2, .25);
      }
      let yaw = st.eyeSide, pitch = st.eyeUp;
      if (st.eye) {
        yaw = wrapAngle(Math.atan2(st.eye[0] - st.x, st.eye[1] - st.z) - st.yaw);
        pitch = Math.atan2((st.eye[2] ?? st.y) - (st.y + spec.height * .9), Math.max(.5, Math.hypot(st.eye[0] - st.x, st.eye[1] - st.z)));
        if (Math.abs(yaw) > 1.9) { yaw = 0; pitch = 0; }
      }
      const k = 1 - Math.exp(-dt * 4);
      st.headYaw = smooth(st.headYaw, clamp(yaw, -1.1, 1.1), k);
      st.headPitch = smooth(st.headPitch, clamp(pitch, -.45, .5), k);
    }

    // the arms, back and props of whatever is going on
    function gestures(dt) {
      for (const o of props) o.visible = false;
      glance(dt);
      const t = st.clock, sat = st.mode === "bench" && st.benchJob && sitDown ? st.t - .8 - sitDown.duration : -1;
      const job = st.mode === "act" || st.mode === "seat" ? st.act : sat > 0 && st.sitFor > sat ? st.benchJob : st.mode === "stroll" && st.job && st.job.on ? st.job.id : null;
      const w = !job ? 0 : sat > 0 ? ease(Math.min(sat, st.sitFor - sat) / .9) : st.mode === "stroll" ? ease(Math.min(st.job.t, st.job.dur - st.job.t) / .6) : ease(Math.min(st.t, st.actFor - st.t) / .9);
      const ahead = (r, f) => [st.x + Math.sin(st.yaw) * f - Math.cos(st.yaw) * r, st.y, st.z + Math.cos(st.yaw) * f + Math.sin(st.yaw) * r];
      const still = st.mode === "stroll" && st.v < .05;
      // weight shifting from foot to foot, breathing
      if (still && SPINE >= 0) { skeleton(); turnJoint(SPINE, axis([Math.sin(st.yaw), 0, Math.cos(st.yaw)], .045 * Math.sin(t * .63) + .02 * Math.sin(t * 1.7))); }
      let headDown = 0;
      // what has been caught stays where he left it
      if (st.inBucket) lay(stored, [BUCKET[0] - .06, .56, BUCKET[1]], [BUCKET[0] + .1, .7, BUCKET[1] + .02], .035);
      if (st.hung) lay(hung, HOOK, [HOOK[0], HOOK[1] - .28, HOOK[2]], .04);
      if (job === "stow") {
        aim(SPINE, CHEST, [0, .45, .9], w); headDown = -.3 * w;
        arm(0, [.1, -.75, .65], [-.1, -.8, .6], w);
        arm(1, [.1, -.75, .65], [-.3, -.75, .6], w);
        if (st.t > st.actFor * .5) { if (!st.inBucket) st.fish++; st.inBucket = true; }
        else if (w > .3) { const h = hand(0); lay(catchFish, h, [h[0], h[1] - .22, h[2]], .035); }
      } else if (job === "smell") {
        aim(SPINE, CHEST, [0, .5, .86], w); headDown = -.35 * w;
        arm(0, [.15, -.7, .7], [-.1, -.6, .8], w);
      } else if (job === "sweep") {
        const sw = Math.sin(t * 2.6) * w;
        aim(SPINE, CHEST, [sw * .1, .9, .42], w); headDown = -.3 * w;
        arm(0, [.25, -.8, .5], [-.55 + sw * .35, -.45, .7], w);
        arm(1, [.2, -.55, .75], [-.75 - sw * .35, -.25, .6], w);
        if (w > .5) {
          const a0 = hand(1), h = hand(0), tip = ahead(sw * .45, .75);
          tip[1] += .06;
          const d = norm3([tip[0] - h[0], tip[1] - h[1], tip[2] - h[2]]), up = [a0[0] - d[0] * .1, a0[1] - d[1] * .1 + .08, a0[2] - d[2] * .1];
          lay(broom, up, tip, .014);
          lay(bristles, tip, [tip[0] + d[0] * .12, st.y + .005, tip[2] + d[2] * .12], .06);
        }
      } else if (job === "mend") {
        headDown = -.15 * w;
        arm(0, [.2, -.5, .8], [-.45 + .18 * Math.sin(t * 3.1), .15 + .2 * Math.sin(t * 2.3), .85], w);
        arm(1, [.2, -.5, .8], [-.45 - .18 * Math.sin(t * 2.7), .15 + .2 * Math.cos(t * 3.4), .85], w);
      } else if (job === "feed") {
        const beat = (t % 3.4) / 3.4, fling = beat < .25 ? Math.sin(beat / .25 * Math.PI) : 0;
        arm(0, [.25, -.75 + fling * .7, .2 + fling * .7], [0, -.4 + fling * .9, .7], w);
        arm(1, [.15, -.9, .25], [-.5, -.1, .85], w);
        headDown = -.25 * w;
        if (beat > .2 && !st.tossed && w > .6) {
          st.tossed = true;
          const x = st.x + Math.sin(st.yaw) * 2 + rnd(-.4, .4), z = st.z + Math.cos(st.yaw) * 2 + rnd(-.4, .4);
          if (ripple) for (let i = 0; i < 3; i++) ripple(x + rnd(-.3, .3), z + rnd(-.3, .3), .09, i * .12);
          if (feed) feed(x, z);
        }
        if (beat < .2) st.tossed = false;
      } else if (job === "fish") {
        const left = st.bite - st.t, bite = left < 0 && left > -1.2, pull = left <= -1.2 ? ease((-1.2 - left) / .8) : 0;
        arm(0, [.15, -.7, .65], [-.2, -.05 + pull * .9, .98], w);
        arm(1, [.1, -.7, .65], [-.65, -.1 + pull * .7, .75], w);
        if (w > .5) {
          const h = hand(0), tip = ahead(0, 1.25 - pull * .7);
          tip[1] = st.y + .85 + pull * .7 + (bite ? Math.sin(t * 25) * .05 : 0);
          lay(rod, h, tip, .013);
          const water = ahead(.05, 2.25);
          water[1] = .03 + (bite ? -.07 : Math.sin(t * 2.2) * .012);
          const end = [smooth(water[0], tip[0], pull), smooth(water[1], tip[1] - .55, pull), smooth(water[2], tip[2], pull)];
          lay(thread, tip, end, .0035);
          if (pull < .1) lay(bob, [end[0], end[1], end[2]], [end[0], end[1] + .09, end[2]], .032);
          else if (st.caught) lay(catchFish, end, [end[0] + Math.sin(t * 14) * .07, end[1] - .24, end[2]], .04);
          if (ripple && (bite || t > st.ringAt) && pull < .1) { st.ringAt = t + (bite ? .28 : rnd(2.5, 6)); ripple(water[0], water[2], bite ? .22 : .07, 0); }
        }
      } else if (job === "hang") {
        st.inBucket = false;
        arm(0, [.1, .5, .85], [0, .75 + .1 * Math.sin(t * 3), .65], w);
        arm(1, [.1, .3, .85], [-.2, .65, .7], w);
        headDown = .15 * w;
        if (st.t < st.actFor * .6) { const h = hand(0); lay(catchFish, h, [h[0], h[1] - .25, h[2]], .04); }
        else st.hung = true;
      }
      if (job === "tea") {
        const sip = Math.pow(Math.max(0, Math.sin(t * 1.15)), 4);
        arm(0, [.15, -.85, .5], [-.35, -.05 + sip * .75, .9 - sip * .45], w);
        arm(1, [.15, -.85, .45], [-.3, -.25, .9], w);
        headDown = (-.12 + .22 * sip) * w;
        if (w > .5) { const h = hand(0); h[1] += .015; lay(cup, h, [h[0], h[1] + .085, h[2]], .042); lay(tea, [h[0], h[1] + .083, h[2]], [h[0], h[1] + .088, h[2]], .036); }
      } else if (job === "read") {
        const turn = Math.pow(Math.max(0, Math.sin(t * .75)), 24);
        arm(0, [.2, -.75, .6], [-.55 - turn * .25, .2, .8], w);
        arm(1, [.2, -.75, .6], [-.5, .15, .85], w);
        headDown = -.34 * w;
        if (w > .5) {
          const r = hand(0), l = hand(1), m = [(r[0] + l[0]) / 2, (r[1] + l[1]) / 2 + .02, (r[2] + l[2]) / 2];
          const up = [-Math.sin(st.yaw) * .06, .11, -Math.cos(st.yaw) * .06];
          const over = d => [m[0] + up[0] * d + Math.sin(st.yaw) * .001, m[1] + up[1] * d, m[2] + up[2] * d + Math.cos(st.yaw) * .001];
          lay(cover, over(-.5), over(.5), .12, .014);
          const q = [-Math.sin(st.yaw) * .012, .006, -Math.cos(st.yaw) * .012], top = over(.45), foot = over(-.45);
          lay(page, [foot[0] + q[0], foot[1] + q[1], foot[2] + q[2]], [top[0] + q[0], top[1] + q[1], top[2] + q[2]], .108, .012);
        }
      } else if (job === "flute") {
        const sway = Math.sin(t * 1.3);
        arm(0, [.45, -.6, .55], [-.6, .72 + .03 * sway, .5], w);
        arm(1, [.35, -.45, .7], [-.95, .55 - .03 * sway, .2], w);
        headDown = (-.05 + .05 * sway) * w;
        if (w > .5) {
          const r = hand(0), l = hand(1), d = norm3([r[0] - l[0], r[1] - l[1], r[2] - l[2]]);
          lay(flute, [l[0] - d[0] * .14, l[1] - d[1] * .14 + .03, l[2] - d[2] * .14], [r[0] + d[0] * .09, r[1] + d[1] * .09 + .03, r[2] + d[2] * .09], .013);
          if (t > st.noteAt) { st.noteAt = t + [.35, .5, .5, .75, 1.1][Math.random() * 5 | 0]; voice("flute", st.x); }
        }
      } else if (job === "water") {
        aim(SPINE, CHEST, [0, .8, .6], w); headDown = -.3 * w;
        arm(0, [.2, -.6, .75], [-.15, -.2, .97], w);
        if (w > .5) {
          const h = hand(0), f = [Math.sin(st.yaw), Math.cos(st.yaw)];
          const body = [h[0] + f[0] * .03, h[1] - .14, h[2] + f[1] * .03], lip = [h[0] + f[0] * .27, h[1] - .08, h[2] + f[1] * .27];
          lay(can, body, [body[0], body[1] + .12, body[2]], .065);
          lay(spout, [body[0] + f[0] * .05, body[1] + .05, body[2] + f[1] * .05], lip, .012);
          drops.forEach((o, i) => {
            const u = (t * 1.7 + i / drops.length) % 1;
            const q = [lip[0] + f[0] * u * .12 + Math.sin(i * 2.4) * .02 * u, lip[1] - u * u * .42, lip[2] + f[1] * u * .12 + Math.cos(i * 2.4) * .02 * u];
            lay(o, q, [q[0], q[1] - .028, q[2]], .006);
          });
        }
      } else if (job === "bell") {
        const beat = (t % 1.7) / 1.7, hit = beat < .5 ? Math.sin(beat / .5 * Math.PI) : 0;
        arm(0, [.25, -.35 + hit * .2, .9], [-.1, .65 - hit * .7, .75], w);
        headDown = .05 * w;
        if (w > .5) {
          const h = hand(0), f = [Math.sin(st.yaw), Math.cos(st.yaw)];
          const tip = [h[0] + f[0] * (.16 + hit * .08), h[1] + .14 - hit * .14, h[2] + f[1] * (.16 + hit * .08)];
          lay(mallet, h, tip, .011); lay(malletHead, tip, [tip[0] + f[0] * .06, tip[1], tip[2] + f[1] * .06], .03);
        }
        if (beat > .22 && beat < .5 && !st.struck && w > .6) { st.struck = true; voice("bell", st.x); }
        if (beat > .6) st.struck = false;
      } else if (job === "exercise") {
        const n = (st.job.t / 3.2 | 0) % 3, s = Math.sin(st.job.t * Math.PI * 1.25);
        if (n === 0) { const u = .5 - .5 * Math.cos(st.job.t * Math.PI * 1.25); for (const i of [0, 1]) arm(i, [.75 - u * .5, -.65 + u * 1.6, .05], [.55 - u * .5, -.75 + u * 1.75, .05], w); }
        else if (n === 1) { aim(SPINE, CHEST, [s * .5, .87, 0], w); arm(0, [.2, .98, 0], [-.1, 1, 0], w * Math.max(0, -s)); arm(1, [.2, .98, 0], [-.1, 1, 0], w * Math.max(0, s)); }
        else { aim(SPINE, CHEST, [0, .72 + .28 * Math.abs(s), s > 0 ? s * .7 : s * .3], w); for (const i of [0, 1]) arm(i, [.25, -.2 + .9 * s, .9], [.05, -.25 + .95 * s, .9], w); }
      } else if (job === "pet" || job === "treat") {
        const stroke = Math.sin(t * 7);
        aim(SPINE, CHEST, [0, .42, .9], w); headDown = -.25 * w;
        arm(0, [.12, -.86, .48], [0, -.9, .4 + (job === "pet" ? stroke * .25 : 0)], w);
        arm(1, [.1, -.9, .4], [-.2, -.85, .45], w);
      } else if (job === "fetch" && st.job.phase !== "wait") {
        const u = st.job.phase === "throw" ? st.job.t : 9, back = u < .55 ? ease(u / .55) : 1 - ease((u - .55) / .3);
        arm(0, [.35, .25 + back * .35, -.1 - back * .7 + (u > .55 ? ease((u - .55) / .3) * 1.1 : 0)], [.1, .8, .6 - back * 1.1], w);
      }
      // morning stretch
      if (st.stretch > 0) {
        st.stretch -= dt;
        const u = ease(Math.min(st.stretch, 3.5 - st.stretch) / 1.1);
        arm(0, [.55, .8, 0], [.25, 1, -.1], u);
        arm(1, [.55, .8, 0], [.25, 1, -.1], u);
        headDown += .25 * u;
      }
      // a wave for whoever called
      if (st.wave > 0) {
        st.wave -= dt;
        const u = ease(Math.min(st.wave, 2.6 - st.wave) / .5);
        arm(0, [.85, .25, .15], [Math.sin(t * 9) * .45, 1, .1], u);
      }
      if (st.react > 0) {
        st.react -= dt;
        const u = ease(Math.min(st.react, 1.3 - st.react) / .3);
        if (st.yes) headDown -= .3 * u * Math.abs(Math.sin(st.react * 8));
        else st.headYaw = .5 * u * Math.sin(st.react * 11);
      }
      nod(NECK, st.headYaw * .4, st.headPitch * .4 + headDown * .5);
      nod(HEAD, st.headYaw * .6, st.headPitch * .6 + headDown * .5);
    }

    // ---- placement: in the world, or riding a boat
    function placeWorld(x, y, z, yaw) {
      pose(M, x, y - head.feet * scale, z, yaw, 0, 0, scale);
    }
    // Studio stage frame -> boat: the stage origin sits on the boat's
    // centreline under the rowing thwart, facing the stern, at the height that
    // puts the studio seat (.435) on the thwart. (sz, sy) shift the stage in
    // its own units: sit_down was authored .41 forward of the rower's seat
    // and with the feet on the floor, which here is .119 above the stage floor.
    function placeBoat(B, sy, sz) {
      pose(SB, 0, B.seatTop - .435 * scale + sy * scale, B.seatZ - sz * scale, Math.PI, 0, 0, scale);
      mul(B.M, SB, M);
    }
    const FLOOR = .119;
    function boatStanding(B, o) { // where the rower stands in the boat, in the world
      placeBoat(B, FLOOR, .41);
      o.x = M[12]; o.y = M[13] + head.feet * scale; o.z = M[14]; o.yaw = B.yaw + Math.PI;
      return o;
    }

    // ---- the rowing stroke: oars from the hands through the rowlocks
    const FEATHER = [[0, 0], [.38, 0], [.47, 1], [.85, 1], [.94, 0], [1, 0]];
    function rowOars(B, wUnship, p) {
      B.rowing = true;
      const f = keys(FEATHER, p) * Math.PI / 2;
      for (let s2 = 0; s2 < 2; s2++) {
        const h = W[hands[s2]], o = OR[s2];
        // the oar rides up in its lock on the recovery: the blade clears the water
        const lock = apply(B.M, B.locks[s2][0], B.locks[s2][1] + keys(FEATHER, p) * .013, B.locks[s2][2], _a);
        const ax = norm3([lock[0] - h[12], lock[1] - h[13], lock[2] - h[14]]);
        // squared: blade width vertical; feathered: flat, top edge toward the bow
        const up = [0, 1, 0], d = ax[1];
        const w0 = norm3([up[0] - ax[0] * d, up[1] - ax[1] * d, up[2] - ax[2] * d]);
        const w1 = [ax[1] * w0[2] - ax[2] * w0[1], ax[2] * w0[0] - ax[0] * w0[2], ax[0] * w0[1] - ax[1] * w0[0]];
        const sg = s2 ? 1 : -1, cf = Math.cos(f), sf = Math.sin(f) * sg;
        o.wd[0] = w0[0] * cf + w1[0] * sf; o.wd[1] = w0[1] * cf + w1[1] * sf; o.wd[2] = w0[2] * cf + w1[2] * sf;
        o.ax[0] = ax[0]; o.ax[1] = ax[1]; o.ax[2] = ax[2];
        o.o[0] = h[12] - ax[0] * OAR.grip; o.o[1] = h[13] - ax[1] * OAR.grip; o.o[2] = h[14] - ax[2] * OAR.grip;
        if (wUnship < 1) { // lift the oar out of / back into the boat
          const sh = shipOar(B, s2, OF[s2]), u = ease(wUnship), lift = Math.sin(u * Math.PI) * .12;
          for (let e = 0; e < 3; e++) {
            o.o[e] = smooth(sh.o[e], o.o[e], u) + (e === 1 ? lift : 0);
            o.ax[e] = smooth(sh.ax[e], o.ax[e], u); o.wd[e] = smooth(sh.wd[e], o.wd[e], u);
          }
          norm3(o.ax);
        }
        setFrame(B.oars[s2], o.o, o.ax, o.wd);
      }
    }
    function splash(B, strength) {
      if (!ripple) return;
      for (let s2 = 0; s2 < 2; s2++) {
        if (Math.abs(B.w) > .22 && s2 !== (B.w > 0 ? 0 : 1)) continue; // turning: the outer oar does the work
        const o = OR[s2];
        ripple(o.o[0] + o.ax[0] * OAR.blade, o.o[2] + o.ax[2] * OAR.blade, strength, s2 * .05);
      }
      if (sound) sound("oar", B.x, strength > .2 ? 1 : .55);
    }
    // Drive force over the stroke (0..1), peaking mid-drive.
    const DRIVE = p => p > .03 && p < .37 ? Math.sin(Math.PI * (p - .03) / .34) : 0;
    const GLIDE = .35, DRAG = .85, PUSH = 2.0, ROW_D = row ? row.duration : 3.2;

    // advance the stroke clock, splashing at the catch and finish
    function stroke(B, dt, dir, pull) {
      if (st.clock > st.effortClock) { st.effortClock = st.clock + rnd(4, 11); st.effortT = rnd(.82, 1.18); }
      st.effort = smooth(st.effort, st.effortT, 1 - Math.exp(-dt * .7));
      const p0 = (st.rowT / ROW_D % 1 + 1) % 1;
      // not pulling: hold the hands at the recovery, blades out and feathered
      const hold = !pull && p0 > .44 && p0 < .6;
      if (!hold) st.rowT += dir * dt * st.effort;
      const p = (st.rowT / ROW_D % 1 + 1) % 1;
      for (const edge of [.04, .38]) {
        const crossed = dir < 0 ? st.prevP > edge && p <= edge : st.prevP < edge && p >= edge;
        if (crossed && Math.abs(st.prevP - p) < .5) splash(B, edge < .1 ? .3 : .16);
      }
      st.prevP = p;
      B.thrust = hold || !pull ? 0 : DRIVE(p);
      return p;
    }
    function startTour(B, trip) {
      const plan = api.water && api.water.tour([B.x, B.z], trip.goal);
      st.route = plan && makePath(plan.points.map(([x, z]) => [x, z, 0]));
      st.rests = plan ? plan.rests : [];
      st.mode = "tour"; st.hurry = false; st.ls = 0; st.rest = 0; st.glide = 0; st.glideAt = st.clock + rnd(8, 25); st.stuck = 0; st.best = 0;
    }
    function tourStep(B, dt) {
      const path = st.route, end = trip => {
        st.mode = "spin"; st.t = 0;
        const a = trip.back.at(0, {}), b2 = trip.back.at(.5, {});
        st.spinTo = Math.atan2(a.x - b2.x, a.z - b2.z); // face down the course we'll back along
      };
      if (!path) return end(st.trip);
      // progress = nearest point of the course just ahead of the last one
      let near = 1e9, at = st.ls;
      for (let s2 = st.ls; s2 <= Math.min(path.total, st.ls + 2.4); s2 += .2) {
        path.at(s2, P0);
        const d = Math.hypot(P0.x - B.x, P0.z - B.z);
        if (d < near) { near = d; at = s2; }
      }
      st.ls = at;
      const left = path.total - st.ls, home = Math.hypot(st.trip.goal[0] - B.x, st.trip.goal[1] - B.z);
      if (!st.hurry && (foul() || st.recall)) { // caught by the weather: row straight back
        st.hurry = true;
        const plan = api.water.tour([B.x, B.z], st.trip.goal, Math.random, true);
        if (plan) { st.route = makePath(plan.points.map(([x, z]) => [x, z, 0])); st.rests = []; st.rest = 0; st.glide = 0; st.ls = 0; st.best = 0; return; }
      }
      if (left < 1 && (home < 1 || left < .15)) return end(st.trip);
      if (st.ls > st.best + .5) { st.best = st.ls; st.stuck = 0; } else if (st.rest <= 0) st.stuck += dt;
      path.at(st.ls + 1.7, P0);
      let err = wrapAngle(Math.atan2(P0.x - B.x, P0.z - B.z) - B.yaw);
      // too near a bank: lean toward whichever side is more open
      const look = a => api.water.clearance(B.x + Math.sin(B.yaw + a) * 1.5, B.z + Math.cos(B.yaw + a) * 1.5);
      if (look(0) < 1.3) err += look(.7) > look(-.7) ? .7 : -.7;
      B.w += (clamp(err * .9, -.48, .48) - B.w) * (1 - Math.exp(-dt * 1.5));
      B.yaw = wrapAngle(B.yaw + B.w * dt);
      // now and then: rest at a chosen spot, or just let her glide
      for (let i = st.rests.length - 1; i >= 0; i--)
        if (Math.hypot(st.rests[i].x - B.x, st.rests[i].z - B.z) < 1.6) { st.rest = st.rests[i].time; st.rests.splice(i, 1); }
      if (st.clock > st.glideAt) { st.glideAt = st.clock + rnd(14, 40); st.glide = rnd(1.5, 4); }
      if (st.rest > 0) st.rest -= dt;
      if (st.glide > 0) st.glide -= dt;
      const pull = st.rest <= 0 && (st.glide <= 0 || Math.abs(err) > .5) && left > B.v / GLIDE;
      stroke(B, dt, 1, pull);
      const throttle = 1 - Math.min(.7, Math.abs(err) * .5);
      B.v += (PUSH * .55 * B.thrust * throttle - GLIDE * B.v) * dt; // a hull carries its way between strokes
      if (left < 3) B.v = Math.min(B.v, .18 + left * .2);
      const nx = B.x + Math.sin(B.yaw) * B.v * dt, nz = B.z + Math.cos(B.yaw) * B.v * dt;
      const here = api.water.clearance(B.x, B.z), there = api.water.clearance(nx, nz);
      if (there >= 1 || there >= here) { B.x = nx; B.z = nz; } else B.v *= Math.exp(-dt * 4);
      if (st.stuck > 6) { // wedged: ease back onto the planned course
        path.at(st.ls + .6, P0);
        const k = 1 - Math.exp(-dt * .8);
        B.x = smooth(B.x, P0.x, k); B.z = smooth(B.z, P0.z, k);
      }
    }

    // ---- behaviour
    const foul = () => { const e = env(); return e.rain > .08 || e.snow > .001; };
    const SHELTER = main.cum[Math.min(23, main.cum.length - 1)]; // under the gate pavilion's roof
    const LOOKS = () => (watch && Math.random() < .55 && watch(st.x, st.z)) || [st.x + rnd(-9, 9), st.z + rnd(-9, 9)];
    const GESTURES = ["agree", null, null];
    function halt(dur, look, gesture) {
      st.pause = dur; st.stop = { dur, look, gesture: gesture && clips[gesture] ? gesture : null };
    }
    function chooseErrand() {
      const e = env(), night = e.night > .5, dusk = e.dusk > .4;
      const open = errands.filter(o => o.id !== st.last && o.free !== false && (!night || o.night) && (o.id !== "sunset" || dusk || night) &&
        (e.winter < .5 || (o.id !== "fishing" && o.id !== "flowers1" && o.id !== "flowers2" && o.id !== "water" && o.id !== "water2")));
      if (dusk && st.last !== "sunset" && Math.random() < .6) return errands.find(o => o.id === "sunset");
      const fishing = open.find(o => o.id === "fishing");
      if (fishing && Math.random() < .3) return fishing;
      return open[Math.random() * open.length | 0];
    }
    function begin(act, dur) {
      st.rush = false; st.mode = "act"; st.t = 0; st.v = 0; st.act = act; st.actFor = dur; st.tossed = false;
      if (act === "rest") st.mode = "seat";
      if (act === "fish") { st.mode = "seat"; st.bite = dur - rnd(7, 12); st.caught = Math.random() < .65; st.hung = st.inBucket = false; }
    }
    function faceTo(x, z, dt) { st.yaw += wrapAngle(Math.atan2(x - st.x, z - st.z) - st.yaw) * (1 - Math.exp(-dt * 4)); }
    function strollStep(dt) {
      if (st.clock > st.paceClock) { st.paceClock = st.clock + rnd(3, 9); st.paceT = rnd(.78, 1.16); }
      st.pace = smooth(st.pace, st.paceT, 1 - Math.exp(-dt * .8));
      let target = nominal * st.pace * (st.rush ? 1.8 : 1);
      const wet = foul();
      if (wet && !st.pending) { // make for the roof and wait it out
        const d = SHELTER - st.s;
        st.stop = st.stop || { dur: 2, look: [st.x, st.z + 9], gesture: null };
        if (Math.abs(d) < .09) { target = 0; st.pause = Math.max(st.pause, .5); }
        else { st.dir = Math.sign(d); st.pause = 0; st.stop = null; target = nominal * 1.3 * Math.max(.2, Math.min(1, Math.abs(d))); }
      }
      if (st.pause > 0) {
        st.pause -= dt; target = 0;
        if (st.stop && st.stop.gesture && !st.gesture && st.pause < st.stop.dur - .9) { st.gesture = clips[st.stop.gesture]; st.gestureT = 0; st.stop.gesture = null; }
        if (st.pause <= 0) st.stop = null;
      } else if (!wet) {
        const ahead = st.s + st.dir * Math.max(st.v, .3) * .9;
        for (const sp of stops) {
          const key = sp.at + ":" + st.dir;
          if (st.done.has(key) || st.pending) continue;
          if (sp.skip === undefined) sp.skip = Math.random() < .4; // not every view, every time
          if (!sp.skip && (sp.s - st.s) * st.dir >= 0 && (sp.s - ahead) * st.dir <= 0) target = Math.min(target, nominal * Math.max(.15, Math.abs(sp.s - st.s) / .9));
          if (Math.abs(sp.s - st.s) < .07) {
            st.done.add(key);
            if (!sp.skip) { halt(sp.dur * rnd(.5, 1.5), [sp.look[0] + rnd(-3, 3), sp.look[1] + rnd(-3, 3)], GESTURES[Math.random() * GESTURES.length | 0]); target = 0; }
            sp.skip = undefined;
          }
        }
        if (!st.pending && st.clock > st.idleAt) { // pause wherever something catches the eye
          st.idleAt = st.clock + rnd(10, 28);
          halt(rnd(1.5, 5), LOOKS(), Math.random() < .25 ? "agree" : null);
        } else if (!st.pending && st.clock > st.turnAt) { // change of mind: stroll back
          st.turnAt = st.clock + rnd(30, 90);
          halt(rnd(1, 2.5), LOOKS(), null);
          st.dir = -st.dir; st.done.clear();
        }
        // heading for a boat: make sure we are walking toward its path
        if (st.pending && Math.abs(main.cum[st.pending.junction] - st.s) > .2) st.dir = main.cum[st.pending.junction] > st.s ? 1 : -1;
      }
      // a boat trip is due: leave the stroll where its dock path begins
      const due = st.pending;
      if (due && st.pause <= 0) {
        const js = main.cum[due.junction];
        if (Math.abs(js - st.s) < .09 || (js - st.prevS) * (js - st.s) < 0 || (due.junction === main.pts.length - 1 && st.s >= main.total - 1e-3)) {
          if (due.bench) { st.s = js; st.pending = null; st.rush = false; st.mode = "bench"; st.benchJob = due.bench; st.t = 0; st.v = 0; st.gesture = null; st.stop = null; st.pause = 0; st.sitFor = rnd(20, 32); st.sitT = 0; return; }
          if (due.lanterns) { st.pending = null; st.rush = false; st.job = { id: "lit", t: 0, dur: 2.5, on: true }; return; }
          st.skipAfter = false;
          st.trip = due; st.pending = null; st.mode = due.act ? "goOut" : "toBoat"; st.ls = 0; st.stop = null; st.gesture = null;
          return;
        }
      }
      // at the end of the path there is a seat under the blossom
      if (!wet && !st.pending && st.clock > st.benchAt && st.s >= main.total - .02 && env().winter < .5) {
        st.mode = "bench"; st.benchJob = null; st.t = 0; st.v = 0; st.gesture = null; st.stop = null; st.pause = 0; st.sitFor = rnd(18, 55); st.sitT = 0;
        return;
      }
      st.prevS = st.s;
      st.v = smooth(st.v, target, 1 - Math.exp(-dt * 3.2));
      if (st.v < 1e-3 && st.pause <= 0) st.v = 0;
      st.s += st.dir * st.v * dt;
      if (st.s >= main.total || st.s <= 0) {
        st.s = Math.max(0, Math.min(main.total, st.s));
        if (!(st.pending && st.pending.junction === main.pts.length - 1 && st.s >= main.total)) {
          st.dir = -st.dir; st.done.clear();
          st.pause = 1.6 + Math.random() * 1.5; st.stop = null;
        }
      }
      main.at(st.s, P0);
      // never quite the same line twice: drift across the wider paths
      if (st.s > main.cum[15] + .3) {
        const seg = main.at(Math.min(main.total, st.s + .1), {}), tx = seg.x - P0.x, tz = seg.z - P0.z, l = Math.hypot(tx, tz);
        if (l > 1e-4) {
          const off = (Math.sin(st.s * .9 + st.side) + .5 * Math.sin(st.clock * .11)) * .11 * Math.min(1, (main.total - st.s) / .8, (st.s - main.cum[15] - .3));
          P0.x += -tz / l * off; P0.z += tx / l * off;
        }
      }
      let yawT = st.yaw;
      if (Math.hypot(P0.x - st.x, P0.z - st.z) > 1e-5 && st.v > .02) yawT = Math.atan2(P0.x - st.x, P0.z - st.z);
      if (st.stop && st.stop.look) yawT = Math.atan2(st.stop.look[0] - P0.x, st.stop.look[1] - P0.z);
      st.yaw += wrapAngle(yawT - st.yaw) * (1 - Math.exp(-dt * 4.5));
      st.x = P0.x; st.z = P0.z;
      const floor = stand(P0.x, P0.z, P0.y);
      st.y = st.y === null ? floor : smooth(st.y, floor, 1 - Math.exp(-dt * 14));
    }
    // walk along a path (forward or back), easing in and to a stop at the end
    function walkPath(path, forward, dt) {
      const left = path.total - st.ls;
      const target = left > .02 ? nominal * (st.rush ? 1.8 : 1) * Math.min(1, Math.max(.22, left / .7)) : 0;
      st.v = smooth(st.v, target, 1 - Math.exp(-dt * 3.2));
      st.ls = Math.min(path.total, st.ls + st.v * dt);
      path.at(forward ? st.ls : path.total - st.ls, P0);
      if (Math.hypot(P0.x - st.x, P0.z - st.z) > 1e-5 && st.v > .02)
        st.yaw += wrapAngle(Math.atan2(P0.x - st.x, P0.z - st.z) - st.yaw) * (1 - Math.exp(-dt * 5));
      st.x = P0.x; st.z = P0.z;
      st.y = smooth(st.y, stand(P0.x, P0.z, P0.y), 1 - Math.exp(-dt * 14));
      return left <= .02 && st.v < .05;
    }

    // ---- orders: what the visitor is asked to do, one at a time, up to three waiting
    const AT = { fish: "fishing", feed: "feed", sweep: "sweep", mend: "net", pavilion: "pavilion", sunset: "sunset", bell: "bell", sleep: "door" };
    const NEAR = { smell: ["flowers1", "flowers2"], water: ["water", "water2"] };
    const BENCH = ["bench", "tea", "read", "flute"];
    const dog = () => api.dog;
    const nearest = ids => errands.filter(o => ids.includes(o.id)).sort((a2, b) => Math.abs(main.cum[a2.junction] - st.s) - Math.abs(main.cum[b.junction] - st.s))[0];
    const afloat = () => ["board", "sit", "pushOff", "unship", "row", "backIn", "tour", "spin", "ship", "stand", "alight"].includes(st.mode);
    const asleep = () => st.mode === "act" && st.act === "sleep" && st.t > 1.5;
    function refuse(id) {
      const e = env(), night = e.night > .5;
      if (foul() && !["wave", "sleep", "pet", "treat"].includes(id)) return "Not in this weather.";
      if (e.winter > .5 && ["fish", "boatFront", "boatBack", "smell", "water"].includes(id)) return "Too cold for that in winter.";
      if (night && ["boatFront", "boatBack", "sweep", "smell", "water", "mend", "read", "fetch"].includes(id)) return "It is too dark for that.";
      if (id === "lanterns" && e.night < .3 && e.dusk < .3) return "It is still light out. Try after dusk.";
      if ((id === "pet" || id === "treat" || id === "fetch") && !dog()) return "Roro is not here yet.";
      if ((id === "boatFront" || id === "boatBack") && !trips.some(t => t.boat === (id === "boatFront" ? 0 : 1))) return "That boat is not ready.";
      return null;
    }
    function order(id) {
      const why = refuse(id) || (st.orders.length >= 3 ? "Three things are already waiting." : null);
      st.react = 1.3; st.yes = !why;
      if (!why) st.orders.push(id);
      return why;
    }
    function interrupt() {
      st.pending = null; st.boatNext = false; st.job = null;
      const D = sitDown ? sitDown.duration : 1;
      switch (st.mode) {
        case "stroll": st.pause = 0; st.stop = null; break;
        case "act": st.queue = []; st.skipAfter = true; st.actFor = Math.min(st.actFor, st.t + .9); break;
        case "seat": st.queue = []; st.skipAfter = true; st.actFor = Math.min(st.actFor, st.t); break;
        case "leg": st.queue = []; st.skipAfter = true; break;
        case "goOut": st.ls = st.trip.land.total - st.ls; st.mode = "goBack"; st.skipAfter = true; break;
        case "toBoat": st.ls = st.trip.land.total - st.ls; st.mode = "fromBoat"; break;
        case "bench": st.sitFor = Math.min(st.sitFor, Math.max(0, st.t - .8 - D)); break;
        case "goBack": case "fromBoat": break;
        default: st.recall = true; // out on the water: row home
      }
    }
    function cancel(i = -1) {
      if (i >= 0) { st.orders.splice(i, 1); return; }
      if (!st.order) return;
      const p = dog();
      if (p && st.job && ["pet", "treat", "fetch"].includes(st.job.id)) { const d = p.state; d.hold = false; d.order = null; d.carry = false; p.ball.visible = p.biscuit.visible = false; p.set("stand", 1); }
      if (st.order === "lanterns" && lamps) lamps.restore();
      st.order = null; st.rush = false; interrupt(); st.errandAt = st.clock + rnd(10, 20);
    }
    function start(id) {
      st.pause = 0; st.stop = null; st.gesture = null; st.pending = null;
      if (AT[id]) st.pending = errands.find(o => o.id === AT[id]) || null;
      else if (NEAR[id]) st.pending = nearest(NEAR[id]) || null;
      else if (BENCH.includes(id)) st.pending = { junction: main.pts.length - 1, bench: id };
      else if (id === "boatFront" || id === "boatBack") st.pending = trips.find(t => t.boat === (id === "boatFront" ? 0 : 1)) || null;
      else if (id === "lanterns") { if (lamps) lamps.dim(); st.pending = { junction: st.s < main.cum[22] ? 32 : 8, lanterns: true }; }
      else if (id === "wave") { st.wave = 2.6; st.job = { id, t: 0, dur: 2.8, on: true }; }
      else if (id === "exercise") st.job = { id, t: 0, dur: 9.6, on: true };
      else st.job = { id, t: 0, dur: id === "fetch" ? 40 : id === "pet" ? 4.5 : 3, on: false, wait: 0, phase: "call" };
      st.rush = !!st.pending && id !== "lanterns";
      // a second trip to where he already stands
      if (st.pending && !st.pending.bench && !st.pending.lanterns && Math.abs(main.cum[st.pending.junction] - st.s) < .1) st.prevS = st.s;
    }
    // the things done on the spot, some of them with Roro
    function jobStep(dt) {
      const j = st.job, d = dog() && dog().state, p = dog();
      st.v = smooth(st.v, 0, 1 - Math.exp(-dt * 6));
      const turn = (x, z) => { st.yaw += wrapAngle(Math.atan2(x - st.x, z - st.z) - st.yaw) * (1 - Math.exp(-dt * 4)); };
      if (j.id === "pet" || j.id === "treat") {
        turn(d.x, d.z);
        if (j.phase === "call") { d.order = j.id; d.hold = true; p.go(p.beside(.5), 1.9, () => p.set("stand", 30), "coming to you"); j.phase = "wait"; }
        if (!j.on) {
          j.wait += dt;
          if ((d.act !== "move" && p.nearMan() < 1) || j.wait > 45) { j.on = true; j.t = 0; p.set(j.id === "treat" ? "sit" : "wag", 12, j.id === "treat" ? "waiting for his biscuit" : "being petted"); }
          return;
        }
        p.face(st.x, st.z, dt);
        if (j.id === "pet") d.petted = .2;
        else {
          const at = j.t < 1.6 ? [st.x + Math.sin(st.yaw) * .35, st.y + .5, st.z + Math.cos(st.yaw) * .35] : p.mouth();
          p.biscuit.visible = j.t < 2.3; p.biscuit.position.set(at[0], at[1], at[2]);
          if (j.t > 2.3) d.petted = .2;
        }
        j.t += dt;
        if (j.t >= j.dur) { st.job = null; d.hold = false; d.order = null; p.biscuit.visible = false; d.fun = Math.min(100, d.fun + 25); p.set("wag", 3, "very pleased"); }
        return;
      }
      if (j.id === "fetch") {
        if (j.phase === "call") {
          d.order = "fetch"; d.hold = true;
          const ahead = main.total - st.s > 3.5 ? 1 : -1;
          j.to = { spur: null, s: clamp(st.s + ahead * 3.4, 0, main.total) };
          p.go(p.beside(.5), 1.9, () => p.set("sit", 30), "ready to play"); j.phase = "wait";
        }
        const aimAt = p.posOf(j.to), next = main.at(Math.min(main.total, st.s + (j.to.s > st.s ? .5 : -.5)), {});
        if (j.phase === "wait") {
          turn(next.x, next.z); j.wait += dt;
          if ((d.act !== "move" && p.nearMan() < 1) || j.wait > 45) { j.phase = "throw"; j.on = true; j.t = 0; }
          return;
        }
        turn(j.phase === "throw" ? next.x : d.x, j.phase === "throw" ? next.z : d.z);
        j.wait += dt;
        if (j.phase === "throw") {
          j.t += dt;
          const u = clamp((j.t - .65) / 1.1, 0, 1), y1 = aimAt[2] ?? groundAt(aimAt[0], aimAt[1]);
          p.ball.visible = true;
          if (u <= 0) { const h = hand(0); p.ball.position.set(h[0], h[1], h[2]); }
          else p.ball.position.set(smooth(st.x, aimAt[0], u), smooth(st.y + 1, y1 + .045, u) + Math.sin(u * Math.PI) * .9, smooth(st.z, aimAt[1], u));
          if (j.t > 1) j.on = false;
          if (j.t > 1.15 && !j.ran) { j.ran = true; j.phase = "fly"; j.t = 1.15; p.go(j.to, 2.3, () => { d.carry = true; j.phase = "back"; p.go(p.beside(.5), 1.7, () => { d.carry = false; j.phase = "done"; p.set("wag", 5, "brought it back!"); }, "bringing it back"); }, "after the ball!"); }
          return;
        }
        if (j.phase === "fly") {
          j.t += dt;
          const u = clamp((j.t - .65) / 1.1, 0, 1), y1 = aimAt[2] ?? groundAt(aimAt[0], aimAt[1]);
          p.ball.position.set(smooth(st.x, aimAt[0], u), smooth(st.y + 1, y1 + .045, u) + Math.sin(u * Math.PI) * .9, smooth(st.z, aimAt[1], u));
        }
        if (d.carry) { const m = p.mouth(); p.ball.position.set(m[0], m[1], m[2]); }
        if (j.phase === "done" || j.wait > 70) {
          st.job = null; d.hold = false; d.order = null; d.carry = false; d.fun = Math.min(100, d.fun + 30);
          if (j.phase === "done") p.ball.position.set(d.x + Math.sin(d.yaw) * .3, d.y + .045, d.z + Math.cos(d.yaw) * .3); else p.ball.visible = false;
          st.ballFor = 5;
        }
        return;
      }
      if (j.id === "wave") turn(st.x, st.z + 20);
      j.t += dt;
      if (j.t >= j.dur) { if (j.id === "lit" && lamps) lamps.restore(); st.job = null; }
    }
    function obey() {
      if (st.order && st.mode === "stroll" && !st.pending && !st.trip && !st.job && !st.boatNext) {
        st.order = null; st.rush = false; st.recall = false; st.errandAt = st.clock + rnd(14, 30);
      }
      if (st.order && foul() && !["wave", "sleep", "pet", "treat"].includes(st.order)) { if (st.order === "lanterns" && lamps) lamps.restore(); st.order = null; st.rush = false; st.pending = null; }
      if (st.order === "sleep" && st.orders.length && asleep()) st.actFor = Math.min(st.actFor, st.t + .5);
      // nothing to wait for while he is only pottering about
      if (!st.order && st.orders.length) {
        if (st.mode === "stroll" && !st.trip && !st.job) { st.order = st.orders.shift(); if (!refuse(st.order)) start(st.order); }
        else interrupt();
      }
    }
    // for Roro and the on-screen panel
    function where() {
      const t = st.trip;
      if (!t) return { spur: null, s: st.s };
      const spur = t.act ? t.id : "boat" + t.boat, line = api.nav && api.nav.spurs[spur];
      if (!line) return { spur: null, s: st.s };
      const along = st.mode === "goOut" || st.mode === "toBoat" ? st.ls : st.mode === "goBack" || st.mode === "fromBoat" ? t.land.total - st.ls : t.land.total;
      return { spur, s: Math.max(0, Math.min(line.path.total, along)) };
    }
    const DOING = { fish: "Fishing", stow: "Putting the catch in the bucket", hang: "Hanging the fish to dry", feed: "Feeding the koi", sweep: "Sweeping", smell: "Smelling the flowers", mend: "Mending the net", look: "Taking in the view", rest: "Resting", water: "Watering the flowers", bell: "Ringing the bell", sleep: "Sleeping indoors", bench: "Sitting on the bench", tea: "Drinking tea", read: "Reading", flute: "Playing the flute", wave: "Waving", exercise: "Exercising", pet: "Petting Roro", treat: "Giving Roro a biscuit", fetch: "Playing fetch with Roro", lit: "Admiring the lanterns", lanterns: "Lighting the lanterns" };
    const WAY = { fish: "the fishing dock", feed: "the front landing", sweep: "the courtyard", smell: "the flowers", water: "the flowers", mend: "the net rack", pavilion: "the pavilion", sunset: "the bridge", bell: "the bell", sleep: "bed", bench: "the garden bench", tea: "the garden bench", read: "the garden bench", flute: "the garden bench", boatFront: "the front boat", boatBack: "the back boat", pet: "Roro", treat: "Roro", fetch: "Roro" };
    function status() {
      const m = st.mode;
      if (afloat()) return st.recall ? "Rowing home" : "Out rowing";
      if (st.job) return st.job.on || st.job.id === "fetch" && st.job.phase !== "wait" ? DOING[st.job.id] : "Waiting for Roro";
      if (m === "act" || m === "seat") return DOING[st.act] || "Busy";
      if (m === "bench") return DOING[st.benchJob || "bench"];
      if (st.order) return st.order === "lanterns" ? DOING.lanterns : (m === "goOut" || m === "toBoat" || st.pending) && WAY[st.order] ? "Walking to " + WAY[st.order] : "Finishing up";
      return m === "goOut" || m === "toBoat" ? "Off to do something" : "Strolling";
    }
    const man = {
      state: st, order, cancel, refuse, status, where, asleep,
      busy: () => !!st.job || st.mode === "act" || st.mode === "seat" || st.mode === "bench",
      away: () => afloat() || asleep(),
      // in a boat he is wherever the boat is, not where he left the shore
      chest: () => { const B = st.trip && st.trip.B; return B && B.rider === st && afloat() ? [B.x, .8, B.z] : [st.x, st.y + spec.height * .62, st.z]; },
    };

    function update(dt) {
      dt = Math.min(dt, .1);
      st.clock += dt;
      obey();
      if (st.job && st.job.id !== "fetch" && dog()) dog().ball.visible = false;
      if (st.ballFor > 0 && (st.ballFor -= dt) <= 0 && dog()) dog().ball.visible = false;
      for (const B of api.boats) if (B.rider !== st) stepBoat(B, dt);
      if (foul()) st.pending = null;
      else if (!st.order && !st.orders.length && !st.job && !st.pending && !st.trip && st.mode !== "bench" && trips.length && st.clock > st.tripAt && env().winter < .5 && env().night < .5) st.pending = trips[Math.floor(Math.random() * trips.length)];
      if (!foul() && !st.order && !st.orders.length && !st.job && !st.pending && !st.trip && st.mode === "stroll" && st.clock > st.errandAt) st.pending = chooseErrand() || null;
      if (env().dawn > .4 && st.mode === "stroll" && st.v < .05 && st.clock > st.stretchAt) { st.stretch = 3.5; st.stretchAt = st.clock + rnd(18, 40); }

      const trip = st.trip, B = trip && trip.B;
      let place = "world", sy = 0, sz = 0, pose2 = "walk";
      st.t += dt;
      switch (st.mode) {
        case "stroll": if (st.job) jobStep(dt); else strollStep(dt); break;
        case "bench": { // turn to the water, sit a while, stand and move on
          pose2 = "sit";
          const D = sitDown.duration;
          st.yaw += wrapAngle(Math.PI / 2 - st.yaw) * (1 - Math.exp(-dt * 4));
          if (foul() && st.t < D + st.sitFor) st.t = D + st.sitFor;
          st.sitT = st.t < .8 ? 0 : st.t < .8 + D ? st.t - .8 : Math.max(0, Math.min(D, D * 2 + .8 + st.sitFor - st.t));
          if (st.t > D * 2 + st.sitFor + 1.2) { st.mode = "stroll"; st.dir = -1; st.done.clear(); st.benchAt = st.clock + rnd(60, 180); }
          break;
        }
        case "goOut":
          if (foul()) { st.ls = trip.land.total - st.ls; st.mode = "goBack"; break; }
          if (st.order === "lanterns" && lamps) lamps.near(st.x, st.z);
          if (walkPath(trip.land, true, dt)) { st.face = trip.face; st.queue = []; st.home = null; begin(trip.act, rnd(trip.dur[0], trip.dur[1])); }
          break;
        case "act": {
          faceTo(st.face[0], st.face[1], dt);
          if (foul() && st.t < st.actFor - 1) st.t = st.actFor - 1;
          if (st.t >= st.actFor) next();
          break;
        }
        case "seat": { // sit on the dock bench, with or without the rod
          pose2 = "sit";
          const D = sitDown.duration;
          faceTo(st.face[0], st.face[1], dt);
          if (foul() && st.t < st.actFor - D) st.t = st.actFor - D;
          st.sitT = Math.max(0, Math.min(D, st.t, st.actFor + D - st.t));
          if (st.t >= st.actFor + D) {
            if (st.act === "fish" && !foul() && !st.skipAfter) st.queue = afterFishing();
            next();
          }
          break;
        }
        case "leg": // between the bench, the bucket and the rack
          if (walkPath(st.leg, true, dt)) {
            const q = st.step;
            if (q.act && !foul()) { st.face = q.face; begin(q.act, rnd(q.dur[0], q.dur[1])); }
            else next();
          }
          break;
        case "goBack":
          if (walkPath(trip.land, false, dt)) {
            st.mode = "stroll"; st.s = main.cum[trip.junction]; st.prevS = st.s; st.trip = null; st.act = null; st.last = trip.id;
            st.dir = Math.random() < .5 ? -1 : 1; st.done.add(trip.junction + ":" + st.dir);
            st.errandAt = st.clock + rnd(12, 45);
            if (st.boatNext) { st.boatNext = false; if (!foul() && !st.orders.length) st.pending = trips.find(t => t.boat === 1) || null; } st.idleAt = st.clock + rnd(4, 15); st.turnAt = st.clock + rnd(20, 70);
          }
          break;
        case "toBoat":
          if (walkPath(trip.land, true, dt)) {
            st.mode = "board"; st.t = 0;
            st.from = { x: st.x, y: st.y, z: st.z, yaw: st.yaw };
          }
          break;
        case "board": { // one long step down from the dock into the boat
          const u = ease(st.t / 1.15);
          boatStanding(B, st.to);
          st.x = smooth(st.from.x, st.to.x, u); st.z = smooth(st.from.z, st.to.z, u);
          st.y = smooth(st.from.y, st.to.y, u) + Math.sin(u * Math.PI) * .06;
          st.yaw = st.from.yaw + wrapAngle(st.to.yaw - st.from.yaw) * ease(st.t / 1.6);
          st.v = nominal * .45 * Math.sin(Math.min(1, st.t / 1.15) * Math.PI);
          if (st.t >= 1.15 && !B.load) { // weight comes onto the boat: it dips and rolls toward the dock
            B.load = 1; B.hv -= .2; B.rv -= .3; B.rider = st;
            if (ripple) ripple(B.x, B.z, .3, 0);
          }
          if (st.t >= 1.75) { st.mode = "sit"; st.t = 0; }
          if (B.rider === st) place = "boatStand";
          break;
        }
        case "sit": // sit down on the rowing thwart, then reach for the oars
          pose2 = "sit"; place = "boat"; st.sitT = Math.min(sitDown.duration, st.t);
          if (st.t > sitDown.duration + .25) { st.mode = "pushOff"; st.t = 0; B.moored = false; st.slip = [0, 0]; B.rv += .12; }
          break;
        case "pushOff": { // a shove off the dock: the boat drifts clear, slowing
          pose2 = "sit"; place = "boat"; st.sitT = sitDown.duration;
          const u = 1 - Math.pow(1 - Math.min(1, st.t / 2.2), 2);
          B.x = smooth(B.home.x, trip.off.x, u); B.z = smooth(B.home.z, trip.off.z, u);
          if (st.t >= 2.2) { st.mode = "unship"; st.t = 0; st.rowT = .6 * ROW_D; }
          break;
        }
        case "unship":
          pose2 = "row"; place = "boat"; st.rowW = ease(st.t / 1.3);
          if (st.t >= 1.3) { st.mode = "row"; st.t = 0; st.ls = 0; st.prevP = .6; }
          break;
        case "row": case "backIn": { // the berth channel, out and (stern first) home again
          pose2 = "row"; place = "boat"; st.rowW = 1;
          const out = st.mode === "row", path = out ? trip.channel : trip.back;
          const left = path.total - st.ls, pull = out || left > Math.abs(B.v) / DRAG + .12;
          const p = stroke(B, dt, out ? 1 : -1, pull);
          B.v += ((out ? 1 : -1) * PUSH * B.thrust - DRAG * B.v) * dt;
          st.ls = Math.min(path.total, st.ls + Math.abs(B.v) * dt);
          if (left < .3 && Math.abs(B.v) < .08) st.ls = Math.min(path.total, st.ls + .1 * dt);
          path.at(st.ls, P0);
          path.at(Math.min(path.total, st.ls + .45), P0.ahead || (P0.ahead = {}));
          let h = Math.atan2(P0.ahead.x - P0.x, P0.ahead.z - P0.z);
          if (!out) h = wrapAngle(h + Math.PI);
          // leave and arrive square to the berth
          const fromHome = Math.hypot(P0.x - B.home.x, P0.z - B.home.z);
          if (fromHome < 1) h = B.home.yaw + wrapAngle(h - B.home.yaw) * ease(fromHome / 1);
          st.slip[0] *= Math.exp(-dt * .7); st.slip[1] *= Math.exp(-dt * .7);
          B.x = P0.x + st.slip[0]; B.z = P0.z + st.slip[1];
          if (left > .05) B.yaw += wrapAngle(h - B.yaw) * (1 - Math.exp(-dt * (1 + 2 * Math.abs(B.v))));
          B.w = 0;
          if (out && st.ls >= path.total - .05) startTour(B, trip);
          else if (!out && st.ls >= path.total - 1e-3 && Math.abs(B.v) < .05) {
            B.v = 0; st.mode = "ship"; st.t = 0; st.from = { x: B.x, z: B.z, yaw: B.yaw };
          }
          break;
        }
        case "tour": { // open water: steer a fresh course, with momentum
          pose2 = "row"; place = "boat"; st.rowW = 1;
          tourStep(B, dt);
          break;
        }
        case "spin": { // one oar pulls, one backs: swing the stern toward the berth
          pose2 = "row"; place = "boat"; st.rowW = 1;
          const p = stroke(B, dt * .8, 1, true);
          const err = wrapAngle(st.spinTo - B.yaw);
          B.w += (clamp(err * .9, -.5, .5) - B.w) * (1 - Math.exp(-dt * 1.8));
          B.yaw += B.w * dt * (.6 + DRIVE(p) * .7);
          B.thrust = 0; B.v *= Math.exp(-dt * 1.6);
          B.x += Math.sin(B.yaw) * B.v * dt; B.z += Math.cos(B.yaw) * B.v * dt;
          if (Math.abs(err) < .04 && Math.abs(B.w) < .09) {
            const a = trip.back.at(0, {});
            st.slip = [B.x - a.x, B.z - a.z]; st.mode = "backIn"; st.ls = 0; B.w = 0;
          }
          break;
        }
        case "ship": { // finish the stroke at the recovery, then lay the oars in
          pose2 = "row"; place = "boat";
          // oars in first, then a hand on the dock draws the boat alongside
          const u = ease((st.t - 1.2) / 1.8);
          B.x = smooth(st.from.x, B.home.x, u); B.z = smooth(st.from.z, B.home.z, u);
          B.yaw = st.from.yaw + wrapAngle(B.home.yaw - st.from.yaw) * u;
          const p = (st.rowT / ROW_D % 1 + 1) % 1;
          if (st.t < .1 && (p < .5 || p > .62)) { st.rowT += dt; st.t = 0; st.from = { x: B.x, z: B.z, yaw: B.yaw }; }
          st.rowW = 1 - ease((st.t - .1) / 1.3);
          if (st.t >= 1.45) B.rowing = false;
          if (st.t >= 3.1) { st.mode = "stand"; st.t = 0; B.moored = true; B.rowing = false; B.x = B.home.x; B.z = B.home.z; B.yaw = B.home.yaw; }
          break;
        }
        case "stand": // sit_down played backwards
          pose2 = "sit"; place = "boat"; st.sitT = Math.max(0, sitDown.duration - st.t);
          if (st.t >= sitDown.duration + .2) {
            st.mode = "alight"; st.t = 0;
            boatStanding(B, st.from);
            trip.land.at(trip.land.total, P0);
            st.to = { x: P0.x, y: stand(P0.x, P0.z, P0.y), z: P0.z, yaw: Math.atan2(P0.x - st.from.x, P0.z - st.from.z) };
          }
          break;
        case "alight": {
          const u = ease(st.t / 1.15);
          if (st.t < .4) boatStanding(B, st.from);
          st.x = smooth(st.from.x, st.to.x, u); st.z = smooth(st.from.z, st.to.z, u);
          st.y = smooth(st.from.y, st.to.y, u) + Math.sin(u * Math.PI) * .08;
          st.yaw = st.from.yaw + wrapAngle(st.to.yaw - st.from.yaw) * ease(st.t / .7);
          st.v = nominal * .45 * Math.sin(Math.min(1, st.t / 1.15) * Math.PI);
          if (st.t >= .45 && B.load) { B.load = 0; B.hv += .15; B.rv += .25; B.rider = null; if (ripple) ripple(B.x, B.z, .22, 0); }
          if (st.t >= 1.3) { st.mode = "fromBoat"; st.ls = 0; st.v = 0; }
          break;
        }
        case "fromBoat":
          if (walkPath(trip.land, false, dt)) {
            // back on the garden route, heading up to the house
            st.mode = "stroll"; st.s = main.cum[trip.junction]; st.dir = -1; st.trip = null; st.recall = false; st.prevS = st.s;
            st.dir = Math.random() < .5 ? -1 : 1; st.done.add(trip.junction + ":" + st.dir); st.tripAt = st.clock + rnd(90, 240);
            st.idleAt = st.clock + rnd(4, 15); st.turnAt = st.clock + rnd(20, 70);
          }
          break;
      }
      if (B && B.rider === st) stepBoat(B, dt);

      // --- animation
      st.idleT += dt;
      if (pose2 === "walk") {
        const spin = Math.abs(wrapAngle(st.yaw - (st.lastYaw ?? st.yaw))) / Math.max(dt, 1e-3);
        st.shuffle = smooth(st.shuffle || 0, st.v < .1 && spin > .6 ? Math.min(.45, spin * .25) : 0, 1 - Math.exp(-dt * 8));
        st.lastYaw = st.yaw;
        const w = Math.max(st.shuffle, Math.min(1, st.v / nominal));
        const pace = Math.max(st.shuffle, st.v / nominal);
        if (pace > .02) st.walkT += dt * pace / Math.max(.3, Math.min(1, pace * 1.25));
        const half = Math.floor(st.walkT / walk.duration * 2);
        if (half !== st.half) { st.half = half; if (sound && pace > .4) sound("step", st.x); }
        sample(idle, st.idleT, T, Q);
        if (w > 1e-3) { sample(walk, st.walkT, T2, Q2); blend(Math.min(1, w * 1.25)); }
        if (st.gesture) {
          st.gestureT += dt;
          const g = st.gesture, gw = Math.min(1, st.gestureT / .3, (g.duration - st.gestureT) / .3);
          additive(g, st.gestureT, Math.max(0, gw));
          if (st.gestureT >= g.duration) st.gesture = null;
        }
      } else if (pose2 === "sit") {
        sample(sitDown, st.sitT, T, Q, false);
        const u = ease((st.sitT - .45) / 1.35);
        sy = smooth(FLOOR, -.013, u); sz = .41;
      } else {
        sample(sitDown, sitDown.duration, T, Q, false);
        sample(row, st.rowT, T2, Q2);
        blend(st.rowW);
        const turn = st.mode === "tour" ? Math.min(1, Math.abs(B.w) / .35) : 0;
        st.trail = smooth(st.trail || 0, turn * .75, 1 - Math.exp(-dt * 2));
        if (st.trail > .01) { // ease the inside arm toward a held, resting reach
          sample(row, ROW_D * .5, T2, Q2);
          const side = B.w > 0 ? 1 : 0;
          for (const j of ARMS[side]) {
            const o = j * 4, d = Q[o] * Q2[o] + Q[o + 1] * Q2[o + 1] + Q[o + 2] * Q2[o + 2] + Q[o + 3] * Q2[o + 3] < 0 ? -1 : 1;
            for (let e = 0; e < 4; e++) Q[o + e] = smooth(Q[o + e], Q2[o + e] * d, st.trail);
          }
        }
        sy = smooth(-.013, 0, st.rowW); sz = smooth(.41, 0, st.rowW);
      }
      for (let j = 0; j < J; j++) {
        const o = j * 4, n = Math.hypot(Q[o], Q[o + 1], Q[o + 2], Q[o + 3]) || 1;
        Q[o] /= n; Q[o + 1] /= n; Q[o + 2] /= n; Q[o + 3] /= n;
      }

      // --- skeleton -> bone texture
      if (place === "boat") placeBoat(B, sy, sz);
      else if (place === "boatStand") placeBoat(B, FLOOR, .41);
      else placeWorld(st.x, st.y, st.z, st.yaw);
      if (place === "world") { skeleton(); gestures(dt); }
      else for (const o of props) o.visible = false;
      mul(M, root, PR);
      for (let j = 0; j < J; j++) {
        compose(T, j * 3, Q, j * 4, S, j * 3, L);
        mul(parents[j] < 0 ? PR : W[parents[j]], L, W[j]);
        mul(W[j], ib[j], B16);
        data.set(B16, j * 16);
      }
      tex.needsUpdate = true;
      lantern.visible = env().night > .5 && hands[1] >= 0 && place === "world";
      if (lantern.visible) {
        const h = W[hands[1]];
        // carried in the hand; set down on the bench while he sits at the dock
        if (st.mode === "seat" && st.sitT > 1.2) lantern.position.set(22.08, .78, -11.86);
        else lantern.position.set(h[12], h[13] - .11, h[14]);
        lantern.updateMatrix(); lantern.matrixWorldNeedsUpdate = true;
      }
      if (B && (st.mode === "unship" || st.mode === "row" || st.mode === "tour" || st.mode === "spin" || st.mode === "backIn" || (st.mode === "ship" && st.t < 1.45)))
        rowOars(B, st.mode === "unship" || st.mode === "ship" ? st.rowW : 1, (st.rowT / ROW_D % 1 + 1) % 1);
      if (st.order === "lanterns" && lamps) lamps.near(st.x, st.z);
      const onLand = place === "world", indoors = asleep() && st.actFor - st.t > .6;
      mesh.visible = !indoors; if (indoors) lantern.visible = false;
      shadow.visible = onLand && !indoors;
      if (onLand) {
        shadow.position.set(st.x, st.y + .012, st.z);
        shadow.scale.set(spec.height * .26, 1, spec.height * .26);
        shadow.updateMatrix();
      }
    }
    shadow.matrixAutoUpdate = false;
    if (trips.length && api.water && Math.random() < .4) {
      const trip = trips[Math.random() * trips.length | 0], B = trip.B;
      const spot = api.water.around(rnd(-Math.PI, Math.PI), rnd(.85, 1.1));
      if (spot) {
        B.x = spot[0]; B.z = spot[1]; B.v = .3; B.load = 1; B.heave = -.024; B.rider = st; B.moored = false; B.rowing = true;
        st.trip = trip; st.slip = [0, 0]; st.rowW = 1; st.rowT = .6 * ROW_D; st.sitT = sitDown.duration;
        startTour(B, trip);
        if (st.route) { st.route.at(2, P0); B.yaw = Math.atan2(P0.x - B.x, P0.z - B.z); }
      }
    }
    function poke(at) {
      if (st.wave > 0 || Math.hypot(at.x - st.x, at.z - st.z) > 7) return;
      if (st.mode !== "stroll" && st.mode !== "bench") return;
      if (st.mode === "stroll") halt(3, [st.x + rnd(-1, 1), st.z + 12], null);
      st.wave = 2.6;
    }
    const spurs = {};
    for (const o of errands) spurs[o.id] = { junction: o.junction, path: o.land };
    for (const t of trips) spurs["boat" + t.boat] = { junction: t.junction, path: t.land };
    if (spurs.fishing) { // Roro stops short of the bench rather than climbing it
      const o = errands.find(e => e.id === "fishing"), pts = [spec.route[o.junction], ...o.path.slice(0, -2)];
      spurs.fishing = { junction: o.junction, path: makePath(pts) };
    }
    api.nav = isleNav(main, spurs, makePath);
    api.lines = [main, ...errands.map(o => o.land), ...trips.map(t => t.land), makePath([over, inner, atBucket, atRack])];
    api.man = man;
    return { mesh, update, state: st, trips, errands, poke };
  }

  api.poke = at => { for (const v of api.visitors) v.poke(at); };
  const roroAsset = loadRoro(url.replace(/[^/]*$/, "")); // download/decompress in parallel; created below once the man exists
  roroAsset.catch(() => {}); // real handler below; this only silences an early rejection until then
  ((window.__islePrefetch && window.__islePrefetch.get(url)) || fetch(url).then(r => { if (!r.ok) throw new Error("visitor: " + r.status); return r.arrayBuffer(); })).then(async buf => {
    const b = new Uint8Array(buf, 0, 2);
    if (b[0] === 0x1f && b[1] === 0x8b)
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    const a = parse(buf);
    for (let j = 0; j < a.J; j++) if (a.head.parents[j] >= j) throw new Error("visitor: joints not parent-first");
    const geometry = buildGeometry(a);
    if (a.clips.row && a.clips.sit_down) {
      const oarGeo = oarGeometry();
      boats.forEach((bt, i) => api.boats.push(makeBoat(bt, i, oarGeo)));
      if (material) waterReady.then(w => { api.water = w; }).catch(e => console.warn(e && e.message || e));
    }
    for (const spec of VISITOR_ROUTES) api.visitors.push(makeVisitor(a, geometry, spec));
    // Roro arrives when his model has: the man does not wait for him
    roroAsset.then(asset => {
      api.dog = createRoro({ asset, scene, makeMaterial, Mesh, Geometry, Attribute, DataTexture, makePath, contactShadow, groundAt, footing: (x, z, y) => footing ? footing(x, z, y) : undefined, nav: api.nav, man: api.man, env, ripple,
        sound: (kind, x) => voice(kind, x), fliers, birds });
    }).catch(e => console.warn(e && e.message || e));
    if (material) buildFooting(api.lines).then(() => { api.stand = stand; }).catch(e => console.warn(e && e.message || e));
    const trail = wake && wakeBox && createWake(wake, wakeBox);
    let scareAt = 0;
    api.update = dt => {
      for (const v of api.visitors) v.update(dt);
      if (api.dog) api.dog.update(Math.min(dt, .1));
      if (trail) trail(api.boats, Math.min(dt, .1));
      if (scare && (scareAt -= dt) <= 0) { // fish dart away from a moving hull
        scareAt = .5;
        for (const B of api.boats) if (Math.abs(B.v) > .2) scare(B.x + Math.sin(B.yaw) * .7, B.z + Math.cos(B.yaw) * .7);
      }
    };
  }).catch(e => console.warn(e && e.message || e));
  return api;
}

// World-space routes. Island 1 ground is Nn(x,z); the bridge deck spans
// x 5.65..13.15 at z 1.35; island 2 is scaled 1.16 about x 20.8.
const VISITOR_ROUTES = [
  {
    height: 1.25,
    // island-1 stepping stones -> bridge -> island 2: landing path, front
    // courtyard, through the gate pavilion to the lake, then east under
    // the sakura along the back path. Where the visit starts, which views it
    // lingers over and when it turns back are all chosen at random.
    route: [
      [3.3, 1.56],
      [3.86, 1.48],
      [4.42, 1.62],
      [4.92, 1.5],
      [5.15, 1.5, .56],
      [5.55, 1.36, .28],
      [5.85, 1.35],
      [7, 1.35],
      [9.4, 1.35],
      [11.6, 1.35],
      [13.15, 1.35],
      [13.202, 1.415],
      [13.782, 1.798],
      [14.652, 2.262],
      [15.638, 2.668],
      // 9..21: the paved courtyard and gate terrace (top 1.079, above the graded soil)
      [16.798, 2.958, 1.079],
      [17.726, 3.062, 1.079],
      [18.596, 3.271, 1.079],
      [19.199, 3.503, 1.079],
      [19.524, 3.712, 1.079],
      [19.524, 4.118, 1.079],
      [19.524, 4.814, 1.079],
      [19.547, 5.51, 1.079],
      [19.57, 6.148, 1.079],
      [20.394, 6.009, 1.079],
      [21.206, 5.893, 1.079],
      [22.018, 5.8, 1.079],
      [22.772, 5.707, 1.079],
      [23.468, 5.684, 1.079],
      [24.396, 5.626, 1.079],
      [25.266, 5.336],
      [25.962, 4.814],
      [26.484, 4.118],
      [26.774, 3.306],
      [26.89, 2.378],
      [26.89, 1.392],
    ],
    stops: [
      { at: 1, dur: 5, look: [-1.5, -1.5] },                   // island-1 path, toward the pavilion
      { at: 8, dur: 6.5, look: [9.4, 12], gesture: "agree" },  // bridge crown, facing the viewer
      { at: 19, dur: 5, look: [19.52, 0] },                     // front courtyard, facing the house
      { at: 23, dur: 7, look: [19.5, 14], gesture: "agree" }, // gate pavilion, out over the lake
      { at: 32, dur: 5, look: [32, 6] },                        // under the sakura, east shore
    ],
    // Boat trips. path: from the route point `junction` down to the dock
    // edge beside the boat ([x, z, y]; y measured on steps and decks).
    // water: the boat's course from its berth; it rows to the end, which is
    // the course's point `turn` again, spins there and backs into the berth
    // along the first `turn` legs. rest: rest on the oars after this point.
    trips: [
      { // front boat yard: down the terrace steps, along the walkway to the landing
        boat: 0, junction: 23, turn: 2, rest: 5,
        path: [[19.547, 6.728, 1.079], [19.524, 6.93, 1.079], [19.524, 7.03, .858], [19.524, 7.169, .638], [19.524, 7.308, .418],
          [19.524, 7.65, .418], [19.524, 8.1, .39], [19.524, 10.09, .345], [19.41, 11.136, .354], [19.29, 12.2, .354],
          [18.48, 12.21, .354], [17.86, 12.145, .354]],
        water: [[17.297, 12.064], [17.3, 13.2], [17.15, 14.3], [16.4, 15.3], [14.8, 15.9], [12.9, 15.6], [11.6, 14.4],
          [11.7, 12.9], [12.9, 12.4], [14.6, 12.7], [16.0, 13.6], [17.15, 14.3]],
      },
      { // back fishing dock: round the east side, down the new steps onto the dock
        boat: 1, junction: 35, turn: 3, rest: 9,
        path: [[26.832, .406], [26.716, -.638], [26.6, -1.682], [26.484, -2.726], [26.368, -3.77], [26.078, -4.698],
          [25.498, -5.452], [24.686, -5.974], [23.758, -6.322], [22.83, -6.496], [22.308, -6.635, 1.028], [22.308, -6.937, .99],
          [22.308, -7.053, .79], [22.308, -7.215, .59], [22.308, -7.424, .387], [22.656, -8.468, .378], [23.12, -9.512, .369]],
        water: [[23.72, -9.43], [24.1, -10.0], [24.8, -10.55], [25.7, -10.9], [26.6, -11.6], [27.0, -13.0], [26.4, -14.5],
          [25.0, -15.2], [23.2, -15.4], [21.6, -15.0], [21.2, -14.2], [22.3, -13.75], [24.4, -13.6], [25.6, -12.6], [25.7, -10.9]],
      },
    ],
  },
];
