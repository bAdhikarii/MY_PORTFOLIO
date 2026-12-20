import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clamp } from "./utils";

/**
 * Loads the compressed Ready Player Me / Mixamo-rigged human avatar
 * (`./models/keeper.glb`, 67 bones + ARKit blink/smile morph targets) and
 * exposes character-space damped bone driving + real bone prop sockets.
 */

export interface AvatarPose {
  hipsOffsetY: number; // delta relative to standing rest hip height (meters)
  hipsYaw: number;
  hipsRoll: number;
  torsoX: number;
  torsoY: number;
  headX: number;
  headY: number;
  legLHipX: number;
  legRHipX: number;
  legLHipZ: number;
  legRHipZ: number;
  legLKneeX: number;
  legRKneeX: number;
  legLAnkleX: number;
  legRAnkleX: number;
  armLShX: number;
  armLShY: number;
  armLShZ: number;
  armLElX: number;
  armRShX: number;
  armRShY: number;
  armRShZ: number;
  armRElX: number;
  gripL: number; // 0..1 finger curl
  gripR: number;
  smile: number; // 0..1 facial smile morph
}

interface BoneRecord {
  bone: THREE.Object3D;
  restLocalQ: THREE.Quaternion;
  invRestWorldQ: THREE.Quaternion;
  restLocalPos: THREE.Vector3;
}

/** Skeleton measurements taken from the loaded GLB in its rest pose (metres,
 *  in keeper-root space after scaling). Used to derive IK reach & seat offsets
 *  from the real rig instead of the procedural fallback body's proportions. */
export interface RigMetrics {
  upperArmL: number;
  lowerArmL: number;
  upperArmR: number;
  lowerArmR: number;
  thighL: number;
  shinL: number;
  thighR: number;
  shinR: number;
  /** Lateral shoulder-joint offset from the spine axis (half shoulder width). */
  shoulderHalfW: number;
  /** Rest-pose shoulder height above the sole plane. */
  shoulderRestY: number;
  /** Rest-pose hip (Hips bone) height above the sole plane. */
  hipsRestY: number;
  /** Scaled overall height of the rig. */
  height: number;
}

export interface AvatarRig {
  root: THREE.Group;
  isReady: () => boolean;
  /** True once the GLB is fully visible (keeps the procedural rig in place during the fade). */
  isFadedIn: () => boolean;
  onReady: (cb: () => void) => void;
  createBoneSocket: (boneName: string, offset?: THREE.Vector3) => THREE.Group | null;
  getBoneWorldPosition: (boneName: string, out: THREE.Vector3) => boolean;
  /** Measured skeleton proportions of the loaded GLB (null until it has loaded). */
  getMetrics: () => RigMetrics | null;
  applyPose: (pose: AvatarPose, time: number, dt: number) => void;
}

const AX_X = new THREE.Vector3(1, 0, 0);
const AX_Y = new THREE.Vector3(0, 1, 0);
const AX_Z = new THREE.Vector3(0, 0, 1);

const FINGER_NAMES = ["Index", "Middle", "Ring", "Pinky"];

export function createAvatarRig(url = "./models/keeper.glb", targetHeight = 1.69): AvatarRig {
  const root = new THREE.Group();
  root.name = "keeper-glb-avatar";
  root.visible = false;

  const bones = new Map<string, BoneRecord>();
  const morphMeshes: Array<{ mesh: THREE.Mesh; dict: Record<string, number> }> = [];
  let ready = false;
  let readyCbs: Array<() => void> = [];
  let modelScale = 1;
  let baseHipsY = 0;
  let metrics: RigMetrics | null = null;

  // Measured at load: how many radians to lower Left/Right arms from A-pose to relaxed sides
  let restArmDropL = 0;
  let restArmDropR = 0;

  // Reusable scratch math (zero per-frame allocations!)
  const qChar = new THREE.Quaternion();
  const qTmp = new THREE.Quaternion();
  const qLocalDelta = new THREE.Quaternion();
  const vAxis = new THREE.Vector3();
  const vDir = new THREE.Vector3();
  const vP = new THREE.Vector3();
  const vC = new THREE.Vector3();

  // Blinking state: blinkT = elapsed seconds inside the current blink (-1 idle).
  let nextBlinkT = 2.8;
  let blinkT = -1;
  let blinkVal = 0;
  // Smile weight is damped toward the pose target so it never pops in one frame.
  let smileCur = 0.02;

  // Fade-in state: the GLB pops in after the procedural rig, so fade it in
  // smoothly over a short interval to hide the swap.
  let fadeT = 0;
  let fading = false;
  let fadeSwapped = false; // procedural rig takes over once the avatar is fully in
  const fadeMats: Array<{ mat: THREE.Material; transparent: boolean }> = [];

  function applyCharEuler(name: string, rx: number, ry: number, rz: number) {
    const rec = bones.get(name);
    if (!rec) return;
    // Compose character-space delta quaternion in Y -> X -> Z order
    qChar.identity();
    if (ry !== 0) {
      qTmp.setFromAxisAngle(AX_Y, ry);
      qChar.multiply(qTmp);
    }
    if (rx !== 0) {
      qTmp.setFromAxisAngle(AX_X, rx);
      qChar.multiply(qTmp);
    }
    if (rz !== 0) {
      qTmp.setFromAxisAngle(AX_Z, rz);
      qChar.multiply(qTmp);
    }
    // Convert character-space delta into bone's local rest axis space:
    //   deltaLocal = restWorldQ^-1 * qChar * restWorldQ
    // For axis-angle efficiency, conjugate the quaternion directly!
    qLocalDelta.copy(rec.invRestWorldQ).multiply(qChar);
    qTmp.copy(rec.invRestWorldQ).invert();
    qLocalDelta.multiply(qTmp);
    rec.bone.quaternion.copy(rec.restLocalQ).multiply(qLocalDelta);
  }

  function applyFingerCurl(side: "Left" | "Right", curl: number) {
    const amt = clamp(curl, 0, 1);
    const sign = side === "Left" ? 1 : -1;
    for (const f of FINGER_NAMES) {
      for (const seg of ["1", "2", "3"]) {
        const rec = bones.get(`${side}Hand${f}${seg}`);
        if (!rec) continue;
        // Curl inward around local Z/X depending on palm orientation — gentle curl toward palm
        vAxis.set(0, 0, sign).applyQuaternion(rec.invRestWorldQ);
        qLocalDelta.setFromAxisAngle(vAxis, amt * (seg === "1" ? 0.65 : 0.85));
        rec.bone.quaternion.copy(rec.restLocalQ).multiply(qLocalDelta);
      }
    }
    // Thumb: opposes across the palm with a tilted axis so grips read as a
    // real hand wrap instead of a four-finger mitten curl.
    for (const seg of ["1", "2", "3"]) {
      const rec = bones.get(`${side}HandThumb${seg}`);
      if (!rec) continue;
      vAxis.set(0.3 * sign, 0, sign).normalize().applyQuaternion(rec.invRestWorldQ);
      qLocalDelta.setFromAxisAngle(vAxis, amt * (seg === "1" ? 0.42 : 0.68));
      rec.bone.quaternion.copy(rec.restLocalQ).multiply(qLocalDelta);
    }
  }

  /** True once the GLB is fully faded in (safe to hide the procedural rig). */
  function isFadedIn() {
    return ready && (!fading || fadeSwapped);
  }

  function setMorph(key: string, weight: number) {
    for (const { mesh, dict } of morphMeshes) {
      const idx = dict[key];
      if (idx !== undefined && mesh.morphTargetInfluences) {
        mesh.morphTargetInfluences[idx] = weight;
      }
    }
  }

  const loader = new GLTFLoader();
  loader.load(
    url,
    (gltf) => {
      const scene = gltf.scene;
      scene.updateMatrixWorld(true);

      // Compute exact mesh height & ground soles to y = 0.000
      const box = new THREE.Box3().setFromObject(scene);
      const size = new THREE.Vector3();
      box.getSize(size);
      modelScale = size.y > 0.2 ? targetHeight / size.y : 1;
      scene.scale.setScalar(modelScale);
      scene.position.y = -box.min.y * modelScale;
      root.add(scene);
      root.updateMatrixWorld(true);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          m.frustumCulled = false;
          m.userData.pick = "keeper";
          // Collect ARKit blink/smile morph meshes
          if (m.morphTargetDictionary && m.morphTargetInfluences) {
            morphMeshes.push({ mesh: m, dict: m.morphTargetDictionary });
          }
          // Slightly soften specular sheen on clothing/skin to match the garden's warm lighting
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
              const sm = mat as THREE.MeshStandardMaterial;
              if (m.name.includes("Outfit") || m.name.includes("Hair")) {
                sm.roughness = Math.max(sm.roughness, 0.72);
              }
            }
            if (!fadeMats.some((f) => f.mat === mat)) {
              fadeMats.push({ mat, transparent: mat.transparent });
              mat.transparent = true;
              mat.opacity = 0;
              mat.needsUpdate = true;
            }
          }
        }
        if (obj.name) {
          const qW = new THREE.Quaternion();
          obj.getWorldQuaternion(qW);
          bones.set(obj.name, {
            bone: obj,
            restLocalQ: obj.quaternion.clone(),
            invRestWorldQ: qW.invert(),
            restLocalPos: obj.position.clone(),
          });
        }
      });

      const hips = bones.get("Hips");
      if (hips) baseHipsY = hips.restLocalPos.y;

      // Measure A-pose arm splay angle so resting hands hang relaxed close to hips!
      const la = bones.get("LeftArm");
      const lf = bones.get("LeftForeArm");
      if (la && lf) {
        la.bone.getWorldPosition(vP);
        lf.bone.getWorldPosition(vC);
        vDir.copy(vC).sub(vP).normalize();
        const angleFromDown = Math.atan2(vDir.x, -vDir.y); // positive if splayed outward (+X)
        restArmDropL = -Math.max(0, angleFromDown - 0.14);
      }
      const ra = bones.get("RightArm");
      const rf = bones.get("RightForeArm");
      if (ra && rf) {
        ra.bone.getWorldPosition(vP);
        rf.bone.getWorldPosition(vC);
        vDir.copy(vC).sub(vP).normalize();
        const angleFromDown = Math.atan2(-vDir.x, -vDir.y); // positive if splayed outward (-X)
        restArmDropR = Math.max(0, angleFromDown - 0.14);
      }

      // Measure the real skeleton (keeper-root space, scaled world metres).
      // All bone positions are converted through root.worldToLocal so the
      // result is independent of where the keeper happens to be standing.
      {
        root.updateMatrixWorld(true);
        const gp = (name: string, out: THREE.Vector3) => {
          const rec = bones.get(name);
          if (!rec) return false;
          rec.bone.getWorldPosition(out);
          root.worldToLocal(out);
          return true;
        };
        const p0 = new THREE.Vector3();
        const p1 = new THREE.Vector3();
        const p2 = new THREE.Vector3();
        const chain = (aName: string, bName: string, cName: string) => {
          const okA = gp(aName, p0);
          const okB = gp(bName, p1);
          const okC = gp(cName, p2);
          return {
            l1: okA && okB ? p0.distanceTo(p1) : 0,
            l2: okB && okC ? p1.distanceTo(p2) : 0,
          };
        };
        const armL = chain("LeftArm", "LeftForeArm", "LeftHand");
        const armR = chain("RightArm", "RightForeArm", "RightHand");
        const legL = chain("LeftUpLeg", "LeftLeg", "LeftFoot");
        const legR = chain("RightUpLeg", "RightLeg", "RightFoot");
        const okLA = gp("LeftArm", p0);
        const okRA = gp("RightArm", p1);
        const shoulderHalfW = okLA && okRA ? Math.abs(p1.x - p0.x) * 0.5 : 0.228;
        const shoulderRestY = okLA && okRA ? (p0.y + p1.y) * 0.5 : 0;
        const okHips = gp("Hips", p2);
        metrics = {
          upperArmL: armL.l1 || 0.295,
          lowerArmL: armL.l2 || 0.295,
          upperArmR: armR.l1 || 0.295,
          lowerArmR: armR.l2 || 0.295,
          thighL: legL.l1 || 0.41,
          shinL: legL.l2 || 0.38,
          thighR: legR.l1 || 0.41,
          shinR: legR.l2 || 0.38,
          shoulderHalfW: shoulderHalfW || 0.228,
          shoulderRestY,
          hipsRestY: okHips ? p2.y : baseHipsY,
          height: targetHeight,
        };
      }

      ready = true;
      fadeT = 0;
      fading = true;
      root.visible = true;
      for (const cb of readyCbs) cb();
      readyCbs = [];
    },
    undefined,
    (err) => {
      console.warn("[avatarRig] Failed to load keeper.glb — staying on procedural rig.", err);
    }
  );

  /** Creates a child socket aligned to character-space (+Z forward, +Y up, meter scale) inside any GLB bone. */
  function createBoneSocket(boneName: string, offset?: THREE.Vector3): THREE.Group | null {
    const rec = bones.get(boneName);
    if (!rec) return null;
    const socket = new THREE.Group();
    socket.name = `socket-${boneName}`;
    // Cancel bone's rest world rotation so attached props sit upright (+Y) facing forward (+Z)
    socket.quaternion.copy(rec.invRestWorldQ);
    socket.scale.setScalar(1 / modelScale);
    if (offset) {
      socket.position.copy(offset).multiplyScalar(1 / modelScale).applyQuaternion(rec.invRestWorldQ);
    }
    rec.bone.add(socket);
    return socket;
  }

  function getBoneWorldPosition(boneName: string, out: THREE.Vector3): boolean {
    const rec = bones.get(boneName);
    if (!rec) return false;
    rec.bone.getWorldPosition(out);
    return true;
  }

  function applyPose(pose: AvatarPose, time: number, dt: number) {
    if (!ready) return;
    if (fading) {
      fadeT = Math.min(1, fadeT + dt / 0.7);
      const k = fadeT * fadeT * (3 - 2 * fadeT);
      for (const f of fadeMats) {
        (f.mat as THREE.MeshStandardMaterial).opacity = k;
      }
      if (fadeT >= 1) {
        fading = false;
        fadeSwapped = true;
        for (const f of fadeMats) {
          f.mat.opacity = 1;
          f.mat.transparent = f.transparent;
          f.mat.needsUpdate = true;
        }
      }
    }

    // 1. Hips position offset (walking bob, stair crouch, veranda sitting!)
    const hips = bones.get("Hips");
    if (hips) {
      hips.bone.position.y = baseHipsY + pose.hipsOffsetY / modelScale;
    }
    applyCharEuler("Hips", 0, pose.hipsYaw, pose.hipsRoll);

    // 2. Spine distributed smoothly across 3 vertebrae for natural organic posture!
    applyCharEuler("Spine", pose.torsoX * 0.35, pose.torsoY * 0.3, 0);
    applyCharEuler("Spine1", pose.torsoX * 0.35, pose.torsoY * 0.35, 0);
    applyCharEuler("Spine2", pose.torsoX * 0.3, pose.torsoY * 0.35, 0);

    // 3. Neck + Head gaze tracking
    applyCharEuler("Neck", pose.headX * 0.4, pose.headY * 0.35, 0);
    applyCharEuler("Head", pose.headX * 0.6, pose.headY * 0.65, 0);

    // 4. Legs (character-space X: negative = forward swing, positive = backward/knee bend)
    applyCharEuler("LeftUpLeg", pose.legLHipX, 0, pose.legLHipZ);
    applyCharEuler("RightUpLeg", pose.legRHipX, 0, pose.legRHipZ);
    applyCharEuler("LeftLeg", pose.legLKneeX, 0, 0);
    applyCharEuler("RightLeg", pose.legRKneeX, 0, 0);
    applyCharEuler("LeftFoot", pose.legLAnkleX, 0, 0);
    applyCharEuler("RightFoot", pose.legRAnkleX, 0, 0);
    // Toe joints roll through toe-off: as the ankle plantar-flexes (negative),
    // the toes bend up against the ground; on heel strike they relax flat.
    applyCharEuler("LeftToeBase", clamp(-pose.legLAnkleX * 0.9, -0.08, 0.45), 0, 0);
    applyCharEuler("RightToeBase", clamp(-pose.legRAnkleX * 0.9, -0.08, 0.45), 0, 0);

    // 5. Arms (relaxed A-pose correction baked in cleanly!)
    // Clavicles follow arm elevation: the shoulder lifts slightly as the arm
    // raises (wave, rowing pull, lantern hold) instead of the arm pivoting on
    // a frozen shoulder girdle.
    const liftL = clamp(-pose.armLShX * 0.16, -0.05, 0.24);
    const liftR = clamp(-pose.armRShX * 0.16, -0.05, 0.24);
    applyCharEuler("LeftShoulder", 0, 0, -liftL);
    applyCharEuler("RightShoulder", 0, 0, liftR);
    applyCharEuler("LeftArm", pose.armLShX, pose.armLShY, restArmDropL + pose.armLShZ * 0.6);
    applyCharEuler("RightArm", pose.armRShX, pose.armRShY, restArmDropR + pose.armRShZ * 0.6);
    applyCharEuler("LeftForeArm", pose.armLElX, 0, 0);
    applyCharEuler("RightForeArm", pose.armRElX, 0, 0);

    // 6. Real finger curls for gripping oar, rod, ladle, broom, firewood, teacup!
    applyFingerCurl("Left", pose.gripL);
    applyFingerCurl("Right", pose.gripR);

    // 7. Natural eye blink envelope + damped, slightly asymmetric smile morphs.
    //    Old code snapped the lids shut in a single frame and popped the smile
    //    from 0.1 to 0.9 instantly. Now: fast close (~55 ms) -> short hold ->
    //    slower open (~160 ms), with an occasional quick double-blink.
    if (blinkT < 0) {
      if (time >= nextBlinkT) {
        blinkT = 0;
        nextBlinkT = time + 2.9 + ((Math.sin(time * 13.7) * 0.5 + 0.5) * 2.4);
      }
    }
    if (blinkT >= 0) {
      blinkT += dt;
      const CLOSE = 0.055;
      const HOLD = 0.03;
      const OPEN = 0.16;
      const DUR = CLOSE + HOLD + OPEN;
      if (blinkT >= DUR) {
        blinkT = -1;
        blinkVal = 0;
        // ~18% deterministic chance of a quick follow-up blink.
        if (Math.sin(time * 91.7 + 1.3) * 0.5 + 0.5 > 0.82) {
          nextBlinkT = time + 0.13 + ((Math.sin(time * 53.3) * 0.5 + 0.5) * 0.1);
        }
      } else if (blinkT < CLOSE) {
        const k = blinkT / CLOSE;
        blinkVal = k * k * (3 - 2 * k);
      } else if (blinkT < CLOSE + HOLD) {
        blinkVal = 1;
      } else {
        const k = (blinkT - CLOSE - HOLD) / OPEN;
        blinkVal = 1 - k * k * (3 - 2 * k);
      }
    }
    setMorph("eyeBlinkLeft", blinkVal);
    setMorph("eyeBlinkRight", blinkVal);
    smileCur += (clamp(pose.smile, 0, 1) - smileCur) * (1 - Math.exp(-6.5 * dt));
    setMorph("mouthSmile", smileCur * 0.85);
    setMorph("mouthSmileLeft", smileCur);
    setMorph("mouthSmileRight", smileCur * 0.88);
  }

  return {
    root,
    isReady: () => ready,
    isFadedIn,
    onReady: (cb) => {
      if (ready) cb();
      else readyCbs.push(cb);
    },
    createBoneSocket,
    getBoneWorldPosition,
    getMetrics: () => metrics,
    applyPose,
  };
}
