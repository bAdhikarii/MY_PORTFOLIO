import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import { attribute, cameraPosition, positionWorld, uv, varying, wgslFn } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { CAMERA_ONLY, SEA_LEVEL } from './config/constants';
import { SURFACE_NOISE, type Shoreline } from './headland';
import { type Lighting, WEATHER_LIGHT } from './lighting';
import { DT, MEMORY, type Surf } from './surf';

export const PLUME_LIGHT = `
fn airborne(eye:vec3f,p:vec3f,key:vec4f,turbidity:f32,exposed:f32)->vec3f{
  let L=illuminant(key);
  let r=normalize(p-eye);
  let f=max(0.,dot(r,L));
  let shine=pow(f,13.);
  let crest=smoothstep(-1.,9.,p.y-(${SEA_LEVEL}));
  let blue=vec3f(.52,.692,.871)*(.73+.389*turbidity);
  let scatter=vec3f(.513,.568,.553)*(.41+.65*crest);
  let gold=mix(vec3f(1.94,1.37,.76),vec3f(1.75,2.27,3.03),lunar(key))*shine*(.314+.89*turbidity);
  return skylightColor((blue+scatter+gold*exposed)*(.75+.31*crest),key);
}
${WEATHER_LIGHT}`;

const SHEET_LIFETIME = 0.421;

// Successive launch fronts form one connected sheet along each open span.
// When it stretches beyond its initial surface density it tears into spray.
const sheet = wgslFn(`
fn curtain(site:vec4f,id:vec2f,ends:vec2f,impacts:texture_2d<f32>,slot:f32,phase:f32,fill:f32,wind:f32)->vec4f {
  let row=i32(slot-id.y+${MEMORY}.)%${MEMORY};
  let index=i32(id.x);
  let left=textureLoad(impacts,vec2i(i32(ends.x),row),0);
  let right=textureLoad(impacts,vec2i(i32(ends.y),row),0);
  let current=textureLoad(impacts,vec2i(index,row),0);
  let last=textureLoad(impacts,vec2i(index,(row+${MEMORY}-1)%${MEMORY}),0);
  let event=.431*current+.215*(left+right)+.139*last;
  let age=(id.y+phase)*${DT};
  let n=site.zw;
  let side=vec2f(n.y,-n.x);
  let kick=sin(dot(site.xy,vec2f(1.37,.48)))+.21*sin(id.x*1.967);
  let force=event.y;
  let speed=(1.46+force*13.6)*(1.+.077*kick);
  let rise=age*(speed-4.905*age);
  let head=event.x+rise-.54;
  let seaward=.95+age*(.53+force*(1.94+.471*kick));
  let parallel=-.36*event.w+.49*kick;
  let drift=age*(side*parallel+age*wind*vec2f(1.72,.71));
  let p=site.xy+n*seaward+drift;
  let spread=abs(left.xy-event.xy)+abs(right.xy-event.xy);
  let stretch=dot(spread,vec2f(.5,age*7.));
  let cohesion=1.-smoothstep(.16,1.17,stretch);
  let support=smoothstep(.044,.35,min(current.y,.5*(left.y+right.y)));
  let end=step(1.5,ends.y-ends.x);
  let density=cohesion*support*end*(1.-smoothstep(.092,${SHEET_LIFETIME},age))*step(id.y+1.,fill);
  return vec4f(p.x,head+(${SEA_LEVEL}),p.y,density);
}`);

const tear = wgslFn(`
fn cascade(eye:vec3f,p:vec3f,id:vec2f,density:f32,phase:f32,key:vec4f,exposed:f32)->vec4f{
  let q=vec2f(id.x*1.86,(id.y+phase)*.942);
  let small=weathering(1.78*q+sin(q*.84));
  let tatter=weathering(q+small*.97);
  let veil=smoothstep(.34,.86,tatter+.71*(small-.5)+density*.197);
  let scatter=airborne(eye,p,key,tatter,exposed)*(.426+.768*small);
  return vec4f(scatter,veil*smoothstep(.061,.756,density)*.498);
}
${SURFACE_NOISE}
${PLUME_LIGHT}`);

export function sheets(ctx: ThreeWebGPUContext, lighting: Lighting, shore: Shoreline, surf: Surf) {
  const indices: number[] = [];
  const rows = Math.ceil(SHEET_LIFETIME / DT) + 1;
  const position = new Float32Array(surf.count * rows * 3);
  const coords = new Float32Array(surf.count * rows * 2);
  const neighbours = new Float32Array(surf.count * rows * 2);
  const contact = new Float32Array(surf.count * rows * 4);
  let i = 0;
  for (const group of shore.runs) {
    for (let j = 0; j < group.length; j++, i++) {
      for (let a = 0; a < rows; a++) {
        const offset = i * rows + a;
        const pt = group[j]!;
        position.set([pt[0], SEA_LEVEL, pt[1]], offset * 3);
        coords.set([i, a], offset * 2);
        neighbours.set([j > 0 ? i - 1 : i, j < group.length - 1 ? i + 1 : i], offset * 2);
        contact.set(pt, offset * 4);
        if (a > 0 && j > 0)
          indices.push(
            offset,
            offset - 1,
            offset - rows,
            offset - rows,
            offset - 1,
            offset - rows - 1,
          );
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(coords, 2));
  geometry.setAttribute('neighbours', new THREE.BufferAttribute(neighbours, 2));
  geometry.setAttribute('shorePoint', new THREE.BufferAttribute(contact, 4));
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.forceSinglePass = true;
  mat.name = 'Breaking sheets';
  const v = sheet(
    attribute('shorePoint', 'vec4'),
    uv(),
    attribute('neighbours', 'vec2'),
    surf.impacts,
    surf.slot,
    surf.phase,
    surf.fill,
    lighting.wind,
  ) as THREE.Node<'vec4'>;
  mat.positionNode = v.xyz;
  mat.fragmentNode = tear(
    cameraPosition,
    positionWorld,
    uv(),
    varying(v.w),
    surf.phase,
    lighting.light,
    lighting.direct,
  ) as THREE.Node<'vec4'>;
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.frustumCulled = false;
  mesh.layers.set(CAMERA_ONLY);
  mesh.renderOrder = 0.3;
  ctx.scene.add(mesh);
  return mesh;
}
