// Samples the Motionlab studio's procedural seated clips into world-space
// bone matrices so scripts/build-character.py can pack them next to the GLB
// clips. The studio bakes these at load time with analytic IK (hands locked
// to their grips, feet planted on the floor or the stretcher), so the only
// faithful copy is to run the studio itself and read the rig back.
//
// sit_down is the studio's own. "row" is added here: a
// fixed-seat sculling stroke (catch, drive, release, recovery) baked by the
// same IK, injected into the studio's clip builder as it is served. The
// garden draws the oars from the hands at run time, so the blades dip and
// lift with the hands' height exactly as a lever through the oarlock.
//
//   node scripts/export-studio-clips.mjs "<studio project dir>" <out.json>
//
// Uses the studio project's own vite and playwright installs.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import path from "node:path";

const [studio, out] = process.argv.slice(2);
if (!studio || !out) throw new Error("usage: export-studio-clips.mjs <studio dir> <out.json>");
const require = createRequire(path.join(path.resolve(studio), "package.json"));
const { chromium } = require("playwright");
const PORT = 5199;

// Sculling stroke, p 0..1 = one stroke (catch 0, drive to .36, release,
// recovery). The rower faces +Z, the stern. It is authored as the oars
// move, about rowlocks placed where the garden's dinghy has them (stage
// units, rower's left; scripts/../src/isle/second-island.js rowboatParts):
// theta sweeps the oar fore/aft, the blade's height above the water sets
// its tilt, and the hands are IK-locked to the handles that follows from.
// In the garden the oar is drawn from each hand through its rowlock, so the
// blades really enter the water on the drive and clear it on the recovery.
const LOCK = { x: 0.496, y: 0.663, z: 0.284 }, WATER = 0.07, LIN = 0.42, LOUT = 1.18;
const ROW = `bakeClip("row", 3.2, fps, stage, rig, props, trackNames, (p) => {
  const b = seatedUpper(rig, Math.sin(p * Math.PI * 2) * 0.3);
  const hinge = trackValue([[0, 22], [0.08, 19], [0.36, -13], [0.44, -14], [0.6, -3], [0.84, 15], [1, 22]], p);
  const theta = trackValue([[0, 50], [0.05, 47], [0.2, 18], [0.33, -14], [0.38, -20], [0.44, -17], [0.62, 10], [0.86, 42], [1, 50]], p) * D;
  const blade = trackValue([[0, 0.03], [0.04, -0.05], [0.33, -0.05], [0.4, 0.06], [0.46, 0.12], [0.86, 0.12], [0.95, 0.07], [1, 0.03]], p);
  const phi = Math.asin((${LOCK.y} - ${WATER} - blade) / ${LOUT});
  b.Hips = [hinge * 0.3, 0, 0];
  b.Spine = [hinge * 0.25, 0, 0];
  b.Spine1 = [hinge * 0.2, 0, 0];
  b.Spine2 = [hinge * 0.18, 0, 0];
  b.Neck = [-4 - hinge * 0.4, 0, 0];
  b.Head = [-2 - hinge * 0.25, 0, 0];
  b.LeftShoulder = [0, 0, 6 + hinge * 0.2];
  b.RightShoulder = [0, 0, -6 - hinge * 0.2];
  const ik = [];
  for (const side of ["Left", "Right"]) {
    const sg = side === "Left" ? 1 : -1;
    const out = new THREE.Vector3(sg * Math.cos(phi) * Math.cos(theta), -Math.sin(phi), -Math.cos(phi) * Math.sin(theta));
    const handle = new THREE.Vector3(sg * ${LOCK.x}, ${LOCK.y}, ${LOCK.z}).addScaledVector(out, -${LIN});
    elbowPole(side, pole);
    ik.push({ side, target: handle, pole: pole.clone(), aim: new THREE.Vector3(sg * Math.cos(theta), -0.12, -Math.sin(theta)).normalize(), roll: HAND_ROLL.clone() });
  }
  return {
    b, hip: [0, s.boatHipsY - rig.measure.hipY, 0],
    legs: { L: ankleL.set(s.sitAnkleX, s.boatAnkleY, s.boatAnkleZ).clone(), R: ankleR.set(-s.sitAnkleX, s.boatAnkleY, s.boatAnkleZ).clone(), pole: KNEE_POLE },
    fingers: { L: 0.85, R: 0.85 }, eyes: [0, 0],
    boat: { pos: [0, 0, 0], rot: [0, 0, 0] }, paddle: { pos: [0, -9, 0], rot: [0, 0, 0] }, ik,
  };
})`;

const vite = spawn(process.execPath, [path.join(path.resolve(studio), "node_modules/vite/bin/vite.js"), "--port", String(PORT), "--strictPort"], {
  cwd: studio, stdio: ["ignore", "pipe", "inherit"],
});
await new Promise((ok, fail) => {
  vite.stdout.on("data", d => String(d).includes(String(PORT)) && ok());
  vite.on("exit", c => fail(new Error("vite exited " + c)));
});

const browser = await chromium.launch({ args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
  await page.route("**/src/three/human.ts*", async route => {
    const res = await route.fetch();
    let src = await res.text();
    const at = src.search(/bakeClip\(["']boat["'], boatT,/);
    if (at < 0) throw new Error("studio boat clip not found: update the row patch");
    src = src.slice(0, at) + ROW + ", " + src.slice(at);
    await route.fulfill({ response: res, body: src });
  });
  await page.goto(`http://localhost:${PORT}/tools/photograph.html`);
  await page.waitForFunction(() => window.ready || window.failure, null, { timeout: 180000 });
  const data = await page.evaluate(() => {
    if (window.failure) throw new Error(String(window.failure));
    const s = window.studio;
    s.suspend(true);
    s.setPlaying(false);
    const stage = s.stage;
    let skel = null;
    stage.traverse(o => { if (o.isSkinnedMesh && !skel) skel = o.skeleton; });
    const bones = skel.bones.filter(b => !/_Twist$/.test(b.name));
    const inv = stage.matrixWorld.clone().invert();
    const M = stage.matrixWorld.clone();
    const r = a => Math.round(a * 1e6) / 1e6;
    const result = { bones: bones.map(b => b.name), clips: {} };
    for (const name of ["sit_down", "row"]) {
      s.actions.forEach(a => a.stop());
      const act = s.actions.get(name);
      act.reset().setEffectiveWeight(1).play();
      const dur = act.getClip().duration, n = Math.round(dur * 30) + 1, frames = [];
      for (let i = 0; i < n; i++) {
        act.time = Math.min(i / 30, dur - 1e-4);
        s.mixer.update(0);
        stage.updateMatrixWorld(true);
        const f = [];
        for (const b of bones) { M.multiplyMatrices(inv, b.matrixWorld); f.push(...M.elements.map(r)); }
        frames.push(f);
      }
      result.clips[name] = { duration: dur, frames };
    }
    return result;
  });
  writeFileSync(out, JSON.stringify(data));
  console.log(`bones ${data.bones.length}; ` + Object.entries(data.clips).map(([k, c]) => `${k} ${c.duration.toFixed(2)}s/${c.frames.length}`).join(", "));
} finally {
  await browser.close();
  vite.kill();
}
