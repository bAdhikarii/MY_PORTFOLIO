// Analytic in lens space so even a heavily magnified ray can hit the base,
// chimney or flue without another view-dependent cube capture.
export const LAMP = `
fn hitSleeve(o:vec3f,d:vec3f,r:f32,lower:f32,upper:f32)->f32{
  let a=dot(d.xz,d.xz);
  let b=dot(o.xz,d.xz);
  let disc=b*b-a*(dot(o.xz,o.xz)-r*r);
  let ellipse=(-b+vec2f(-1.,1.)*sqrt(max(.0,disc)))/max(.000001,a);
  let limits=(vec2f(lower,upper)-o.y)/(d.y+.000001);
  let front=max(ellipse.x,min(limits.x,limits.y));
  let back=min(ellipse.y,max(limits.x,limits.y));
  return select(12.,front,disc>.0&&front>.0&&front<back);
}

fn fixture(o:vec3f,d:vec3f,fill:vec3f,m:vec4f,key:vec4f)->vec4f{
  let stem=hitSleeve(o,d,.051,-1.09,-.238);
  let socket=hitSleeve(o,d,.13,-.269,-.159);
  let cap=hitSleeve(o,d,.103,-.163,-.105);
  let flue=hitSleeve(o,d,.074,.239,1.39);
  let hood=hitSleeve(o,d,.148,.182,.263);
  let chimney=hitSleeve(o,d,.084,-.111,.202);
  let t=min(min(stem,min(socket,cap)),min(flue,hood));
  let heat=vec3f(1.,.373,.063);
  if(t<chimney && t<4.){
    let h=o+t*d;
    let n=normalize(h.xz+vec2f(.0001));
    let grazing=1.-abs(dot(d.xz,n));
    let black=select(1.,.36,t==stem||t==flue);
    let tooth=pow(max(.0,cos(h.y*312.)),8.);
    let env=vec3f(.578,.337,.147)*(.043+.173*tooth+fill*.32)*key.x;
    let reflected=heat*m.z*exp(-13.*abs(h.y))*(.38+3.69*tooth);
    return vec4f((env+reflected)*(.68+grazing)*black,.96);
  }
  if(chimney<4.){
    let q=o+chimney*d;
    let rim=pow(1.-abs(dot(d.xz,q.xz/.084)),3.);
    let light=vec3f(.22,.38,.41)*(.23+.51*rim)*key.x;
    return vec4f(light+heat*(.21+.879*rim)*m.z,.24+.4*rim);
  }
  return vec4f(0.);
}`;
