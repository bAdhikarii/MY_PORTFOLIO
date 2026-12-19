import { SURF_FRAME } from './runup';
import { SEA_LEVEL } from './config/constants';

// The same history covers rock and masonry. Sample just outside vertical
// faces because the terrain grid stores the highest point in each column.
export const COAST_FILM = `
${SURF_FRAME}
fn saltWater(dry:vec3f,p:vec3f,eye:vec3f,baseNormal:vec3f,n:vec3f,groove:f32,
   footprint:f32,exposure:vec4f,sun:f32,k:vec4f,t:f32,cloudTime:f32,
   sky:texture_2d<f32>,cs:sampler,film:texture_2d<f32>,prior:texture_2d<f32>,phase:f32,fs:sampler)->vec3f{
  let height=p.y-(${SEA_LEVEL});
  if(height>12.||max(abs(p.x),abs(p.z))>143.){return dry;}
  let st=(p.xz+.44*baseNormal.xz)/288.+.5;
  let mark=shoreFrame(prior,film,fs,st,phase);
  if(height>mark.z+1.07){return dry;}
  let V=normalize(eye-p);
  let L=illuminant(k);
  let fleck=weathering(p.xz*1.87+vec2f(.44,-1.05)*height);
  let cleft=grain2(p.xz*.87+vec2f(.081,-.16)*height);
  let strand=grain2(p.xz*4.87+.63*fleck+vec2f(-.143,.22)*height);
  let finger=.66*cleft+.43*strand+.052*groove+.351*fleck;
  let streams=smoothstep(.742,1.177,finger);
  let drift=.68*(fleck-.49)+.273*(strand-.5)+.165*(groove-.37);
  let h=height-drift;
  let soaked=smoothstep(-.32,.16,mark.z-h+.144*streams);
  let tail=smoothstep(-.16,.21,mark.y-h+.93*streams-.436);
  let leading=mark.x-h;
  let spray=smoothstep(-.17,.27,leading);
  let layer=clamp(.79*spray+.59*tail+.34*soaked,.0,1.);
  let slope=1.-smoothstep(.38,.94,baseNormal.y);
  let falling=height+t*2.73;
  let path=vec2f(dot(p.xz,vec2f(.86,.52)),falling);
  let fineness=1.-smoothstep(.035,.145,footprint);
  let granule=grain2(path*vec2f(17.3,4.62)+p.z*5.7+1.91*strand);
  let flecks=mix(.5,granule,fineness);
  let flume=weathering(path*vec2f(5.18,1.34)+.69*strand+.55*flecks);
  let fizz=weathering(p.xz*5.8+vec2f(1.97*height+.81*t,2.6*height-1.41*t)+.85*flume);
  let trace=smoothstep(.38,.843,flume+.41*flecks+.21*strand-.24);
  let thread=grain2(p.xz*13.3+height*vec2f(.63,-.79)+strand*.97);
  let ribbons=mix(.51,thread,fineness);
  let flow=tail*slope*streams*(.297+.703*trace)*(.34+1.19*ribbons);
  let churn=smoothstep(.026,.62,mark.w);
  let rim=1.-smoothstep(.0,.49,abs(leading));
  let broken=.61*(fizz-.5)+.376*(flume-.5)+.26*(flecks-.5)+.321*(ribbons-.5);
  let rushing=spray*(.126+.362*churn+.267*rim+.016*groove);
  let air=smoothstep(.321,.891,rushing+.421*flow+broken);
  let foam=clamp(air*(spray*.66+.339*flow)+.225*flow*trace,.0,.84);
  let sheen=layer*(.64+.41*strand);
  let filmNormal=normalize(mix(n,baseNormal,.394*layer)+
    (.027*soaked+.108*tail+.21*spray)*vec3f(fizz-.5,flume-.5,flecks-.5));
  let a=clamp(dot(filmNormal,V),.0,1.);
  let F=.021+.89*pow(1.-a,5.);
  let reflected=reflect(-V,filmNormal);
  let skyLight=clamp(ceiling(reflected,cloudTime,sky,cs,k),vec3f(.07),vec3f(1.66));
  let waterLight=vec3f(.043,.115,.155)*(.52+1.17*churn);
  let field=mix(waterLight,skyLight,smoothstep(-.21,.25,reflected.y));
  let key=mix(vec3f(1.,.761,.479),vec3f(1.28,1.75,2.59),lunar(k));
  let nh=clamp(dot(filmNormal,normalize(L+V)),.0,1.);
  let sharp=.62*pow(nh,24.)+39.*pow(nh,145.);
  let skyAccess=.132+.976*exposure.r;
  let planar=smoothstep(.16,.83,baseNormal.y);
  let silver=vec3f(.36,.487,.599)*(.097+.891*planar)*(.16+.43*lunar(k));
  let skySpec=(field+silver)*skyAccess*(.026+F)*(.71+1.42*sheen);
  let glint=key*F*sharp*sun*max(.0,dot(filmNormal,L));
  let mirror=(skySpec+glint)*(.71+.84*flow)*(1.-.43*groove);
  let dark=dry*mix(vec3f(1.),vec3f(.293,.333,.358),soaked);
  let clear=dark+mirror*clamp(.39*soaked+sheen,.0,1.);
  let body=vec3f(.021,.081,.106)*(.31+.69*skyAccess+.42*churn);
  let veil=mix(clear,body+mirror,.27*spray+.087*flow);
  let bubbles=(vec3f(.51,.65,.776)*(.33+.63*skyAccess)+
       sun*key*(.18+.66*max(.0,dot(n,L))))*(.16+.54*fizz+.41*flume+.204*flecks);
  return mix(veil,bubbles,foam);
}`;
