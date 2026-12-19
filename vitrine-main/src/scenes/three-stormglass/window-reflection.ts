// The room probe deliberately omits the moving optic. Intersect its
// reflected silhouette separately, using the current bearing at the pane.
export const WINDOW_IMAGE = `
fn virtualLantern(p:vec3f,refl:vec3f,m:vec4f,key:vec4f)->vec4f{
  let a=dot(refl.xz,refl.xz);
  let b=dot(p.xz,refl.xz);
  let r2=dot(p.xz,p.xz);
  let nearest=r2-b*b/max(.00001,a);
  if(b>=.0||nearest>.933||a<.05){return vec4f(0.);}
  var radius=.932;
  var h=.0;
  var q=vec3f(.0);
  for(var i=0;i<3;i++){
    let hit=(-b-sqrt(max(.0,(radius*radius-nearest)*a)))/a;
    q=p+hit*refl;
    h=q.y-1.95;
    let t=clamp((abs(h)-.51)/select(.51,.79,h>.0),.0,1.);
    radius=.932-select(.238*t*(.46+.54*t),.59*t*(.26+.74*t),h>.0);
  }
  let clip=smoothstep(-.021,.016,radius*radius-nearest)*(1.-smoothstep(.97,1.,abs(h)/select(1.11,1.34,h>0.)));
  let az=atan2(q.x,q.z);
  let u=(fract((az-m.x)*.954929658+.5)-.5)*1.04719755;
  let v=vec2f(.886*sin(u),h);
  let r=length(v);
  let frame=1.-smoothstep(.469,.497,abs(u));
  let groove=select(20.*h,r*(6.36957+r*(39.78333-9.39847*r)),abs(h)<.5);
  let edge=pow(max(0.,cos(6.283185*groove)),6.);
  let F=vec3f(sin(az-u),0.,cos(az-u));
  let flash=pow(clamp(dot(F,-refl),.0,1.),242.);
  let l=length(cross(q-vec3f(.0,1.95,.0),refl));
  let corona=exp(-11.5*l);
  let line=exp(-18.*abs(h));
  let shade=select(.121,.845,abs(h)<.51);
  let outputLight=(.016+.48*edge+2.19*flash+1.61*corona+.43*line)*frame*shade;
  let brass=vec3f(.041,.026,.011)*key.x;
  return vec4f(brass+vec3f(1.,.514,.206)*outputLight*m.z,clip);
}`;
