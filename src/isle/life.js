// Unscripted small lives: fireflies, butterflies, the crane flight paths and
// the koi's wandering between islands. Nothing here follows a fixed loop.

const _lifeRnd = (a, b) => a + Math.random() * (b - a);
const _lifeTurn = a => Math.atan2(Math.sin(a), Math.cos(a));
// roofs to fly around or over: x0, z0, x1, z1, top
const LIFE_ROOFS = [[14, -6.1, 26.2, 5, 7.6], [15.4, 3.4, 23.6, 8.3, 6.4], [-3.8, -4.2, 4.4, 1.8, 6.6]];
var _lifeFliers = []; // butterfly positions, watched by the visitor
var _lifeClick = null;

function createLife({ scene, material, uniforms, ground, Points, Mesh, Geometry, Attribute, Shader }) {
  const rnd = _lifeRnd;

  // flower heads on both islands, read from the planted geometry
  const flowers = [], spots = new Set(); // one landing spot per small patch
  scene.traverse(o => {
    const at = o.isMesh && o.material === material && o.geometry.attributes;
    if (!at || !at.position || !at.traits || o.geometry.userData.lifeSeen) return;
    o.geometry.userData.lifeSeen = true;
    for (let i = 0; i < at.position.count; i += 31) {
      if (Math.round(at.traits.getX(i)) !== 6) continue;
      const x = at.position.getX(i), y = at.position.getY(i), z = at.position.getZ(i), g = ground(x, z);
      const spot = Math.round(x * 5) * 4096 + Math.round(z * 5);
      if (g > .03 && y > g + .03 && y < g + .8 && !spots.has(spot)) { spots.add(spot); flowers.push([x, y + .02, z]); }
    }
  });

  // somewhere over dry land, on either island
  function land() {
    for (let n = 0; n < 30; n++) {
      const east = Math.random() < .55, x = east ? rnd(13.5, 33) : rnd(-7, 7), z = east ? rnd(-7, 8) : rnd(-4.5, 4.5), g = ground(x, z);
      if (g > .05 && g < 1.8) return [x, g, z];
    }
    return [0, 1, 2];
  }

  // ---- butterflies: one mesh, rebuilt each frame
  const COLOURS = [[1, .46, .06], [.16, .45, 1], [.98, .98, .95], [1, .34, .6], [1, .85, .08], [.6, .28, .95], [.95, .14, .1], [.08, .8, .7]];
  const MANY = 22, RIM = 12, SIZE = 1.5, VERTS = MANY * (4 * (RIM + 1) + 4);
  const bp = new Float32Array(VERTS * 3), bc = new Float32Array(VERTS * 3), bi = [];
  const shapes = []; // [wing side (0 = body), x, y, z]
  for (let s = -1; s <= 1; s += 2) for (let o = 0; o < 2; o++) {
    const l = o ? .071 : .1, base = shapes.length;
    shapes.push([s, o ? .022 : -.018, .004, 0, .5]);
    for (let f = 0; f < RIM; f++) {
      const h = f / (RIM - 1) * Math.PI * 2, m = .48 + .5 * Math.cos(h);
      shapes.push([s, (o ? .027 : -.017) + Math.sin(h) * .045 - m * (o ? .006 : .056), .012 * m, s * l * m, (o ? .82 : 1.05) - .15 * Math.sin(h)]);
      if (f) bi.push(base, base + f, base + f + 1);
    }
  }
  const body = shapes.length;
  shapes.push([0, -.05, .006, 0, .1], [0, .05, .006, 0, .1], [0, 0, .006, .009, .1], [0, 0, .006, -.009, .1]);
  bi.push(body, body + 2, body + 1, body, body + 1, body + 3);
  const index = new Uint16Array(MANY * bi.length);
  const flock = Array.from({ length: MANY }, (_, n) => {
    bi.forEach((v, i) => index[n * bi.length + i] = v + n * shapes.length);
    const c = COLOURS[n % COLOURS.length];
    shapes.forEach((p, i) => bc.set(c.map(v => v * p[4]), (n * shapes.length + i) * 3));
    const at = flowers.length ? flowers[Math.random() * flowers.length | 0] : land();
    return { p: at.slice(), goal: at, rest: rnd(0, 14), yaw: rnd(0, 6.3), phase: rnd(0, 6.3), age: 0, speed: rnd(.55, 1.1), flying: false };
  });
  const bg = new Geometry();
  bg.setAttribute("position", new Attribute(bp, 3).setUsage(35048));
  bg.setAttribute("tint", new Attribute(bc, 3));
  bg.setIndex(new Attribute(index, 1));
  const wings = new Mesh(bg, new Shader({
    side: 2, uniforms: { lightCycle: uniforms.lightCycle },
    vertexShader: `attribute vec3 tint;
varying vec3 vT;
void main(){vT=tint;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform vec4 lightCycle;
varying vec3 vT;
void main(){gl_FragColor=vec4(vT*mix(vec3(1.),vec3(.2,.27,.42),lightCycle.w),1.);}`,
  }));
  wings.frustumCulled = false; wings.layers.set(2);
  scene.add(wings);
  _lifeFliers = flock.map(b => b.p);

  const taken = (at, me) => flock.some(b => b !== me && Math.hypot(b.goal[0] - at[0], b.goal[2] - at[2]) < .45);
  function choose(b, shelter) {
    // mostly a neighbouring flower, now and then a long trip to the other island
    const far = !shelter && Math.random() < .2;
    for (let n = 0; n < 60 && flowers.length; n++) {
      const f = flowers[Math.random() * flowers.length | 0], d = Math.hypot(f[0] - b.p[0], f[2] - b.p[2]);
      if (d > .5 && (far ? d > 9 : d < (shelter ? 3 : 6)) && !taken(f, b)) return f;
    }
    return flowers.length ? flowers[Math.random() * flowers.length | 0] : land();
  }
  function takeOff(b, goal) { b.goal = goal; b.flying = true; b.age = 0; }

  function butterflies(dt, time) {
    const shelter = uniforms.lightCycle.value.w > .5 || uniforms.climate.value.y > .08;
    wings.visible = uniforms.season.value.w < .5 && uniforms.growth.value >= 1;
    flock.forEach((b, n) => {
      const p = b.p, g = b.goal;
      let beat;
      if (!b.flying) {
        if (!shelter && (b.rest -= dt) <= 0) takeOff(b, choose(b, false));
        // slow open and close, held still for a while
        beat = shelter ? 1.45 : 1.4 - 1.05 * Math.pow(Math.max(0, Math.sin(time * .8 + b.phase * 3)), 4);
      } else {
        b.age += dt;
        const dx = g[0] - p[0], dz = g[2] - p[2], d = Math.hypot(dx, dz);
        const wobble = Math.sin(b.age * 2.3 + b.phase) * .9 + Math.sin(b.age * 5.1 + b.phase * 2) * .5;
        b.yaw += _lifeTurn(Math.atan2(dz, dx) + wobble * Math.min(1, d / 2) - b.yaw) * Math.min(1, dt * (d < 1 ? 7 : 3.2));
        const v = Math.min(b.speed * (d > 7 ? 2 : 1), .25 + d * 1.6);
        p[0] += Math.cos(b.yaw) * v * dt; p[2] += Math.sin(b.yaw) * v * dt;
        // cruise above the ground, higher on long trips and over roofs
        let y = d > 1 ? Math.max(ground(p[0], p[2]), 0) + .7 + Math.min(1.3, d * .12) : g[1] + d * .5;
        for (const r of LIFE_ROOFS) if (p[0] > r[0] - 1 && p[0] < r[2] + 1 && p[2] > r[1] - 1 && p[2] < r[3] + 1 && d > 1.5) y = Math.max(y, r[4] + .4);
        p[1] += Math.max(-1.3 * dt, Math.min(1.6 * dt, y - p[1])) + Math.sin(b.age * 9 + b.phase) * .35 * dt;
        if (d < .08 && Math.abs(p[1] - g[1]) < .12) {
          p[0] = g[0]; p[1] = g[1]; p[2] = g[2]; b.flying = false; b.rest = rnd(2, 16); b.speed = rnd(.55, 1.1);
        } else if (b.age > 45) takeOff(b, choose(b, shelter));
        beat = Math.sin(b.age * 1.7 + b.phase) > .9 ? .25 : .55 + .8 * Math.cos(b.age * 30 + b.phase);
      }
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), ca = Math.cos(beat), sa = Math.sin(beat);
      shapes.forEach((q, i) => {
        const side = q[0], x = q[1] * SIZE, y = (q[2] * (side ? ca : 1) + side * q[3] * sa) * SIZE, z = (side ? q[3] * ca - side * q[2] * sa : q[3]) * SIZE;
        const o = (n * shapes.length + i) * 3;
        bp[o] = p[0] + c * x - s * z; bp[o + 1] = p[1] + y; bp[o + 2] = p[2] + s * x + c * z;
      });
    });
    bg.attributes.position.needsUpdate = true;
  }

  // ---- fireflies: each with its own heading, blink and resting times
  const GLOWS = 160, fp = new Float32Array(GLOWS * 3), fa = new Float32Array(GLOWS);
  const swarm = Array.from({ length: GLOWS }, () => {
    const h = land();
    return { x: h[0], y: h[1] + rnd(.2, 1.4), z: h[2], vx: 0, vy: 0, vz: 0, rest: 0, turn: 0, goal: h, blink: rnd(0, 9), period: rnd(1.8, 6), flash: rnd(.35, 1) };
  });
  const fg = new Geometry();
  fg.setAttribute("position", new Attribute(fp, 3).setUsage(35048));
  fg.setAttribute("glow", new Attribute(fa, 1).setUsage(35048));
  const lights = new Points(fg, new Shader({
    transparent: true, depthWrite: false, blending: 2,
    uniforms: { resolution: uniforms.resolution },
    vertexShader: `uniform vec2 resolution;
attribute float glow;
varying float vG;
void main(){
  vG=glow;
  vec4 mv=viewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=max(2.,5.5*resolution.y*.044/-mv.z);
}`,
    fragmentShader: `varying float vG;
void main(){
  float r=length(gl_PointCoord*2.-1.);
  float m=exp(-r*r*5.)+.6*(1.-smoothstep(.05,.3,r));
  gl_FragColor=vec4(vec3(1.,.86,.32),m*vG);
}`,
  }));
  lights.frustumCulled = false; lights.layers.set(2); lights.renderOrder = 4;
  scene.add(lights);

  function fireflies(dt) {
    const night = uniforms.lightCycle.value.w, out = night * (uniforms.season.value.w < .5 ? 1 : 0) * Math.max(0, 1 - uniforms.climate.value.y * 2.5);
    lights.visible = out > .01;
    if (!lights.visible) return;
    swarm.forEach((f, i) => {
      if (f.rest > 0) f.rest -= dt;
      else {
        if ((f.turn -= dt) <= 0) {
          f.turn = rnd(.7, 3.5);
          const d = Math.hypot(f.goal[0] - f.x, f.goal[2] - f.z);
          if (d < .5 || d > 12 || Math.random() < .15) {
            if (Math.random() < .3) f.rest = rnd(2, 9);
            const x = f.x + rnd(-3, 3), z = f.z + rnd(-3, 3), g = ground(x, z);
            f.goal = g > .05 && g < 1.8 ? [x, g, z] : land();
          }
          const to = [f.goal[0] - f.x, f.goal[1] + rnd(.15, 1.5) - f.y, f.goal[2] - f.z], l = Math.hypot(...to) || 1, v = rnd(.12, .5);
          f.tx = to[0] / l * v + rnd(-.25, .25); f.ty = to[1] / l * v + rnd(-.12, .12); f.tz = to[2] / l * v + rnd(-.25, .25);
        }
        const k = Math.min(1, dt * 1.6);
        f.vx += (f.tx - f.vx) * k; f.vy += (f.ty - f.vy) * k; f.vz += (f.tz - f.vz) * k;
        f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
        f.y = Math.max(f.y, Math.max(0, ground(f.x, f.z)) + .08);
      }
      if ((f.blink += dt) > f.period) { f.blink = 0; if (Math.random() < .15) f.period = rnd(1.8, 6); }
      fa[i] = out * (f.blink < f.flash ? Math.sin(Math.PI * f.blink / f.flash) : .04);
      fp[i * 3] = f.x; fp[i * 3 + 1] = f.y; fp[i * 3 + 2] = f.z;
    });
    fg.attributes.position.needsUpdate = fg.attributes.glow.needsUpdate = true;
  }

  let time = 0;
  return {
    flowers, flock, swarm,
    update(dt) { dt = Math.min(dt, .1); time += dt; butterflies(dt, time); fireflies(dt); },
    // a click nearby sends butterflies up and away
    startle(at) {
      for (const b of flock) if (Math.hypot(b.p[0] - at.x, b.p[2] - at.z) < 1.2 && !b.flying) takeOff(b, choose(b, false));
    },
  };
}

// ---- cranes: every bird picks its own places to go
const _cranes = [];
function craneFly(i, dt, out, dir, bend, rest) {
  const rnd = _lifeRnd;
  const place = () => [rnd(-13, 36), rnd(3.5, 9), rnd(-14, 16)];
  const c = _cranes[i] || (_cranes[i] = { p: place(), yaw: rnd(0, 6.3), turn: 0, speed: 2, pace: rnd(1.6, 2.7), goal: place(), until: rnd(6, 20), t: 0, climb: 0 });
  c.t += dt;
  const p = c.p, down = rest && rest.mode !== "fly" && rest.spot;
  let gx = c.goal[0], gy = c.goal[1], gz = c.goal[2];
  if (down) { // stay near the landing place while the bird is down
    gx = rest.spot[0] + Math.cos(c.t * .5) * 3; gz = rest.spot[1] + Math.sin(c.t * .5) * 3; gy = 3.5;
  } else if (c.t > c.until || Math.hypot(gx - p[0], gz - p[2]) < 3.5) {
    const other = _cranes[(i + 1 + (Math.random() * 2 | 0)) % 3];
    // sometimes join another bird for a while
    c.goal = other && Math.random() < .25 ? [other.goal[0] + rnd(-3, 3), other.goal[1] + rnd(-.5, .8), other.goal[2] + rnd(-3, 3)] : place();
    c.until = c.t + rnd(9, 28); c.pace = rnd(1.6, 2.7);
  }
  let want = Math.atan2(gz - p[2], gx - p[0]);
  for (const o of _cranes) if (o && o !== c) {
    const dx = p[0] - o.p[0], dz = p[2] - o.p[2], d = Math.hypot(dx, dz);
    if (d < 3) want += _lifeTurn(Math.atan2(dz, dx) - want) * (1 - d / 3);
  }
  const turn = Math.max(-.45, Math.min(.45, _lifeTurn(want - c.yaw) * .7));
  c.turn += (turn - c.turn) * Math.min(1, dt * 1.2);
  c.yaw += c.turn * dt;
  c.speed += (c.pace - c.speed) * Math.min(1, dt * .5);
  for (const r of LIFE_ROOFS) {
    const x = p[0] + Math.cos(c.yaw) * 3, z = p[2] + Math.sin(c.yaw) * 3;
    if (x > r[0] - 1.5 && x < r[2] + 1.5 && z > r[1] - 1.5 && z < r[3] + 1.5) gy = Math.max(gy, r[4] + 1.6);
  }
  c.climb += (Math.max(-.7, Math.min(.9, (gy - p[1]) * .4)) - c.climb) * Math.min(1, dt * 1.5);
  p[0] += Math.cos(c.yaw) * c.speed * dt; p[1] += c.climb * dt; p[2] += Math.sin(c.yaw) * c.speed * dt;
  out.set(p[0], p[1], p[2]);
  dir.set(Math.cos(c.yaw), c.climb / c.speed, Math.sin(c.yaw)).normalize();
  const k = c.turn * c.speed * .003; // how sharply the path curves, for banking
  bend.set(-dir.z * k, 0, dir.x * k);
}

// ---- koi: now and then one swims over to another stretch of water
const FISH_WATERS = [[0, 0, 8.06, 5.05], [25.4, 12.8, 7.2, 3.4], [34.6, .5, 1.9, 6.2]];
function fishRoam(data, at) {
  const here = FISH_WATERS.findIndex(w => w[0] === data.hx && w[1] === data.hz);
  const ways = here === 0 ? (at.x > 4 && at.z > 2 ? [1] : []) : here === 1 ? (at.x < 22 ? [0] : at.x > 28 ? [2] : []) : (at.z > 3 ? [1] : []);
  if (!ways.length) return;
  const w = FISH_WATERS[ways[Math.random() * ways.length | 0]];
  data.hx = w[0]; data.hz = w[1]; data.hrx = w[2]; data.hrz = w[3];
}
