import { REFLECTION_ONLY } from './config/constants';
import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import { cameraPosition, positionWorld, reflector, sampler, screenUV, wgslFn } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { type Lighting } from './lighting';
import { PBR } from './metal';

const wetTimber = wgslFn(`
fn deck(p:vec3f,eye:vec3f,screen:vec2f,
     wood:texture_2d<f32>,grunge:texture_2d<f32>,s:sampler,gi:texture_2d<f32>,practicals:texture_2d<f32>,g:sampler,
     shadow:texture_2d<f32>,ss:sampler,sunM:mat4x4f,
     reflection:texture_2d<f32>,rs:sampler,m:vec4f,key:vec4f,exposed:f32) -> vec3f{
  let q=p.xz;
  let k=floor(q.y/1.184);
  let tex=q/vec2f(2.368,1.184)+vec2f(k*.391,0.);
  let grain=textureSample(wood,s,tex).rgb;
  let weep=textureSample(grunge,s,q*.385).g;
  let scuff=textureSample(grunge,s,q*1.682).g;
  let blotch=textureSampleLevel(grunge,s,q*.47,5.).g;
  let relief=textureSample(wood,s,tex+vec2f(.0006,0.)).g;
  let seam=1.-smoothstep(.004,.029,abs(fract(tex.y*8.+.5)-.5));
  let height=grain.g+scuff*.054;
  // Water entering below a sash pools between the cambered planks.
  let distance=length(q);
  let flank=smoothstep(1.74,3.61,distance);
  let wale=(1.-smoothstep(.0,.127,abs(fract(tex.y*8.+.5)-.5)));
  let seepage=smoothstep(.0,.93,m.w)*(.017+flank*.092+.013*wale);
  let rut=textureSampleLevel(grunge,s,q*vec2f(.121,.263)+vec2f(.127,.038),4.4).g;
  let heightField=.76*rut+.36*blotch+.21*weep+.033*scuff+.129*grain.g+seepage;
  let pool=smoothstep(.333,.342,heightField)*smoothstep(.08,.89,m.w);
  let edge=4.*pool*(1.-pool);
  let wet=smoothstep(.188,.281,.62*weep+.4*blotch+scuff*.084+.42*seepage-.015);
  let delta=vec2f(relief-grain.g,textureSample(wood,s,tex+vec2f(0.,.0022)).g-grain.g);
  let reliefSlope=delta*(1.37-1.08*wet)+vec2f(.018*scuff,.09*weep)-vec2f(.004,.015);
  let surface=vec2f(.0046,.0058)*(vec2f(scuff,blotch)-.188);
  let slope=mix(reliefSlope,surface,pool*.95)+edge*reliefSlope*.42;
  let normal=normalize(vec3f(-slope.x,1.,-slope.y));
  let V=normalize(eye-p);
  let nv=max(0.,dot(V,normal));

  let ao=textureSampleLevel(gi,g,q*.125+vec2f(.5),0.).rgb;
  let local=textureSampleLevel(practicals,g,q*.125+vec2f(.5),.61).rgb;
  let sky=textureSampleLevel(gi,g,q*.125+vec2f(.5),1.91).g;
  let uvSun=(sunM*vec4f(p,1.)).xy*vec2f(.5,-.5)+vec2f(.5);
  let sunlight=illuminant(key);
  let sun=shadowAt(p,uvSun,sunlight.y,sunlight,shadow,ss);
  let hit=specular(vec3f(.022),.25-.088*wet-.048*pool,normal,V,sunlight);
  let albedo=grain*(1.-.69*seam)*(.525-.195*wet-.074*pool);
  let direct=sunlightColor(key)*(albedo*max(.0,dot(sunlight,normal))*7.1+hit*7.4);
  let unlit=vec3f(.23,.415,.602)*(.044+sky*1.32)*key.x;
  let warm=vec3f(1.,.392,.152);
  let lamp=practical(p,vec3f(0.,1.95,0.),normal,V,albedo,vec3f(.021),.319);
  let wall=practical(p,lightSconces(p),normal,V,vec3f(.0),vec3f(.03),.366);
  let chart=practical(p,vec3f(2.631,1.216,1.099),normal,V,albedo,vec3f(.03),.438);
  let directWork=(.308*albedo*local.g+.25*wall*smoothstep(.003,.111,local.g))+.33*deskFalloff(p)*chart*local.b*(1.-smoothstep(2.58,3.39,length(p-vec3f(2.631,1.216,1.099))));
  // Intersect a ray to the focus with the curved lower section. The nine
  // prism joints leak a small amount of oblique light on to the wet boards.
  let gradient=1.95/max(.1,distance);
  let b=.51+.10948*gradient;
  let disc=b*b-.51408*gradient*(.51-.929*gradient);
  let t=(sqrt(max(0.,disc))-b)/(.25704*gradient);
  let theta=atan2(q.x,q.y)-m.x;
  let columns=pow(.5+.5*cos(theta*6.),2.);
  let bars=smoothstep(.0,.18,abs(sin(6.*theta)));
  let arc=.5+.5*cos(56.5487*t+.83*cos(6.*theta)+.71*weep);
  let falloff=smoothstep(-.1,.24,t)*(1.-smoothstep(.74,1.11,t));
  let pattern=falloff*(.32+.68*columns)*(.61+1.04*pow(arc,5.))*(.61+.39*bars);
  let indirect=albedo*(.022+ao.z*.74);
  let wash=(albedo*(.12+.292*pattern)+.343*lamp)*local.r;
  let scatter=warm*(m.z*(indirect+wash)+directWork*key.z);
  let incident=(albedo*unlit+direct*sun*exposed+scatter)*ao.r;
  let fresnel=.038+.962*pow(1.-nv,5.);
  let uv=clamp(screen+slope*.13,vec2f(.002),vec2f(.998));
  let reflected=textureSampleLevel(reflection,rs,uv,clamp(3.66-2.47*wet-1.51*pool+height,0.,4.)).rgb;
  return incident+reflected*(.41+.59*wet+.62*pool)*fresnel*ao.x*1.69;
}
${PBR}`);

export function varnish(ctx: ThreeWebGPUContext, floor: THREE.Mesh, lights: Lighting) {
  const { timber, patina, irradiance, lamps, shade, sunMatrix, motion, light } = lights;
  const mirror = ctx.disposables.track(
    reflector({ resolutionScale: 0.47, generateMipmaps: true, bounces: false, samples: 0 }),
  );
  const virtual = mirror.reflector.getVirtualCamera(ctx.camera);
  virtual.layers.set(0);
  virtual.layers.enable(REFLECTION_ONLY);
  floor.add(mirror.target);
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = 'Wet teak';
  mat.colorNode = wetTimber(
    positionWorld,
    cameraPosition,
    screenUV.flipX(),
    timber,
    patina,
    sampler(timber),
    irradiance,
    lamps,
    sampler(irradiance),
    shade,
    sampler(shade),
    sunMatrix,
    mirror,
    sampler(mirror),
    motion,
    light,
    lights.direct,
  ) as THREE.Node<'vec3'>;
  if (!Array.isArray(floor.material)) floor.material.dispose();
  floor.material = mat;
}
