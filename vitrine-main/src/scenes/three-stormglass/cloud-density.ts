import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import { Fn, globalId, texture3D, textureStore, wgslFn } from 'three/tsl';
import * as THREE from 'three/webgpu';

const SIZE = 128;
const seed = wgslFn(`
fn cloudSeed(id:vec3u)->vec4f{
  let p=(vec3f(id)+.5)/${SIZE}.;
  let n=gradientGrid(p,4)+.517*gradientGrid(p,8)+.237*gradientGrid(p,16)+.113*gradientGrid(p,32);
  let a=cells(p,6);
  let b=cells(p,12);
  let c=cells(p,24);
  let broad=.581*a+.284*b+.135*c;
  return clamp(vec4f(.5+n*.78,broad,b,c),vec4f(0.),vec4f(1.));
}
fn jitter3(cell:vec3i,n:i32)->vec3f {
  let q=vec3u((cell+n)%n);
  var k=(q*vec3u(9719u,7949u,31489u)+vec3u(2190067u,97163u,39017u))*1664525u+1013904223u;
  k+=k.yzx*k.zxy;
  k=k^(k>>vec3u(16u));
  k+=k.zxy*k.yzx;
  return vec3f(k&vec3u(0xffffffu))/16777216.;
}
fn gradientGrid(p:vec3f,n:i32)->f32 {
  let h=p*f32(n);
  let base=vec3i(floor(h));
  let u=fract(h);
  let s=u*u*u*(u*(6.*u-15.)+10.);
  var field=0.;
  for(var i=0;i<8;i++){
    let cell=vec3i(i&1,(i>>1u)&1,(i>>2u)&1);
    let delta=vec3f(cell)-u;
    let gradient=normalize(jitter3(cell+base,n)-.50001);
    let w=1.-abs(s-vec3f(cell));
    field+=w.x*w.y*w.z*dot(gradient,delta);
  }
  return field;
}
fn cells(p:vec3f,n:i32)->f32 {
  let h=p*f32(n);
  let corner=vec3i(floor(h));
  var d=1.;
  for(var z=-1;z<=1;z++){
    for(var y=-1;y<=1;y++){
      for(var x=-1;x<=1;x++){
        let k=corner+vec3i(x,y,z);
        let offset=vec3f(k)-h+.04+.92*jitter3(k,n);
        d=min(d,dot(offset,offset));
      }
    }
  }
  return 1.-sqrt(d);
}`);

// A small tileable 3D field is shared by the slow anvil, the ragged low front,
// and the optical-depth samples between the cloud and the sun.
export function weatherNoise(ctx: ThreeWebGPUContext) {
  const volume = ctx.disposables.track(new THREE.Storage3DTexture(SIZE, SIZE, SIZE));
  volume.type = THREE.UnsignedByteType;
  volume.wrapS = volume.wrapT = volume.wrapR = THREE.RepeatWrapping;
  volume.minFilter = volume.magFilter = THREE.LinearFilter;
  volume.generateMipmaps = false;
  const kernel = ctx.disposables.track(
    Fn(() => {
      textureStore(volume, globalId, seed(globalId));
    })().computeKernel([4, 4, 4]),
  );
  ctx.renderer.compute(kernel, [SIZE / 4, SIZE / 4, SIZE / 4]);
  return texture3D(volume);
}

export const EXTINCTION = `fn extinction(env:vec4f)->f32{
  return 16.7+5.1*env.y;
}`;

// Space is in kilometres. The lower deck runs across the slower circulation
// aloft. Eye and light rays both intersect the same eroded cloud volume.
export const CLOUD_MASS = `
fn cloudFloor(env:vec4f)->f32{
  return mix(.284,.124,env.y);
}
${EXTINCTION}
fn deckPoint(p:vec3f,time:f32,env:vec4f)->vec3f{
  let shear=(p.y-.64)*(.39+.17*sin(.073*time))*(.24+.76*env.w);
  return p-vec3f(.022,.0,.0087)*time+vec3f(shear,.41*shear,.19*shear);
}
fn cloudMass(p:vec3f,time:f32,noise:texture_3d<f32>,s:sampler,fine:bool,env:vec4f)->f32{
  var q=deckPoint(p,time,env);
  let anvil=p-vec3f(.014,-.00028,.0028)*time;
  let high=textureSampleLevel(noise,s,anvil*vec3f(.126,.173,.126)+vec3f(.612,.556,.019),0.);
  let travel=p.xz-vec2f(.022,.0087)*time;
  var shield=.0;
  var roll=.0;
  if(env.y>.001){
    let along=dot(travel,vec2f(.93,.368));
    let across=dot(travel,vec2f(-.368,.93));
    let lip=along-.39-.26*sin(1.37*across+.27)+.47*(high.r-.5)+.16*(high.b-.5);
    let edge=1.47*sin(.68*lip);
    shield=1.-smoothstep(-.68,.165,edge);
    roll=exp(-edge*edge*5.8);
    let angle=env.y*roll*(.92+.28*sin(time*.16+across*2.));
    let cell=vec2f(edge,p.y-.435);
    let spin=vec2f(-cell.y,cell.x)*sin(angle)+cell*(cos(angle)-1.);
    let drag=.462*sin(.834*along)*env.y;
    q+=vec3f(.93*spin.x-.93*drag,spin.y+.131*env.y*(high.g-.5),.368*(spin.x-drag));
  }
  let detail=textureSampleLevel(noise,s,q*vec3f(.41,.72,.464)+vec3f(.391,.033,.521+time*.00097),0.);
  let air=1.-smoothstep(.0,.553,env.x);
  let foot=.362+.109*air+env.y*(.263-.071*shield-.173*roll-.136*(high.g-.52));
  let h=(p.y-foot)/(1.089-foot);
  let low=h+.332*(high.g-.524)+.183*(detail.r-.511);
  let thick=smoothstep(-.054,.153,low)*(1.-smoothstep(.49+.23*env.y,1.01,low+.29*(detail.r-.5)));
  let billow=.388*high.r+.277*high.g+.511*detail.r+.47*detail.g;
  let toGap=travel-p.y*vec2f(2.0513,-3.4534)+vec2f(.061,-.05);
  let channel=sin(4.08*dot(toGap,vec2f(.8598,.5107))+.73*(high.g-.5)+.32*(high.r-.5));
  let front=sin(1.31*dot(toGap,vec2f(.49557,-.83429))+.944*(high.r-.5));
  let gap=exp(-channel*channel*2.438-front*front*.44);
  let depth=1.-smoothstep(2.1,6.4,length(p));
  let storm=-.13+.027*shield+.081*roll+.239*smoothstep(.432,.864,p.y);
  var water=billow-.796-.302*gap*(1.-env.y)-.36*(1.-thick)+storm*env.y-.164*air;
  var stratus=-.7;
  if(env.y>.001&&p.y<.692){
    let shear=textureSampleLevel(noise,s,q*vec3f(.912,1.986,1.09)+vec3f(.512,.43,.218),0.);
    let band=p.y-.389+.076*roll+.191*(detail.g-.54)+.143*(high.r-.48)+.081*(shear.g-.53);
    let shelf=1.-smoothstep(.031,.107+.091*roll,abs(band));
    let lifted=.606*detail.r+.448*detail.g+.327*shear.r+.231*high.g+.159*shear.g;
    stratus=lifted-.955+.162*roll+.081*shield-.43*(1.-shelf);
  }
  var erosion=.0;
  if(fine&&depth>.0&&max(water,stratus)>-.126){
    let curl=textureSampleLevel(noise,s,q*vec3f(2.23,1.76,2.29)+vec3f(.142,.9+.0037*time,.316),0.);
    let ridge=textureSampleLevel(noise,s,q*vec3f(4.59,5.6,4.59)+.066*curl.brg,0.);
    erosion=depth*(.199*(curl.g-.56)+.203*(curl.r-.519)+.142*(ridge.g-.47));
  }
  let scud=smoothstep(-.036,.151,stratus+erosion)*env.y*smoothstep(.124,.188,p.y)*(1.-smoothstep(.507,.692,p.y));
  return max(smoothstep(-.011,.161,water+erosion)*thick,scud);
}
`;
