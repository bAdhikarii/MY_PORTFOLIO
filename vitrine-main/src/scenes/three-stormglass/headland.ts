import { withBaseUrl } from '@app/paths';
import { loadCompressedGLB } from '@engine/three/asset-loader';
import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import {
  attribute,
  cameraPosition,
  normalWorld,
  positionWorld,
  sampler,
  texture,
  wgslFn,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { ASSETS, CAMERA_ONLY, SEA_LEVEL } from './config/constants';
import { BEAM, type Lighting, WEATHER_LIGHT } from './lighting';
import type { Surf } from './surf';
import { COAST_FILM } from './coast-film';
import { CLOUDS } from './sky';
import { finishTower } from './tower';

export const SURFACE_NOISE = `
fn gritHash(k:vec2f)->f32 {
  let p=fract(k.xyx*vec3f(.11369,.13787,.10723));
  let q=p+dot(p.zxy+19.217,p.yxz);
  return fract((q.x+q.y)*q.z);
}
fn grain2(p:vec2f)->f32{
  let k=floor(p);
  let f=fract(p);
  let g=f*f*(3.-2.*f);
  let a=mix(gritHash(k),gritHash(k+vec2f(1.,0.)),g.x);
  let b=mix(gritHash(k+vec2f(0.,1.)),gritHash(k+vec2f(1.,1.)),g.x);
  return mix(a,b,g.y);
}
fn weathering(p:vec2f)->f32{
  let turn=mat2x2f(1.622,1.331,-1.331,1.622);
  let a=turn*p+2.48;
  let b=turn*a-14.7;
  return grain2(p)*.56+grain2(a)*.286+grain2(b)*.154;
}`;

export const BED = `
fn sounding(bed:texture_2d<f32>,b:sampler,p:vec2f)->vec2f {
  let st=p/288.+.5;
  let f=textureSampleLevel(bed,b,st,0.).xy;
  let inside=1.-smoothstep(132.,144.,max(abs(p.x),abs(p.y)));
  return mix(vec2f(36.,-18.),vec2f((f.r-.5)*72.,f.g*38.-18.),inside);
}`;

const gneiss = wgslFn(`
fn gneiss(p:vec3f,eye:vec3f,Ng:vec3f,visibility:vec4f,key:vec4f,m:vec4f,exposed:f32,
   cloudTime:f32,sky:texture_2d<f32>,cs:sampler,film:texture_2d<f32>,prior:texture_2d<f32>,phase:f32,fs:sampler)->vec3f {
  let L=illuminant(key);
  let d=normalize(p-eye);
  let h=p.y-(${SEA_LEVEL});
  let dist=length(p-eye);
  let positionScale=pow(max(1.,length(p.xz)*.007),.34);
  let v=p/positionScale;
  let dx=dpdx(p);
  let dy=dpdy(p);
  let face=cross(dy,dx);
  let projected=face*inverseSqrt(max(1.e-19,dot(face,face)));
  let up=normalize(mix(Ng,projected*sign(dot(Ng,projected)),.735));
  let f=vec2f(.815*v.x+.58*v.z-.276*v.y,v.y+.125*v.z-.33*v.x);
  let side=vec2f(.76*v.z-.73*v.x+.204*v.y,v.y+.21*v.x-.12*v.z);
  let block=weathering(f*vec2f(.44,.176)+31.5);
  let layer=weathering(.41*side+block*1.35);
  let foliation=dot(v,vec3f(-.225,1.,-.166))+.75*block+.3*layer;
  let seam=grain2(vec2f(side.x*.81,foliation*2.46));
  let vein=grain2(vec2f(side.x*1.71,foliation*7.4)+layer*3.45);
  let joint=abs(fract(f.x*.783-.35*f.y+.226*layer+.085*seam+.033*vein)-.5);
  let split=abs(fract(foliation*1.79+.056*seam+.098*vein)-.5);
  let chip=1.-smoothstep(.006,.094,min(joint,split));
  let quartz=pow(max(.0,1.-abs(seam-.54)),39.);
  let grain=weathering(f*4.72+vec2f(layer,block));
  let fissure=weathering(side*vec2f(3.12,1.82));
  let stratum=clamp(.23+1.71*(layer-.4)+1.1*(block-.59)+.83*(seam-.37)+grain*.41-.28,.0,1.);
  let mineral=mix(vec3f(.017,.019,.022),vec3f(.139,.123,.1),stratum);
  let coarse=weathering(.047*p.xz+vec2f(.023,-.041)*p.y);
  let grass=smoothstep(.47,.93,up.y+.81*(grain-.5)+.37*(coarse-.31))*smoothstep(8.,33.,h)*smoothstep(132.,227.,dist);
  let herb=mix(vec3f(.064,.072,.026),vec3f(.36,.228,.059),coarse*coarse+layer*.25);
  let brine=smoothstep(.46,.845,grain+.441*(block-.37));
  let stone=mix(mineral+vec3f(.167,.166,.145)*quartz*brine,herb,grass);
  let damp=1.-smoothstep(-1.,3.7,h+1.86*(fissure-.5));
  let chips=vec2f(f.x+.26*f.y,side.x+.47*side.y)+.033*vec2f(seam,vein);
  let pixels=max(length(dx),length(dy));
  let flakes=mix(grain2(chips*27.1),.5,smoothstep(.016,.051,pixels));
  let grit=mix(grain2(72.91*chips),.5,smoothstep(.006,.019,pixels));
  let gravel=grain2(f*17.31+seam*1.24);
  let mica=clamp(.71*(flakes-.5)+.59*(grit-.5)+.33*(gravel-.5),-.43,.61);
  let step=1.-smoothstep(.06,.42,max(length(dx),length(dy)));
  let crack=chip*step*(.4+.6*layer)*(1.-grass);
  let rough=clamp(.85+1.31*(grain-.484)+.836*(vein-.5)+.74*(gravel-.5),.24,1.58);
  let base=stone*rough*(.63+.69*fissure)*(1.-.31*damp)*(1.-.67*crack)*(1.+mica);
  let detail=(.074*seam+.101*fissure+.062*vein+.048*grain+.019*gravel+.012*mica-.071*crack)*step;
  let s=cross(dy,up);
  let t=cross(up,dx);
  let det=dot(dx,s);
  let relief=sign(det)*(dpdx(detail)*s+dpdy(detail)*t)/max(.00001,abs(det));
  let n=normalize(up-.913*clamp(relief,vec3f(-.82),vec3f(.82))+.258*vec3f(fissure-.5,grain-.5,seam-.5));
  let cosL=max(.0,dot(n,L));
  let cosV=max(.0,dot(-d,n));
  let H=normalize(L-d);
  let facing=max(.0,dot(n,H));
  let F=.037+.963*pow(1.-cosV,5.);
  let reflection=reflect(d,n);
  let direct=mix(visibility.g,visibility.a,lunar(key))*cosL*exposed;
  let skyGlow=(.045+visibility.r*1.21)*vec3f(.617,.795,1.017);
  let lunarFill=vec3f(.71,.858,1.)*(.48+.755*exposed)*(.132+visibility.r);
  let skylight=skyGlow+lunar(key)*lunarFill;
  let bounce=vec3f(.016,.043,.065)*visibility.b*(.4+max(.0,-n.y));
  let tint=vec3f(1.,.732,.448);
  let gleam=tint*(.154+.551*damp)*pow(facing,42.+damp*31.)*F*(1.-grass);
  let wet=vec3f(.37,.531,.685)*F*smoothstep(.086,.478,reflection.y)*(.136+.28*damp)*(1.-.81*crack);
  let stoneLight=base*(skylight+bounce)+(base*tint*2.92+gleam*3.8)*direct*mix(vec3f(1.),vec3f(1.22,1.93,3.322),lunar(key))+wet*visibility.r;
  let rgb=stoneLight*(.14+.86*visibility.b);
  let vapor=exp(-max(0.,h)*.213);
  let fog=pow(max(key.y,.1),.61);
  let mist=exp(-max(0.,h)*.073);
  let amount=fog*(.000681*dist+.00041*max(0.,dist-172.)+.077*vapor*(.39+layer)+.00223*mist*max(0.,dist-112.));
  let veil=horizonMist(d,L,lunar(key))*(.281+.104*smoothstep(238.,730.,dist)+vapor*.29+mist*.115)*exp(-.0037*max(h,0.));
  let falls=saltWater(rgb,p,eye,up,n,crack,pixels,visibility,
     mix(visibility.g,visibility.a,lunar(key))*exposed,key,m.y,cloudTime,sky,cs,film,prior,phase,fs);
  let radiance=mix(falls,veil,1.-exp(-amount));
  let path=field(p,m.x)*m.z;
  let lit=max(.0,dot(n,normalize(vec3f(.0,1.95,.0)-p)));
  let spill=path*(lit+.068)*base*vec3f(1.,.59,.28)/(1.+.00034*dot(p.xz,p.xz));
  return skylightColor(radiance,key)+spill;
}
${CLOUDS}
${WEATHER_LIGHT}
${SURFACE_NOISE}
${BEAM}
${COAST_FILM}`);

export type Shoreline = Awaited<ReturnType<typeof loadHeadland>>;

export async function loadHeadland(ctx: ThreeWebGPUContext) {
  const [rocks, bathymetry, runs] = await Promise.all([
    loadCompressedGLB(`${ASSETS}/reefs.glb`, ctx.disposables),
    new THREE.TextureLoader().loadAsync(withBaseUrl(`${ASSETS}/soundings.png`)),
    new THREE.FileLoader().setResponseType('json').loadAsync(withBaseUrl(`${ASSETS}/shoals.json`)),
  ]);
  ctx.disposables.track(bathymetry);
  bathymetry.flipY = false;
  bathymetry.colorSpace = THREE.NoColorSpace;
  bathymetry.generateMipmaps = true;
  bathymetry.minFilter = THREE.LinearMipmapLinearFilter;
  return {
    reefs: rocks.scene,
    bed: texture(bathymetry),
    runs: runs as unknown as [number, number, number, number][][],
  };
}

export function createHeadland(
  ctx: ThreeWebGPUContext,
  lights: Lighting,
  shore: Shoreline,
  flow: Surf,
) {
  const { reefs } = shore;
  const material = new THREE.MeshBasicNodeMaterial();
  material.name = 'Salt-weathered gneiss';
  material.colorNode = gneiss(
    positionWorld,
    cameraPosition,
    normalWorld,
    attribute('color', 'vec4'),
    lights.light,
    lights.motion,
    lights.direct,
    lights.front.time,
    lights.clouds,
    sampler(lights.clouds),
    flow.wash,
    flow.lastWash,
    flow.phase,
    sampler(flow.wash),
  ) as THREE.Node<'vec3'>;
  const tower = finishTower(lights, SURFACE_NOISE, flow);
  reefs.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
    if (!Array.isArray(mesh.material)) mesh.material.dispose();
    mesh.material = mesh.name.startsWith('Tower_') ? tower(mesh) : material;
    mesh.layers.set(CAMERA_ONLY);
  });
  ctx.scene.add(reefs);
  return reefs;
}
