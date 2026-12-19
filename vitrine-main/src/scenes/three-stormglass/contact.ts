// The offline cache knows about the heavy, static castings. Sample the
// resolved camera view as well, so moving teeth and small fittings make contact.
import { INV_DEPTH } from './config/constants';

export const CONTACT = `
${INV_DEPTH}
fn occlusion(segment:vec3f,pixel:vec2f,zBuffer:texture_depth_multisampled_2d)->f32{
  let size=vec2f(textureDimensions(zBuffer));
  let invDepth=depthReciprocal(textureLoad(zBuffer,vec2i(pixel),0));
  let centre=segment*invDepth;
  let X=dpdx(centre);
  let Y=dpdy(centre);
  let N=cross(dpdx(segment),dpdy(segment));
  let n=N*inverseSqrt(max(1.e-24,dot(N,N)))*sign(dot(N,-segment));
  let spacing=length(Y)/invDepth;
  if(invDepth<.112 || spacing>.041){return 1.;}
  let scale=min(56.,.095/max(.0001,spacing));
  let angle=fract(52.982*fract(dot(pixel,vec2f(.06711056,.00583715))))*6.283185;
  let turn=mat2x2f(-.7373688,.67549,-.67549,-.7373688);
  var dir=vec2f(cos(angle),sin(angle));
  var occ=.0;
  for(var i=0;i<10;i++){
    let f=(f32(i)+.71)*.1;
    let o=round(dir*(1.72+f*f*scale));
    let uv=clamp(pixel+o,vec2f(0.),size-1.);
    let d=textureLoad(zBuffer,vec2i(uv),0);
    let gap=(centre+X*o.x+Y*o.y)*(1./depthReciprocal(d))-segment;
    let l2=dot(gap,gap);
    let radius=clamp(1.-l2*67.,0.,1.);
    let wedge=(dot(n,gap)-max(.00069,spacing*.39))*inverseSqrt(max(l2,1.e-10));
    occ+=max(0.,wedge-.087)*radius*radius;
    dir=turn*dir;
  }
  return max(.49,1.-.152*occ);
}`;
