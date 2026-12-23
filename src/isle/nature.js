// Shared "living garden" behaviour: one wind for everything that moves, leaves
// that fall from the real canopies and float, ripples across the lake, the
// houseboat's answer to a wake, and cranes that land, wade and take off again.

var _natEnv; // read by the crane flock, whose update runs inside the renderer

function createNature({ scene, material, uniforms, ground, visitors, fish, ripple, sound, reduced, Points, Geometry, Attribute, Shader }) {
  const rnd = (a, b) => a + Math.random() * (b - a);
  const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

  // ---- wind: a gentle base that rises with rain, plus irregular gusts
  const gusts = [];
  let clock = 0, nextGust = rnd(3, 9), wind = 0;
  function blow(dt) {
    if (clock > nextGust) {
      nextGust = clock + rnd(7, 22);
      gusts.push({ at: clock, rise: rnd(1, 2.5), hold: rnd(.5, 2.5), fall: rnd(2.5, 5), peak: rnd(.35, 1) });
    }
    let g = 0;
    for (let i = gusts.length - 1; i >= 0; i--) {
      const q = gusts[i], a = clock - q.at;
      if (a > q.rise + q.hold + q.fall) { gusts.splice(i, 1); continue; }
      g = Math.max(g, q.peak * ease(a / q.rise) * (1 - ease((a - q.rise - q.hold) / q.fall)));
    }
    const climate = uniforms.climate.value;
    wind = (.12 + .06 * Math.sin(clock * .11) + .3 * climate.y + .1 * climate.z + g) * (reduced ? .2 : 1);
    wind = Math.min(1.2, wind);
    uniforms.gale.value.x = wind;
    if (sound) sound.g = wind;
  }

  // ---- leaves: shed from the canopies themselves
  const anchors = [], seen = new Set();
  scene.traverse(o => {
    const at = o.isMesh && o.material === material && o.geometry.attributes;
    if (!at || !at.origin || !at.traits || !at.pigment || seen.has(at.origin)) return;
    seen.add(at.origin);
    for (let i = 0; i < at.origin.count; i += 89) {
      const kind = Math.round(at.traits.getX(i)), y = at.origin.getY(i);
      if ((kind === 4 || kind === 9) && y > 1.6)
        anchors.push([at.origin.getX(i), y, at.origin.getZ(i), kind, at.pigment.getX(i), at.pigment.getY(i), at.pigment.getZ(i)]);
    }
  });
  const COUNT = 80;
  const pos = new Float32Array(COUNT * 3), col = new Float32Array(COUNT * 3), look = new Float32Array(COUNT * 3);
  const leaves = Array.from({ length: COUNT }, () => ({ state: 0, wait: rnd(0, 30), x: 0, y: -9, z: 0, age: 0, life: 0, fall: 0, phase: rnd(0, 6.3), wet: false }));
  const geometry = new Geometry();
  for (const [name, data] of [["position", pos], ["tint", col], ["look", look]])
    geometry.setAttribute(name, new Attribute(data, 3).setUsage(35048));
  const points = new Points(geometry, new Shader({
    transparent: true, depthWrite: false,
    uniforms: { resolution: uniforms.resolution, lightCycle: uniforms.lightCycle },
    vertexShader: `uniform vec2 resolution;
attribute vec3 tint;
attribute vec3 look; // alpha, spin, flatness
varying vec3 vT;
varying vec3 vL;
void main(){
  vT=tint;vL=look;
  vec4 mv=viewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=max(1.,3.6*resolution.y*.044/-mv.z);
}`,
    fragmentShader: `uniform vec4 lightCycle;
varying vec3 vT;
varying vec3 vL;
void main(){
  vec2 uv=gl_PointCoord*2.-1.;
  uv=mat2(cos(vL.y),-sin(vL.y),sin(vL.y),cos(vL.y))*uv;
  uv.y*=mix(1.,2.3,vL.z);
  float m=1.-smoothstep(.59,.95,length(uv*vec2(.97,1.71)));
  if(m*vL.x<.02)discard;
  gl_FragColor=vec4(vT*mix(vec3(1.),vec3(.3,.4,.58),lightCycle.w),m*vL.x);
}`,
  }));
  points.frustumCulled = false; points.layers.set(2); points.renderOrder = 3;
  scene.add(points);

  function shed(L, i) {
    const a = anchors[Math.random() * anchors.length | 0], s = uniforms.season.value;
    L.state = 1; L.age = 0; L.x = a[0] + rnd(-.25, .25); L.y = a[1] - rnd(0, .2); L.z = a[2] + rnd(-.25, .25);
    L.fall = rnd(.22, .45); L.phase = rnd(0, 6.3);
    let c;
    if (a[3] === 4) { // the season's colour, as the boughs wear it
      const sum = s.x + s.y + s.z || 1;
      c = [(s.x + .78 * s.y + s.z) / sum, (.78 * s.x + s.y + .42 * s.z) / sum, (.77 * s.x + .38 * s.y + .09 * s.z) / sum];
    } else c = [a[4], a[5], a[6]].map(v => Math.pow(Math.max(0, v), .55));
    col.set(c, i * 3);
  }
  function drift(dt) {
    const s = uniforms.season.value, bare = s.w > .4 || uniforms.growth.value < 1 || !anchors.length;
    leaves.forEach((L, i) => {
      if (L.state === 0) {
        look[i * 3] = 0;
        if (!bare && (L.wait -= dt * (1 + 5 * wind * wind) * (s.z > .5 ? 1.8 : 1)) <= 0) shed(L, i);
        return;
      }
      L.age += dt;
      let alpha = Math.min(1, L.age * 3), flat = 0;
      if (L.state === 1) {
        const f = L.age * 2.6 + L.phase;
        L.x += (wind * .9 + .28 * Math.sin(f)) * dt;
        L.z += (wind * .25 + .2 * Math.cos(f * .8)) * dt;
        L.y -= L.fall * (1 + .6 * Math.cos(f * 2)) * dt;
        look[i * 3 + 1] = 1.3 * Math.sin(f);
        const g = ground(L.x, L.z), floor = g > .012 ? g + .025 : .014;
        if (L.y <= floor) {
          L.y = floor; L.state = 2; L.wet = g <= .012; L.life = L.age + rnd(10, L.wet ? 40 : 25);
          if (L.wet && ripple && Math.random() < .25) ripple(L.x, L.z, .1);
        }
        if (L.age > 40) L.state = 0;
      } else {
        flat = 1;
        if (L.wet) { // afloat: carried by the breeze
          L.x += (.05 + .12 * wind) * dt; L.z += .03 * Math.sin(clock * .4 + L.phase) * dt;
          L.y = .014 + .004 * Math.sin(clock * 2 + L.phase);
        }
        alpha = Math.min(1, (L.life - L.age) / 3);
        if (L.age >= L.life) { L.state = 0; L.wait = rnd(2, 25); alpha = 0; }
      }
      pos.set([L.x, L.y, L.z], i * 3);
      look[i * 3] = Math.max(0, alpha); look[i * 3 + 2] = flat;
    });
    for (const name of ["position", "tint", "look"]) geometry.attributes[name].needsUpdate = true;
  }

  // ---- ripples all over the lake: insects touching down, fish rising
  let nextRipple = rnd(1, 4);
  function stir() {
    if (clock < nextRipple || uniforms.weatherFilm.value.x > .001 || !ripple) return;
    const dawnDusk = Math.max(uniforms.lightCycle.value.y, uniforms.lightCycle.value.z);
    nextRipple = clock + rnd(1.8, 6) * (1 - .5 * dawnDusk);
    const water = visitors && visitors.water;
    if (fish.length && Math.random() < .45) {
      const f = fish[Math.random() * fish.length | 0].position;
      ripple(f.x, f.z, .2);
    } else for (let n = 0; n < 8; n++) {
      const x = rnd(-14, 37), z = rnd(-14, 18);
      if (water ? water.clearance(x, z) < .8 : ground(x, z) > -.1) continue;
      ripple(x, z, rnd(.12, .3));
      break;
    }
  }

  // ---- the houseboat rides any wake that reaches it
  const HOME = { x: 25.38, z: 12 };
  let heave = 0, hv = 0, roll = 0, rv = 0;
  function moored(dt) {
    let swell = 0;
    for (const B of visitors ? visitors.boats : []) {
      const d = Math.hypot(B.x - HOME.x, B.z - HOME.z);
      if (d < 9) swell = Math.max(swell, Math.abs(B.v) * (1 - d / 9));
    }
    hv += (-9 * (heave - .008 * Math.sin(clock * 1.1)) - 1.6 * hv + .5 * swell * Math.sin(clock * 4.3)) * dt; heave += hv * dt;
    rv += (-7 * (roll - .004 * Math.sin(clock * .8) - .006 * wind) - 1.1 * rv + .35 * swell * Math.sin(clock * 3.1)) * dt; roll += rv * dt;
    uniforms.hbob.value.set(heave, roll, roll * .25, 0);
  }

  // ---- what the cranes and the visitor can know about their surroundings
  const shallows = [];
  for (let n = 0; n < 9000 && shallows.length < 90; n++) {
    const x = rnd(-12, 35), z = rnd(-10, 13), g = ground(x, z);
    if (g < -.04 && g > -.24) shallows.push([x, z, g]);
  }
  _natEnv = {
    ground,
    spot(x, z, taken) { // a free stretch of shallows within an easy glide
      const water = visitors && visitors.water;
      const near = shallows.filter(s => Math.hypot(s[0] - x, s[1] - z) < 26 && (!water || water.clearance(s[0], s[1]) >= .4) &&
        taken.every(t => Math.hypot(s[0] - t[0], s[1] - t[1]) > 2.5) && !this.disturbed(s[0], s[1]));
      return near.length ? near[Math.random() * near.length | 0] : null;
    },
    disturbed(x, z) {
      if (!visitors) return false;
      return visitors.boats.some(B => !B.moored && Math.hypot(B.x - x, B.z - z) < 4) ||
        visitors.visitors.some(v => Math.hypot(v.state.x - x, v.state.z - z) < 2.5);
    },
    roosting: () => uniforms.lightCycle.value.w > .6 || uniforms.climate.value.y > .2,
    call(x) { if (sound) sound.crane(Math.max(-1, Math.min(1, (x - 11) / 20))); },
    cranes: [],
  };

  return {
    get wind() { return wind; },
    leaves, anchors, shallows,
    update(dt) {
      dt = Math.min(dt, .1);
      clock += dt;
      blow(dt); drift(dt); stir(); moored(dt);
    },
  };
}

// One crane's time on the ground. `bird` already holds this frame's flight
// position and attitude; this overrides them while it lands, wades or leaves.
function craneRest(state, bird, scale, time, dt, others) {
  const env = _natEnv;
  const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const mix = (a, b, k) => a + (b - a) * k;
  if (!env) return { fold: 0, legs: 0, neck: 0, flap: null };
  const P = bird.position;
  if (state.mode === "fly") {
    state.wait -= dt * (env.roosting() ? 5 : 1);
    if (state.wait <= 0) {
      const spot = env.spot(P.x, P.z, others);
      if (spot) {
        state.mode = "land"; state.t = 0; state.spot = spot.slice();
        state.dur = Math.max(9, Math.hypot(spot[0] - P.x, spot[1] - P.z) / 1.8);
        state.from = [P.x, P.y, P.z]; state.yaw = bird.rotation.y;
      } else state.wait = 8;
    }
    state.last = [P.x, P.y, P.z];
    return { fold: 0, legs: 0, neck: 0, flap: null };
  }
  state.t += dt;
  const [sx, sz] = state.spot, stand = env.ground(sx, sz) + .72 * scale;
  let fold = 0, legs = 1, neck = 1.25, flap = null, x = sx, y = stand, z = sz, pitch = -.3;
  if (state.mode === "land" || state.mode === "leave") {
    const out = state.mode === "leave", u = Math.min(1, state.t / state.dur);
    // w: 0 = following the flight path, 1 = down at the spot
    const w = out ? 1 - ease(u) : ease(u), low = out ? 1 - ease(u / .5) : ease((u - .5) / .5);
    x = mix(P.x, sx, w); z = mix(P.z, sz, w); y = mix(Math.max(P.y, stand + 2.5 * w), stand, low);
    const near = out ? 1 - ease(u / .25) : ease((u - .72) / .28);
    legs = near; neck = 1.25 * near; fold = out ? 1 - ease(u / .08) : ease((u - .93) / .07);
    pitch = -.3 * near - (out ? .25 * (1 - near) : 0);
    flap = out ? 1 : u < .7 ? null : u < .93 ? .8 : 0;
    const dx = x - state.last[0], dz = z - state.last[2];
    if (Math.hypot(dx, dz) > 1e-4) {
      const want = Math.atan2(dz, -dx);
      state.yaw += Math.atan2(Math.sin(want - state.yaw), Math.cos(want - state.yaw)) * (1 - Math.exp(-dt * (w > .97 ? .3 : 3)));
    }
    if (u >= 1) {
      if (out) { state.mode = "fly"; state.wait = rnd(45, 160); }
      else { state.mode = "wade"; state.t = 0; state.dur = rnd(20, 70); state.step = 0; state.peck = rnd(2, 6); }
    }
  } else { // wade: stand, take a slow step or two, reach down for food
    fold = 1;
    const night = env.roosting();
    if (!night && (state.peck -= dt) <= 0) { state.peck = rnd(4, 11); state.pecking = 1.8; state.step = Math.random() < .6 ? rnd(1, 3) : 0; }
    if (state.pecking > 0) {
      state.pecking -= dt;
      const k = Math.sin(Math.PI * Math.max(0, state.pecking) / 1.8);
      neck = mix(1.25, -1, k); pitch = mix(-.3, .5, k);
    } else if (state.step > 0 && !night) {
      state.step -= dt;
      const nx = sx - Math.cos(state.yaw) * .12 * dt, nz = sz + Math.sin(state.yaw) * .12 * dt, g = env.ground(nx, nz);
      if (g < -.03 && g > -.28) { state.spot[0] = nx; state.spot[1] = nz; }
    }
    if (env.disturbed(sx, sz) || (state.t > state.dur && !night)) {
      state.mode = "leave"; state.t = 0; env.call(sx);
      state.dur = Math.max(8, Math.hypot(P.x - sx, P.z - sz) / 2.4);
    }
  }
  const flightYaw = bird.rotation.y, flightRoll = bird.rotation.x, flightPitch = bird.rotation.z;
  const g = state.mode === "leave" ? ease(state.t / state.dur * 2 - 1) : state.mode === "land" ? 1 - ease(state.t / state.dur * 4) : 0;
  const turn = Math.atan2(Math.sin(flightYaw - state.yaw), Math.cos(flightYaw - state.yaw));
  P.set(x, y, z);
  state.last = [x, y, z];
  bird.rotation.set(flightRoll * g, state.yaw + turn * g, mix(pitch, flightPitch, g), "YZX");
  return { fold, legs, neck, flap };
}
