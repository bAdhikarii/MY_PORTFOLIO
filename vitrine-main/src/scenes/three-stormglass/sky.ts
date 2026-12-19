import { EYE_LEVEL } from './config/constants';

export const SKY_WIDTH = 2048;
export const SKY_HEIGHT = 448;
export const SKY_RATE = 5;

// Allocate more of a circular sky map to grazing rays and the sun-facing
// sector. The inverse transform lives with the march in weather-front.ts.
export const SKY_MAPPING = `
fn horizonMist(d:vec3f,sun:vec3f,moon:f32)->vec3f {
  let cosine=max(0.,dot(sun,d));
  let warm=vec3f(.32,.436,.546)+vec3f(.42,.316,.194)*pow(cosine,7.)+vec3f(1.04,.638,.261)*pow(cosine,36.);
  let cool=vec3f(.195,.29,.439)+vec3f(.551,.72,.802)*pow(cosine,29.);
  return mix(warm,cool,moon);
}
fn skyDirection(uv:vec2f,sun:vec3f)->vec3f{
  let a=2.*uv.x-1.;
  let az=atan2(sun.x,-sun.z)+1.63362818*a/(1.-.48*abs(a));
  let el=.5969026*uv.y/(1.-.62*uv.y);
  return vec3f(sin(az)*cos(el),sin(el),-cos(az)*cos(el));
}
fn skyUV(d:vec3f,sun:vec3f)->vec2f{
  let a=atan2(-d.x*sun.z+d.z*sun.x,d.z*sun.z+d.x*sun.x+1.e-8);
  let e=asin(clamp(d.y,0.,1.));
  return vec2f(.5+.5*a/(1.63362818+.48*abs(a)),e/(.5969026+.62*e));
}`;

export const CLOUDS =
  SKY_MAPPING +
  `
fn cloudView(d:vec3f,t:f32,sky:texture_2d<f32>,s:sampler,sun:vec3f)->vec4f{
  let p=skyUV(d,sun);
  let y=clamp(p.y,.5/${SKY_HEIGHT}.,1.-.5/${SKY_HEIGHT}.);
  let frame=max(.0,t)*${SKY_RATE}.;
  let layer=u32(floor(frame))%3u;
  let a=textureSampleLevel(sky,s,vec2f(p.x,(f32(layer)+y)/3.),0.);
  let b=textureSampleLevel(sky,s,vec2f(p.x,(f32((layer+1u)%3u)+y)/3.),0.);
  return mix(a,b,fract(frame));
}
fn skyAt(rd:vec3f,eye:vec3f,t:f32,clouds:texture_2d<f32>,cs:sampler,key:vec4f)->vec3f{
  let sun=illuminant(key);
  let d=normalize(rd);
  let shift=(eye-vec3f(0.,${EYE_LEVEL},0.))*.001;
  let hit=normalize(d*max(.393,.63-shift.y)+max(.0,d.y)*shift);
  let a=cloudView(hit,t,clouds,cs,sun);
  let sep=distance(d,sun);
  let disc=vec3f(1.,.732,.418)*(8.*exp(-sep*43.)+89.*exp(-sep*sep*12500.));
  let core=1.-smoothstep(.007,.00915,sep);
  let corona=vec3f(.762,.914,1.18)*(2.76*exp(-sep*52.)+.64*exp(-sep*9.));
  let limb=sqrt(max(.0,1.-sep*sep*14792.));
  let moon=vec3f(31.,34.,36.)*core*(.51+.49*limb)+corona;
  return a.rgb+mix(disc,moon,lunar(key))*pow(max(0.,a.a),.84);
}
fn ceiling(rd:vec3f,t:f32,clouds:texture_2d<f32>,cs:sampler,key:vec4f)->vec3f{
  return skyAt(rd,vec3f(0.,${EYE_LEVEL},0.),t,clouds,cs,key);
}`;
