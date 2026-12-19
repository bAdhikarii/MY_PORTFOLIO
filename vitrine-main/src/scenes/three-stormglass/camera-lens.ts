// The circle of confusion is in screen pixels. Keep foreground silhouettes
// sharp when the background is several metres behind the focal plane.
export const LENS = `
fn lensSample(uv:vec2f,frame:texture_2d<f32>,fs:sampler,zBuffer:texture_depth_multisampled_2d,
  focal:vec2f,z:f32,c:vec3f,lowPass:f32)->vec3f{
  if(focal.y==.0&&lowPass==.0){return c;}
  let size=vec2f(textureDimensions(frame));
  let disk=clamp(focal.y*abs(1./z-1./focal.x)*size.y/1080.,.0,5.3);
  let spread=max(lowPass,.39+disk);
  let radius=spread/size;
  var sum=c;
  var weight=1.;
  let angle=fract(52.982*fract(dot(uv*size,vec2f(.06711056,.00583715))))*6.283185;
  let turn=mat2x2f(-.7373688,.67549,-.67549,-.7373688);
  var ray=vec2f(cos(angle),sin(angle));
  let iterations=select(5,12,spread>1.25);
  let invZ=1./z;
  for(var k=1;k<=iterations;k++){
    let reach=sqrt(f32(k)/f32(iterations));
    let q=clamp(uv+ray*radius*reach,vec2f(.0001),vec2f(.9999));
    let depth=textureLoad(zBuffer,vec2i(q*size),0);
    let sampleInv=depthReciprocal(depth);
    let valid=smoothstep(-.42,-.065,invZ-sampleInv);
    let tap=textureSampleLevel(frame,fs,q,0.).rgb;
    let w=(.24+.76*valid)*(.86+.14*min(dot(tap,vec3f(.22,.67,.11)),4.));
    sum+=tap*w;
    weight+=w;
    ray=turn*ray;
  }
  return mix(c,sum/weight,min(1.,.65+.22*lowPass+disk*.46));
}

fn sunMist(eye:vec3f,rd:vec3f,dist:f32,shadow:texture_2d<f32>,sunM:mat4x4f,
    L:vec3f,uv:vec2f)->f32{
  let count=12;
  let stepLength=min(dist,7.14)/f32(count);
  let jitter=fract(52.982*fract(dot(uv,vec2f(.06711056,.00583715))));
  var contribution=0.;
  for(var i=0;i<count;i++){
    let p=eye+rd*(f32(i)+jitter)*stepLength;
    let ndc=sunM*vec4f(p,1.);
    let st=ndc.xy*vec2f(.5,-.5)+.5;
    let pixel=vec2i(st*vec2f(textureDimensions(shadow)));
    let d=textureLoad(shadow,pixel,0).r;
    let z=6.+dot(p,L);
    let inRoom=1.-smoothstep(3.76,4.01,length(p.xz));
    let guard=1.-smoothstep(.0,.02,d-z);
    let s=-dot(p.xz,L.xz);
    let closest=length(p.xz+L.xz*max(0.,s));
    let cage=mix(.21,1.,smoothstep(.814,.954,closest));
    contribution+=guard*inRoom*cage;
  }
  return contribution*stepLength;
}`;
