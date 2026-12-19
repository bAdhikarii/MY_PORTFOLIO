import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import {
  Fn,
  If,
  globalId,
  sampler,
  texture,
  textureStore,
  uint,
  uniform,
  uvec2,
  wgslFn,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { DEFAULT_PARAMS } from './config/constants';
import { climate, lightDirection, SUN } from './weather-state';
import { cloudLight, SKY_GRID } from './cloud-light';
import { CLOUD_MASS, weatherNoise } from './cloud-density';
import { cloudShadows, SHAFTS } from './cloud-shadows';
import { skyCache } from './sky-cache';
import { SKY_MAPPING, SKY_HEIGHT, SKY_WIDTH } from './sky';

const upper = `
fn upperLayer(d:vec3f,time:f32,sun:vec3f,noise:texture_3d<f32>,s:sampler,env:vec4f)->vec3f{
  let view=max(.023,d.y);
  let p=d*(2.78/view)-vec3f(.028,.0,.014)*time;
  let lateral=vec3f(.14,.36,.102)*p;
  let a=textureSampleLevel(noise,s,lateral,0.);
  let b=textureSampleLevel(noise,s,lateral*3.67+a.zyx*.14,0.);
  let thin=smoothstep(.242,.921,.431*a.r+.39*a.b+.56*b.r-.115*b.g);
  let facing=max(0.,dot(sun,d));
  let daylight=vec3f(.061,.142,.253)*(.47+.45*exp(-d.y*1.42));
  let high=vec3f(.216,.299,.411)+vec3f(.883,.691,.414)*pow(facing,34.);
  let silver=vec3f(.128,.183,.275)+vec3f(.492,.672,.866)*pow(facing,40.);
  let clear=mix(daylight,high,thin*(.471+.513*env.x))+vec3f(1.34,.837,.44)*pow(facing,115.);
  let night=mix(vec3f(.023,.056,.122),silver,thin*.57)+vec3f(.336,.494,.661)*pow(facing,115.);
  let stratus=vec3f(.149,.212,.278)*(.56+.68*thin);
  return mix(mix(clear,night,env.z),stratus,env.y);
}
`;

const march = wgslFn(`
fn overcast(xy:vec2u,t:f32,sun:vec3f,noise:texture_3d<f32>,s:sampler,
            shade:texture_2d<f32>,ss:sampler,page:f32,env:vec4f,cache:texture_3d<f32>,cs:sampler,preview:f32)->vec4f{
  let uv=(vec2f(xy)+.5*(1.+preview))/vec2f(${SKY_WIDTH}.,${SKY_HEIGHT}.);
  let d=skyDirection(uv,sun);
  let mu=max(.0,dot(sun,d));
  let halo=pow(mu,19.);
  let horizon=mix(horizonMist(d,sun,env.z),vec3f(.341,.449,.539)*(.92+.88*halo),env.y);
  let upper=upperLayer(d,t,sun,noise,s,env);
  let height=max(d.y,.013);
  let start=cloudFloor(env)/height;
  let finish=min(1.161/height,14.2);
  let count=ceil(clamp((finish-start)/.018,44.,148.)*(1.-.44*preview));
  let pitch=max(0.,(finish-start)/count);
  let jitter=fract(52.982*fract(dot(vec2f(xy),vec2f(.06711056,.00583715))));
  let optical=extinction(env);
  let phase=.113+.657*pow(mu,5.)+1.38*halo+4.26*pow(mu,274.);
  let key=mix(mix(vec3f(2.21,1.237,.589),vec3f(.606,.735,.907),env.z),vec3f(.992,.896,.724),env.y);
  var tr=1.;
  var total=vec3f(.0);
  for(var step=0;f32(step)<count;step++){
    let distance=start+pitch*(f32(step)+.5+.568*(jitter-.5));
    if(distance>finish||tr<.006){break;}
    let p=d*distance;
    let m=cloudMass(p,t,noise,s,true,env);
    if(m>.001){
      let light=textureSampleLevel(cache,cs,cloudUVW(p),0.);
      let close=cloudMass(p+.047*sun,t,noise,s,true,env);
      let far=textureSampleLevel(cache,cs,cloudUVW(p+.135*sun),0.).r;
      let tau=optical*(.033*m+.086*close);
      let orders=exp(-vec3f(1.,.251,.077)*tau)*pow(vec3f(far),vec3f(9.,2.42,.68));
      let heightTint=smoothstep(.23,1.16,p.y);
      let ambient=mix(vec3f(.009,.021,.036),vec3f(.169,.258,.374),heightTint);
      let skylight=ambient*(.63+.48*light.y+.27*orders.y)+vec3f(.023,.047,.081)*orders.y;
      let bounce=vec3f(.018,.031,.047)*light.z*(.66+env.y*.59);
      let powder=1.44-.893*exp(-2.74*m);
      let scatter=dot(orders,vec3f(phase,.038+.079*halo,.021+halo*.036));
      let attenuation=exp(-optical*m*pitch);
      let aerial=1.-exp(-.01736*distance*distance*(1.+.47*env.y));
      let indirect=textureSampleLevel(cache,cs,cloudUVW(p+vec3f(.0,.074,.0)+.135*sun),0.).w;
      let under=skylight+bounce+key*(indirect*.023+light.w*.021);
      let toplight=pow(smoothstep(.308,.794,p.y),1.7)*(.32+.838*light.y);
      let dust=mix(vec3f(.005,.01,.021),vec3f(.676,.674,.642),toplight);
      let dim=dust*(.36+.576*orders.z+.36*light.z)+vec3f(.015,.026,.033)*light.z+key*(.078*indirect+.061*light.w);
      let source=mix(mix(under,dim,env.y)+key*powder*scatter,horizon*.47,aerial);
      total+=tr*(1.-attenuation)*source;
      tr*=attenuation;
    }
  }
  let sky=total+tr*upper;
  let mist=1.-smoothstep(.001,mix(.113,.072,env.y),d.y);
  let skirt=mix(horizon,horizon*.19+sky*.79,smoothstep(.004,.076,d.y));
  let haze=rays(d,sun,shade,ss,page,env);
  let showers=rainBand(d,t,noise,s,env);
  let distance=mix(sky,skirt,mist);
  let veil=vec3f(.076,.121,.171)+vec3f(.139,.169,.204)*env.y*(.52+halo);
  // The march exits early through opaque banks. Its residual cannot
  // transmit the bright disc, even though the error in radiance is small.
  let transmission=tr*smoothstep(.006,.018,tr)*(1.-showers);
  return vec4f(mix(distance,veil,showers)+haze*(1.-.73*showers),transmission);
}
fn rainBand(d:vec3f,t:f32,noise:texture_3d<f32>,s:sampler,env:vec4f)->f32{
  let rain=1.-smoothstep(.014,.248,d.y);
  if(rain*env.x<.001){return 0.;}
  let wind=vec3f(.022,0.,.0087);
  var curtain=.0;
  for(var i=0;i<3;i++){
    let distance=2.07+1.47*f32(i);
    let head=heightColumn(d*distance,env.w);
    let amount=cloudMass(head,t,noise,s,false,env);
    let path=head-wind*t;
    let a=textureSampleLevel(noise,s,path*vec3f(.318,.006,.318),0.);
    let b=textureSampleLevel(noise,s,path*vec3f(1.189,.019,1.189),0.);
    let c=textureSampleLevel(noise,s,path*vec3f(4.3,.147,4.3),0.);
    let strands=smoothstep(.251,.821,.61*a.r+.19*b.b+.14*c.r+.097*b.r);
    let vapor=1.-smoothstep(.215,.527,d.y*distance);
    curtain+=vapor*strands*(.107+.893*amount);
  }
  return rain*(1.-exp(-curtain*env.x*(1.+.811*env.y)));
}
fn heightColumn(p:vec3f,wind:f32)->vec3f{
  let shift=max(.0,.533-p.y)*wind;
  return vec3f(p.x-.671*shift,.533,p.z-.267*shift);
}
${CLOUD_MASS}
${upper}
${SKY_MAPPING}
${SKY_GRID}
${SHAFTS}`);

export function rollingFront(ctx: ThreeWebGPUContext) {
  const { disposables, renderer } = ctx;
  const noise = weatherNoise(ctx);
  const sun = SUN.clone();
  const state = uniform(climate(DEFAULT_PARAMS.rain, DEFAULT_PARAMS.wind, DEFAULT_PARAMS.daylight));
  const pending = new THREE.Vector4();
  const { shadow, page, bake: cast, sunlight } = cloudShadows(ctx, noise, sun, state);
  const map = disposables.track(new THREE.StorageTexture(SKY_WIDTH, 3 * SKY_HEIGHT));
  map.wrapS = THREE.RepeatWrapping;
  map.type = THREE.HalfFloatType;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  const preview = uniform(0);
  const offset = uniform(0);
  const layer = uniform(0);
  const timestamp = uniform(0);
  const direction = uniform(sun);
  const lighting = cloudLight(ctx, noise, timestamp, direction, state);
  const bake = disposables.track(
    Fn(() => {
      const coords = uvec2(globalId.x, globalId.y.add(uint(offset))).mul(uint(preview.add(1)));
      const dest = uvec2(coords.x, coords.y.add(uint(layer)));
      const weather = (
        march(
          coords,
          timestamp,
          direction,
          noise,
          sampler(noise),
          shadow,
          sampler(shadow),
          page,
          state,
          lighting.cache,
          sampler(lighting.cache),
          preview,
        ) as THREE.Node<'vec4'>
      ).toVar();
      textureStore(map, dest, weather);
      If(preview.greaterThan(0), () => {
        textureStore(map, dest.add(uvec2(1, 0)), weather);
        textureStore(map, dest.add(uvec2(0, 1)), weather);
        textureStore(map, dest.add(uvec2(1, 1)), weather);
      });
    })().computeKernel([8, 8]),
  );
  const rows = SKY_HEIGHT / 8;
  const renderSky = skyCache(rows, (frame, lo, hi, at, draft) => {
    preview.value = draft ? 1 : 0;
    offset.value = 8 * lo;
    layer.value = (frame % 3) * SKY_HEIGHT;
    timestamp.value = at;
    if (lo === 0) {
      cast(frame, at);
      lighting.bake();
    }
    const tile = 1 + preview.value;
    renderer.compute(bake, [SKY_WIDTH / (8 * tile), (hi - lo) / tile, 1]);
  });
  const time = uniform(0);
  function advance(t: number, rain: number, wind: number, daylight: number) {
    climate(rain, wind, daylight, pending);
    const changed = !state.value.equals(pending);
    if (changed) {
      state.value.copy(pending);
      lightDirection(pending.z, sun);
    }
    time.value = renderSky(t, changed);
  }
  advance(0, DEFAULT_PARAMS.rain, DEFAULT_PARAMS.wind, DEFAULT_PARAMS.daylight);
  return {
    advance,
    axis: sun,
    clouds: texture(map),
    time,
    sunlight: (p: THREE.Node<'vec3'>) => sunlight(p, time),
  };
}
