// The controls for looking after the visitor and Roro: a status card, an
// activity menu (popup on a computer, bottom sheet on a phone), tappable
// places in the garden, a follow camera, and time and weather buttons.
// Everything here is DOM plus a few projections per frame; nothing is added to
// the 3D scene.

// stone, andon and pavilion lanterns share one uniform: w is each one's strength
function createLamps(uniform) {
  const lamps = uniform.value, base = lamps.map(l => l.w), off = new Set(), lit = new Set();
  let dimmed = false;
  const apply = () => lamps.forEach((l, i) => { l.w = (dimmed ? lit.has(i) : !off.has(i)) ? base[i] : 0; });
  return {
    count: lamps.length,
    at: i => [lamps[i].x + 20.8, lamps[i].y, lamps[i].z],
    toggle(i) { const lightIt = off.has(i); if (lightIt) off.delete(i); else off.add(i); apply(); return lightIt; },
    dim() { dimmed = true; lit.clear(); apply(); },
    near(x, z) {
      if (!dimmed) return;
      const n = lit.size;
      lamps.forEach((l, i) => { if (Math.hypot(l.x + 20.8 - x, l.z - z) < 3.6) lit.add(i); });
      if (lit.size !== n) apply();
    },
    restore() { dimmed = false; apply(); },
  };
}

// small synthesised voices, played through the garden's own sound (and so
// silent whenever sound is off)
function createVoice(audio) {
  const flute = [587, 659, 784, 880, 988, 1175];
  let note = 2;
  return (kind, x = 11) => {
    const a = audio(), pan = Math.max(-1, Math.min(1, (x - 11) / 20));
    if (kind === "bark") { a.tone(640, .05, .09, 0, 330, pan); a.tone(560, .045, .11, .13, 290, pan); }
    else if (kind === "pant") a.tone(190, .007, .08, 0, 130, pan);
    else if (kind === "bell") { a.tone(523, .045, 1.9, 0, 521, pan); a.tone(1247, .018, 1.1, 0, 1244, pan); }
    else if (kind === "flute") { note = Math.max(0, Math.min(5, note + (Math.random() * 5 | 0) - 2)); a.tone(flute[note], .03, .5, 0, flute[note] * 1.004, pan); }
    else if (kind === "chime") { a.tone(1568, .016, 1.5, 0, 1566, pan); a.tone(2093, .012, 1.3, .14, 2090, pan); a.tone(1760, .009, 1.1, .29, 1758, pan); }
  };
}

function createPlay({ canvas, camera, point, view, shown, interaction, Raycaster, Vector2, solids, vis, lamps, birds, voice, prefs, cycle, onTap }) {
  const coarse = matchMedia("(pointer:coarse)").matches;
  const narrow = () => coarse || innerWidth < 700;
  const HIM = [["fish", "Go fishing"], ["feed", "Feed the koi"], ["sweep", "Sweep"], ["water", "Water flowers"], ["smell", "Smell flowers"], ["mend", "Mend the net"],
    ["boatFront", "Row front boat"], ["boatBack", "Row back boat"], ["bench", "Rest on bench"], ["tea", "Drink tea"], ["read", "Read"], ["flute", "Play flute"],
    ["exercise", "Exercise"], ["bell", "Ring the bell"], ["lanterns", "Light lanterns"], ["pavilion", "Visit pavilion"], ["sunset", "Watch sunset"], ["wave", "Wave"], ["sleep", "Sleep indoors"]];
  const RORO = [["call", "Call him over"], ["pet", "Pet"], ["treat", "Give a treat"], ["fetch", "Throw the ball"], ["sit", "Sit"], ["lie", "Lie down"],
    ["paw", "Shake paw"], ["spin", "Spin"], ["speak", "Speak"]];
  const NAMES = Object.fromEntries([...HIM, ...RORO]);
  const man = () => vis && vis.man, dog = () => vis && vis.dog;
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html !== undefined) n.innerHTML = html; return n; };

  // ---------------------------------------------------------------- elements
  const root = el("div", "play");
  const card = el("section", "play-card", '<div class="play-now" role="status" aria-live="polite">Waking up</div>' +
    '<div class="play-meters"><label>Mood<meter min="0" max="100" data-m="mood"></meter></label><label>Energy<meter min="0" max="100" data-m="energy"></meter></label><span data-fish>Fish 0</span></div>' +
    '<div class="play-roro"></div><ul class="play-queue" aria-label="Tasks"></ul>' +
    '<div class="play-follow"><button type="button" data-follow="man" aria-pressed="false">Follow him</button><button type="button" data-follow="dog" aria-pressed="false">Follow Roro</button></div>');
  const open = el("button", "play-open", "Activities");
  open.type = "button"; open.setAttribute("aria-expanded", "false");
  const sheet = el("section", "play-sheet");
  sheet.hidden = true; sheet.setAttribute("aria-label", "Activities");
  const grid = (items, who) => '<div class="play-grid" data-who="' + who + '">' + items.map(([id, label]) => '<button type="button" data-do="' + id + '">' + label + "</button>").join("") + "</div>";
  sheet.innerHTML = '<header><button type="button" data-tab="him">Him</button><button type="button" data-tab="roro">Roro</button><button type="button" data-shut aria-label="Close">&#10005;</button></header>' + grid(HIM, "him") + grid(RORO, "roro") +
    '<p class="play-credit" data-who="roro">Dog model: <a href="https://github.com/jackysywk/barry" target="_blank" rel="noopener">Barry</a> by the PetFlow team, University of Hong Kong, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, reshaped into a Japanese Spitz.</p>';
  const toast = el("div", "play-toast"), tag = el("div", "play-tag"), marks = el("div", "play-marks");
  toast.hidden = tag.hidden = true; toast.setAttribute("role", "status");
  marks.setAttribute("aria-hidden", "true");
  root.append(marks, tag, card, open, sheet, toast);
  document.body.append(root);

  let toastTimer = 0;
  function say(text) {
    toast.textContent = text; toast.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
  }

  // ---------------------------------------------------------------- menu
  let tab = "him";
  function showTab(name) {
    tab = name;
    for (const b of sheet.querySelectorAll("[data-tab]")) b.setAttribute("aria-pressed", String(b.dataset.tab === name));
    for (const g of sheet.querySelectorAll(".play-grid,.play-credit")) g.hidden = g.dataset.who !== name;
    refreshMenu();
  }
  function refreshMenu() {
    const m = man();
    for (const b of sheet.querySelectorAll('[data-who="him"] button'))
      b.classList.toggle("no", !!(m && m.refuse(b.dataset.do)));
  }
  function menu(name, x, y) {
    sheet.hidden = false; open.setAttribute("aria-expanded", "true");
    showTab(name);
    sheet.classList.toggle("bottom", narrow());
    sheet.style.left = sheet.style.top = "";
    if (!narrow() && x !== undefined) {
      const w = sheet.offsetWidth, h = sheet.offsetHeight;
      sheet.style.left = Math.max(12, Math.min(innerWidth - w - 12, x + 18)) + "px";
      sheet.style.top = Math.max(12, Math.min(innerHeight - h - 70, y - h / 2)) + "px";
    }
  }
  function shut() { sheet.hidden = true; open.setAttribute("aria-expanded", "false"); }

  function ask(id) {
    const m = man();
    if (!m) return say("The garden is still waking up.");
    if (["call", "sit", "lie", "paw", "spin", "speak"].includes(id)) {
      const p = dog();
      if (!p) return say("Roro is not here yet.");
      if (p.state.hold) return say("Roro is busy with him.");
      p.command(id);
      return say("Roro: " + NAMES[id].toLowerCase().replace("call him over", "coming"));
    }
    const why = m.order(id);
    say(why || (m.state.order ? "Added to his list: " : "Okay: ") + NAMES[id]);
  }

  open.addEventListener("click", () => sheet.hidden ? menu(tab) : shut());
  sheet.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.tab) return showTab(b.dataset.tab);
    if (b.hasAttribute("data-shut")) return shut();
    ask(b.dataset.do); shut();
  });
  card.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.follow) return follow(mode === b.dataset.follow ? null : b.dataset.follow);
    if (b.dataset.cancel !== undefined && man()) { const i = +b.dataset.cancel; man().cancel(i < 0 ? undefined : i); }
  });
  addEventListener("keydown", e => { if (e.key === "Escape") shut(); });
  // a press on the garden closes the menu and does nothing else
  document.addEventListener("pointerdown", e => {
    if (!sheet.hidden && e.target === canvas) { shut(); e.preventDefault(); e.stopPropagation(); }
  }, true);

  // ------------------------------------------------------- time and weather
  const switches = document.querySelector(".tools .switches");
  const chips = ["clock", "weather"].map(key => {
    const b = el("button", "play-chip");
    b.type = "button"; b.title = key === "clock" ? "Change the time of day" : "Change the weather";
    b.addEventListener("click", () => { cycle(key); label(); say((key === "clock" ? "Time: " : "Weather: ") + b.textContent); });
    return [key, b];
  });
  if (switches) switches.prepend(...chips.map(c => c[1]));
  function label() {
    for (const [key, b] of chips) {
      const v = String(prefs[key] || ""), text = v === "local" ? "Live" : v === "auto" ? "Auto sky" : v.charAt(0).toUpperCase() + v.slice(1);
      if (b.textContent !== text) b.textContent = text;
      b.setAttribute("aria-label", b.title + ", now " + text);
    }
  }

  // ----------------------------------------------------------- follow camera
  let mode = null, blend = 0, saved = null;
  const eye = [11.4, 2, 0];
  function aspectFactor() {
    const a = camera.aspect, t = Math.max(0, Math.min(1, (a - .5) / .8)), s = t * t * (3 - 2 * t);
    return Math.max(1, Math.min(4.4, (1.85 - .35 * s) / a));
  }
  function target() {
    if (mode === "man" && man()) return man().chest();
    if (mode === "dog" && dog()) { const s = dog().state; return [s.x, s.y + .3, s.z]; }
    return null;
  }
  function follow(next) {
    if (next && !(next === "man" ? man() : dog())) return say("Not here yet.");
    const { re } = view;
    if (next) {
      if (!mode) saved = { zoom: re.zoom, tilt: re.tilt };
      mode = next; re.focus = 0;
      if (blend < .01) eye.splice(0, 3, ...target());
      re.zoom = (next === "man" ? (camera.aspect < 1 ? 12 : 9.5) : (camera.aspect < 1 ? 8 : 6)) / (39 * aspectFactor());
      re.tilt = Math.max(re.tilt, .55);
      handled = 0; lookAt = performance.now() + 150; hidden = 1;
    } else if (mode) {
      mode = null; re.zoom = saved.zoom; re.tilt = saved.tilt;
    }
    for (const b of card.querySelectorAll("[data-follow]")) b.setAttribute("aria-pressed", String(b.dataset.follow === mode));
  }
  // Walls the cutaway cannot reach (the roof he is standing under, say) are
  // dealt with by swinging round to a side from which he can be seen, unless
  // the viewer has been turning the camera themselves.
  let lookAt = 0, hidden = 0, handled = 0;
  const hands = () => { handled = performance.now(); };
  canvas.addEventListener("pointerdown", hands); canvas.addEventListener("wheel", hands, { passive: true });
  addEventListener("keydown", e => { if (e.key.startsWith("Arrow")) hands(); });
  function clearView(yaw, tilt) {
    const dx = Math.sin(yaw) * Math.cos(tilt), dy = Math.sin(tilt), dz = Math.cos(yaw) * Math.cos(tilt);
    for (let t = .7; t < 7; t += .12) if (solidAt(eye[0] + dx * t, eye[1] + dy * t, eye[2] + dz * t)) return false;
    return true;
  }
  function findView(now) {
    if (!mode || now < lookAt || now - handled < 5000) return;
    lookAt = now + 400;
    const { re } = view;
    if (clearView(re.yaw, re.tilt)) { hidden = 0; return; }
    if (++hidden < 2) return; // a post passing by is not worth moving for
    for (const turn of [0, .5, -.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI])
      for (const tilt of [.55, .34, .9]) if (clearView(re.yaw + turn, tilt)) { re.yaw += turn; re.tilt = tilt; hidden = 0; return; }
  }

  // called while the camera is being placed: pull its look point onto whoever
  function aim(look, dt) {
    const to = target();
    blend += ((to ? 1 : 0) - blend) * (1 - Math.exp(-dt * 3));
    if (to) { const k = 1 - Math.exp(-dt * 6); for (let i = 0; i < 3; i++) eye[i] += (to[i] - eye[i]) * k; }
    cutaway();
    findView(performance.now());
    if (blend < .002) return;
    look.x += (eye[0] - look.x) * blend; look.y += (eye[1] - look.y) * blend; look.z += (eye[2] - look.z) * blend;
  }

  // Close to him, a roof or wall would often be in the way. Moving the near
  // plane up to just short of him cuts those away, at no cost per frame, while
  // staying far enough back that the ground in view is never cut.
  const NEAR = camera.near;
  function cutaway() {
    let near = NEAR;
    if (blend >= .002) {
      const dist = 39 * aspectFactor() * view.vn.zoom, tilt = Math.max(.2, view.vn.tilt);
      near = NEAR + Math.max(0, dist - (dist * .16 + .9) / Math.tan(tilt) - .6 - NEAR) * blend * blend;
    }
    if (Math.abs(near - camera.near) > .02 || (near === NEAR && camera.near !== NEAR)) { camera.near = near; camera.updateProjectionMatrix(); }
  }

  // --------------------------------------------------- places in the garden
  const probe = point(0, 0, 0);
  function screen(p) {
    probe.set(p[0], p[1], p[2]).project(camera);
    if (probe.z > 1 || Math.abs(probe.x) > 1.02 || Math.abs(probe.y) > 1.02) return null;
    return [(probe.x + 1) / 2 * innerWidth, (1 - probe.y) / 2 * innerHeight];
  }
  const boat = i => () => vis.boats[i] ? [vis.boats[i].x, .3, vis.boats[i].z] : null;
  const PLACES = [
    { name: "Him", mark: true, r: 30, size: .6, at: () => man() && !man().asleep() ? man().chest() : null, tap: (x, y) => menu("him", x, y) },
    { name: "Roro", mark: true, r: 28, size: .42, at: () => dog() ? [dog().state.x, dog().state.y + .3, dog().state.z] : null, tap: (x, y) => menu("roro", x, y) },
    { name: "Go fishing", id: "fish", at: () => [21.9, .75, -11.45] },
    { name: "Row front boat", id: "boatFront", at: boat(0) },
    { name: "Row back boat", id: "boatBack", at: boat(1) },
    { name: "Sweep", id: "sweep", at: () => [18.5, 1.3, 1.9] },
    { name: "Smell flowers", id: "smell", at: () => [4.5, .55, 2.25] },
    { name: "Water flowers", id: "water", at: () => [24.45, .7, 6.6] },
    { name: "Mend the net", id: "mend", at: () => [21.6, .8, -5.63] },
    { name: "Ring the bell", id: "bell", at: () => [17.55, 2.25, 2.3] },
    { name: "Rest on bench", id: "bench", at: () => [26.89, .75, 1.4] },
    { name: "Sleep indoors", id: "sleep", at: () => [19.58, 2.1, -1.7] },
  ].map(p => ({ r: 24, mark: !!p.id, ...p, tap: p.tap || (() => ask(p.id)) }));
  for (const c of [[-3.2, 4.7, -1.5], [-.6, 4.7, -1.5], [2, 4.7, -1.5], [-3.6, 2.96, 2.25], [.75, 2.88, 3.09], [2.95, 2.88, 3.09]]) {
    const at = [20.8 + c[0] * 1.16, c[1] * 1.16, c[2] * 1.16];
    PLACES.push({ name: "Ring chime", r: 15, at: () => at, tap: () => { voice("chime", at[0]); say(prefs.volume > 0 ? "The chime rings" : "The chime sways (sound is off)"); } });
  }
  for (let i = 0; i < lamps.count; i++) {
    const at = lamps.at(i);
    PLACES.push({ name: "Lantern", r: 13, at: () => at, tap: () => say(lamps.toggle(i) ? "Lantern lit (it shows after dusk)" : "Lantern put out") });
  }
  birds().forEach((c, i) => PLACES.push({
    name: "Crane", r: 26,
    at: () => { const b = birds()[i]; return b && b.standing() ? b.position : null; },
    tap: () => birds()[i].fly(),
  }));
  for (const p of PLACES) if (p.mark) { p.dot = el("i"); marks.append(p.dot); }

  function nearest(x, y) {
    let best = null, score = 1;
    for (const p of PLACES) {
      const w = p.at(), s = w && screen(w);
      if (!s) continue;
      // close up, he and Roro are far bigger than a fingertip
      const big = p.size ? p.size * innerHeight / (.317 * camera.position.distanceTo(probe.set(w[0], w[1], w[2]))) : 0;
      const d = Math.hypot(s[0] - x, s[1] - y) / Math.max(big, p.r * (coarse ? 1.25 : 1));
      if (d < score) { score = d; best = p; }
    }
    return best;
  }

  // Is a tap on something solid that the planting brush does not know about
  // (the second island)? Its triangles are sorted into small cells once, a few
  // at a time while the browser is idle, so a tap only has to walk the cells
  // along its ray.
  const CELL = .25, cellKey = (i, j, k) => ((i + 512) * 1024 + j + 512) * 1024 + k + 512;
  const cells = new Set(), caster = new Raycaster(), ndc = new Vector2();
  let meshes = null, mesh = 0, tri = 0;
  const later = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 250 }) : f => setTimeout(f, 40);
  function sortCells(idle) {
    // anything wholly on the first island is already known to the brush
    if (!meshes) meshes = solids().filter(m => {
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      return g.boundingSphere.center.x + m.position.x + g.boundingSphere.radius > 12.5;
    });
    // never more than the browser says it can spare, so no frame runs late
    const spare = idle && idle.timeRemaining ? idle.timeRemaining() : 0;
    const end = performance.now() + Math.max(1.5, Math.min(6, spare));
    while (mesh < meshes.length && performance.now() < end) {
      const m = meshes[mesh], g = m.geometry, at = g.attributes.position, index = g.index && g.index.array;
      const count = index ? index.length : at.count, e = m.matrixWorld.elements;
      for (let stop = Math.min(count, tri + 1500); tri + 2 < stop; tri += 3) {
        let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
        for (let c = 0; c < 3; c++) {
          const v = index ? index[tri + c] : tri + c, px = at.getX(v), py = at.getY(v), pz = at.getZ(v);
          const x = e[0] * px + e[4] * py + e[8] * pz + e[12], y = e[1] * px + e[5] * py + e[9] * pz + e[13], z = e[2] * px + e[6] * py + e[10] * pz + e[14];
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
        }
        // nothing at the waterline, and no huge sheets such as the lake itself
        if (y1 < .08 || x0 < 12.5 || x1 - x0 > 6 || z1 - z0 > 6) continue;
        for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
          for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++)
            for (let k = Math.floor(z0 / CELL); k <= Math.floor(z1 / CELL); k++) cells.add(cellKey(i, j, k));
      }
      if (tri + 2 >= count) { mesh++; tri = 0; }
    }
    if (mesh < meshes.length) later(sortCells);
  }
  later(sortCells);
  const solidAt = (x, y, z) => x > 12.5 && cells.has(cellKey(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL)));
  function blocked(x, y) {
    if (!interaction) return false;
    const hit = interaction.pick(x, y);
    ndc.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2);
    caster.setFromCamera(ndc, camera);
    const { origin: o, direction: d } = caster.ray;
    if (d.y >= -1e-4) return false;
    // only the stretch of the ray between roof height and the water
    const from = Math.max(0, (10 - o.y) / d.y), to = Math.min(-o.y / d.y, hit ? hit.point.distanceTo(o) - .3 : 1e9);
    for (let t = from; t < to; t += .1) {
      const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
      if (solidAt(px, py, pz)) { onTap(probe.set(px, py, pz)); return true; }
    }
    return false;
  }
  function tap(x, y) {
    const p = nearest(x, y);
    if (p) { p.tap(x, y); return true; }
    return blocked(x, y);
  }

  let hovered = null;
  canvas.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse") return;
    hovered = e.buttons ? null : nearest(e.clientX, e.clientY);
    canvas.style.cursor = hovered ? "pointer" : "";
    tag.hidden = !hovered;
    if (hovered) { tag.textContent = hovered.name; tag.style.transform = "translate(" + (e.clientX + 14) + "px," + (e.clientY - 30) + "px)"; }
  });
  canvas.addEventListener("pointerleave", () => { tag.hidden = true; });

  // ------------------------------------------------------------- per frame
  let mood = 70, energy = 85, fish = 0, textAt = 0, last = 0, queue = "";
  const bar = name => card.querySelector('[data-m="' + name + '"]');
  function frame() {
    const now = performance.now(), dt = Math.min(.1, (now - last) / 1000 || 0);
    last = now;
    if (coarse) for (const p of PLACES) if (p.dot) {
      const w = sheet.hidden && p.at(), s = w && screen(w), key = s ? Math.round(s[0]) + "," + Math.round(s[1]) : "";
      if (key === p.key) continue;
      p.key = key; p.dot.style.display = s ? "block" : "none";
      if (s) p.dot.style.transform = "translate(" + Math.round(s[0]) + "px," + Math.round(s[1]) + "px)";
    }
    const m = man();
    if (!m) return;
    const status = m.status(), st = m.state, p = dog();
    const resting = /Resting|Sitting|Drinking|Reading|Sleeping/.test(status), playing = /Roro|flute|view|rowing|flowers|bench|tea/i.test(status);
    energy = Math.max(5, Math.min(100, energy + dt * (resting ? 1.4 : status === "Sleeping indoors" ? 3 : /Strolling|Walking/.test(status) ? -.12 : -.3)));
    mood += dt * ((playing ? .8 : (62 - mood) * .01) - (energy < 25 ? .4 : 0));
    if ((st.fish || 0) > fish) mood += 10;
    fish = st.fish || 0;
    mood = Math.max(5, Math.min(100, mood));
    if (now < textAt) return;
    textAt = now + 250;
    const now2 = card.querySelector(".play-now");
    if (now2.textContent !== status) now2.textContent = status;
    bar("mood").value = mood; bar("energy").value = energy;
    card.querySelector("[data-fish]").textContent = "Fish " + fish;
    const roro = card.querySelector(".play-roro"), thought = p ? "Roro: " + p.state.thought : "";
    if (roro.textContent !== thought) roro.textContent = thought;
    const list = (st.order ? [[-1, st.order]] : []).concat(st.orders.map((id, i) => [i, id]));
    const sig = list.join();
    if (sig !== queue) {
      queue = sig;
      card.querySelector(".play-queue").innerHTML = list.map(([i, id]) =>
        "<li" + (i < 0 ? ' class="on"' : "") + ">" + NAMES[id] + '<button type="button" data-cancel="' + i + '" aria-label="Cancel ' + NAMES[id] + '">&#10005;</button></li>').join("");
    }
    if (!sheet.hidden) refreshMenu();
    label();
  }
  label();

  return { tap, aim, frame, follow, following: () => !!mode, moving: () => !!mode || blend > .002, menu,
    sorted: () => ({ done: !!meshes && mesh >= meshes.length, mesh, meshes: meshes && meshes.length, triangles: meshes && meshes.reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0), cells: cells.size }) };
}
