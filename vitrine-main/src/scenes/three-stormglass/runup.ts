// Only render sampling is interpolated. Impacts use the exact fixed step.
export const SURF_FRAME = `
fn shoreFrame(prev:texture_2d<f32>,now:texture_2d<f32>,s:sampler,uv:vec2f,phase:f32)->vec4f{
  return mix(textureSampleLevel(prev,s,uv,0.),textureSampleLevel(now,s,uv,0.),phase);
}`;

// A steep face can deflect spray well above the free surface. Only the
// fraction that spills across the rim raises the continuous water mesh.
export const FREE_SURFACE = `
fn liftAt(f:vec2f,wave:f32,roll:f32,head:f32)->f32 {
  let shoal=1.-smoothstep(.0,16.,max(.0,f.x));
  let residual=roll+shoal*(.043+.14*smoothstep(-.12,1.2,wave));
  let reach=1.-smoothstep(-2.21,2.23,f.x);
  let crest=wave+residual;
  let surplus=max(.0,head-crest-.16);
  let punch=.946*(1.-exp(-.64*surplus));
  let depth=clamp(.366*(head-f.y),.0,.91);
  let overflow=min(.701*head-.76,max(.0,f.y)+depth)-crest;
  let spill=clamp(overflow,.0,2.41+.2*wave);
  return residual+reach*mix(punch,spill,reach)*smoothstep(-.7,1.16,head);
}`;

// X is the leading edge of the uprush, Y the top of its draining film and
// Z the last high-water mark, all in metres above mean sea level. W is
// short-lived aeration. Only overtopped cells can carry water farther inland.
export function uprush(grid: number, dt: number) {
  return `
fn uprush(at:vec2u,bed:texture_2d<f32>,film:texture_2d<f32>,surf:vec4f,
    deposit:u32,clear:f32,elapsed:f32,ocean:texture_2d_array<f32>,s:sampler)->vec4f{
  let p=vec2i(at);
  let shore=textureLoad(bed,p,0);
  let coast=(shore.x-.5)*72.;
  let level=38.*shore.g-18.;
  let empty=vec4f(-6.,-6.,-6.,.0);
  if(coast < -18. || coast>6. || any(at==vec2u(0)) || any(at>=vec2u(${grid - 1}u))){return empty;}
  let reset=clear>.5;
  let old=textureLoad(film,p,0);
  let prev=select(old,empty,reset);
  let dt=${dt};
  let hit=surf.w;
  let sea=coast>-.91;
  var incident=-6.;
  if(sea){
    let site=((vec2f(at)+.5)/${grid}.-.5)*288.;
    incident=orbitSample(ocean,s,restPoint(site,ocean,s)).x+surf.x;
  }
  let push=select(-6.,incident+hit*(2.04+3.51*hit)+.15*max(.0,surf.y),sea);
  var feed=vec2f(-6.,.0);
  if(coast<.75 && !reset){
    let x=vec2i(1,0);
    let y=vec2i(0,1);
    feed=max(max(overtopped(p+x,bed,film,coast),overtopped(p-x,bed,film,coast)),
             max(overtopped(p+y,bed,film,coast),overtopped(p-y,bed,film,coast)));
  }
  // Limit how fast a wave can cross a shelf and reach a sheltered wall.
  let upper=max(push,feed.x);
  let footing=min(upper,min(level-.88,3.1));
  let start=max(prev.x,footing);
  let change=clamp(.6*(upper-start),-dt*4.8,dt*(10.8+11.2*max(hit,feed.y)));
  let head=max(select(-6.,incident,sea),start+change);
  let rush=max(hit,feed.y*smoothstep(-.6,.94,head));
  let bubbles=max(rush,prev.w*exp(-dt*2.97));
  let spray=select(-6.,f32(deposit)/256.-6.,!reset && deposit>0u);
  let history=select(old.yz,prev.yz,elapsed>.0);
  let d=history.x-elapsed*(1.29+.19*max(.0,history.x));
  let retreat=max(head,max(spray-.3,d));
  let high=history.y-elapsed*(.117+.012*max(.0,history.y));
  return vec4f(head,retreat,max(max(retreat,spray),high),bubbles);
}

fn overtopped(p:vec2i,bed:texture_2d<f32>,film:texture_2d<f32>,coast:f32)->vec2f {
  let terrain=textureLoad(bed,p,0).xy;
  let prior=textureLoad(film,p,0);
  let clearance=prior.x-(38.*terrain.g-18.);
  let inland=coast-(terrain.r-.5)*72.;
  let loss=.224+.49*max(.0,inland)+1.74*max(.0,.05-clearance);
  return select(vec2f(-6.,0.),vec2f(prior.x-loss,prior.w*.916),clearance>-.39);
}`;
}
