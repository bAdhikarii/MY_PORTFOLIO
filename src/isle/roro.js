// Roro, a white Japanese Spitz. One skinned mesh (one draw call) shaded by the
// same garden fragment shader as the visitor, so sun, night lamps, weather and
// lake mist fall on him like on everything else. He walks only the garden's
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

function createRoro({ scene, makeMaterial, Mesh, Geometry, Attribute, DataTexture, vertexShader, makePath, contactShadow, groundAt, nav, man, env, sound, ripple, fliers, birds }) {
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const SCALE = 1.15;

  // ---------------------------------------------------------------- anatomy
  // joints: [parent, x, y, z] in model space, standing, facing +z, paws at y 0
  const JOINTS = [
    [-1, 0, .215, 0], // 0 hips-to-chest body
    [0, 0, .235, .09], // 1 chest
    [1, 0, .285, .15], // 2 neck
    [2, 0, .35, .185], // 3 head
    [3, 0, .325, .215], // 4 jaw
    [3, .045, .395, .175], [3, -.045, .395, .175], // 5 6 ears
    [0, 0, .255, -.15], [7, 0, .33, -.175], [8, 0, .375, -.125], // 7 8 9 tail, curling forward over the back
    [1, .062, .19, .105], [10, .062, .098, .11], // 10 11 front left
    [1, -.062, .19, .105], [12, -.062, .098, .11], // 12 13 front right
    [0, .065, .19, -.105], [14, .065, .1, -.12], // 14 15 hind left
    [0, -.065, .19, -.105], [16, -.065, .1, -.12], // 16 17 hind right
    [4, 0, .318, .255], // 18 tongue
  ];
  const J = JOINTS.length;
  const COAT = [.86, .85, .82], SHADE = [.74, .73, .71], BLACK = [.012, .011, .012], PINK = [.62, .16, .19], RED = [.42, .025, .02], GOLD = [.75, .48, .06];
  const P = [], N = [], C = [], BJ = [], I = [];
  let seed = 9173;
  const sr = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  function vert(j, p, n, c) {
    P.push(p[0], p[1], p[2]); const l = Math.hypot(n[0], n[1], n[2]) || 1; N.push(n[0] / l, n[1] / l, n[2] / l);
    C.push(c[0], c[1], c[2]); BJ.push(j, 0, 0, 0); return P.length / 3 - 1;
  }
  function oval(j, c, r, col, seg = 14, rings = 9) {
    const base = P.length / 3;
    for (let a = 0; a <= rings; a++) {
      const v = a / rings * Math.PI - Math.PI / 2;
      for (let b = 0; b <= seg; b++) {
        const u = b / seg * Math.PI * 2, d = [Math.cos(v) * Math.cos(u), Math.sin(v), Math.cos(v) * Math.sin(u)];
        vert(j, [c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]], [d[0] / r[0], d[1] / r[1], d[2] / r[2]], col);
      }
    }
    for (let a = 0; a < rings; a++) for (let b = 0; b < seg; b++) {
      const p = base + a * (seg + 1) + b, q = p + seg + 1;
      I.push(p, q, p + 1, p + 1, q, q + 1);
    }
  }
  // locks of fur: slim blades lifting off an oval, swept toward `sweep`
  function fur(j, c, r, count, len, sweep, col = COAT, keep = null) {
    for (let k = 0; k < count; k++) {
      const y = 1 - 2 * (k + .5) / count, h = Math.sqrt(1 - y * y), u = k * 2.39996 + sr() * .5;
      const d = [h * Math.cos(u), y, h * Math.sin(u)];
      if (keep && !keep(d)) continue;
      const root = [c[0] + d[0] * r[0] * .94, c[1] + d[1] * r[1] * .94, c[2] + d[2] * r[2] * .94];
      const out = [d[0] * .55 + sweep[0] + (sr() - .5) * .35, d[1] * .55 + sweep[1] + (sr() - .5) * .35, d[2] * .55 + sweep[2] + (sr() - .5) * .35];
      const ol = Math.hypot(...out) || 1, L = len * (.7 + sr() * .7);
      let sx = out[1] * d[2] - out[2] * d[1], sy = out[2] * d[0] - out[0] * d[2], sz = out[0] * d[1] - out[1] * d[0];
      const sl = Math.hypot(sx, sy, sz) || 1, w = L * .26;
      sx *= w / sl; sy *= w / sl; sz *= w / sl;
      const tint = .93 + sr() * .1, c2 = [col[0] * tint, col[1] * tint, col[2] * tint];
      const n = [d[0] / r[0], d[1] / r[1], d[2] / r[2]];
      const a = vert(j, [root[0] + sx, root[1] + sy, root[2] + sz], n, c2), b = vert(j, [root[0] - sx, root[1] - sy, root[2] - sz], n, c2);
      const tip = vert(j, [root[0] + out[0] / ol * L, root[1] + out[1] / ol * L, root[2] + out[2] / ol * L], n, c2);
      I.push(a, b, tip);
    }
  }
  function cone(j, base, tip, r, col, seg = 7) {
    const axis = [tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]];
    const al = Math.hypot(...axis) || 1, a = axis.map(v => v / al);
    let u = Math.abs(a[1]) > .9 ? [1, 0, 0] : [a[2], 0, -a[0]]; const ul = Math.hypot(...u) || 1; u = u.map(v => v / ul);
    const v = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
    const start = P.length / 3;
    for (let i = 0; i < seg; i++) {
      const t = i / seg * Math.PI * 2, d = [0, 1, 2].map(k => u[k] * Math.cos(t) + v[k] * Math.sin(t));
      vert(j, [base[0] + d[0] * r, base[1] + d[1] * r, base[2] + d[2] * r], d, col);
    }
    const top = vert(j, tip, a, col);
    for (let i = 0; i < seg; i++) I.push(start + i, start + (i + 1) % seg, top);
  }
  // body, deep chest and the Spitz's thick neck ruff
  oval(0, [0, .222, -.045], [.098, .095, .14], COAT);
  fur(0, [0, .222, -.045], [.098, .095, .14], 340, .045, [0, -.15, -.8]);
  oval(1, [0, .232, .07], [.11, .11, .105], COAT);
  fur(1, [0, .232, .07], [.11, .11, .105], 300, .058, [0, -.45, -.45]);
  oval(2, [0, .29, .14], [.082, .085, .072], COAT);
  fur(2, [0, .28, .135], [.092, .095, .08], 260, .068, [0, -.55, -.3]);
  // head, cheeks, the short fox muzzle
  oval(3, [0, .358, .195], [.066, .062, .062], COAT);
  fur(3, [0, .355, .188], [.064, .06, .056], 170, .028, [0, -.2, -.7], COAT, d => d[2] < .55);
  for (const s of [-1, 1]) fur(3, [s * .038, .335, .2], [.032, .03, .032], 36, .036, [s * .7, -.25, -.45]);
  oval(3, [0, .343, .258], [.031, .027, .042], COAT, 10, 7);
  oval(4, [0, .318, .246], [.025, .012, .036], SHADE, 8, 5);
  oval(3, [0, .353, .301], [.014, .012, .011], BLACK, 8, 6); // nose
  for (const s of [-1, 1]) {
    oval(3, [s * .028, .374, .247], [.0105, .0095, .008], BLACK, 8, 6); // eyes
    oval(3, [s * .0255, .377, .2545], [.0028, .0028, .002], [1, 1, 1], 5, 3); // glint
  }
  oval(3, [0, .333, .288], [.017, .0026, .006], BLACK, 6, 3); // lips
  // pointed, upright ears
  for (const [j, s] of [[5, 1], [6, -1]]) {
    cone(j, [s * .044, .392, .178], [s * .066, .472, .166], .028, COAT);
    cone(j, [s * .044, .398, .192], [s * .062, .452, .179], .014, PINK, 5);
    fur(j, [s * .046, .398, .174], [.026, .018, .02], 18, .022, [s * .4, .6, -.3]);
  }
  // collar and tag
  for (let k = 0; k < 22; k++) {
    const t = k / 22 * Math.PI * 2;
    oval(2, [Math.cos(t) * .086, .272 - .022 * Math.sin(t), .148 + Math.sin(t) * .074], [.015, .0085, .015], RED, 6, 4);
  }
  oval(2, [0, .236, .228], [.013, .015, .006], GOLD, 7, 5);
  // the plume tail, curled over the back
  for (const [j, c, r, n, sweep] of [[7, [0, .288, -.176], [.04, .05, .04], 110, [0, .55, -.6]],
    [8, [0, .362, -.158], [.044, .044, .048], 130, [0, .7, -.1]], [9, [0, .372, -.092], [.042, .036, .052], 120, [0, .3, .6]]]) {
    oval(j, c, r, COAT, 10, 7); fur(j, c, r, n, .068, sweep);
  }
  // legs: feathered above, neat below, round paws
  for (const [up, low, x, z, hind] of [[10, 11, .062, .108, 0], [12, 13, -.062, .108, 0], [14, 15, .065, -.108, 1], [16, 17, -.065, -.108, 1]]) {
    oval(up, [x, .158, z - (hind ? .004 : 0)], [hind ? .038 : .029, .062, hind ? .05 : .034], COAT, 9, 6);
    fur(up, [x, .158, z - .008], [hind ? .04 : .029, .058, hind ? .048 : .032], hind ? 80 : 44, .033, [0, -.45, -.65]);
    oval(low, [x, .072, z - (hind ? .01 : 0)], [.019, .052, .021], COAT, 8, 5);
    oval(low, [x, .018, z + (hind ? .004 : .014)], [.025, .018, .033], COAT, 8, 5);
    for (const t of [-.012, 0, .012]) oval(low, [x + t, .014, z + (hind ? .034 : .044)], [.0055, .006, .006], SHADE, 5, 3);
  }
  oval(18, [0, .312, .278], [.0105, .004, .024], PINK, 7, 4);

  const geometry = new Geometry();
  const weights = new Float32Array(P.length / 3 * 4);
  for (let i = 0; i < weights.length; i += 4) weights[i] = 1;
  geometry.setAttribute("position", new Attribute(new Float32Array(P), 3));
  geometry.setAttribute("normal", new Attribute(new Float32Array(N), 3));
  geometry.setAttribute("pigment", new Attribute(new Float32Array(C), 3));
  geometry.setAttribute("aJoint", new Attribute(new Float32Array(BJ), 4));
  geometry.setAttribute("aWeight", new Attribute(weights, 4));
  geometry.setIndex(new Attribute(new Uint16Array(I), 1));
  const data = new Float32Array(J * 16);
  const tex = new DataTexture(data, 4, J, 1023, 1015);
  const material = makeMaterial({ boneTex: { value: tex } });
  material.vertexShader = vertexShader;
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

  // ---------------------------------------------------------------- pose
  const rot = Array.from({ length: J }, () => [0, 0, 0]); // pitch (x, + noses down), yaw, roll
  const cur = Array.from({ length: J }, () => [0, 0, 0]);
  const W = Array.from({ length: J }, () => new Float64Array(16));
  const L = new Float64Array(16), ROOT = new Float64Array(16);
  function local(o, x, y, z, rx, ry, rz) { // T * Ry * Rx * Rz
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), syy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
    o[0] = cy * cz + syy * sx * sz; o[1] = cx * sz; o[2] = -syy * cz + cy * sx * sz; o[3] = 0;
    o[4] = -cy * sz + syy * sx * cz; o[5] = cx * cz; o[6] = syy * sz + cy * sx * cz; o[7] = 0;
    o[8] = syy * cx; o[9] = -sx; o[10] = cy * cx; o[11] = 0;
    o[12] = x; o[13] = y; o[14] = z; o[15] = 1;
    return o;
  }
  function mul(a, b, o) {
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }
  // points that may touch the ground: paws, rump, breast, chin
  const CONTACT = [[11, 0, -.098, .004], [13, 0, -.098, .004], [15, 0, -.1, .012], [17, 0, -.1, .012], [0, 0, -.085, -.125], [1, 0, -.108, .01]];
  function height(j, x, y, z) { const m = W[j]; return m[1] * x + m[5] * y + m[9] * z + m[13]; }

  const d = {
    x: 0, y: 0, z: 0, yaw: 0, ox: 0, oz: 0, loc: { spur: null, s: 2 }, walk: null, ws: 0, speed: 0, v: 0, gait: 0,
    act: "stand", t: 0, dur: 2, goal: null, then: null, clock: 0, wet: 0, fun: 80, greetAt: 8, order: null, look: 0,
    barkAt: 0, pantAt: 0, hop: 0, ball: null, carry: false, biscuit: false, thought: "waking up", headUp: 0, followUntil: 0, repathAt: 0,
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
    d.walk = { path, tags, i: 1 }; d.ws = 0; d.speed = speed; d.then = then; d.act = "move"; d.t = 0;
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
    d.ox *= Math.exp(-dt * 3); d.oz *= Math.exp(-dt * 3);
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

    if (d.act === "move") moveStep(dt);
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
    // woof
    if (d.act === "bark" && d.clock > d.barkAt && d.t < d.dur - .3) { d.barkAt = d.clock + .7; sound("bark", d.x); }
    if (d.act === "greet" && d.clock > d.barkAt) { d.barkAt = d.clock + 5; sound("bark", d.x); }
    animate(dt);
  }

  // ---------------------------------------------------------------- animation
  function animate(dt) {
    for (const r of rot) r[0] = r[1] = r[2] = 0;
    const t = d.clock, a = d.act, pace = Math.min(1, d.v / .35);
    d.gait += dt * (3 + d.v * 9) * (d.v > .03 ? 1 : 0);
    let sink = 0, roll = 0;
    const legs = (i, up, low) => { rot[i][0] += up; rot[i + 1][0] += low; };
    // breathing, ears, a wagging plume
    rot[1][0] += .015 * Math.sin(t * 2.4);
    let wag = .22 * Math.sin(t * 3.1), wagUp = 0;
    rot[5][2] += -.06 * Math.sin(t * .7) ** 8; rot[6][2] += .06 * Math.sin(t * .93 + 2) ** 8;
    let pant = e1() > .5 ? 1 : 0;
    function e1() { return d.v > .7 || a === "greet" || a === "wag" ? 1 : 0; }
    // where his head is turned: the man, or whatever caught his nose
    let ly = 0, lp = 0;
    if (nearMan() < 2.5 && a !== "sleep" && a !== "sniff" && a !== "drink") {
      ly = clamp(wrap(Math.atan2(man.state.x - d.x, man.state.z - d.z) - d.yaw), -.9, .9);
      lp = -.35;
    } else ly = .35 * Math.sin(t * .43) * Math.sin(t * .17);
    if (a === "move" || d.v > .05) {
      const g = d.gait, s = Math.sin(g), c = Math.cos(g), amp = .5 * pace;
      legs(10, s * amp, Math.max(0, c) * .7 * pace); legs(16, s * amp, -Math.max(0, c) * .5 * pace);
      legs(12, -s * amp, Math.max(0, -c) * .7 * pace); legs(14, -s * amp, -Math.max(0, -c) * .5 * pace);
      sink = -.008 * Math.abs(c) * pace; rot[0][0] += .02 * Math.sin(g * 2) * pace;
      wag = .12 * Math.sin(g);
    } else if (a === "sit" || a === "paw" || a === "scratch") {
      const u = Math.min(1, d.t / .5);
      rot[0][0] += -.62 * u;
      legs(14, -1.0 * u, 1.9 * u); legs(16, -1.0 * u, 1.9 * u); // hocks folded flat under him
      legs(10, .6 * u, 0); legs(12, .6 * u, 0);
      rot[2][0] += .3 * u; rot[3][0] += .22 * u;
      rot[7][0] += -1.1 * u; wag = .45 * Math.sin(t * 5);
      if (a === "paw") {
        const up = Math.min(1, Math.max(0, d.t - .7) / .5) * Math.min(1, (d.dur - d.t) / .5);
        rot[12][0] += -1.25 * up + Math.sin(t * 5) * .1 * up; rot[13][0] += .7 * up;
      }
      if (a === "scratch") {
        rot[16][0] += -1.1 + .35 * Math.sin(t * 28); rot[17][0] += -.5; rot[16][2] += -.35;
        rot[3][2] += .45; rot[2][2] += .2; ly = -.4; lp = .1;
      }
    } else if (a === "lie" || a === "sleep") {
      const u = Math.min(1, d.t / .8);
      legs(10, -1.45 * u, -.12 * u); legs(12, -1.45 * u, -.12 * u);
      legs(14, -1.25 * u, 2.6 * u); legs(16, -1.25 * u, 2.6 * u);
      rot[7][0] += -.7 * u;
      if (a === "sleep") { rot[2][0] += .75 * u; rot[3][0] += .1 * u; rot[1][0] += .04 * Math.sin(t * 1.7); ly = .35; lp = 0; wag = 0; rot[5][0] += -.5; rot[6][0] += -.5; }
    } else if (a === "sniff" || a === "drink") {
      rot[2][0] += .85; rot[3][0] += .45; rot[1][0] += .2;
      legs(10, -.18, 0); legs(12, -.18, 0);
      ly = a === "sniff" ? .5 * Math.sin(t * 2.2) : 0; lp = a === "sniff" ? .08 * Math.sin(t * 13) : 0;
      pant = a === "drink" ? Math.max(0, Math.sin(t * 9)) : 0;
      if (a === "drink" && ripple && Math.random() < dt * 2) ripple(d.x + Math.sin(d.yaw) * .5, d.z + Math.cos(d.yaw) * .5, .05);
    } else if (a === "bark") {
      const b = Math.max(0, Math.sin(d.t / .7 * Math.PI * 2 + 1.2)) ** 3;
      rot[2][0] += -.25 - .25 * b; rot[4][0] += .5 * b; rot[0][0] += -.07 * b; wag = .5 * Math.sin(t * 11); lp = -.3;
    } else if (a === "greet" || a === "wag") {
      const b = Math.sin(d.t * 8);
      wag = .8 * Math.sin(t * 15); wagUp = .15; pant = 1;
      if (a === "greet") { d.hop = Math.max(0, b) * .08; legs(10, -.5 * Math.max(0, b), .6 * Math.max(0, b)); legs(12, -.5 * Math.max(0, b), .6 * Math.max(0, b)); rot[0][0] += -.2 * Math.max(0, b); }
      else rot[3][2] += .3 * Math.sin(t * 1.6);
    } else if (a === "chase" || a === "spin") {
      const g = t * 13, s = Math.sin(g);
      legs(10, s * .5, .3); legs(16, s * .5, -.3); legs(12, -s * .5, .3); legs(14, -s * .5, -.3);
      if (a === "spin") { rot[0][1] += .1; rot[2][1] += -.6; rot[7][1] += .8; } else { lp = -.45; pant = 1; }
      wag = .5 * Math.sin(t * 14);
    } else if (a === "yawn") {
      const y = Math.sin(Math.min(1, d.t / d.dur) * Math.PI);
      rot[2][0] += -.4 * y; rot[4][0] += .85 * y; rot[0][0] += .12 * y; legs(10, -.45 * y, 0); legs(12, -.45 * y, 0);
    } else if (a === "shake") {
      roll = .22 * Math.sin(t * 34) * Math.min(1, (d.dur - d.t) * 1.5);
      rot[2][2] += -roll * 1.6; rot[3][2] += roll * 2.2; wag = roll * 3; rot[5][2] += roll; rot[6][2] += roll;
    } else if (a === "stand") rot[3][2] += .22 * Math.sin(t * .8) ** 6;
    if (d.petted > 0) { d.petted -= dt; wag = .8 * Math.sin(t * 16); rot[3][0] += .18; rot[5][0] += -.45; rot[6][0] += -.45; pant = 1; }
    rot[2][1] += ly * .5; rot[3][1] += ly * .5; rot[3][0] += lp * .6; rot[2][0] += lp * .25;
    for (const j of [7, 8, 9]) { rot[j][2] += wag * (j === 7 ? .7 : .5); rot[j][1] += wag * .2; rot[j][0] += wagUp; }
    rot[4][0] += .28 * pant + .06 * pant * Math.sin(t * 14);
    if (pant > 0 && d.clock > d.pantAt && a !== "drink" && nearMan() < 3) { d.pantAt = d.clock + .42; sound("pant", d.x); }
    const tongue = pant > 0 || a === "drink";

    // ease toward the pose (fast for quick motions)
    const k = 1 - Math.exp(-dt * 18);
    for (let j = 0; j < J; j++) for (let c = 0; c < 3; c++) cur[j][c] += (rot[j][c] - cur[j][c]) * k;
    // skeleton in model space, then settle the lowest contact onto the ground
    for (let j = 0; j < J; j++) {
      const [p, x, y, z] = JOINTS[j], q = p < 0 ? null : JOINTS[p];
      local(L, q ? x - q[1] : x, q ? y - q[2] : y, q ? z - q[3] : z, cur[j][0], cur[j][1], cur[j][2] + (j === 0 ? roll * .4 : 0));
      if (q) mul(W[p], L, W[j]); else W[j].set(L);
    }
    let low = 1;
    for (const [j, x, y, z] of CONTACT) low = Math.min(low, height(j, x, y, z));
    if (a === "lie" || a === "sleep") low = Math.min(low, height(1, 0, -.1, 0), height(0, 0, -.09, -.05));
    local(ROOT, d.x, d.y + (-low + sink + d.hop) * SCALE, d.z, 0, d.yaw, 0);
    ROOT[0] *= SCALE; ROOT[2] *= SCALE; ROOT[5] *= SCALE; ROOT[8] *= SCALE; ROOT[10] *= SCALE;
    for (let j = 0; j < J; j++) {
      const [, x, y, z] = JOINTS[j], m = W[j];
      // skin = root * world * inverse(rest)
      L.set(m);
      L[12] -= m[0] * x + m[4] * y + m[8] * z; L[13] -= m[1] * x + m[5] * y + m[9] * z; L[14] -= m[2] * x + m[6] * y + m[10] * z;
      if (j === 18 && !tongue) L.fill(0, 0, 12), L[12] = m[12], L[13] = m[13], L[14] = m[14];
      mul(ROOT, L, data.subarray(j * 16, j * 16 + 16));
    }
    tex.needsUpdate = true;
    shadow.position.set(d.x, d.y + .014, d.z);
    shadow.scale.set(.19, 1, .19);
    shadow.updateMatrix(); shadow.matrixWorldNeedsUpdate = true;
  }

  // world position of the mouth, for carrying the ball
  function mouth() {
    const m = data.subarray(4 * 16, 5 * 16), x = 0, y = .325, z = .29;
    return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
  }

  return { mesh, state: d, update, command, go, set, face, comeToMan, beside, nearMan, distanceTo, mouth, ball, biscuit, posOf,
    head: () => [d.x, d.y + .4 * SCALE, d.z], triangles: I.length / 3 };
}
