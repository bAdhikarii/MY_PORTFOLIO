// Roro, a white Japanese Spitz. His body and movements are the "Barry" model by
// the PetFlow team (CC BY 4.0, see assets/CREDITS.txt), reshaped into a Spitz
// and packed by scripts/build-dog.py. One
// skinned mesh (one draw call) shaded by the same garden fragment shader as the
// visitor, so sun, night lamps, weather and lake mist fall on him like on
// everything else. He walks only the garden's
// own paths (the visitor's route and its spurs), so he never crosses water or
// walls, and he has a life of his own when nobody is asking anything of him.

// ---- routes: the main path plus spurs that branch off it at a junction
function isleNav(main, spurs, makePath) {
  const vertex = (path, i) => { const p = path.pts[i]; return [p.x, p.z, p.y]; };
  function point(path, s) { // [x, z, y?]; y only where the path states it
    s = Math.max(0, Math.min(path.total, s));
    let i = 1;
    while (i < path.cum.length - 1 && path.cum[i] < s) i++;
    const a = path.pts[i - 1], b = path.pts[i], t = (s - path.cum[i - 1]) / Math.max(1e-6, path.cum[i] - path.cum[i - 1]);
    return [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, a.y !== undefined && b.y !== undefined ? a.y + (b.y - a.y) * t : undefined];
  }
  function piece(spur, s0, s1, out) {
    const path = spur ? spurs[spur].path : main, add = (s, p) => out.push({ p, spur, s });
    add(s0, point(path, s0));
    if (s1 > s0) { for (let i = 0; i < path.cum.length; i++) if (path.cum[i] > s0 + 1e-4 && path.cum[i] < s1 - 1e-4) add(path.cum[i], vertex(path, i)); }
    else for (let i = path.cum.length - 1; i >= 0; i--) if (path.cum[i] < s0 - 1e-4 && path.cum[i] > s1 + 1e-4) add(path.cum[i], vertex(path, i));
    add(s1, point(path, s1));
  }
  // the walk from one place {spur, s} to another, as tagged vertices
  function route(from, to) {
    const out = [];
    if (from.spur === to.spur) piece(from.spur, from.s, to.s, out);
    else {
      if (from.spur) piece(from.spur, from.s, 0, out);
      piece(null, from.spur ? main.cum[spurs[from.spur].junction] : from.s, to.spur ? main.cum[spurs[to.spur].junction] : to.s, out);
      if (to.spur) piece(to.spur, 0, to.s, out);
    }
    return out;
  }
  const end = id => ({ spur: id, s: spurs[id].path.total });
  return { main, spurs, point, route, end };
}

// the two downloads: the packed model and its coat
async function loadRoro(base = "assets/") {
  const getBuf = async name => {
    const hit = window.__islePrefetch && window.__islePrefetch.get(base + name);
    if (hit) return hit;
    const r = await fetch(base + name); if (!r.ok) throw new Error("roro: " + name + " " + r.status); return r.arrayBuffer();
  };
  const [bin, coatBuf] = await Promise.all([getBuf("dog.bin"), getBuf("dog.jpg")]);
  const coat = new Blob([coatBuf], { type: "image/jpeg" });
  let buf = bin;
  const magic = new Uint8Array(buf, 0, 2);
  if (magic[0] === 0x1f && magic[1] === 0x8b)
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const blob = (name, Type) => new Type(buf, 4 + n + head.blobs[name][0], head.blobs[name][1] / Type.BYTES_PER_ELEMENT);
  const picture = await (window.__isleDogPicture || createImageBitmap(coat));
  const canvas = document.createElement("canvas"); canvas.width = picture.width; canvas.height = picture.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true }); ctx.drawImage(picture, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  return { head, blob, coat: { data: new Uint8Array(pixels.buffer), width: canvas.width, height: canvas.height } };
}

function createRoro({ asset, scene, makeMaterial, Mesh, Geometry, Attribute, DataTexture, makePath, contactShadow, groundAt, footing, nav, man, env, sound, ripple, fliers, birds }) {
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const SCALE = .76; // model units to garden units: a small-to-medium dog beside him

  // ---------------------------------------------------------------- body
  const { head, blob: read } = asset;
  const J = head.joints, V = head.vertices, parents = head.parents, MORPHS = head.morphs.length;
  const joint = name => head.names.indexOf(name);
  const geometry = new Geometry();
  {
    const q = read("pos", Uint16Array), pos = new Float32Array(V * 3), lo = head.posMin, hi = head.posMax;
    for (let i = 0; i < pos.length; i++) pos[i] = lo[i % 3] + q[i] / 65535 * (hi[i % 3] - lo[i % 3]);
    geometry.setAttribute("position", new Attribute(pos, 3));
    geometry.setAttribute("normal", new Attribute(read("nrm", Int8Array), 3, true));
    geometry.setAttribute("uv", new Attribute(read("uv", Uint16Array), 2, true));
    geometry.setAttribute("aJoint", new Attribute(read("jnt", Uint8Array), 4));
    geometry.setAttribute("aWeight", new Attribute(read("wgt", Uint8Array), 4, true));
    geometry.setIndex(new Attribute(read("idx", Uint16Array), 1));
  }
  // shape controls (mouth, eyelids, tongue, breath): per vertex, per shape, a
  // position and a normal offset, looked up in the vertex stage
  const WIDE = 1024, tall = Math.ceil(V * MORPHS * 2 / WIDE);
  const deltas = new Float32Array(WIDE * tall * 4);
  head.morphs.forEach((m, k) => {
    const at = read("mi" + k, Uint16Array), dp = read("mp" + k, Int16Array), dn = read("mn" + k, Int8Array);
    for (let i = 0; i < m.count; i++) {
      const o = (k * V + at[i]) * 8;
      for (let c = 0; c < 3; c++) { deltas[o + c] = dp[i * 3 + c] / 32767 * m.scale; deltas[o + 4 + c] = dn[i * 3 + c] / 127; }
    }
  });
  // float32 -> float16 bits (round-to-nearest-even). Morph deltas are small
  // offsets, so half precision is ample and halves CPU + VRAM for the texture.
  const _f32 = new Float32Array(1), _u32 = new Uint32Array(_f32.buffer);
  function toHalfBits(v) {
    _f32[0] = v;
    const x = _u32[0], sign = (x >>> 16) & 0x8000, exp = ((x >>> 23) & 0xff) - 127, frac = x & 0x7fffff;
    if (exp === 128) return sign | 0x7c00 | (frac ? 0x200 : 0); // inf / nan
    if (exp > 15) return sign | 0x7c00;
    if (exp >= -14) {
      let h = sign | ((exp + 15) << 10) | (frac >> 13); const rem = frac & 0x1fff;
      if (rem > 0x1000 || (rem === 0x1000 && (h & 1))) h++;
      return h;
    }
    if (exp < -25) return sign;
    const m = frac | 0x800000, shift = -exp - 1;
    let h = sign | (m >> shift); const rem = m & ((1 << shift) - 1), half = 1 << (shift - 1);
    if (rem > half || (rem === half && (h & 1))) h++;
    return h;
  }
  const halfDeltas = new Uint16Array(deltas.length);
  for (let i = 0; i < deltas.length; i++) halfDeltas[i] = toHalfBits(deltas[i]);
  const morphTex = new DataTexture(halfDeltas, WIDE, tall, 1023, 1016); // HalfFloatType
  morphTex.needsUpdate = true;
  const coat = new DataTexture(asset.coat.data, asset.coat.width, asset.coat.height, 1023, 1009);
  coat.magFilter = 1006; coat.minFilter = 1008; coat.generateMipmaps = true; coat.anisotropy = 4; coat.needsUpdate = true;
  const data = new Float32Array(J * 16);
  const tex = new DataTexture(data, 4, J, 1023, 1015);
  const shapes = new Float32Array(MORPHS);
  const material = makeMaterial({ boneTex: { value: tex }, morphTex: { value: morphTex }, morphW: { value: shapes }, glbAtlas: { value: coat } });
  material.vertexShader = `uniform sampler2D boneTex;
uniform sampler2D morphTex;
uniform float morphW[${MORPHS}];
attribute vec4 aJoint;
attribute vec4 aWeight;
centroid varying vec2 vGlbUv;
centroid varying vec4 vGlbRect;
centroid varying float vGlbTex;
centroid varying vec3 vWorld;
centroid varying vec3 vNormal;
centroid varying vec3 vColor;
centroid varying vec3 vData;
mat4 bone(float j){
  int y=int(j+.5);
  return mat4(texelFetch(boneTex,ivec2(0,y),0),texelFetch(boneTex,ivec2(1,y),0),
              texelFetch(boneTex,ivec2(2,y),0),texelFetch(boneTex,ivec2(3,y),0));
}
void main(){
  vec3 q=position,n=normal;
  for(int i=0;i<${MORPHS};i++){
    if(morphW[i]<.004)continue;
    int t=(i*${V}+gl_VertexID)*2;
    q+=texelFetch(morphTex,ivec2(t%${WIDE},t/${WIDE}),0).xyz*morphW[i];
    n+=texelFetch(morphTex,ivec2((t+1)%${WIDE},(t+1)/${WIDE}),0).xyz*morphW[i];
  }
  mat4 S=bone(aJoint.x)*aWeight.x+bone(aJoint.y)*aWeight.y+bone(aJoint.z)*aWeight.z+bone(aJoint.w)*aWeight.w;
  vec3 p=(S*vec4(q,1.)).xyz;
  vNormal=normalize(mat3(S)*n);
  vWorld=p;vColor=vec3(1.);vData=vec3(0.,0.,6.);
  vGlbUv=uv;vGlbRect=vec4(0.,0.,1.,1.);vGlbTex=1.;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
  material.side = 2;
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false; mesh.layers.set(3);
  const shadow = contactShadow();
  shadow.frustumCulled = false; shadow.layers.set(3); shadow.matrixAutoUpdate = false;
  scene.add(mesh, shadow);

  // the ball and the biscuit
  function blob(rgb, r, sy = 1) {
    const pos = [], idx = [], seg = 10, rings = 7;
    for (let a = 0; a <= rings; a++) { const v = a / rings * Math.PI - Math.PI / 2; for (let b = 0; b <= seg; b++) { const u = b / seg * Math.PI * 2; pos.push(Math.cos(v) * Math.cos(u) * r, Math.sin(v) * r * sy, Math.cos(v) * Math.sin(u) * r); } }
    for (let a = 0; a < rings; a++) for (let b = 0; b < seg; b++) { const p = a * (seg + 1) + b, q = p + seg + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
    const g = new Geometry();
    g.setAttribute("position", new Attribute(new Float32Array(pos), 3));
    g.setIndex(new Attribute(new Uint16Array(idx), 1));
    const m = makeMaterial();
    m.vertexShader = `centroid varying float vH;\nvoid main(){vH=position.y;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`;
    m.fragmentShader = `uniform vec4 lightCycle;centroid varying float vH;\nvoid main(){gl_FragColor=vec4(vec3(${rgb})*(.85+clamp(vH/${r.toFixed(3)},-1.,1.)*.25)*mix(1.,.4,lightCycle.w),1.);}`;
    m.side = 2;
    const o = new Mesh(g, m);
    o.frustumCulled = false; o.layers.set(3); o.visible = false;
    scene.add(o);
    return o;
  }
  const ball = blob(".85,.16,.05", .042), biscuit = blob(".55,.32,.12", .022, .5);

  // ---------------------------------------------------------------- skeleton
  // A pose is one rotation per joint, the root's position, the height that
  // puts that frame on the ground, and the shape weights.
  const newPose = () => ({ q: new Float32Array(J * 4), root: new Float32Array(4), shapes: new Float32Array(MORPHS) });
  const tracks = read("tracks", Uint8Array), clips = {};
  for (const [name, c] of Object.entries(head.clips)) {
    const at = tracks.byteOffset;
    clips[name] = { duration: c.duration, frames: c.frames,
      rot: new Int16Array(tracks.buffer, at + c.rot, c.frames * J * 4),
      root: new Float32Array(tracks.buffer, at + c.root, c.frames * 4),
      shapes: new Uint8Array(tracks.buffer, at + c.shapes, c.frames * MORPHS) };
  }
  function sample(name, time, loop, out) {
    const c = clips[name], u = loop ? (time / c.duration % 1 + 1) % 1 : clamp(time / c.duration, 0, 1);
    const f = u * (c.frames - 1), a = Math.min(c.frames - 2, f | 0), k = f - a;
    for (let i = 0; i < J * 4; i++) out.q[i] = (c.rot[a * J * 4 + i] * (1 - k) + c.rot[(a + 1) * J * 4 + i] * k) / 32767;
    for (let i = 0; i < 4; i++) out.root[i] = c.root[a * 4 + i] * (1 - k) + c.root[a * 4 + 4 + i] * k;
    for (let i = 0; i < MORPHS; i++) out.shapes[i] = (c.shapes[a * MORPHS + i] * (1 - k) + c.shapes[(a + 1) * MORPHS + i] * k) / 255;
  }
  const target = newPose(), shown = newPose();
  const ibm = read("ibm", Float32Array), armature = Float64Array.from(head.armature);
  const world = Array.from({ length: J }, () => new Float64Array(16));
  const spin = Array.from({ length: J }, () => [0, 0, 0, 1]); // world rotation of each joint
  const L = new Float64Array(16), ROOT = new Float64Array(16), BASE = new Float64Array(16);
  const extra = Array.from({ length: J }, () => [0, 0, 0]); // added on top: pitch (+ nose down), yaw, roll
  const eased = Array.from({ length: J }, () => [0, 0, 0]);
  const qmul = (a, b, o) => {
    const x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2];
    o[0] = x; o[1] = y; o[2] = z; o[3] = w; return o;
  };
  const armSpin = (() => { // the armature node only turns about the upright
    const a = Math.atan2(armature[8], armature[0]) / 2; return [0, Math.sin(a), 0, Math.cos(a)];
  })();
  function compose(o, x, y, z, q, sx, sy, sz) {
    const [a, b, c, w] = q;
    o[0] = (1 - 2 * (b * b + c * c)) * sx; o[1] = 2 * (a * b + c * w) * sx; o[2] = 2 * (a * c - b * w) * sx; o[3] = 0;
    o[4] = 2 * (a * b - c * w) * sy; o[5] = (1 - 2 * (a * a + c * c)) * sy; o[6] = 2 * (b * c + a * w) * sy; o[7] = 0;
    o[8] = 2 * (a * c + b * w) * sz; o[9] = 2 * (b * c - a * w) * sz; o[10] = (1 - 2 * (a * a + b * b)) * sz; o[11] = 0;
    o[12] = x; o[13] = y; o[14] = z; o[15] = 1;
    return o;
  }
  function mul(a, b, o) {
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }
  const lq = [0, 0, 0, 1], tq = [0, 0, 0, 1], aq = [0, 0, 0, 1];
  function skin(pose) {
    for (let j = 0; j < J; j++) {
      const p = parents[j], rest = head.rest[j], above = p < 0 ? armSpin : spin[p];
      const n = Math.hypot(pose.q[j * 4], pose.q[j * 4 + 1], pose.q[j * 4 + 2], pose.q[j * 4 + 3]) || 1;
      for (let c = 0; c < 4; c++) lq[c] = pose.q[j * 4 + c] / n;
      const [rx, ry, rz] = eased[j];
      if (rx || ry || rz) { // turn the joint about the dog's own axes
        const hx = Math.sin(rx / 2), cx = Math.cos(rx / 2), hy = Math.sin(ry / 2), cy = Math.cos(ry / 2), hz = Math.sin(rz / 2), cz = Math.cos(rz / 2);
        qmul([0, hy, 0, cy], qmul([hx, 0, 0, cx], [0, 0, hz, cz], tq), aq);
        tq[0] = -above[0]; tq[1] = -above[1]; tq[2] = -above[2]; tq[3] = above[3];
        qmul(qmul(tq, aq, aq), qmul(above, lq, tq), lq);
      }
      qmul(above, lq, spin[j]);
      const at = j ? rest : pose.root;
      compose(L, at[0], at[1], at[2], lq, rest[7], rest[8], rest[9]);
      mul(p < 0 ? armature : world[p], L, world[j]);
    }
  }
  const worldOf = (j, o) => { const m = world[j]; o[0] = m[12]; o[1] = m[13]; o[2] = m[14]; return o; };

  const d = {
    x: 0, y: 0, z: 0, yaw: 0, ox: 0, oz: 0, loc: { spur: null, s: 2 }, walk: null, ws: 0, speed: 0, v: 0, gait: 0,
    act: "stand", t: 0, dur: 2, goal: null, then: null, clock: 0, wet: 0, fun: 80, greetAt: 8, order: null, look: 0,
    posture: "stand", pt: 0, anim: "idle", at: 0, blinkAt: 2, sleeping: 0, agape: 0, open: 0, tongue: 0, barkAt: 0, pantAt: 0, hop: 0, ball: null, carry: false, biscuit: false, thought: "waking up", headUp: 0, followUntil: 0, repathAt: 0,
    lift: 0, pitch: 0, crowded: false, stepping: 0, side: 1,
  };
  const posOf = loc => nav.point(loc.spur ? nav.spurs[loc.spur].path : nav.main, loc.s);
  { // start a little behind the man
    const w = man.where(), s = w.spur ? nav.main.cum[nav.spurs[w.spur].junction] : w.s;
    d.loc = { spur: null, s: clamp(s - 1.4, 0, nav.main.total) };
    const p = posOf(d.loc); d.x = p[0]; d.z = p[1]; d.y = p[2] ?? groundAt(p[0], p[1]);
  }

  // ---- getting about
  function go(to, speed, then, thought) {
    const pts = nav.route(d.walk ? d.walk.tags[d.walk.i] : d.loc, to);
    // from where he stands, then along the tagged vertices
    const line = [[d.x, d.z], ...pts.map(q => q.p)], tags = [d.loc, ...pts.map(q => ({ spur: q.spur, s: q.s }))];
    const path = makePath(line);
    d.walk = { path, tags, i: 1 }; d.ws = 0; d.ox = d.oz = 0; // the line starts where he is d.speed = speed; d.then = then; d.act = "move"; d.t = 0;
    if (thought) d.thought = thought;
  }
  const distanceTo = loc => { const r = nav.route(d.loc, loc); let n = 0; for (let i = 1; i < r.length; i++) n += Math.hypot(r[i].p[0] - r[i - 1].p[0], r[i].p[1] - r[i - 1].p[1]); return n; };
  function moveStep(dt) {
    const w = d.walk, path = w.path;
    const left = path.total - d.ws;
    const want = d.speed * Math.min(1, Math.max(.3, left / .5));
    d.v += (want - d.v) * (1 - Math.exp(-dt * 5));
    d.ws = Math.min(path.total, d.ws + d.v * dt);
    while (w.i < path.cum.length - 1 && path.cum[w.i] < d.ws) w.i++;
    const i = w.i, a = path.pts[i - 1], b = path.pts[i], k = clamp((d.ws - path.cum[i - 1]) / Math.max(1e-6, path.cum[i] - path.cum[i - 1]), 0, 1);
    const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k;
    // where on the network that is
    const tag = w.tags[i], prev = w.tags[i - 1];
    d.loc = tag.spur === prev.spur ? { spur: tag.spur, s: prev.s + (tag.s - prev.s) * k } : k > .5 ? tag : prev;
    const at = posOf(d.loc), y = at[2] ?? groundAt(x, z);
    if (!d.crowded) { d.ox *= Math.exp(-dt * 2); d.oz *= Math.exp(-dt * 2); } // back to the line once past him
    const nx = x + d.ox, nz = z + d.oz;
    if (Math.hypot(nx - d.x, nz - d.z) > 1e-4) d.yaw += wrap(Math.atan2(nx - d.x, nz - d.z) - d.yaw) * (1 - Math.exp(-dt * 9));
    d.x = nx; d.z = nz; d.y += (y - d.y) * (1 - Math.exp(-dt * 16));
    if (d.ws >= path.total - .01) { d.walk = null; d.v = 0; const then = d.then; d.then = null; d.act = "stand"; d.t = 0; d.dur = 1; if (then) then(); }
  }
  function set(act, dur, thought) { d.act = act; d.t = 0; d.dur = dur; d.walk = null; d.v = 0; if (thought) d.thought = thought; }
  function face(x, z, dt, k = 5) { d.yaw += wrap(Math.atan2(x - d.x, z - d.z) - d.yaw) * (1 - Math.exp(-dt * k)); }

  // a spot on the network a little short of the man, so they never overlap
  function beside(gap = .55) {
    const w = man.where();
    if (w.spur) return { spur: w.spur, s: Math.max(0, w.s - gap) };
    const s = d.loc.spur ? nav.main.cum[nav.spurs[d.loc.spur].junction] : d.loc.s;
    return { spur: null, s: clamp(w.s + (s < w.s ? -gap : gap), 0, nav.main.total) };
  }
  const nearMan = () => Math.hypot(man.state.x - d.x, man.state.z - d.z);
  function comeToMan(speed, then, thought) { go(beside(), speed, then, thought); }

  // ---- making way: the man does not look out for him, so he looks out for the man
  const REST = ["sit", "lie", "sleep", "paw", "scratch", "sniff", "drink"];
  // how far a spot is from his body, taken as a line from tail to nose
  function clearOf(px, pz) {
    const fx = Math.sin(d.yaw), fz = Math.cos(d.yaw), k = clamp((px - d.x) * fx + (pz - d.z) * fz, -.2, .18);
    return Math.hypot(px - d.x - fx * k, pz - d.z - fz * k);
  }
  function giveWay(dt) {
    const m = man.state;
    d.crowded = false; d.stepping = 0;
    if (man.away() || m.y === null || Math.abs(m.y - d.y) > .6) return;
    const walking = m.v > .08, fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), need = walking ? .4 : .27;
    let near = 1e9; // where he is, and where he is about to be
    for (const k of walking ? [0, .3, .6, .9, 1.2] : [0]) near = Math.min(near, clearOf(m.x + fx * k, m.z + fz * k));
    if (near >= need) return;
    d.crowded = true;
    if (REST.includes(d.act)) set("stand", 2.5, "making way");
    if (d.posture !== "stand") return; // up first
    // aside, to whichever side he is on already; failing that, on ahead of the man
    const dx = d.x - m.x, dz = d.z - m.z, l = Math.hypot(dx, dz) || 1, lat = dx * fz - dz * fx;
    if (Math.abs(lat) > .08) d.side = Math.sign(lat);
    const ways = walking ? [[fz * d.side, -fx * d.side], [-fz * d.side, fx * d.side], [fx, fz]] : [[dx / l, dz / l], [dz / l, -dx / l], [-dz / l, dx / l]];
    const step = Math.min(need - near + .02, 1.4 * dt), base = posOf(d.loc), here = d.y + d.lift;
    const level = (x, z) => { const h = footing(x, z, d.y); return h === undefined || h !== null && Math.abs(h - here) < .08; };
    for (const [ux, uz] of ways) {
      const nx = d.x + ux * step, nz = d.z + uz * step;
      // not far off the path, and never off an edge
      if (Math.hypot(nx - base[0], nz - base[1]) > .6 || !level(nx + ux * .12, nz + uz * .12)) continue;
      d.ox += nx - d.x; d.oz += nz - d.z; d.x = nx; d.z = nz; d.stepping = step / dt;
      if (d.act !== "move") {
        const ahead = walking ? .8 : 0;
        d.yaw += wrap(Math.atan2(ux + fx * ahead, uz + fz * ahead) - d.yaw) * (1 - Math.exp(-dt * 6));
      }
      return;
    }
    // no room beside him (the bridge, a jetty): trot on ahead along the path
    if (walking && d.act !== "move" && !d.order) {
      const w = man.where(), path = w.spur ? nav.spurs[w.spur].path : nav.main;
      const on = [1.4, -1.4].map(k => ({ spur: w.spur, s: clamp(w.s + k, 0, path.total) }))
        .map(loc => ({ loc, p: posOf(loc) })).sort((a, b) => (b.p[0] - a.p[0]) * fx + (b.p[1] - a.p[1]) * fz)[0];
      go(on.loc, 1.4, null, "making way");
    }
  }

  // ---- what he does by himself
  const PLACES = ["flowers1", "flowers2", "sweep", "feed", "fishing", "net", "pavilion", "bell", "door"].filter(id => nav.spurs[id]);
  const wet = () => { const e = env(); return e.rain > .08 || e.snow > .001; };
  const SHELTER = { spur: null, s: nav.main.cum[23] };
  function decide() {
    const e = env(), night = e.night > .5, away = man.away(), busyMan = man.busy();
    if (wet()) {
      if (distanceTo(SHELTER) > .4) return go(SHELTER, 1.5, () => set("lie", 6, "waiting out the weather"), "running for cover");
      return set("lie", 6, "waiting out the weather");
    }
    if (night && Math.random() < .75) {
      const bed = man.asleep() && nav.spurs.door ? nav.end("door") : null;
      if (bed && distanceTo(bed) > .5) return go(bed, .6, () => set("sleep", rnd(40, 90), "asleep by the door"), "heading to bed");
      if (!bed && !away && nearMan() > 1.3) return comeToMan(.6, () => set("sleep", rnd(25, 60), "dozing beside him"), "looking for him");
      return set("sleep", rnd(30, 70), "asleep");
    }
    const r = Math.random();
    if (!away && busyMan && nearMan() > 1.1 && r < .55) return comeToMan(1, () => set(Math.random() < .5 ? "sit" : "lie", rnd(10, 25), "keeping him company"), "going to see what he is doing");
    if (!away && busyMan && nearMan() <= 1.1 && r < .55) return set(Math.random() < .5 ? "sit" : "lie", rnd(8, 18), "keeping him company");
    if (r < .2 && !away && nearMan() > 1) return comeToMan(1.1, () => set("stand", rnd(2, 4), "happy to be with him"), "trotting after him");
    if (r < .45) {
      const id = Math.random() < .65 && PLACES.length ? PLACES[Math.random() * PLACES.length | 0] : null;
      const to = id ? nav.end(id) : { spur: null, s: rnd(0, nav.main.total) };
      return go(to, rnd(.55, 1.25), () => {
        if (id === "feed" || id === "fishing") set("drink", rnd(3, 5), "having a drink");
        else set("sniff", rnd(2, 5), "sniffing about");
      }, "exploring");
    }
    if (r < .55) return set("sniff", rnd(2.5, 5), "following a smell");
    const fly = fliers().find(p => Math.hypot(p[0] - d.x, p[2] - d.z) < 1.3 && p[1] - d.y < 1);
    if (r < .63 && fly) { d.fly = fly; return set("chase", rnd(3, 6), "chasing a butterfly"); }
    const bird = birds().find(p => Math.hypot(p[0] - d.x, p[2] - d.z) < 7);
    if (r < .7 && bird) { d.fly = bird; return set("bark", 2.4, "barking at a bird"); }
    if (r < .75) return set("spin", 2.6, "chasing his tail");
    if (r < .81) return set("scratch", rnd(2, 3.5), "scratching an itch");
    if (r < .85) return set("yawn", 2.2, "yawning");
    if (r < .9 && e.night < .2 && e.winter < .5) return set("lie", rnd(12, 30), "napping in the sun");
    return set("sit", rnd(4, 12), "watching the garden");
  }

  // ---- what he is asked to do ("pet", "treat" and "fetch" are run with the man)
  function command(id) {
    d.order = id; d.ball = null; d.carry = false;
    const done = () => { d.order = null; };
    const trick = (act, dur, thought) => () => set(act, dur, thought);
    if (id === "call") return comeToMan(1.7, () => { d.followUntil = d.clock + 45; set("wag", 2.5, "here he is"); done(); }, "coming");
    if (id === "sit") return trick("sit", 9, "sitting nicely")();
    if (id === "lie") return trick("lie", 10, "lying down")();
    if (id === "paw") return trick("paw", 4.5, "giving his paw")();
    if (id === "spin") return trick("spin", 3, "spinning")();
    if (id === "speak") return trick("bark", 2.4, "woof!")();
  }

  function update(dt) {
    d.clock += dt; d.t += dt;
    const e = env();
    if (wet()) d.wet = Math.min(1, d.wet + dt * .2);
    else if (d.wet > .45 && d.act !== "move" && d.act !== "shake") { set("shake", 2, "shaking himself dry"); d.wet = 0; }
    d.fun = Math.max(0, d.fun - dt * .12);

    // greet the man when they meet again
    if (nearMan() > 3) d.parted = true;
    if (d.parted && nearMan() < 1 && d.clock > d.greetAt && !d.order && !man.away() && d.act !== "sleep") {
      d.parted = false; d.greetAt = d.clock + 40; set("greet", 2.6, "saying hello"); d.walk = null;
    }
    // after being called he tags along
    if (d.clock < d.followUntil && !d.order && d.act !== "move" && d.clock > d.repathAt && nearMan() > 1.2 && !man.away()) {
      d.repathAt = d.clock + 1; comeToMan(1.3, null, "following him");
    }

    if (d.act === "move") { if (d.posture === "stand") moveStep(dt); else d.t = 0; }
    else {
      if (d.act === "chase" && d.fly) {
        const dx = d.fly[0] - d.x, dz = d.fly[2] - d.z, l = Math.hypot(dx, dz) || 1;
        face(d.fly[0], d.fly[2], dt);
        const base = posOf(d.loc), nx = d.x + dx / l * Math.min(l, .45 * dt), nz = d.z + dz / l * Math.min(l, .45 * dt);
        // only a step or two off the path, and never over an edge
        if (Math.hypot(nx - base[0], nz - base[1]) < .4 && Math.abs(groundAt(nx, nz) - groundAt(d.x, d.z)) < .05) {
          d.ox += nx - d.x; d.oz += nz - d.z; d.x = nx; d.z = nz;
        }
        d.hop = Math.max(0, Math.sin(d.t * 5.5)) * (l < .5 ? .09 : 0);
      } else d.hop = 0;
      if (d.act === "bark" && d.fly) face(d.fly[0], d.fly[2], dt);
      else if (d.act === "bark" || d.act === "paw" || d.act === "greet" || d.act === "wag") face(man.state.x, man.state.z, dt);
      if (d.act === "spin") d.yaw += dt * 6.5;
      if (d.t >= d.dur) { d.fly = null; if (d.order) d.order = null; if (!d.hold) decide(); else set("sit", 2); }
    }
    giveWay(dt);
    // woof
    if (d.act === "bark" && d.clock > d.barkAt && d.t < d.dur - .3) { d.barkAt = d.clock + .7; sound("bark", d.x); }
    if (d.act === "greet" && d.clock > d.barkAt) { d.barkAt = d.clock + 5; sound("bark", d.x); }
    animate(dt);
  }

  // ---------------------------------------------------------------- animation
  // getting down and up takes real time, so the posture is its own little machine
  const CHANGE = { // posture -> [clip, speed, posture it ends in]
    sittingDown: ["sitDown", 1.6, "sit"], standingUp: ["standUp", 1.8, "stand"],
    lyingDown: ["lieDown", 1.6, "lie"], gettingUp: ["getUp", 1.8, "stand"],
  };
  const NECK = ["Head_0", "Head_1", "Head_2"].map(joint), SPINE = ["Spine_1", "Spine_3"].map(joint);
  const EARS = ["Ear_Left", "Ear_Right"].map(joint), TAIL = [0, 1, 2, 3, 4].map(i => joint("Tail_" + i));
  const FRONT = ["0_Left_Limb_0", "0_Right_Limb_0"].map(joint);
  const HIND = ["1_Right_Limb_0", "1_Right_Limb_1", "1_Right_Limb_2"].map(joint), HEAD = joint("Head_2");
  const [OPEN, SHUT, EYES, TONGUE, BREATH] = [0, 1, 2, 3, 4];

  function animate(dt) {
    const t = d.clock, a = d.act;
    // ---- which posture, and which clip
    const want = a === "sit" || a === "paw" || a === "scratch" ? "sit" : a === "lie" || a === "sleep" ? "lie" : "stand";
    d.pt += dt;
    const change = CHANGE[d.posture];
    if (change) {
      if (d.pt * change[1] >= clips[change[0]].duration) { d.posture = change[2]; d.pt = 0; }
    } else if (d.posture !== want) {
      d.posture = d.posture === "sit" ? "standingUp" : d.posture === "lie" ? "gettingUp" : want === "sit" ? "sittingDown" : "lyingDown";
      d.pt = 0;
    }
    let clip = "idle", rate = 1, loop = true, time = null;
    const now = CHANGE[d.posture];
    if (now) { clip = now[0]; time = d.pt * now[1]; loop = false; }
    else if (d.posture === "sit") {
      clip = "sit";
      const held = Math.min(d.pt, d.t) - .2; // he may have been sitting already
      if (a === "paw" && held > 0 && held < clips.paw.duration) { clip = "paw"; time = held; loop = false; }
    } else if (d.posture === "lie") clip = "sleep";
    else if (d.stepping > .2 || a === "move" && d.v > .03 || a === "chase" || a === "spin") {
      const v = Math.max(d.stepping, a === "move" ? d.v : a === "spin" ? .5 : a === "chase" ? .4 : 0);
      clip = v > .66 ? "trot" : "walk";
      rate = clamp(v / (head.speed[clip] * SCALE), .5, clip === "walk" ? 2 : 2.2);
    } else if (a === "wag" || a === "greet") clip = "wag";
    else if (a === "stand" && d.dur > 2.5) clip = "look";
    d.at = d.anim === clip ? d.at + dt * rate : 0;
    d.anim = clip;
    sample(clip, time ?? d.at, loop, target);

    // ---- additions on top of the clip
    for (const e of extra) e[0] = e[1] = e[2] = 0;
    const neck = (pitch, yaw = 0, roll = 0) => NECK.forEach((j, i) => { const w = [.42, .33, .25][i]; extra[j][0] += pitch * w; extra[j][1] += yaw * w; extra[j][2] += roll * w; });
    // mouth: relaxed unless he is warm from running, excited, or now and then
    let open = 0, tongue = 0, agape = 0, pant = d.v > .7 || a === "greet" || a === "wag" || a === "chase" || (a === "sit" || a === "stand") && Math.sin(t * .21) > .8 ? 1 : 0;
    const settled = d.posture === want;
    // where his head is turned: the man, or whatever caught his nose
    let ly = 0, lp = 0;
    if (nearMan() < 2.5 && a !== "sleep" && a !== "sniff" && a !== "drink" && a !== "lie") {
      ly = clamp(wrap(Math.atan2(man.state.x - d.x, man.state.z - d.z) - d.yaw), -1, 1);
      lp = -.22;
    } else if (a !== "sleep") ly = .3 * Math.sin(t * .43) * Math.sin(t * .17);
    if (!settled) ly = lp = 0;
    else if (a === "sniff" || a === "drink") {
      neck(1.75 + (a === "sniff" ? .05 * Math.sin(t * 13) : 0), a === "sniff" ? .5 * Math.sin(t * 2.2) : 0);
      extra[SPINE[1]][0] += .12; ly = lp = 0;
      if (a === "drink") { tongue = .5 + .5 * Math.sin(t * 14); agape = 1; if (ripple && Math.random() < dt * 2) ripple(d.x + Math.sin(d.yaw) * .4, d.z + Math.cos(d.yaw) * .4, .05); }
    } else if (a === "bark") {
      const b = Math.max(0, Math.sin(d.t / .7 * Math.PI * 2 + 1.2)) ** 3;
      neck(-.18 - .25 * b); agape = b; open = .5 * b; lp = 0;
    } else if (a === "yawn") {
      const y = Math.sin(Math.min(1, d.t / d.dur) * Math.PI);
      neck(-.45 * y); agape = y; open = y; tongue = .7 * y; pant = 0;
    } else if (a === "scratch") {
      const kick = Math.sin(t * 27);
      extra[HIND[0]][0] += -.45 + .1 * kick; extra[HIND[1]][0] += .2 * kick; extra[HIND[2]][0] += .35 * kick;
      neck(.3, -.5, -.4); ly = lp = 0;
    } else if (a === "shake") {
      const s = Math.sin(t * 34) * Math.min(1, (d.dur - d.t) * 1.5);
      SPINE.forEach((j, i) => { extra[j][2] += (i ? -.2 : .2) * s; }); neck(.15, 0, .55 * s);
      EARS.forEach(j => { extra[j][2] += .4 * s; });
    } else if (a === "stand") neck(0, 0, .25 * Math.sin(t * .8) ** 6);
    if (a === "greet" || a === "wag") TAIL.forEach(j => { extra[j][2] += .12 * Math.sin(t * 15); });
    else if (a === "move" || a === "sit" || a === "paw") TAIL.forEach(j => { extra[j][2] += .04 * Math.sin(t * (a === "move" ? 7 : 5)); });
    EARS.forEach((j, i) => { extra[j][2] += (i ? 1 : -1) * .1 * Math.sin(t * (.7 + i * .23) + i * 2) ** 8; });
    if (d.petted > 0) {
      d.petted -= dt; pant = 1; EARS.forEach(j => { extra[j][0] -= .35; }); neck(.15);
      TAIL.forEach(j => { extra[j][2] += .16 * Math.sin(t * 16); });
    }
    neck(lp, ly);
    if (d.posture === "lie") FRONT.forEach(j => { extra[j][0] += .3; }); // forepaws down on the ground
    if (pant > 0 && a !== "drink" && a !== "bark" && a !== "yawn" && a !== "sleep") {
      agape = 1; open = .1 * (1 + Math.sin(t * 14)); tongue = .15 * (1 + Math.sin(t * 14 + .6));
      if (d.clock > d.pantAt && nearMan() < 3) { d.pantAt = d.clock + .42; sound("pant", d.x); }
    }

    // ---- ease toward it: quickly in pose, a touch slower between clips
    const k = 1 - Math.exp(-dt * (now || clip === "walk" || clip === "trot" ? 16 : 9)), ke = 1 - Math.exp(-dt * (a === "shake" || a === "scratch" ? 40 : 7));
    for (let j = 0; j < J; j++) {
      const i = j * 4;
      const dot = shown.q[i] * target.q[i] + shown.q[i + 1] * target.q[i + 1] + shown.q[i + 2] * target.q[i + 2] + shown.q[i + 3] * target.q[i + 3];
      for (let c = 0; c < 4; c++) shown.q[i + c] += (target.q[i + c] * (dot < 0 ? -1 : 1) - shown.q[i + c]) * k;
      for (let c = 0; c < 3; c++) eased[j][c] += (extra[j][c] - eased[j][c]) * ke;
    }
    for (let c = 0; c < 4; c++) shown.root[c] += (target.root[c] - shown.root[c]) * k;

    // ---- face: the clip's own eyes and breath, our mouth and tongue
    d.open += (open - d.open) * (1 - Math.exp(-dt * 20)); d.agape += (agape - d.agape) * (1 - Math.exp(-dt * 14)); d.tongue += (tongue - d.tongue) * (1 - Math.exp(-dt * 12));
    if (d.clock > d.blinkAt + .16) d.blinkAt = d.clock + rnd(2, 6);
    const asleep = a === "sleep" && d.posture === "lie";
    d.sleeping += ((asleep ? 1 : 0) - d.sleeping) * (1 - Math.exp(-dt * 2));
    const blink = d.clock > d.blinkAt ? Math.sin((d.clock - d.blinkAt) / .16 * Math.PI) : 0;
    shapes[OPEN] = d.open; shapes[SHUT] = .34 * (1 - d.agape) + .5 * d.sleeping; // a Spitz smile; nearly closed asleep shapes[TONGUE] = d.tongue;
    // lying awake is the sleep clip with the eyes open and the head raised
    shapes[EYES] = d.posture === "lie" ? Math.max(d.sleeping, blink) : Math.max(blink, target.shapes[EYES]);
    shapes[BREATH] = d.posture === "lie" || d.posture === "sit" ? target.shapes[BREATH] : .5 + .5 * Math.sin(t * 2.4);
    if (d.posture === "lie") { const up = -.45 + .76 * d.sleeping; for (const [i, j] of NECK.entries()) eased[j][0] += up * [.42, .33, .25][i]; }
    skin(shown);
    if (d.posture === "lie") { const up = -.45 + .76 * d.sleeping; for (const [i, j] of NECK.entries()) eased[j][0] -= up * [.42, .33, .25][i]; }

    // ---- into the garden
    // stand on what is under his forepaws and hind paws, and lean with it
    const hx = Math.sin(d.yaw), hz = Math.cos(d.yaw);
    const fore = footing(d.x + hx * .14, d.z + hz * .14, d.y) ?? d.y, hind = footing(d.x - hx * .16, d.z - hz * .16, d.y) ?? d.y;
    const ease = 1 - Math.exp(-dt * 14);
    d.lift += ((fore + hind) / 2 - d.y - d.lift) * ease;
    d.pitch += (clamp(Math.atan2(fore - hind, .3), -.35, .35) - d.pitch) * ease;
    const c = hz * SCALE, s = hx * SCALE, cp = Math.cos(d.pitch), sp = Math.sin(d.pitch);
    compose(ROOT, d.x, d.y + d.lift + (shown.root[3] + d.hop) * SCALE, d.z, [0, 0, 0, 1], 1, 1, 1);
    ROOT[0] = c; ROOT[2] = -s;
    ROOT[4] = -s * sp; ROOT[5] = SCALE * cp; ROOT[6] = -c * sp;
    ROOT[8] = s * cp; ROOT[9] = SCALE * sp; ROOT[10] = c * cp;
    for (let j = 0; j < J; j++) {
      mul(ROOT, world[j], BASE);
      for (let i = 0; i < 16; i++) L[i] = ibm[j * 16 + i];
      mul(BASE, L, data.subarray(j * 16, j * 16 + 16));
    }
    tex.needsUpdate = true;
    shadow.position.set(d.x, d.y + d.lift + .014, d.z);
    shadow.scale.set(.2, 1, .2);
    shadow.updateMatrix(); shadow.matrixWorldNeedsUpdate = true;
  }
  sample("idle", 0, true, shown);

  // world position of the mouth, for carrying the ball
  const at = [0, 0, 0];
  function mouth() {
    // the muzzle sits forward of and below the last head joint
    worldOf(HEAD, at);
    const x = at[0], y = at[1] - .025, z = at[2] + .1;
    return [d.x + (x * Math.cos(d.yaw) + z * Math.sin(d.yaw)) * SCALE, d.y + d.lift + (y + shown.root[3]) * SCALE, d.z + (z * Math.cos(d.yaw) - x * Math.sin(d.yaw)) * SCALE];
  }

  return { mesh, state: d, update, command, go, set, face, comeToMan, beside, nearMan, distanceTo, mouth, ball, biscuit, posOf,
    head: () => [d.x, d.y + .55 * SCALE, d.z], triangles: head.triangles };
}
