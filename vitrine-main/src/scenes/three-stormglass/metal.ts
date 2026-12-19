import {
  attribute,
  cameraPosition,
  normalLocal,
  normalWorld,
  positionLocal,
  positionWorld,
  sampler,
  uniform,
  wgslFn,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { OBJECTIVE } from './objective';
import { PRINTING } from './printing';
import { WEATHER_LIGHT, BEAM, type Lighting, PROJECT } from './lighting';

// sRGB base, roughness, metalness, substrate: painted, brass, dark metal, wood, ceramic, light
const FINISH: Record<string, [number, number, number, number]> = {
  Enamel: [0x426967, 0.31, 0.04, 0],
  Blue: [0x24333c, 0.36, 0.05, 0],
  Crimson: [0xb8341d, 0.29, 0.06, 0],
  Bronze: [0xc8a374, 0.296, 0.88, 1],
  Brass: [0xffe3a6, 0.208, 0.913, 1],
  Copper: [0xe18f5a, 0.32, 0.88, 1],
  Steel: [0xbdbdb8, 0.29, 0.89, 2],
  Iron: [0x787779, 0.368, 0.74, 2],
  Black: [0x24211e, 0.44, 0.12, 2],
  Oak: [0x995c39, 0.37, 0.02, 3],
  Jacket: [0xde9c31, 0.28, 0, 3],
  Porcelain: [0xddd4b9, 0.25, 0, 4],
  Paper: [0xdec898, 0.74, 0, 4],
  Canvas: [0xbf9767, 0.87, 0, 4],
  Flint: [0x0b2a35, 0.092, 0.18, 7],
  Coffee: [0x442414, 0.149, 0.013, 6],
  Bulb: [0xffac52, 0.21, 0, 5],
};

export const PBR = `
${WEATHER_LIGHT}
fn shadowAt(q:vec3f,uv:vec2f,nl:f32,L:vec3f,buf:texture_2d<f32>,s:sampler) -> f32 {
  let depth=6.+dot(q,L);
  let bias=.007+.012*(1.-clamp(nl,0.,1.));
  var sun=0.;
  for(var y=-1;y<=1;y++){
    for(var x=-1;x<=1;x++){
      let z=textureSampleLevel(buf,s,uv+vec2f(f32(x),f32(y))*.00068,0.).r;
      sun+=1.-smoothstep(bias,bias+.022,z-depth);
    }
  }
  return sun/9.;
}

fn specular(f0:vec3f,rough:f32,N:vec3f,V:vec3f,L:vec3f) -> vec3f {
  let H=normalize(V+L);
  let nh=max(dot(N,H),0.);
  let nv=max(dot(N,V),.003);
  let nl=clamp(dot(N,L),0.,1.);
  let a=max(.019,rough*rough);
  let a2=a*a;
  let f=nh*nh*(a2-1.)+1.;
  let D=a2/(3.14159*f*f);
  let G=.5/max(nl*mix(nv,1.,a)+nv*mix(nl,1.,a),.0001);
  let F=f0+(vec3f(1.)-f0)*pow(1.-clamp(dot(V,H),0.,1.),5.);
  return F*min(D*G,125.)*nl;
}

fn practical(p:vec3f,pos:vec3f,N:vec3f,V:vec3f,albedo:vec3f,f0:vec3f,r:f32) -> vec3f{
  let toLight=pos-p;
  let l=normalize(toLight);
  return (albedo*max(0.,dot(l,N))+specular(f0,max(.24,r),N,V,l)*1.7)/(.04+dot(toLight,toLight));
}

fn deskFalloff(p:vec3f)->f32 {
  return smoothstep(.24,.78,dot(normalize(p-vec3f(2.631,1.216,1.099)),vec3f(-.439,-.9,.014)));
}

fn lightSconces(p:vec3f)->vec3f {
  if(p.x<0.){return select(vec3f(-2.22,1.368,-2.783),vec3f(-3.207,1.41,1.545),p.z>-.6);}
  return select(vec3f(.792,1.372,-3.47),vec3f(2.22,1.42,2.783),p.z>-.35);
}
`;

const brassFn = wgslFn(`
fn foundry(p:vec3f,local:vec3f,Nin:vec3f,objectN:vec3f,eye:vec3f,baked:vec3f,
      base:vec3f,data:vec3f,sunMatrix:mat4x4f,m:vec4f,key:vec4f,exposed:f32,
      surface:texture_2d<f32>,film:texture_2d<f32>,s:sampler,
      room:texture_cube<f32>,probeSampler:sampler,shadow:texture_2d<f32>,ss:sampler,
      tableMap:texture_2d<f32>,atlas:texture_2d<f32>,ink:sampler) -> vec3f {
  let deskPoint=chartLocal(p.xz-vec2f(2.37,1.165),-.42);
  let radial=deskPoint-vec2f(.45,.106);
  let mug=length(radial);
  var N=normalize(Nin);
  let V=normalize(eye-p);
  let axis=abs(objectN);
  let up=axis.y>max(axis.x,axis.z);
  let uv=select(select(local.zy,local.xy,axis.z>axis.x),local.xz,up)*vec2f(1.,-1.);
  let freq=select(1.15,1.89,data.z==1.);
  let tex=textureSample(surface,s,uv*freq).rgb;
  let grit=textureSample(film,s,uv*3.97+vec2f(.12,.073)).rgb;
  let stain=textureSample(film,s,uv*vec2f(.72,.22)).g;
  let tableUV=deskPoint/vec2f(1.4,.7)+.5;
  let onDesk=inRect(tableUV)&&p.y>.887&&p.y<.953;
  // The projected chart covers upward receivers. A cabinet side should never
  // sample the occlusion of the wood hidden beneath that cabinet.
  let top=smoothstep(.03,.72,N.y)*(1.-smoothstep(.941,.953,p.y));
  let illumination=mix(vec3f(1.),textureSampleLevel(tableMap,ink,tableUV,.52).rgb,select(0.,top,onDesk));
  let ao=clamp(baked.x,.02,1.)*illumination.x;
  let tarnish=clamp((grit.g-.24)*2.85,-.46,.82);
  let wear=smoothstep(.51,.89,grit.r+stain*.56+(1.-ao)*.29);
  let edge=smoothstep(.02,.36,length(dpdx(N))+length(dpdy(N)));
  var color=base;
  var r=data.x;
  var metal=data.y;
  var h=tex.g*1.12+grit.g*.22;
  if (data.z==0.) {
    let rust=max(smoothstep(.015,.095,tex.r-tex.g*.97),smoothstep(.83,.98,wear)*.43);
    color*=clamp(.16+tex.g*16.,.31,2.25);
    color=mix(color,vec3f(.185,.049,.012)*(.95+tarnish),rust);
    let nick=edge*smoothstep(.42,.83,grit.r+stain*.43)*.76;
    color=mix(color,vec3f(.37,.31,.226),nick);
    metal=mix(.04,.8,nick);
    h*=2.1;
    r+=.34*rust;
  } else if (data.z==1.) {
    let oxidation=clamp((.23-tex.g)*3.2+.61*(1.-ao)+.21*wear-.17*edge,0.,1.);
    color*=clamp(.276+tex.g*3.4,.28,1.25);
    color=mix(color,vec3f(.046,.037,.019),oxidation*.82);
    color=mix(color,vec3f(.013,.075,.066),smoothstep(.13,.22,tex.g-tex.r*.61));
    r+=oxidation*.27-.033*edge;
    metal-=oxidation*.31;
  } else if (data.z==2.) {
    color*=.39+tex.g*4.;
    color+=vec3f(.07,.034,.016)*wear;
    h*=2.;
  } else if (data.z==3.) {
    color*=.32+tex.g*6.76;
    h*=1.8;
    if(onDesk&&p.y<.8894&&N.y>.85) {
      let dr=length(deskPoint-vec2f(.496,.212));
      let stain=abs(dr-.041-.0022*tarnish);
      let ring=(1.-smoothstep(.00018,.0037,stain))*(.34+.44*wear);
      let foot=1.-smoothstep(.038,.053,mug);
      color*=vec3f(1.,.998,.992)-vec3f(.49,.73,.81)*ring-.5*foot;
      r+=.146*ring-.092*foot;
    }
  } else if(data.z==4.){
    color*=.956+grit.g*.19;
    if(p.y>.895&&p.y<.984&&mug>.0467&&mug<.0483&&abs(N.y)<.21){
      let outwards=chartLocal(radial,.42);
      let wall=normalize(vec3f(outwards.x,-.011*mug,outwards.y));
      if(dot(N,wall)>.91){N=wall;}
      r=.189;
      color*=.924+.076*grit.r;
    }
    h*=.046;
  } else if(data.z==7.){
    return fieldGlass(p,deskPoint,V,N,room,probeSampler,m,key);
  } else if(data.z==6.){
    let meniscus=smoothstep(.039,.043,mug);
    let outwards=chartLocal(radial,.42);
    let foam=smoothstep(.035,.042,mug)*smoothstep(.21,.35,grit.g);
    N=normalize(N-8.1*meniscus*vec3f(outwards.x,0.,outwards.y));
    color=color*(.32+.31*meniscus)+foam*vec3f(.128,.069,.031);
    h*=.057;
    r=.151+.26*foam;
  } else {
    return key.z*vec3f(18.,7.,1.76)+vec3f(.092,.066,.025)*key.x;
  }
  let dx=dpdx(p);
  let dy=dpdy(p);
  let engraved=label(p,N,deskPoint,clamp(log2(max(length(dx),length(dy))*2100.)-.24,0.,5.),atlas,ink);
  if(engraved.a>0.){
    color=engraved.rgb*clamp(.82+grit.g*.72, .76,1.16);
    metal=engraved.a;
    if(engraved.a>.5){r=.315+.28*wear;}
    h*=.17;
    if (engraved.a < .01) {
      let footprint=max(length(dx),length(dy));
      let across=chartLocal(deskPoint,.529);
      let pulp=textureSampleLevel(film,s,across*vec2f(3.5,9.8),max(0.,log2(footprint*8400.))).g-.193;
      let grain=textureSampleLevel(film,s,across.yx*vec2f(3.8,6.9),max(0.,log2(footprint*6650.))).g-.193;
      let tooth=clamp(pulp+.66*grain,-.115,.119);
      let pigment=1.-smoothstep(.16,.62,engraved.g);
      color*=1.+tooth*(.76+.82*pigment);
      h+=.54*tooth-.055*pigment;
      r=clamp(.81-.162*pigment-.85*tooth,.48,.87);
    }
  }
  let R1=cross(dy,N);
  let R2=cross(N,dx);
  let det=dot(dx,R1);
  let deriv=(dpdx(h)*R1+dpdy(h)*R2)*sign(det)/max(abs(det),1e-11);
  let normal=normalize(N-.00021*deriv);
  let nv=clamp(dot(normal,V),.001,1.);
  let micro=dot(dpdx(normal),dpdx(normal))+dot(dpdy(normal),dpdy(normal));
  r=clamp(r-.19*tarnish+.145*wear+.11*(1.-ao),.135,.84);
  r=sqrt(min(.92,r*r+min(.092,.072*micro)));
  let F0=mix(vec3f(.043),color,metal);
  let diffuse=(1.-metal)*color;
  let R=reflect(-V,normal);
  let ceiling=textureSampleLevel(room,probeSampler,probeVector(p,R),r*7.31).rgb;
  let fres=F0+(max(vec3f(1.-r),F0)-F0)*pow(1.-nv,5.);
  let visibility=clamp(pow(nv+ao,exp2(-12.*r-1.))-1.+ao,0.,1.);
  let spec=ceiling*fres*visibility*(1.61-r*.52);
  let L=illuminant(key);
  let nl=dot(normal,L);
  let uvSun=(sunMatrix*vec4f(p+N*.003,1.)).xy*vec2f(.5,-.5)+vec2f(.5);
  let sun=shadowAt(p,uvSun,nl,L,shadow,ss)*mix(1.,illumination.g,.913*(1.-lunar(key)));
  let direct=diffuse*max(0.,nl)*5.33+specular(F0,r,normal,V,L)*9.4;
  let skylight=vec3f(.293,.433,.563)*(.054+1.13*baked.g)*(.31+ao*.69);
  let outdoor=direct*sun*sunlightColor(key)*exposed+
    diffuse*skylight*key.x*mix(vec3f(.53,.838,1.27),vec3f(1.),key.w)+skylightColor(spec,key);
  let focus=vec3f(0.,1.95,0.);
  let d=length(p.xz);
  let beam=field(p,m.x);
  let lantern=practical(p,focus,normal,V,diffuse,F0,r);
  let spill=(1.05+beam*10.)*smoothstep(.43,1.34,p.y);
  let warmth=vec3f(1.,.488,.158);
  let bounce=(.034*ao+.594*baked.z)*diffuse;
  let foot=vec3f(1.,.567,.231)*(.081*diffuse+.152*fres)*ao*exp(-1.28*d);
  let lamp=(warmth*(lantern*spill+bounce)+foot)*m.z;
  let desk=practical(p,vec3f(2.631,1.216,1.099),normal,V,diffuse,F0,r)*(.006+.368*deskFalloff(p))*(.03+.97*illumination.b);
  let wall=practical(p,lightSconces(p),normal,V,diffuse,F0,r)*(.046+.187*smoothstep(.61,3.52,d));
  let lights=key.z*warmth*(desk+wall+diffuse*.027*ao)*(.42+ao*.58);
  let reflectedSpot=exp(-distance(R,normalize(focus-p))*max(3.,4./r))*ao;
  let glint=warmth*m.z*fres*reflectedSpot*6.3;
  let environment=mix(outdoor,vec3f(dot(outdoor,vec3f(.28,.54,.18))),.12);
  let lin=environment+lamp+lights+glint;
  return 30.*lin/(30.+lin);
}
${PBR}
${PRINTING}
${OBJECTIVE}
${PROJECT}
${BEAM}`);

export function finishIronwork(model: THREE.Group, lighting: Lighting) {
  const { table, atlas, paint, timber, env, shade, patina, motion, light, sunMatrix } = lighting;
  const materials = new Map<string, THREE.MeshBasicNodeMaterial>();
  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const tag = obj.name.split('_')[1];
    const def = tag && FINISH[tag];
    if (!def) throw new Error('Unknown finish on ' + obj.name);
    if (!materials.has(tag)) {
      const [color, rough, metal, kind] = def;
      const mat = new THREE.MeshBasicNodeMaterial();
      mat.name = tag;
      const map = kind === 0 || kind === 2 ? paint : kind === 3 ? timber : patina;
      mat.colorNode = brassFn(
        positionWorld,
        positionLocal,
        normalWorld,
        normalLocal,
        cameraPosition,
        attribute('color', 'vec3'),
        uniform(new THREE.Color(color)),
        uniform(new THREE.Vector3(rough, metal, kind)),
        sunMatrix,
        motion,
        light,
        lighting.direct,
        map,
        patina,
        sampler(map),
        env,
        sampler(env),
        shade,
        sampler(shade),
        table,
        atlas,
        sampler(atlas),
      ) as THREE.Node<'vec3'>;
      materials.set(tag, mat);
    }
    obj.material.dispose();
    obj.material = materials.get(tag);
  });
}
