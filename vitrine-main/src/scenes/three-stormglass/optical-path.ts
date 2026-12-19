// A short meridional trace is sufficient for these narrow prisms. The
// azimuthal component is preserved while the radial basis stays local.
export const PRISMS = `
struct PrismExit {
  site:vec3f,
  ray:vec3f,
  bounce:vec3f,
  travel:f32,
  throughput:f32,
}

fn foldedPrism(x:vec3f,I:vec3f,radial:vec3f,facet:vec3f,tip:vec3f,width:f32)->PrismExit {
  let up=vec3f(0.,facet.z,0.);
  let C=tip.x*radial+tip.y*up;
  let roof=up*cos(facet.y)-radial*sin(facet.y);
  let bed=-radial*cos(facet.x)-up*sin(facet.x);
  let wall=radial*cos(tip.z)+up*sin(tip.z);
  let height=width*sin(facet.x-tip.z);
  var d=I;
  var site=x;
  var travel=.0;
  for (var step=0;step<4;step++){
    let b=site-C;
    let clear=vec3f(-dot(b,roof),-dot(b,bed),height-dot(b,wall));
    let slope=vec3f(dot(d,roof),dot(d,bed),dot(d,wall));
    let span=select(vec3f(10.),max(clear,vec3f(.0))/max(slope,vec3f(.00001)),slope>vec3f(.00001));
    let t=min(span.x,min(span.y,span.z));
    if(t>.14){break;}
    let n=select(select(wall,bed,span.y==t),roof,span.x==t);
    travel+=t;
    site+=d*t;
    let outRay=refract(d,-n,1.521);
    d=reflect(d,n);
    if(dot(outRay,outRay)>.1){
      let f=.044+.956*pow(1.-clamp(dot(outRay,n),.0,1.),5.);
      return PrismExit(site,outRay,d,travel,1.-f);
    }
  }
  return PrismExit(site,d,d,travel,.0);
}

struct SecondSurface {
  site:vec3f,
  ray:vec3f,
  attenuation:f32,
}

fn opposite(mid:vec3f,d:vec3f,bearing:f32)->SecondSurface {
  let b=dot(mid.xz,d.xz);
  let a=dot(d.xz,d.xz);
  let discriminant=b*b-a*(dot(mid.xz,mid.xz)-.784996);
  let step=clamp((-b+sqrt(max(.0,discriminant)))/max(.00001,a),.0,2.3);
  let q=mid+d*step;
  let az=atan2(q.x,q.z)-bearing;
  let offset=(fract(az*.954929658+.5)-.5)*1.04719755;
  let frame=bearing+az-offset;
  let axis=vec3f(sin(frame),0.,cos(frame));
  let radial=normalize(vec3f(q.x,0.,q.z)+.00001*axis);
  let r=length(vec2f(sin(offset)*.886,q.y));
  // Cubic inverse of the twenty ring radii, in metres.
  let ring=fract(r*(6.36957+r*(39.78333-9.39847*r))+.01077);
  let rim=1.-smoothstep(.012,.107,min(ring,1.-ring));
  let edge=(1.-smoothstep(.473,.513,abs(offset)))*(1.-smoothstep(.478,.518,abs(q.y)));
  let inner=refract(d,-radial,1./1.521);
  let o=q+inner*(.013+.03*(1.-ring));
  let meridian=normalize(vec3f(o.x,0.,o.z));
  let ideal=refract(normalize(o),-meridian,1./1.521);
  let normal=normalize(ideal*1.521-axis+.003*(ring-.5)*radial);
  let transmitted=refract(inner,-normal,1.521);
  let trapped=dot(transmitted,transmitted)<.1;
  let exit=select(transmitted,reflect(inner,normal),trapped);
  let band=fract(abs(q.y)*20.4);
  let tail=normalize(d+vec3f(.087*sin(30.*az),.41*(band-.5),.12*cos(29.*az)));
  let inside=abs(q.y)<.51&&step>.012;
  let attenuation=select(.54+.32*band,edge*(1.-.86*rim)*select(1.,.48,trapped),inside);
  return SecondSurface(q,select(tail,exit,inside),attenuation);
}`;
