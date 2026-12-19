import { attribute, cameraPosition, normalWorld, positionWorld, sampler, wgslFn } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { type Lighting, WEATHER_LIGHT } from './lighting';
import { COAST_FILM } from './coast-film';
import type { Surf } from './surf';
import { CLOUDS } from './sky';

const finish: Record<string, [number, number, number, number]> = {
  Porcelain: [0.73, 0.696, 0.586, 0],
  Deck: [0.174, 0.164, 0.143, 1],
  Crimson: [0.398, 0.032, 0.013, 2],
  Iron: [0.033, 0.042, 0.049, 3],
  Copper: [0.057, 0.164, 0.143, 4],
  Brass: [0.417, 0.221, 0.066, 5],
  Enamel: [0.026, 0.102, 0.085, 6],
  Black: [0.012, 0.015, 0.014, 7],
  Flint: [0.008, 0.018, 0.026, 8],
  Steel: [0.169, 0.177, 0.166, 9],
  Bulb: [0.038, 0.028, 0.017, 10],
};

export function finishTower(lights: Lighting, noise: string, flow: Surf) {
  const paint = wgslFn(`
fn towerFinish(p:vec3f,eye:vec3f,N:vec3f,light:vec4f,paint:vec4f,k:vec4f,m:vec4f,exposed:f32,
    cloudTime:f32,sky:texture_2d<f32>,s:sampler,film:texture_2d<f32>,prior:texture_2d<f32>,phase:f32,fs:sampler)->vec3f{
  let L=illuminant(k);
  let d=normalize(p-eye);
  let dist=length(p-eye);
  let r=length(p.xz);
  let bearing=atan2(p.z,p.x+.000001)/6.2831853+.5;
  let dx=dpdx(p);
  let dy=dpdy(p);
  let size=max(length(dx),length(dy));
  let roof=smoothstep(3.71,3.77,p.y);
  let pattern=mix(vec2f(bearing*24.,p.y),p.xz,roof);
  let wind=weathering(pattern*.711+41.41);
  let salt=weathering(pattern*vec2f(2.93,1.174)+.52*wind);
  let grains=weathering(pattern*11.38+salt*1.23);
  let soot=weathering(pattern*vec2f(6.27,.33)+.22*wind);
  let wash=grain2(vec2f(bearing*143.,p.y*.24)+.074*grains);
  let granite=1.-step(1.5,paint.w);
  let render=1.-step(.5,paint.w);
  let roofPaint=1.-smoothstep(.1,.5,abs(paint.w-2.));
  let enamel=1.-granite;
  let stripe=(1.-smoothstep(1.061,1.106,abs(p.y+5.416+.066*(grains-.5))))*render;
  let row=(p.y+.168)*mix(2.16,2.857,render);
  let col=bearing*mix(37.,31.,render)+floor(row)*.5;
  let pair=vec2f(col,row)+vec2f(.042,.087)*(grains-.5);
  let unit=gritHash(floor(pair));
  let joint=abs(fract(pair)-.5);
  let seam=max(joint.x*.976,joint.y);
  let grout=smoothstep(.427,.501,seam)*(1.-smoothstep(.05,.213,size))*granite;
  let worn=smoothstep(.487,.917,.33*salt+.45*grains+.463*wind)*(.54+.46*soot);
  let chipped=smoothstep(.587,.845,.63*grains+.34*salt+.218*wind+.09*wash);
  let leak=smoothstep(.65,.986,.44*soot+.67*wash+.25*worn);
  let tidal=(1.-smoothstep(-12.69,-9.44,p.y+1.31*(salt-.5)))*granite;
  let stone=vec3f(.166,.141,.113)*(.57+.73*unit);
  let brick=1.-(.371*grout+.2*(1.-unit))*granite;
  let oxide=vec3f(.34,.027,.01)*(.67+.666*salt);
  let colour=mix(paint.rgb,oxide,stripe);
  let exposedBed=mix(colour,stone,chipped*(.73*render+.424*roofPaint));
  let rain=clamp(.893*leak+.328*worn+.18*soot,.0,.814);
  let rust=vec3f(.183,.052,.016);
  let lime=exposedBed*brick*mix(.53,1.166,grains)*(.73+.465*salt)*(.881+.202*wind);
  let soaked=mix(lime,lime*.409+rust*.171,rain);
  let patina=mix(soaked,soaked*vec3f(.59,.65,.541),tidal);
  let rel=(.0038*grains+.004*salt+.002*wind+.006*unit*granite-grout*.013+
    .007*chipped)*(1.-smoothstep(.078,.241,size));
  let a=cross(dy,N);
  let b=cross(N,dx);
  let det=dot(a,dx);
  let bump=sign(det)*(dpdx(rel)*a+dpdy(rel)*b)/max(.000005,abs(det));
  let n=normalize(N-clamp(bump,vec3f(-.38),vec3f(.38)));
  let halfWay=normalize(L-d);
  let forward=max(.0,dot(n,L));
  let highlight=max(.0,dot(n,halfWay));
  let view=clamp(-dot(n,d),.0,1.);
  let reflection=reflect(d,n);
  let F=.046+.954*pow(1.-view,5.);
  let polish=clamp(.066+.67*enamel+.121*tidal+.318*m.w-.416*chipped-.17*worn,.0,.97);
  let mask=mix(light.g,light.a,lunar(k))*exposed;
  let skyAccess=(.091+.92*light.r)*(.32+.68*light.b);
  let diffuse=(vec3f(.61,.784,1.)*skyAccess*(1.+lunar(k)*(.371+.65*exposed))+vec3f(.026,.037,.044)*(.6+.56*light.b));
  let sun=mix(vec3f(1.,.74,.465),vec3f(1.61,1.93,2.34),lunar(k))*mask;
  let returned=patina*(diffuse+2.8*sun*forward);
  let ground=vec3f(.052,.113,.142);
  let dome=clamp(ceiling(reflection,cloudTime,sky,s,k),vec3f(.031),vec3f(1.36));
  let ambient=mix(ground,dome,smoothstep(-.09,.36,reflection.y));
  let roughSpec=pow(highlight,22.)*.53;
  let wetSpec=pow(highlight,56.+169.*polish)*11.7;
  let gloss=F*(ambient*skyAccess+sun*forward*(roughSpec+wetSpec))*(.16+.736*polish*polish);
  let window=1.-smoothstep(.12,.35,abs(paint.w-10.));
  let air=1.-exp(-.00128*dist*k.y);
  let haze=horizonMist(d,L,lunar(k))*.34;
  var exterior=returned+gloss;
  if(p.y< -4. && granite>.5){
    exterior=saltWater(exterior,p,eye,N,n,grout,size,light,mask,k,m.y,cloudTime,sky,s,film,prior,phase,fs);
  }
  let radiance=skylightColor(mix(exterior,haze,air),k);
  let lamp=vec3f(1.,.474,.133);
  let porch=vec3f(1.515,-7.012,3.686)-p;
  let local=.21*max(0.,dot(normalize(porch),N))/(.2+dot(porch,porch));
  let spill=.049*exp(-1.34*abs(p.y+.345))*max(.0,N.y)+.003*exp(-abs(p.y+.83));
  let house=lamp*(k.z*(window*(.84+1.03*wind)+local)+m.z*spill);
  return radiance+house*(1.-air);
}
${noise}
${CLOUDS}
${WEATHER_LIGHT}
${COAST_FILM}`);
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = 'Rook Head • salt, lime and iron';
  mat.colorNode = paint(
    positionWorld,
    cameraPosition,
    normalWorld,
    attribute('color', 'vec4'),
    attribute('finish', 'vec4'),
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
  return (mesh: THREE.Mesh) => {
    const tone = finish[mesh.name.slice('Tower_'.length)];
    if (!tone) throw new Error('Unknown tower finish ' + mesh.name);
    const count = mesh.geometry.getAttribute('position').count;
    const data = new Float32Array(4 * count);
    for (let i = 0; i < count; i++) data.set(tone, 4 * i);
    mesh.geometry.setAttribute('finish', new THREE.BufferAttribute(data, 4));
    return mat;
  };
}
