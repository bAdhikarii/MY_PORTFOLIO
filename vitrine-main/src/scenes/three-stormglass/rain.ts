import { CLOUDS } from './sky';
import { WINDOW_IMAGE } from './window-reflection';
import { CAMERA_ONLY, EYE_LEVEL } from './config/constants';
import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  attribute,
  cameraPosition,
  normalWorld,
  positionWorld,
  sampler,
  screenUV,
  uv,
  viewportTexture,
  wgslFn,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { WEATHER_LIGHT, BEAM, type Lighting, PROJECT } from './lighting';

const wetPane = wgslFn(`
fn wetWindow(p:vec3f,N:vec3f,eye:vec3f,coords:vec2f,screen:vec2f,m:vec4f,key:vec4f,exposed:f32,
    frame:texture_2d<f32>,fs:sampler,room:texture_cube<f32>,es:sampler,
    dirt:texture_2d<f32>,grain:sampler,skyTex:texture_2d<f32>,cs:sampler,clock:f32) -> vec3f {
  let V=normalize(eye-p);
  let uv=coords*vec2f(1.739,3.124);
  let offset=vec2f(dot(N.xz,vec2f(6.74,-4.84)),N.x*4.741);
  let q=uv+offset;
  let ndv=clamp(dot(N,V),0.,1.);
  let salt=textureSample(dirt,grain,q*.51).rgb;
  let fingerprint=textureSample(dirt,grain,q*vec2f(4.23,.41)).rgb;
  let film=textureSample(dirt,grain,q*vec2f(1.45,.062)).rgb;
  let wear=smoothstep(.26,.59,salt.r)+smoothstep(.225,.45,film.r);
  let buffer=min(min(coords.x,1.-coords.x)*1.739,min(coords.y,1.-coords.y)*3.124);
  let rim=1.-smoothstep(.0,.118,buffer);
  let weather=clamp(m.w*(.85-.34*N.x+.1*N.z),0.,1.52);
  let t=m.y*(.71+.33*m.w);
  let bead=condensation(q,32.,t,.71);
  let drops=condensation(q+vec2f(3.48,.819),14.,t*.62,.45);
  let run=rivulet(q,t,31.);
  let slow=rivulet(q+vec2f(.123,5.1),t*.48,13.);
  let filmDepth=run.w+slow.w;
  let lens=(bead.xyz+drops.xyz+run.xyz+slow.xyz)*min(weather,1.);
  let dir=lens.xy;
  let coverage=min(lens.z,1.);
  let smear=(vec2f(fingerprint.g,film.g)-vec2f(.25))*.0092*weather;
  let distortion=smear+dir*.029+vec2f(salt.g-.255,salt.b-.06)*.002+vec2f(.0001,.00018);
  let regular=textureSampleLevel(frame,fs,screen,0.).rgb;
  let refr=textureSampleLevel(frame,fs,clamp(screen+distortion,vec2f(.001),vec2f(.999)),0.).rgb;
  let env=textureSampleLevel(room,es,probeVector(p,reflect(-V,N)),1.56).rgb;
  let metal=clamp(.024+.718*pow(1.-ndv,5.)+salt.r*.033,.01,.9);
  let sky=mix(regular,refr,min(.95,.182+.44*weather+coverage*.81));
  let T=vec3f(.83,.938,.949)*(1.-.29*rim-.067*wear-.09*weather);
  let light=field(p,m.x);
  let toLamp=normalize(vec3f(0.,1.95,0.)-p);
  let reflected=reflect(-V,N);
  let inSight=max(0.,dot(toLamp,reflected));
  let warmth=vec3f(1.,.44,.154);
  let blur=vec3f(distortion.x,.47*distortion.y,distortion.x*.64);
  if(length(eye.xz)>4.1 || eye.y>4.1 || eye.y<-.3){
    if(dot(eye.xz-p.xz,p.xz)<0.){return regular;}
    let foot=min(1.,.87/length(eye-p));
    let warped=textureSampleLevel(frame,fs,clamp(screen+distortion*foot,vec2f(.001),vec2f(.999)),0.).rgb;
    let spill=skyAt(reflected,p,clock,skyTex,cs,key);
    let below=mix(vec3f(.058,.114,.147),vec3f(.25,.341,.389),smoothstep(-.42,.0,reflected.y));
    let outside=mix(below,min(spill,vec3f(1.76)),smoothstep(-.066,.128,reflected.y));
    let frameMask=1.-.31*rim;
    let fresnel=.088+.803*pow(1.-abs(dot(N,V)),4.);
    let trans=mix(regular,warped,clamp(.211+.24*weather+.34*coverage,.0,.85));
    let toned=trans/(1.+.174*trans*key.w*smoothstep(5.,22.,length(p-eye)));
    let transmitted=toned*vec3f(.611,.749,.776)*frameMask*(1.-.58*fresnel);
    let amber=warmth*m.z*(.044+light*.56+.052*rim);
    return transmitted+outside*key.x*fresnel*frameMask+amber;
  }
  let prism=virtualLantern(p,normalize(reflected+.41*blur),m,key);
  let reflections=mix(env*key.x,prism.rgb,prism.a*.88);
  let bounce=(reflections+warmth*(.14+light*4.32)*pow(inSight,103.)*m.z)*metal;
  let scatter=clamp(.016+rim*.092+wear*.026+fingerprint.g*.102+weather*(.065+.12*filmDepth),0.,.78);
  let mist=vec3f(.126,.181,.237)*key.x+warmth*m.z*(light*.44+.056);
  let sun=pow(max(0.,dot(-V,illuminant(key))),33.);
  let glint=pow(max(0.,dot(dir,vec2f(.354,.917))),4.)*coverage;
  let spark=warmth*light*m.z+sunlightColor(key)*sun*exposed+vec3f(.39,.54,.74)*key.x;
  let wet=sky*T*(1.-.45*coverage)+spark*min(1.3,glint*2.63);
  return mix(wet,mist,scatter)+bounce;
}

fn cellHash(p:vec2f) -> vec3f{
  var a=fract(vec3f(p.x,p.y,p.x)*vec3f(.1031,.103,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.xxy+a.yzz)*a.zyx);
}

fn condensation(uv:vec2f,scale:f32,t:f32,density:f32)->vec4f{
  let q=uv*scale;
  let h=cellHash(floor(q));
  let life=fract(t*.057+h.y);
  let lifeFactor=smoothstep(.0,.16,life)*(1.-smoothstep(.86,1.,life));
  let r=.049+.143*h.z*h.z*lifeFactor;
  let center=vec2f(.5)+.66*(h.xy-.5);
  let d=(fract(q)-center)*vec2f(1.,.84)/r;
  let am=1.-smoothstep(.51,1.11,length(d));
  let covered=am*step(h.x,density)*lifeFactor;
  return vec4f(d*covered*1.14,covered,0.);
}

fn rivulet(uv:vec2f,t:f32,freq:f32)->vec4f{
  let stripe=floor(uv.x*freq);
  let seed=cellHash(vec2f(stripe,freq));
  let drift=.052*sin(uv.y*26.+seed.z*11.)+.035*sin(uv.y*83.+stripe)+.028*sin(uv.y*12.+stripe);
  let x=fract(uv.x*freq)-.5-.45*(seed.x-.5)+drift;
  let Y=uv.y*1.41+t*(.27+seed.y*.38)+.13*sin(t*2.51+stripe)+seed.z;
  let local=fract(Y)-.125;
  let id=cellHash(vec2f(stripe,floor(Y)));
  let d=vec2f(x*6.7,local*41.);
  let amt=(1.-smoothstep(.48,1.15,length(d)))*.93;
  let tail=smoothstep(.0,.012,local)*(1.-smoothstep(.01,.53,local));
  let w=.081+.012*sin(893.*uv.y+stripe);
  let line=tail*(1.-smoothstep(.029,w,abs(x)));
  let awake=smoothstep(.52,.76,id.z);
  return vec4f((d*amt+vec2f(line*x*15.,0.))*.96,amt+.72*line,line)*awake;
}
${PROJECT}
${BEAM}
${WINDOW_IMAGE}
${CLOUDS}
${WEATHER_LIGHT}`);

const fall = wgslFn(`
fn slant(seed:vec4f,uv:vec2f,eye:vec3f,m:vec4f,strength:f32)->vec3f{
  let h=seed.z;
  let speed=6.1+seed.w*4.6;
  let t=m.y;
  let flight=length(eye-vec3f(0.,${EYE_LEVEL},0.))>5.1;
  let y=fract((h-speed*t)/14.)*14.-4.;
  let drift=vec2f(-.581,-.24)*strength;
  if(flight){
    // The eye only chooses which period to draw. Falling drops stay in
    // world space between wraps, including during a strafe or a climb.
    let unit=vec3f(seed.x*.516+.5,seed.z*.07142857,seed.y*.516+.5);
    let span=vec3f(26.,22.,26.);
    let axis=vec3f(drift.x,1.,drift.y);
    let q=unit*span-axis*(speed*t);
    let at=eye+span*(fract((q-eye)/span+.5)-.5);
    let side=cross(axis,eye-at);
    let dir=side*inverseSqrt(max(.000001,dot(side,side)));
    return at+axis*(uv.y-.5)*(.093+.136*seed.w)+dir*(uv.x-.5)*(.006+.006*seed.w);
  }
  let wind=drift*y;
  let xz=seed.xy+wind;
  let behind=length(xz);
  let dir=normalize(vec2f(xz.y-eye.z,eye.x-xz.x));
  let tip=(uv.y-.5)*(.066+.13*seed.w);
  let w=(uv.x-.5)*(.005+.008*seed.w);
  let at=xz+dir*w+drift*tip;
  return vec3f(at.x,select(y+tip,-12.,behind<4.38||length(seed.xy)<4.58),at.y);
}`);

const shimmer = wgslFn(`
fn rainStreak(p:vec3f,eye:vec3f,uv:vec2f,density:f32,m:vec4f,key:vec4f,exposed:f32)->vec4f{
  let xz=uv*2.-1.;
  let flight=length(eye-vec3f(0.,${EYE_LEVEL},0.))>5.1;
  let near=length(p-eye);
  let d=select(length(p.xz),near*1.51,flight);
  let alpha=(1.-dot(xz,xz))*(1.-smoothstep(6.,16.,d))*smoothstep(.85,3.25,length(p-eye));
  let proximity=max(0.,dot(normalize(p-eye),illuminant(key)));
  let amber=vec3f(1.,.474,.14);
  let direct=(vec3f(.38,.655,.93)+pow(proximity,21.)*exposed*mix(vec3f(3.9,2.19,1.34),vec3f(2.77,3.39,4.36),lunar(key)))*key.x;
  let fromLamp=amber*field(p,m.x)*m.z;
  return vec4f(direct+fromLamp,max(0.,alpha)*(.048+.23*density*density)*m.w*select(1.,.72,flight));
}
${BEAM}
${WEATHER_LIGHT}`);

function squall(ctx: ThreeWebGPUContext, lights: Lighting) {
  const { motion, light } = lights;
  const count = 15400;
  const data = new Float32Array(count * 4);
  let seed = 731;
  const roll = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const a = roll() * Math.PI * 2;
    const r = 4.56 + 10.5 * roll();
    data.set([r * Math.sin(a), r * Math.cos(a), roll() * 14, roll()], i * 4);
  }
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry();
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('uv', quad.getAttribute('uv'));
  g.setIndex(quad.index);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(data, 4));
  g.instanceCount = count;
  const mat = new THREE.MeshBasicNodeMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mat.forceSinglePass = true;
  mat.name = 'Crosswind';
  const drop = attribute('seed', 'vec4');
  mat.positionNode = fall(drop, uv(), cameraPosition, motion, lights.wind) as THREE.Node<'vec3'>;
  mat.fragmentNode = shimmer(
    positionWorld,
    cameraPosition,
    uv(),
    drop.w,
    motion,
    light,
    lights.direct,
  ) as THREE.Node<'vec4'>;
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.layers.set(CAMERA_ONLY);
  mesh.renderOrder = 2;
  ctx.scene.add(mesh);
  return mesh;
}

export function weather(ctx: ThreeWebGPUContext, lights: Lighting) {
  const rain = squall(ctx, lights);
  const panes = [];
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7;
    const g = new THREE.PlaneGeometry(2 * 3.81 * Math.tan(Math.PI / 14), 3.124);
    g.rotateY(a + Math.PI);
    g.translate(3.81 * Math.sin(a), 2.122, 3.81 * Math.cos(a));
    panes.push(g);
  }
  const { env, motion, light, patina } = lights;
  const backdrop = ctx.disposables.track(viewportTexture());
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.forceSinglePass = true;
  mat.name = 'Rain on lantern panes';
  mat.colorNode = wetPane(
    positionWorld,
    normalWorld,
    cameraPosition,
    uv(),
    screenUV,
    motion,
    light,
    lights.direct,
    backdrop,
    sampler(backdrop),
    env,
    sampler(env),
    patina,
    sampler(patina),
    lights.clouds,
    sampler(lights.clouds),
    lights.front.time,
  ) as THREE.Node<'vec3'>;
  const mesh = new THREE.Mesh(mergeGeometries(panes), mat);
  mesh.layers.set(CAMERA_ONLY);
  mesh.renderOrder = 3;
  ctx.scene.add(mesh);
  for (const g of panes) g.dispose();
  return (visible: boolean) => {
    rain.visible = visible;
  };
}
