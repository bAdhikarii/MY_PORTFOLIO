import {
  abs,
  cameraPosition,
  clamp,
  dot,
  float,
  mix,
  mx_fractal_noise_float,
  normalize,
  positionWorld,
  pow,
  reflector,
  screenUV,
  sin,
  smoothstep,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { FloatUniformNode, TrackDisposable } from '../../types';
import type { TokyoArchitectureKit } from './architecture-kit';
import type { TokyoRoadMaterials } from './road-materials';

export function addTokyoStreetSurface(
  streetGroup: THREE.Group,
  mats: TokyoRoadMaterials,
  archKit: TokyoArchitectureKit,
  uRealmTime: FloatUniformNode,
  track: TrackDisposable,
): { roadMirrorMesh: THREE.Mesh; guardWhiteMat: THREE.MeshStandardMaterial } {
  const { roadMat, crossRoadMat, sidewalkMat } = mats;
  const darkSteelMat = archKit.darkSteelMat;

  const curbMat = track(
    new THREE.MeshStandardMaterial({ color: '#4c5564', roughness: 0.56, metalness: 0.08 }),
  );
  const tactileCurbMat = track(
    new THREE.MeshStandardMaterial({ color: '#d4a624', roughness: 0.52, metalness: 0.06 }),
  );
  const guardWhiteMat = track(
    new THREE.MeshStandardMaterial({ color: '#d8e0ea', roughness: 0.3, metalness: 0.38 }),
  );

  // Extended approach wet street (`z = +5.4` to `-17.6`) meeting an extra-wide perpendicular Tokyo T-junction cross-avenue!
  const roadGeo = track(new THREE.PlaneGeometry(7.8, 23.0));
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, -0.01, -6.1);
  road.receiveShadow = true;
  streetGroup.add(road);

  // Extra-wide dark wet urban ground apron beneath distant blocks so zero void EVER peeks under any skyline gap
  const urbanApron = new THREE.Mesh(
    track(new THREE.PlaneGeometry(180.0, 140.0)),
    track(new THREE.MeshStandardMaterial({ color: '#090e16', roughness: 0.72, metalness: 0.14 })),
  );
  urbanApron.rotation.x = -Math.PI / 2;
  urbanApron.position.set(0, -0.06, -40.0);
  streetGroup.add(urbanApron);

  // Extra-wide perpendicular Tokyo cross-avenue (`x ∈ [-64, +64]`, `z ∈ [-25.9, -17.5]`) — ZERO visible road cutoffs!
  const crossRoadGeo = track(new THREE.PlaneGeometry(128.0, 8.4));
  const crossRoad = new THREE.Mesh(crossRoadGeo, crossRoadMat);
  crossRoad.rotation.x = -Math.PI / 2;
  crossRoad.position.set(0, -0.009, -21.7);
  crossRoad.receiveShadow = true;
  streetGroup.add(crossRoad);

  // True 1:1 Real-Time `TSL reflector()` Wet-Asphalt Neon Puddle Reflections across BOTH Approach & Wide Cross-Avenue!
  const tokyoRoadRefl = reflector({ resolutionScale: 0.35, bounces: false });
  track(tokyoRoadRefl);
  const roadMirrorMat = track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
    }),
  );
  {
    const wp = positionWorld;
    const viewDir = normalize(cameraPosition.sub(wp));
    const puddleNoise = mx_fractal_noise_float(
      vec3(wp.x.mul(0.42).add(1.7), wp.z.mul(0.32).sub(0.9), float(1.3)),
      3,
      2.05,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const microRip = mx_fractal_noise_float(
      vec3(wp.x.mul(6.2), wp.z.mul(6.2).add(uRealmTime.mul(0.55)), uRealmTime.mul(0.4)),
      2,
      2.1,
      0.5,
    );
    const rainRip = sin(wp.z.mul(5.8).add(uRealmTime.mul(3.1)).add(wp.x.mul(3.4))).mul(0.0045);
    const uvOff = vec2(microRip.mul(0.0065).add(rainRip), microRip.mul(0.009).sub(rainRip));
    tokyoRoadRefl.uvNode = clamp(
      screenUV.flipX().add(uvOff),
      vec2(0.002, 0.002),
      vec2(0.998, 0.998),
    );

    const ndotv = clamp(dot(vec3(0, 1, 0), viewDir), float(0.04), float(1.0));
    const fresnel = mix(float(0.32), float(0.92), pow(float(1.0).sub(ndotv), float(2.1)));
    const wetSheen = smoothstep(float(0.28), float(0.74), puddleNoise).mul(0.72).add(0.28);

    // Exact T-shaped roadway mask covering full approach + wide cross-avenue (`|x| < 56`)
    const inApproach = smoothstep(float(3.2), float(3.78), abs(wp.x))
      .oneMinus()
      .mul(smoothstep(float(-17.9), float(-17.3), wp.z));
    const inCrossAve = smoothstep(float(-17.8), float(-17.2), wp.z)
      .oneMinus()
      .mul(smoothstep(float(-25.8), float(-25.1), wp.z))
      .mul(smoothstep(float(46.0), float(58.0), abs(wp.x)).oneMinus());
    const tRoadMask = clamp(inApproach.add(inCrossAve), float(0), float(1));

    const reflRgb = clamp(tokyoRoadRefl.rgb.mul(0.82), vec3(0, 0, 0), vec3(1.45, 1.45, 1.45));
    roadMirrorMat.colorNode = reflRgb;
    roadMirrorMat.opacityNode = fresnel.mul(wetSheen).mul(tRoadMask).mul(0.42);
  }
  const roadMirrorMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(120.0, 32.0)), roadMirrorMat);
  roadMirrorMesh.rotation.x = -Math.PI / 2;
  roadMirrorMesh.position.set(0, 0.001, -10.0);
  roadMirrorMesh.renderOrder = 1;
  roadMirrorMesh.add(tokyoRoadRefl.target);
  streetGroup.add(roadMirrorMesh);

  // Detailed Rough Cast-Iron Tokyo Manhole Covers & Curbside Storm Drain Grates (ZERO mirror-red flat disc!)
  const manholeIronMat = track(
    new THREE.MeshStandardMaterial({
      color: '#22262d',
      roughness: 0.84,
      metalness: 0.34,
    }),
  );
  const manholeBezelMat = track(
    new THREE.MeshStandardMaterial({
      color: '#343a44',
      roughness: 0.72,
      metalness: 0.46,
    }),
  );
  const manholeGeo = track(new THREE.CylinderGeometry(0.37, 0.39, 0.016, 24));
  const manholeRingGeo = track(new THREE.TorusGeometry(0.365, 0.012, 8, 24));
  const manholeInnerRingGeo = track(new THREE.TorusGeometry(0.22, 0.008, 6, 20));
  manholeRingGeo.rotateX(Math.PI / 2);
  manholeInnerRingGeo.rotateX(Math.PI / 2);
  for (const [mx, mz] of [
    [-1.45, -3.4],
    [1.65, -9.2],
    [-1.2, -13.6],
    [-8.5, -20.4],
    [9.2, -22.8],
  ] as const) {
    const mh = new THREE.Mesh(manholeGeo, manholeIronMat);
    mh.position.set(mx, 0.002, mz);
    streetGroup.add(mh);
    const mr = new THREE.Mesh(manholeRingGeo, manholeBezelMat);
    mr.position.set(mx, 0.009, mz);
    streetGroup.add(mr);
    const mir = new THREE.Mesh(manholeInnerRingGeo, manholeBezelMat);
    mir.position.set(mx, 0.01, mz);
    streetGroup.add(mir);
  }

  const grateGeo = track(new THREE.BoxGeometry(0.42, 0.024, 0.76));
  const swGeo = track(new THREE.BoxGeometry(3.8, 0.18, 23.0));
  const curbGeo = track(new THREE.BoxGeometry(0.18, 0.2, 23.0));
  const tactileGeo = track(new THREE.BoxGeometry(0.38, 0.02, 3.1));
  const postGeo = track(new THREE.CylinderGeometry(0.032, 0.034, 0.86, 14));
  const postCapGeo = track(new THREE.SphereGeometry(0.036, 12, 10));
  const railBarGeo = track(new THREE.BoxGeometry(0.052, 0.062, 2.2));
  const railBarXGeo = track(new THREE.BoxGeometry(2.2, 0.062, 0.052));

  for (const side of [-1, 1]) {
    const sw = new THREE.Mesh(swGeo, sidewalkMat);
    sw.position.set(side * 5.7, 0.08, -6.0);
    sw.receiveShadow = true;
    streetGroup.add(sw);

    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.position.set(side * 3.85, 0.09, -6.0);
    curb.receiveShadow = true;
    streetGroup.add(curb);

    // Yellow Japanese tactile paving (`点字ブロック`) right at the 3.1m zebra crosswalk curb entry (`z = -15.90`)!
    const tac = new THREE.Mesh(tactileGeo, tactileCurbMat);
    tac.position.set(side * 4.18, 0.175, -15.9);
    streetGroup.add(tac);

    // Extra-wide corner return sidewalk & curb extending far down both cross-avenue wings (`|x| = 7.6..64`)
    const cornerSw = new THREE.Mesh(track(new THREE.BoxGeometry(58.0, 0.18, 3.6)), sidewalkMat);
    cornerSw.position.set(side * 35.0, 0.08, -15.7);
    cornerSw.receiveShadow = true;
    streetGroup.add(cornerSw);
    const cornerCurb = new THREE.Mesh(track(new THREE.BoxGeometry(60.2, 0.2, 0.18)), curbMat);
    cornerCurb.position.set(side * 33.9, 0.09, -17.5);
    streetGroup.add(cornerCurb);

    for (let gz = -2.8; gz >= -13.0; gz -= 5.0) {
      const gr = new THREE.Mesh(grateGeo, darkSteelMat);
      gr.position.set(side * 3.45, 0.002, gz);
      streetGroup.add(gr);
    }

    // Approach white pedestrian guardrails (`ガードレール`) opening cleanly before the zebra crosswalk (`z = -14.35`)
    for (let z = 0.0; z >= -13.4; z -= 2.2) {
      const post = new THREE.Mesh(postGeo, guardWhiteMat);
      post.position.set(side * 3.96, 0.56, z);
      streetGroup.add(post);
      const cap = new THREE.Mesh(postCapGeo, guardWhiteMat);
      cap.position.set(side * 3.96, 0.99, z);
      streetGroup.add(cap);
      if (z > -13.1) {
        for (const ry of [0.84, 0.52]) {
          const bar = new THREE.Mesh(railBarGeo, guardWhiteMat);
          bar.position.set(side * 3.96, ry, z - 1.1);
          streetGroup.add(bar);
        }
      }
    }

    // Cross-avenue near-side pedestrian guardrails running along `z = -17.28`
    for (let gx = 5.4; gx <= 34.0; gx += 2.2) {
      const xPos = side * gx;
      const post = new THREE.Mesh(postGeo, guardWhiteMat);
      post.position.set(xPos, 0.56, -17.28);
      streetGroup.add(post);
      const cap = new THREE.Mesh(postCapGeo, guardWhiteMat);
      cap.position.set(xPos, 0.99, -17.28);
      streetGroup.add(cap);
      if (gx < 33.8) {
        for (const ry of [0.84, 0.52]) {
          const bar = new THREE.Mesh(railBarXGeo, guardWhiteMat);
          bar.position.set(xPos + side * 1.1, ry, -17.28);
          streetGroup.add(bar);
        }
      }
    }
  }

  // Far Sidewalk, Granite Curb & White Pedestrian Guardrail across the full `128m` FAR side of the cross-avenue!
  const farSw = new THREE.Mesh(track(new THREE.BoxGeometry(128.0, 0.18, 4.4)), sidewalkMat);
  farSw.position.set(0, 0.08, -28.0);
  farSw.receiveShadow = true;
  streetGroup.add(farSw);
  const farCurb = new THREE.Mesh(track(new THREE.BoxGeometry(128.0, 0.2, 0.18)), curbMat);
  farCurb.position.set(0, 0.09, -25.82);
  streetGroup.add(farCurb);

  for (const side of [-1, 1]) {
    for (let gx = 2.6; gx <= 37.8; gx += 2.2) {
      const xPos = side * gx;
      const post = new THREE.Mesh(postGeo, guardWhiteMat);
      post.position.set(xPos, 0.56, -26.02);
      streetGroup.add(post);
      const cap = new THREE.Mesh(postCapGeo, guardWhiteMat);
      cap.position.set(xPos, 0.99, -26.02);
      streetGroup.add(cap);
      if (gx < 37.5) {
        for (const ry of [0.84, 0.52]) {
          const bar = new THREE.Mesh(railBarXGeo, guardWhiteMat);
          bar.position.set(xPos + side * 1.1, ry, -26.02);
          streetGroup.add(bar);
        }
      }
    }
  }

  return { roadMirrorMesh, guardWhiteMat };
}
