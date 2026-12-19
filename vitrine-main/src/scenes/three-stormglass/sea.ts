import { CAMERA_ONLY, SEA_LEVEL } from './config/constants';
import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import {
  cameraPosition,
  positionGeometry,
  positionWorld,
  sampler,
  screenUV,
  uniform,
  varying,
  wgslFn,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { type Lighting, WEATHER_LIGHT } from './lighting';
import { BAND_SAMPLING, LENGTHS, N, simulateSea } from './spectrum';
import { BED, createHeadland, type Shoreline, SURFACE_NOISE } from './headland';
import { surfMeter } from './surf-audio';
import { spindrift } from './spray';
import { sheets } from './breakers';
import { surf, surfSteps, RATE, DT } from './surf';
import { FREE_SURFACE, SURF_FRAME } from './runup';
import { CLOUDS } from './sky';
import { SKY_LIGHT } from './weather-state';
import { oceanGrid, restGrid } from './ocean-grid';
import { swellProbe } from './swell-probe';

const displace = wgslFn(`
fn swell(p:vec3f,key:vec4f,waves:texture_2d_array<f32>,s:sampler,bed:texture_2d<f32>,b:sampler,flow:texture_2d<f32>,film:texture_2d<f32>,
  prev:texture_2d<f32>,lastFilm:texture_2d<f32>,phase:f32) -> vec4f {
  let q=p.xz;
  let r=length(q);
  let width=1.04*p.y;
  let h=waveBand(waves,s,q,0u,width)
       +waveBand(waves,s,q,1u,width)*(1.-smoothstep(139.,414.,r))
       +waveBand(waves,s,q,2u,width)*.87;
  let f=sounding(bed,b,q+h.yz);
  let st=(q+h.yz)/288.+.5;
  var roll=.0;
  var surge=vec4f(-6.,-6.,-6.,.0);
  if(f.x<30.){roll=shoreFrame(prev,flow,b,st,phase).x;}
  if(f.x<2.3){surge=shoreFrame(lastFilm,film,b,st,phase);}
  let lift=liftAt(f,h.x,roll,surge.x);
  let fade=1.-smoothstep(492.,1648.,r);
  let position=vec3f(q.x,${SEA_LEVEL},q.y)+vec3f(h.y,h.x+lift,h.z)*fade;
  // A low sun or moon can fall behind another crest. Compare heights
  // along the light ray, including the horizontal motion of both crests.
  let L=illuminant(key);
  var shelter=.0;
  if(r<335.){
    var span=2.35;
    for(var j=0;j<4;j++){
      let ahead=q+span*L.xz;
      let pitch=max(width,.136*span);
      let ridge=waveBand(waves,s,ahead,0u,pitch)+waveBand(waves,s,ahead,1u,pitch);
      let travel=span+dot(ridge.yz-h.yz,L.xz)/dot(L.xz,L.xz);
      let overlap=ridge.x-h.x-lift-max(.0,travel)*L.y;
      let radius=.26+.038*span;
      shelter=max(shelter,smoothstep(-radius,radius,overlap));
      span*=2.19;
    }
  }
  return vec4f(position,shelter*(1.-smoothstep(142.,335.,r)));
}
${BAND_SAMPLING}
${SURF_FRAME}
${FREE_SURFACE}
${SKY_LIGHT}
${BED}`);

const oceanSurface = wgslFn(`
fn northSea(p:vec3f,q:vec2f,shelter:f32,eye:vec3f,m:vec4f,key:vec4f,exposed:f32,wind:f32,skyTime:f32,water:texture_2d_array<f32>,velocity:texture_2d_array<f32>,s:sampler,
  slopes:texture_2d_array<f32>,ms:sampler,clouds:texture_2d<f32>,cs:sampler,bed:texture_2d<f32>,b:sampler,flow:texture_2d<f32>,film:texture_2d<f32>,
  prev:texture_2d<f32>,lastFilm:texture_2d<f32>,phase:f32,screenX:f32,grid:f32)->vec3f{
  let L=illuminant(key);
  let d=normalize(p-eye);
  let dist=length(p-eye);
  let bedData=sounding(bed,b,p.xz);
  let shallows=1.-smoothstep(.0,14.,max(.0,bedData.x));
  let col=capeShadow(bed,b,p.xz,lunar(key));
  let h0=bandSample(water,s,q,0u);
  let h1=bandSample(water,s,q,1u);
  let longMotion=bandSample(velocity,s,q,0u);
  let shortMotion=bandSample(velocity,s,q,1u);
  let compression=vec2f(longMotion.z,shortMotion.z);
  let dx=dpdx(q);
  let dy=dpdy(q);
  let px=max(length(dx),length(dy));
  let major=facet(slopes,ms,q,dx,dy,0u);
  let secondary=facet(slopes,ms,q,dx,dy,1u);
  let tiny=facet(slopes,ms,q,dx,dy,2u);
  let ripple=facet(slopes,ms,q,dx,dy,3u);
  let whitecapScale=inverseSqrt(1.+39.*px*px);
  let st=p.xz/288.+.5;
  var state=vec4f(.0);
  var delta=vec2f(.0);
  var surge=vec4f(-6.,-6.,-6.,.0);
  if(bedData.x<30.){
    state=shoreFrame(prev,flow,b,st,phase);
    let drift=shoreFrame(prev,flow,b,st+vec2f(.001953125,.0),phase).x;
    let crosswind=shoreFrame(prev,flow,b,st+vec2f(.0,.001953125),phase).x;
    delta=(state.xx-vec2f(drift,crosswind))/.5625;
  }
  if(bedData.x<6.){surge=shoreFrame(lastFilm,film,b,st,phase);}
  let along=dot(q,vec2f(.935,.355));
  let across=dot(q,vec2f(-.355,.935));
  let breeze=grain2(vec2f(.061*(along-2.34*m.y),.169*across));
  let cap=.59+.836*breeze;
  let face=vec3f(major.x+secondary.x,1.,major.y+secondary.y);
  let chop=.84;
  let right=dpdx(p);
  let up=dpdy(p);
  let normal=cross(right,up);
  let bank=normalize(normal*sign(normal.y)+vec3f(.0,1.e-12,.0));
  let flood=(1.-smoothstep(-2.79,2.57,bedData.x))*smoothstep(.069,.587,surge.w);
  let tilt=mix(delta+face.xz,bank.xz/max(.24,bank.y),.713*flood);
  let slope=tilt+tiny.xy*chop+ripple.xy*cap;
  let variance=major.z+secondary.z+chop*chop*tiny.z+cap*cap*ripple.z;
  let raw=normalize(vec3f(slope.x,1.,slope.y));
  let view=-d;
  let n=normalize(raw+view*(1.47*max(.0,-dot(view,raw))));
  let cosine=clamp(dot(view,n),0.,1.);
  let foamSide=1.-smoothstep(-.05,.13,dot(view,raw));
  let nx=dpdx(n);
  let ny=dpdy(n);
  let curvature=.048*(dot(nx,nx)+dot(ny,ny));
  let alpha2=.00037+.00071*wind*wind*cap*cap+min(.079,.165*variance+min(.006,curvature));
  let alpha=sqrt(alpha2);
  let mirror=reflect(d,n);
  // A wave face reflecting below the horizon sees the rest of the sea.
  // Reduce the sky return continuously across the footprint of its slopes.
  let r=normalize(vec3f(mirror.x,sqrt(mirror.y*mirror.y+.25*alpha2),mirror.z));
  let visible=smoothstep(-.15-alpha,.102+alpha,mirror.y);
  let sky=mix(vec3f(.175,.254,.342),vec3f(.063,.142,.204),r.y);
  let light=max(0.,dot(d,L));
  let incident=mix(sky,clamp(skyAt(r,p,skyTime,clouds,cs,key),vec3f(.0),vec3f(1.12)),.374);
  let land=obstructed(p,r,alpha,bed,b);
  let reflected=mix(incident,vec3f(.013,.026,.035),land)*(1.-.58*col);
  let reflection=mix(vec3f(.019,.056,.068),reflected,.46+.54*visible);
  let moon=lunar(key);
  let glint=specularWater(view,n,L,alpha2,cosine);
  let sheen=pow(clamp(dot(r,L),.0,1.),29.)*(.13+.87*visible);
  let golden=vec3f(1.,.656,.332)*(.079*glint+.112*sheen);
  let arc=pow(clamp(dot(reflect(d,normalize(face)),L),.0,1.),8.);
  let fringe=arc*smoothstep(.049,.231,alpha)*pow(1.-cosine,2.);
  let moonpath=vec3f(1.,1.146,1.38)*(.241*glint+.297*sheen+.727*fringe);
  let irradiance=exposed*(1.-col)*(1.-.836*shelter);
  let direct=mix(golden,moonpath,moon)*irradiance*(1.-.42*land);
  let crest=smoothstep(-.073,1.41,.559*h0.x+h1.x+.331*(1.-compression.y));
  let scatter=vec3f(.006,.032,.042)*(.65+.947*crest+.71*shallows+.183*moon)*(1.-.65*col);
  let thin=smoothstep(.08,1.17,.37*h0.x+h1.x+.65*(1.-compression.y));
  let transmitted=pow(light,4.)*crest*(.24+.88*irradiance)*max(.0,.63-.55*dot(n,L));
  let glow=mix(vec3f(.011,.137,.139),vec3f(.029,.361,.284),thin)*transmitted;
  let F=.0204+(.981-.51*sqrt(alpha))*pow(1.-cosine,5.);
  let backwash=vec3f(.024,.113,.117)*sqrt(max(.0,state.z))*(.38+.77*crest);
  let base=mix(scatter+glow+backwash,reflection,F)+direct;
  let spilling=1.-smoothstep(.07,.63,compression.x+compression.y-1.);
  let folding=major.w*.84+secondary.w*.89+tiny.w*.361*whitecapScale+.31*spilling*crest+.19*foamSide*spilling;
  let foamZone=1.-smoothstep(1.08,17.,bedData.x);
  let crests=textureGather(1,bed,b,st)*38.-18.;
  let lip=max(max(crests.x,crests.y),max(crests.z,crests.w));
  let edge=smoothstep(-.87,.52,lip-(p.y-(${SEA_LEVEL})));
  let agitation=clamp(.41*state.z+.84*state.w+.52*surge.w+.17*abs(state.y),.0,1.);
  let contact=edge*agitation;
  let wash=state.z*.72+foamZone*.085*smoothstep(-.55,1.66,h0.x-h1.x)
     +min(.132,.124*abs(state.y))+.305*contact+flood*(.081+.267*surge.w);
  let foamMass=clamp(folding+wash,.0,1.-.198*flood);
  var c=base;
  if(foamMass>.048){
    let fresh=max(spilling*crest,max(flood,contact));
    let flowRate=longMotion+shortMotion;
    let transport=vec3f(flowRate.x,flowRate.w+state.y,flowRate.y);
    // Project the orbital velocity into the material coordinates of this
    // triangle. Horizontal compression stretches the shutter footprint.
    let ax=cross(up,view);
    let ay=cross(view,right);
    let det=dot(right,ax);
    let projected=(dx*dot(transport,ax)+dy*dot(transport,ay))*det/max(1.e-20,det*det);
    let driftRate=vec2f(.404,.182);
    let path=(projected+driftRate)/120.;
    let travel=path*(1.-smoothstep(.027,.057,px))/max(1.,length(path)/.11);
    let center=q+.54*delta-driftRate*m.y;
    let taps=select(1,5,length(travel)>.004);
    let stride=travel/f32(taps);
    let width=sqrt(px*px+.18*dot(stride,stride));
    var air=vec3f(.0);
    for(var i=0;i<taps;i++){
      air+=capFoam(center+f32(i-taps/2)*stride,width,foamMass,fresh);
    }
    air/=f32(taps);
    // A sheet stretched over a lip needs detail along Y, where the
    // horizontal coordinates of the open-water spectrum collapse.
    let broken=max(flood,contact);
    if(broken>.01){
      let slide=vec2f(.79,-.53)*(p.y+2.79*m.y);
      let sheet=1.83*p.xz+slide+.37*q;
      let lace=weathering(sheet*1.13+air.z);
      let holes=grain2(sheet*6.7+2.471*lace);
      let fizz=.831*(lace-.49)+.38*(holes-.5);
      let cover=smoothstep(.19,1.073,foamMass+fizz+.437*(air.x-.76));
      air.x=mix(air.x,cover,broken);
      air.y*=1.+broken*(.847*fizz-.18*(1.-bank.y));
    }
    let diffuse=mix(vec3f(.92,.737,.515),vec3f(1.09,1.29,1.61),moon)*irradiance;
    let foamLight=vec3f(.54,.684,.775)*(1.-.16*shelter)+diffuse*(.234+.813*max(.0,dot(n,L)));
    let froth=foamLight*air.y*(.57+.395*air.z+.151*fresh);
    let entrained=vec3f(.059,.132,.131)*sqrt(max(0.,air.z))*foamMass*(1.-.51*col);
    c=mix(base+entrained,froth,air.x);
  }
  let haze=1.-exp(-dist*.00146*(.62+.38*key.y));
  let natural=mix(c,horizonMist(d,L,lunar(key))*(.35+.65*smoothstep(202.,1100.,dist)),haze);
  if(dist>548.){
    let horizon=normalize(vec3f(d.x,.0,d.z));
    let border=cloudView(horizon,skyTime,clouds,cs,L).rgb;
    return skylightColor(mix(natural,border,smoothstep(548.,1690.,dist)),key);
  }
  let shaded=skylightColor(natural,key);
  if(grid<=.0||screenX>=grid+.003){return shaded;}
  // A metre in the undisplaced coordinates contracts as a crest folds.
  let footprint=max(abs(dx)+abs(dy),vec2f(.0001));
  let fineGrid=ruled(q,footprint);
  let majorGrid=ruled(q*.2,footprint*.2);
  let height=smoothstep(-2.8,2.9,p.y-(${SEA_LEVEL}));
  let facing=clamp(dot(n,normalize(vec3f(-.43,.66,-.78))),.0,1.);
  let baseGrid=mix(vec3f(.003,.011,.024),vec3f(.022,.195,.241),height*height)*(.41+1.07*facing);
  let lines=(.31*fineGrid+.72*majorGrid)*vec3f(.24,.93,1.34);
  let crush=1.-smoothstep(.03,.38,min(compression.x,compression.y));
  let whitecap=vec3f(1.07,.438,.061)*max(crush,smoothstep(.42,.86,state.z));
  let diagram=baseGrid+lines+whitecap;
  let opacity=(1.-smoothstep(grid-.003,grid+.003,screenX))*(1.-smoothstep(82.,227.,dist));
  return mix(shaded,diagram,opacity);
}
// Open up individual cells only while their web can be resolved.
fn capFoam(q:vec2f,px:f32,mass:f32,fresh:f32)->vec3f{
  let uv=q*vec2f(1.083,.738);
  let eddy=weathering(uv*.329);
  let braid=weathering(uv*.852+eddy*1.81);
  let thread=uv*3.89+vec2f(2.46*braid+1.19*eddy,1.67*eddy-braid);
  let fine=mix(weathering(thread),.5,smoothstep(.052,.48,px));
  let vein=1.-smoothstep(.01,.107,abs(braid-.469+.233*(fine-.5)));
  let bank=mass+.87*(braid-.523)+.71*(fine-.5)+.924*(eddy-.5)+.19*vein;
  let bulk=smoothstep(.337,1.014,bank);
  let sheet=vec2f(bulk+.122*vein,.52+.45*fine+.076*vein);
  var film=sheet;
  if(px<.129){
    let warp=vec2f(fine-.5,braid-.5);
    let step=1.1*px;
    let detail=spume(uv,warp,step,bank,fresh);
    let close=.966*(1.-smoothstep(.015,.129,step));
    film=mix(sheet,vec2f(detail.x,sheet.y+detail.y),close);
  }
  let coverage=clamp(film.x*smoothstep(.048,.339,mass),.0,.997);
  return vec3f(coverage,film.y,bulk);
}
fn spume(uv:vec2f,warp:vec2f,px:f32,bank:f32,fresh:f32)->vec2f{
  let cell=mat2x2f(7.73,4.87,-3.72,10.8)*uv+warp*1.26;
  let swirl=grain2(cell);
  let filaments=mix(.5,grain2(1.91*cell+vec2f(1.11*swirl,-.77*warp.x)),1.-smoothstep(.012,.072,px));
  let k=1.-smoothstep(.008,.047,px);
  let micro=1.-smoothstep(.003,.022,px);
  let pores=mix(.5,grain2(uv*36.7+1.28*vec2f(filaments,swirl)),k);
  let flecks=mix(.5,grain2(uv*87.3+vec2f(pores,swirl)),micro);
  let h=swirl-.447+.244*(filaments-.5)+.175*(pores-.5);
  let lace=(1.-smoothstep(.009,.061+1.44*px,abs(h)))/(1.+15.*px);
  let gaps=.58*(swirl-.5)+.52*(filaments-.5)+.562*(pores-.5)+.51*(flecks-.5);
  let strands=smoothstep(.399,.956,bank+gaps+.19*lace+.064*fresh);
  let web=lace*smoothstep(.042,.553,bank)*(.253+.326*pores);
  let bubble=smoothstep(.038,.318,pores+.49*(flecks-.5)+.15*fresh);
  let foam=max(strands,web)*(.25+.75*bubble);
  let light=.215*(swirl-.5)+.324*(pores-.5)+.392*(flecks-.5)+.134*lace;
  return vec2f(foam,light);
}
// GGX distribution with height-correlated Smith masking. Both the normal
// and the microfacet width come from the filtered spectral slopes.
fn specularWater(V:vec3f,n:vec3f,L:vec3f,a2:f32,nv:f32)->f32{
  let H=normalize(V+L);
  let nh=clamp(dot(n,H),.0,1.);
  let nl=clamp(dot(n,L),.0,1.);
  let vh=clamp(dot(V,H),.0,1.);
  let f=.0204+.9796*pow(1.-vh,5.);
  let root=1.+(a2-1.)*nh*nh;
  let distribution=a2/(root*root);
  let gv=nl*sqrt(a2+(1.-a2)*nv*nv);
  let gl=nv*sqrt(a2+(1.-a2)*nl*nl);
  return min(127.,.5*f*distribution*nl/max(.0001,gl+gv));
}
// Average E[s] and E[|s|²] over the same footprint. The residual widens
// highlights instead of erasing small waves as they become subpixel.
fn facet(field:texture_2d_array<f32>,ms:sampler,q:vec2f,dx:vec2f,dy:vec2f,i:u32)->vec4f{
  let L=${LENGTHS};
  let footprint=max(length(dx),length(dy))*${N}./L[i];
  let m=textureSampleGrad(field,ms,q/L[i]+.5/${N}.,i32(i),dx/L[i],dy/L[i]);
  let variance=max(.0,m.z-dot(m.xy,m.xy))*smoothstep(.0,1.3,footprint);
  return vec4f(m.xy,variance,m.w);
}
fn ruled(coord:vec2f,footprint:vec2f)->f32{
  let delta=abs(fract(coord+.5)-.5)/footprint;
  let marks=(1.-smoothstep(vec2f(.14),vec2f(1.1),delta))*(1.-smoothstep(vec2f(.19),vec2f(.55),footprint));
  return max(marks.x,marks.y);
}
// Solar and lunar occlusion share one byte. Filtering them together
// would carry into the high nibble and cast a false shadow at twilight.
fn capeShadow(bed:texture_2d<f32>,s:sampler,p:vec2f,moon:f32)->f32{
  let st=p/288.+.5;
  let w=fract(st*vec2f(textureDimensions(bed))-.5);
  let bytes=round(textureGather(2,bed,s,st)*255.);
  let day=floor(bytes/16.);
  let weights=mix(day,bytes-16.*day,moon)/15.;
  let pair=mix(weights.wx,weights.zy,w.x);
  return mix(pair.x,pair.y,w.y)*(1.-smoothstep(132.,144.,max(abs(p.x),abs(p.y))));
}
// Trace the reflected ray against the same height field that stops the surf.
// A signed-distance step skips open water without a planar reflection pass.
fn obstructed(p:vec3f,r:vec3f,alpha:f32,land:texture_2d<f32>,s:sampler)->f32{
  if(r.y<=.0||r.y>.83||length(p.xz)>192.){return 0.;}
  let density=f32(textureDimensions(land).x)/288.;
  var t=.736;
  var mask=.0;
  for(var i=0;i<12;i++){
    let hit=p+r*t;
    if(hit.y>(${SEA_LEVEL})+20.||t>97.){break;}
    let radius=min(12.,1.31*alpha*t);
    let lod=log2(max(1.,radius*density));
    let f=textureSampleLevel(land,s,hit.xz/288.+.5,lod);
    let range=radius+.72;
    let wall=smoothstep(-range,range,38.*f.g-18.+(${SEA_LEVEL})-hit.y)/(1.+.11*radius);
    mask=max(mask,wall*(1.-smoothstep(58.,96.,t)));
    if(mask>.98){break;}
    t+=max(.849,(f.r-.5)*72.*.849);
  }
  return mask*(1.-smoothstep(.57,.83,r.y));
}
${BAND_SAMPLING}
${SURF_FRAME}
${BED}
${SURFACE_NOISE}
${CLOUDS}
${WEATHER_LIGHT}`);

export function createSea(ctx: ThreeWebGPUContext, lighting: Lighting, shore: Shoreline) {
  const { motion, light, clouds, wind } = lighting;
  const field = simulateSea(ctx, lighting);
  const { water, velocity, moments } = field;
  const seaTime = () => motion.value.y + 35;
  let probe: ReturnType<typeof swellProbe> | undefined;
  let mooringX = 0,
    mooringZ = 0;
  const follow = (anchor: THREE.Vector3, offset: THREE.Vector3) => {
    if (!probe || mooringX !== anchor.x || mooringZ !== anchor.z) {
      mooringX = anchor.x;
      mooringZ = anchor.z;
      probe = swellProbe(field.spectra, mooringX, mooringZ);
    }
    probe(seaTime(), wind.value, offset);
  };
  const flow = surf(ctx, field, shore);
  const { bed } = shore;
  createHeadland(ctx, lighting, shore, flow);
  const curtain = sheets(ctx, lighting, shore, flow);
  const spray = spindrift(ctx, lighting, field, flow, shore);
  const sea = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const grid = uniform(0);
  sea.name = 'Atlantic swell';
  const lattice = restGrid(positionGeometry, cameraPosition) as THREE.Node<'vec3'>;
  const surface = (
    displace(
      lattice,
      light,
      water,
      sampler(water),
      bed,
      sampler(bed),
      flow.state,
      flow.wash,
      flow.lastState,
      flow.lastWash,
      flow.phase,
    ) as THREE.Node<'vec4'>
  ).toVar();
  sea.positionNode = surface.xyz;
  sea.colorNode = oceanSurface(
    positionWorld,
    varying(lattice.xz),
    varying(surface.w),
    cameraPosition,
    motion,
    light,
    lighting.direct,
    wind,
    lighting.front.time,
    water,
    velocity,
    sampler(water),
    moments,
    sampler(moments),
    clouds,
    sampler(clouds),
    bed,
    sampler(bed),
    flow.state,
    flow.wash,
    flow.lastState,
    flow.lastWash,
    flow.phase,
    screenUV.x,
    grid,
  ) as THREE.Node<'vec3'>;
  const waves = new THREE.Mesh(oceanGrid(), sea);
  waves.frustumCulled = false;
  waves.layers.set(CAMERA_ONLY);
  waves.renderOrder = 1;
  ctx.scene.add(waves);
  let tick = -1;
  let strength = 0;
  let previous = -1;
  const update = () => {
    const now = seaTime();
    if (now === previous && strength === wind.value) return;
    const target = Math.floor(now * RATE + 0.000001);
    const { first, reset, replayThrough } = surfSteps(tick, target, wind.value - strength);
    for (let k = first; k <= target; k++) {
      const init = reset && k === first;
      field.update(k * DT, init ? -1 : DT);
      flow.advance(k, init, k <= replayThrough);
      spray.update();
    }
    if (reset || target !== tick) spray.compact();
    flow.phase.value = Math.max(0, now * RATE - target);
    if (flow.phase.value > 0.00001 || target === tick)
      field.update(now, flow.phase.value * DT, false);
    field.filter();
    strength = wind.value;
    previous = now;
    tick = target;
  };
  return {
    grid,
    follow,
    readSurf: surfMeter(ctx, flow),
    update,
    reset: () => {
      tick = -1;
      previous = -1;
    },
    particles: (visible: boolean) => {
      spray.mesh.visible = visible;
      curtain.visible = visible;
    },
  };
}
