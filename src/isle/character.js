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
// unships the oars and rows a loop of the lake, rests on the oars, comes
// back, spins the boat and backs it into its berth, ships the oars, climbs
// out and walks back up to the house. The rowing stroke is the studio's IK
// rig baked against these boats' rowlocks (scripts/export-studio-clips.mjs);
// each oar is drawn from the rower's hand through its rowlock, so the blades
// enter the water on the drive (rings spread from each catch) and clear it,
// feathered, on the recovery. The boat surges with every drive, pitches,
// rolls and bobs on the swell, and settles lower with the rower aboard.
function createVisitors({ scene, makeMaterial, Mesh, Geometry, Attribute, DataTexture, groundAt, boats = [], ripple = null, url = "assets/visitor.bin" }) {
  const api = { visitors: [], boats: [], update() {} };
  if (typeof fetch !== "function" || typeof DecompressionStream === "undefined") return api;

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
      moored: true, rowing: false,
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

    const main = makePath(spec.route);
    const stops = (spec.stops || []).map(st => ({ ...st, s: main.cum[st.at] }));
    const trips = (spec.trips || []).filter(t => api.boats[t.boat] && sitDown && row && hands[0] >= 0 && hands[1] >= 0).map(t => {
      const B = api.boats[t.boat];
      // push off: the course starts (and the back-in ends) clear of the dock,
      // so the dock-side oar never sweeps the planks
      const end = t.path[t.path.length - 1], nx = B.home.x - end[0], nz = B.home.z - end[1], nl = Math.hypot(nx, nz) || 1;
      const off = { x: B.home.x + nx / nl * .75, z: B.home.z + nz / nl * .75 };
      const water = [[off.x, off.z], ...t.water.slice(1)];
      return { ...t, B, off, land: makePath([spec.route[t.junction], ...t.path]), loop: makePath(water), back: makePath(water.slice(0, t.turn + 1).reverse()) };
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
      mode: "stroll", s: spec.start || 0, dir: 1, v: 0, yaw: 0, y: null, x: 0, z: 0,
      walkT: 0, idleT: Math.random() * 3, pause: 0, stop: null, gestureT: 0, gesture: null, done: new Set(),
      clock: 0, tripAt: 18 + Math.random() * 14, trip: null, pending: null,
      t: 0, ls: 0, rowT: 0, rowW: 0, prevP: 0, ws: 0, rest: 0, restDone: false, sitT: 0,
      from: { x: 0, y: 0, z: 0, yaw: 0 }, to: { x: 0, y: 0, z: 0, yaw: 0 },
    };
    const P0 = {};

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
        const o = OR[s2];
        ripple(o.o[0] + o.ax[0] * OAR.blade, o.o[2] + o.ax[2] * OAR.blade, strength, s2 * .05);
      }
    }
    // Drive force over the stroke (0..1), peaking mid-drive.
    const DRIVE = p => p > .03 && p < .37 ? Math.sin(Math.PI * (p - .03) / .34) : 0;
    const DRAG = .85, PUSH = 2.0, ROW_D = row ? row.duration : 3.2;

    // ---- behaviour
    function strollStep(dt) {
      let target = nominal;
      if (st.pause > 0) {
        st.pause -= dt; target = 0;
        if (st.stop && st.stop.gesture && !st.gesture && st.pause < st.stop.dur - .9) { st.gesture = clips[st.stop.gesture]; st.gestureT = 0; }
        if (st.pause <= 0) st.stop = null;
      } else {
        const ahead = st.s + st.dir * Math.max(st.v, .3) * .9;
        for (const sp of stops) {
          const key = sp.at + ":" + st.dir;
          if (st.done.has(key) || (st.pending && st.pending.junction === sp.at)) continue;
          if ((sp.s - st.s) * st.dir >= 0 && (sp.s - ahead) * st.dir <= 0) target = Math.min(target, nominal * Math.max(.15, Math.abs(sp.s - st.s) / .9));
          if (Math.abs(sp.s - st.s) < .05) { st.done.add(key); st.pause = sp.dur; st.stop = sp; target = 0; }
        }
      }
      // a boat trip is due: leave the stroll where its dock path begins
      const due = st.pending;
      if (due && st.pause <= 0) {
        const js = main.cum[due.junction];
        if (Math.abs(js - st.s) < .06 || (due.junction === main.pts.length - 1 && st.s >= main.total - 1e-3)) {
          st.trip = due; st.pending = null; st.mode = "toBoat"; st.ls = 0; st.stop = null; st.gesture = null;
          return;
        }
      }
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
      let yawT = st.yaw;
      if (Math.hypot(P0.x - st.x, P0.z - st.z) > 1e-5 && st.v > .02) yawT = Math.atan2(P0.x - st.x, P0.z - st.z);
      if (st.stop && st.stop.look) yawT = Math.atan2(st.stop.look[0] - P0.x, st.stop.look[1] - P0.z);
      st.yaw += wrapAngle(yawT - st.yaw) * (1 - Math.exp(-dt * 4.5));
      st.x = P0.x; st.z = P0.z;
      st.y = st.y === null ? P0.y : smooth(st.y, P0.y, 1 - Math.exp(-dt * 12));
    }
    // walk along a path (forward or back), easing in and to a stop at the end
    function walkPath(path, forward, dt) {
      const left = path.total - st.ls;
      const target = left > .02 ? nominal * Math.min(1, Math.max(.22, left / .7)) : 0;
      st.v = smooth(st.v, target, 1 - Math.exp(-dt * 3.2));
      st.ls = Math.min(path.total, st.ls + st.v * dt);
      path.at(forward ? st.ls : path.total - st.ls, P0);
      if (Math.hypot(P0.x - st.x, P0.z - st.z) > 1e-5 && st.v > .02)
        st.yaw += wrapAngle(Math.atan2(P0.x - st.x, P0.z - st.z) - st.yaw) * (1 - Math.exp(-dt * 5));
      st.x = P0.x; st.z = P0.z;
      st.y = smooth(st.y, P0.y, 1 - Math.exp(-dt * 14));
      return left <= .02 && st.v < .05;
    }

    function update(dt) {
      dt = Math.min(dt, .1);
      st.clock += dt;
      for (const B of api.boats) if (B.rider !== st) stepBoat(B, dt);
      if (!st.pending && !st.trip && trips.length && st.clock > st.tripAt) st.pending = trips[Math.floor(Math.random() * trips.length)];

      const trip = st.trip, B = trip && trip.B;
      let place = "world", sy = 0, sz = 0, pose2 = "walk";
      st.t += dt;
      switch (st.mode) {
        case "stroll": strollStep(dt); break;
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
          if (st.t > sitDown.duration + .25) { st.mode = "pushOff"; st.t = 0; B.moored = false; B.rv += .12; }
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
          if (st.t >= 1.3) { st.mode = "row"; st.t = 0; st.ls = 0; st.restDone = false; st.prevP = .6; }
          break;
        case "row": case "spin": case "backIn": {
          pose2 = "row"; place = "boat"; st.rowW = 1;
          const path = st.mode === "backIn" ? trip.back : trip.loop;
          const left = path.total - st.ls;
          const p0 = (st.rowT / ROW_D % 1 + 1) % 1;
          let rate = 1, pull = true;
          if (st.mode === "row") {
            // rest on the oars once, far out; stop pulling to glide in to the turn
            if (!st.restDone && st.ls > path.cum[trip.rest]) { st.rest = 4.5; st.restDone = true; }
            if (st.rest > 0 || left < B.v / DRAG + .25) pull = false;
          } else if (st.mode === "spin") rate = .75;
          else if (left < Math.abs(B.v) / DRAG + .12) pull = false;
          if (st.rest > 0) st.rest -= dt;
          // hold the hands at the recovery (blades out, feathered) when not pulling
          const hold = !pull && st.mode !== "spin" && p0 > .44 && p0 < .6;
          if (!hold) st.rowT += (st.mode === "backIn" ? -1 : 1) * dt * rate;
          const p = (st.rowT / ROW_D % 1 + 1) % 1;
          for (const edge of [.04, .38]) {
            const crossed = st.mode === "backIn" ? st.prevP > edge && p <= edge : st.prevP < edge && p >= edge;
            if (crossed && Math.abs(st.prevP - p) < .5) splash(B, edge < .1 ? .3 : .16);
          }
          st.prevP = p;
          B.thrust = st.mode === "spin" || hold ? 0 : DRIVE(p);
          const dir = st.mode === "backIn" ? -1 : 1;
          if (st.mode === "spin") B.v *= Math.exp(-dt * 2);
          else B.v += (dir * PUSH * B.thrust - DRAG * B.v) * dt;
          // follow the course; the boat's heading lags its track a little
          if (st.mode !== "spin") {
            st.ls = Math.min(path.total, st.ls + Math.abs(B.v) * dt);
            if (left < .3 && Math.abs(B.v) < .08) st.ls = Math.min(path.total, st.ls + .1 * dt);
            path.at(st.ls, P0);
            path.at(Math.min(path.total, st.ls + .45), P0.ahead || (P0.ahead = {}));
            B.x = P0.x; B.z = P0.z;
            let h = Math.atan2(P0.ahead.x - P0.x, P0.ahead.z - P0.z);
            if (st.mode === "backIn") h = wrapAngle(h + Math.PI);
            // leave and arrive square to the berth
            const fromHome = Math.hypot(B.x - B.home.x, B.z - B.home.z);
            if (fromHome < 1) h = B.home.yaw + wrapAngle(h - B.home.yaw) * ease(fromHome / 1);
            B.yaw += wrapAngle(h - B.yaw) * (1 - Math.exp(-dt * (1.2 + 2.5 * Math.abs(B.v))));
          }
          if (st.mode === "row" && st.ls >= path.total - 1e-3 && Math.abs(B.v) < .12) {
            st.mode = "spin"; st.t = 0;
            const a = trip.back.at(0, {}), b2 = trip.back.at(.5, {});
            st.spinTo = Math.atan2(a.x - b2.x, a.z - b2.z); // face down the course we'll back along
          } else if (st.mode === "spin") {
            const err = wrapAngle(st.spinTo - B.yaw);
            B.yaw += Math.sign(err) * Math.min(Math.abs(err), dt * .42 * (.4 + DRIVE(p) * 1.6));
            B.thrust = 0;
            if (Math.abs(err) < .01) { st.mode = "backIn"; st.ls = 0; }
          } else if (st.mode === "backIn" && st.ls >= trip.back.total - 1e-3 && Math.abs(B.v) < .05) {
            B.v = 0; st.mode = "ship"; st.t = 0; st.from = { x: B.x, z: B.z, yaw: B.yaw };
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
            st.to = { x: P0.x, y: P0.y, z: P0.z, yaw: Math.atan2(P0.x - st.from.x, P0.z - st.from.z) };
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
            st.mode = "stroll"; st.s = main.cum[trip.junction]; st.dir = -1; st.trip = null;
            st.done.add(trip.junction + ":-1"); st.tripAt = st.clock + 55 + Math.random() * 50;
          }
          break;
      }
      if (B && B.rider === st) stepBoat(B, dt);

      // --- animation
      st.idleT += dt;
      if (pose2 === "walk") {
        const w = Math.min(1, st.v / nominal);
        st.walkT += dt * Math.max(.35, w);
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
      mul(M, root, PR);
      for (let j = 0; j < J; j++) {
        compose(T, j * 3, Q, j * 4, S, j * 3, L);
        mul(parents[j] < 0 ? PR : W[parents[j]], L, W[j]);
        mul(W[j], ib[j], B16);
        data.set(B16, j * 16);
      }
      tex.needsUpdate = true;
      if (B && (st.mode === "unship" || st.mode === "row" || st.mode === "spin" || st.mode === "backIn" || (st.mode === "ship" && st.t < 1.45)))
        rowOars(B, st.mode === "unship" || st.mode === "ship" ? st.rowW : 1, (st.rowT / ROW_D % 1 + 1) % 1);
      const onLand = place === "world";
      shadow.visible = onLand;
      if (onLand) {
        shadow.position.set(st.x, st.y + .012, st.z);
        shadow.scale.set(spec.height * .26, 1, spec.height * .26);
        shadow.updateMatrix();
      }
    }
    shadow.matrixAutoUpdate = false;
    return { mesh, update, state: st, trips };
  }

  fetch(url).then(r => { if (!r.ok) throw new Error("visitor: " + r.status); return r.arrayBuffer(); }).then(async buf => {
    const b = new Uint8Array(buf, 0, 2);
    if (b[0] === 0x1f && b[1] === 0x8b)
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    const a = parse(buf);
    for (let j = 0; j < a.J; j++) if (a.head.parents[j] >= j) throw new Error("visitor: joints not parent-first");
    const geometry = buildGeometry(a);
    if (a.clips.row && a.clips.sit_down) {
      const oarGeo = oarGeometry();
      boats.forEach((bt, i) => api.boats.push(makeBoat(bt, i, oarGeo)));
    }
    for (const spec of VISITOR_ROUTES) api.visitors.push(makeVisitor(a, geometry, spec));
    api.update = dt => { for (const v of api.visitors) v.update(dt); };
  }).catch(e => console.warn(e && e.message || e));
  return api;
}

// World-space routes. Island 1 ground is Nn(x,z); the bridge deck spans
// x 5.65..13.15 at z 1.35; island 2 is scaled 1.16 about x 20.8.
const VISITOR_ROUTES = [
  {
    height: 1.25,
    start: 0,
    // island-1 end of the bridge deck -> bridge -> island 2: landing path, front
    // courtyard, through the gate pavilion to the lake, then east under
    // the sakura along the back path. Ping-pong, pausing at the stops.
    route: [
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
      { at: 2, dur: 6.5, look: [9.4, 12], gesture: "agree" },  // bridge crown, facing the viewer
      { at: 13, dur: 5, look: [19.52, 0] },                     // front courtyard, facing the house
      { at: 17, dur: 7, look: [19.5, 14], gesture: "headShake" }, // gate pavilion, out over the lake
      { at: 26, dur: 5, look: [32, 6] },                        // under the sakura, east shore
    ],
    // Boat trips. path: from the route point `junction` down to the dock
    // edge beside the boat ([x, z, y]; y measured on steps and decks).
    // water: the boat's course from its berth; it rows to the end, which is
    // the course's point `turn` again, spins there and backs into the berth
    // along the first `turn` legs. rest: rest on the oars after this point.
    trips: [
      { // front boat yard: down the terrace steps, along the walkway to the landing
        boat: 0, junction: 17, turn: 2, rest: 5,
        path: [[19.547, 6.728, 1.079], [19.524, 6.93, 1.079], [19.524, 7.03, .858], [19.524, 7.169, .638], [19.524, 7.308, .418],
          [19.524, 7.65, .418], [19.524, 8.1, .39], [19.524, 10.09, .345], [19.41, 11.136, .354], [19.29, 12.2, .354],
          [18.48, 12.21, .354], [17.86, 12.145, .354]],
        water: [[17.297, 12.064], [17.3, 13.2], [17.15, 14.3], [16.4, 15.3], [14.8, 15.9], [12.9, 15.6], [11.6, 14.4],
          [11.7, 12.9], [12.9, 12.4], [14.6, 12.7], [16.0, 13.6], [17.15, 14.3]],
      },
      { // back fishing dock: round the east side, down the new steps onto the dock
        boat: 1, junction: 29, turn: 3, rest: 9,
        path: [[26.832, .406], [26.716, -.638], [26.6, -1.682], [26.484, -2.726], [26.368, -3.77], [26.078, -4.698],
          [25.498, -5.452], [24.686, -5.974], [23.758, -6.322], [22.83, -6.496], [22.308, -6.635, 1.028], [22.308, -6.937, .99],
          [22.308, -7.053, .79], [22.308, -7.215, .59], [22.308, -7.424, .387], [22.656, -8.468, .378], [23.12, -9.512, .369]],
        water: [[23.72, -9.43], [24.1, -10.0], [24.8, -10.55], [25.7, -10.9], [26.6, -11.6], [27.0, -13.0], [26.4, -14.5],
          [25.0, -15.2], [23.2, -15.4], [21.6, -15.0], [21.2, -14.2], [22.3, -13.75], [24.4, -13.6], [25.6, -12.6], [25.7, -10.9]],
      },
    ],
  },
];
