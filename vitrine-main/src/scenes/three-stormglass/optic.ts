import { attribute, cameraPosition, normalWorld, positionWorld, sampler, wgslFn } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { CAMERA_ONLY, REFLECTION_ONLY } from './config/constants';
import { LAMP } from './lamp';
import { CLOUDS } from './sky';
import { PRISMS } from './optical-path';
import { grindGlass } from './grinding';
import { WEATHER_LIGHT, type Lighting, PROJECT } from './lighting';

const lensFn = wgslFn(`
fn cutGlass(p:vec3f,N0:vec3f,eye:vec3f,cut:vec3f,facet:vec3f,tip:vec3f,m:vec4f,key:vec4f,
   room:texture_cube<f32>,envSampler:sampler,scratches:texture_2d<f32>,sur:sampler,
   clouds:texture_2d<f32>,cs:sampler,clock:f32,exposed:f32)->vec3f{
  let focus=vec3f(0.,1.95,0.);
  let x=p-focus;
  let v=normalize(eye-p);
  let r=length(x.xz);
  let axial=vec3f(facet.x*cos(m.x)+facet.y*sin(m.x),0.,facet.y*cos(m.x)-facet.x*sin(m.x));
  let lathe=abs(facet.z)>.5;
  let axis=select(axial,normalize(vec3f(x.x,0.,x.z)),lathe);
  let side=vec3f(axis.z,0.,-axis.x);
  let u=dot(x,side);
  let ring=length(vec2f(u,x.y));
  let radial=normalize(vec3f(x.x,0.,x.z));
  let phi=atan2(x.x,x.z)-m.x;
  let coord=vec2f(phi*.83,x.y);
  let speck=textureSample(scratches,sur,coord*2.42).rgb;
  let dust=textureSample(scratches,sur,coord*.617).rgb;
  let edge=abs(cut.z);
  let rough=clamp(1.3*edge+.3*(speck.r-.39)+dust.g*.23,.02,1.);
  let small=vec3f(speck.g,dust.g,1.-speck.r)-vec3f(.23,.23,.5);
  let N=normalize(N0+.009*small);
  let nv=clamp(dot(N,v),0.,1.);
  let front=reflect(-v,N);
  let fres=.043+.957*pow(1.-nv,5.);
  let hit=probeVector(p,front);
  let reflectedArea=textureSampleLevel(room,envSampler,hit,.12+rough*1.11);
  let pane=mix(ceiling(front,clock,clouds,cs,key),reflectedArea.rgb,reflectedArea.a);
  let tint=vec3f(.676,.926,.893);
  let I=refract(-v,N,1./1.521);
  let a=dot(I.xz,I.xz);
  let b=dot(x.xz,I.xz);
  let cylinder=.886;
  let disc=b*b-a*(r*r-cylinder*cylinder);
  var travel=clamp((-b-sqrt(max(.0,disc)))/max(.0001,a),.0,.19);
  var mid=x+travel*I;
  let back=normalize(vec3f(mid.x,0.,mid.z));
  let exitRay=refract(I,back,1.521);
  var trapped=disc<0.||dot(exitRay,exitRay)<.01 || b>0.;
  var mirrored=reflect(I,back);
  var outgoing=select(exitRay,mirrored,trapped);
  var returnLight=1.;
  if(lathe) {
    let folded=foldedPrism(x,I,radial,facet,tip,cut.y);
    travel=folded.travel;
    mid=folded.site;
    mirrored=folded.bounce;
    outgoing=folded.ray;
    returnLight=folded.throughput;
    trapped=returnLight<.01;
  }
  let tintDepth=travel+.043*edge;
  let absorption=exp(-vec3f(9.1,1.97,3.57)*tintDepth);
  let segment=clamp(-dot(mid,outgoing),0.,2.);
  let point=mid+outgoing*segment;
  let dist=length(vec3f(point.x,point.y*.63,point.z));
  let lateral=length(point.xz);
  let warm=vec3f(1.,.359,.079);
  let rear=opposite(mid,outgoing,m.x);
  let dispersion=vec3f(.0023,.0032,.0016)*(abs(x.y)+ring+edge*1.1+.57*travel);
  let through=probeVector(rear.site+focus,rear.ray);
  let transR=textureSampleLevel(room,envSampler,through+dispersion,.43+rough*1.91).r;
  let transGB=textureSampleLevel(room,envSampler,through-dispersion,.43+rough*1.91).gba;
  let direct=ceiling(rear.ray,clock,clouds,cs,key);
  let transmitted=mix(direct,vec3f(transR,transGB.xy),transGB.z);
  let inner=textureSampleLevel(room,envSampler,probeVector(p,mirrored),.44+rough*2.2).rgb;
  let ghost=textureSampleLevel(room,envSampler,probeVector(p,reflect(front,radial)),1.5).rgb;
  let background=transmitted*rear.attenuation;
  let diffuseReturn=mix(background,inner,.078+edge*.23);
  let internal=select(mix(diffuseReturn,inner,select(.0,.64,trapped)),
    mix(inner*.86,transmitted,returnLight*.81),lathe);
  let cool=vec3f(.003,.014,.018)*(.22+1.91*speck.g);
  let seamDist=min(cut.x,1.-cut.x);
  let silver=.09+.91*smoothstep(.006,.096,seamDist);
  let rimColor=mix(vec3f(.071,.309,.269),vec3f(1.),silver);
  let see=(internal*absorption+ghost*.029+cool)*(.81-edge*.68)*rimColor*tint;
  let reflection=pane*(fres+.054)+inner*.025;
  let catchlight=pow(clamp(dot(front,illuminant(key)),0.,1.),1602.);
  let glint=vec3f(1.,.578,.238)*catchlight*(1.82+18.*fres)*exposed;
  let center=fixture(mid,outgoing,inner,m,key);
  let throughGlass=mix(skylightColor(see,key),center.rgb,center.a*select(.88,.0,trapped));
  let sun=throughGlass*(1.-fres)+skylightColor(reflection*(1.+2.6*edge)+glint,key);
  let pure=select(1.,.046,trapped);
  let weight=select(1.,returnLight*.69,lathe)*pure;
  let filament=length(point*vec3f(1.,.729,1.));
  let lampCore=exp(-filament*filament*1365.);
  let arc=(.31+2.2*exp(-66.*abs(point.y-.018)))*exp(-43.*lateral);
  let burner=vec3f(1.,.511,.11)*(30.*lampCore+4.8*arc+2.5*exp(-dist*43.))*weight;
  let hot=warm*(2.3*exp(-dist*31.)*weight+.017*exp(-dist*4.3)*pure);
  let bevel=1.-smoothstep(.0,.09,min(cut.x,1.-cut.x));
  let halo=warm*(.001+edge*.107+bevel*.027)*(.54+2.7*speck.g)*(.66+.34*cos(ring*87.));
  let bands=select(.0, .008*(.4+max(0.,cos(phi*6.)))*exp(-abs(x.y)*2.27),lathe);
  // Secondary paths through the narrow return faces resolve pieces of the
  // chimney and burner between flashes, even away from the optical axis.
  let glassRay=normalize(mix(-v,outgoing,.169-.141*cut.x));
  let f=x+glassRay*max(.0,-dot(x,glassRay));
  let miss=length(f.xz);
  let offset=length(vec2f(miss,.74*f.y));
  let thread=exp(-182.*abs(miss-.062));
  let primary=exp(-22.*offset);
  let floating=exp(-11.*offset);
  let splay=smoothstep(.016,.451,abs(cut.x-.5));
  let imageLine=exp(-89.*abs(miss-.052))*exp(-14.*abs(f.y+.018));
  let neck=(1.-smoothstep(.065,.09,miss))*(1.-smoothstep(.16,.23,abs(f.y)));
  let iris=exp(-152.*abs(f.y+.098))*neck;
  let image=(primary*5.7+1.62*iris+thread*.32*neck+.039*neck)*(.094+2.34*edge+.34*bevel);
  let flare=vec3f(1.,.345,.064)*(image*4.62+primary*3.11+imageLine*1.32+floating*(.157+.78*splay))*(.31+.69*silver);
  let flareShape=abs(x.y+.036*(cut.x-.5))+.037*abs(sin(phi*3.));
  let polish=vec3f(1.,.488,.116)*exp(-flareShape*10.)*(.043+edge*2.25+bevel*.48);
  let ghostBand=.21+pow(max(0.,cos((phi-.09)*6.)),12.);
  let striation=exp(-19.*abs(cut.x-.45))*ghostBand;
  let internalGlow=select(flare+polish,vec3f(1.,.44,.091)*striation*.031,lathe);
  let edgeLight=vec3f(1.,.379,.061)*(.006+.27*bevel+2.94*edge)*exp(-11.*abs(x.y))*(.448+.728*max(.0,cos(phi*6.)));
  let source=internalGlow+edgeLight+(burner+hot)*absorption*(1.-fres)*(.96-.75*edge)+halo*select(1.,.38,lathe)+warm*bands+warm*.027*exp(-16.*abs(cut.x-.39))*pow(max(0.,cos(phi*6.)),6.)*select(.19,1.,lathe);
  let color=sun+source*m.z+key.z*vec3f(.007,.003,.001);
  return max(vec3f(.001),color);
}
${PROJECT}
${WEATHER_LIGHT}
${PRISMS}
${CLOUDS}
${LAMP}`);

export function makeOptic(lighting: Lighting) {
  const { motion, light, env, patina } = lighting;
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = 'Ground crown glass';
  mat.colorNode = lensFn(
    positionWorld,
    normalWorld,
    cameraPosition,
    attribute('prism', 'vec3'),
    attribute('sector', 'vec3'),
    attribute('returnTip', 'vec3'),
    motion,
    light,
    env,
    sampler(env),
    patina,
    sampler(patina),
    lighting.clouds,
    sampler(lighting.clouds),
    lighting.front.time,
    lighting.direct,
  ) as THREE.Node<'vec3'>;
  const optic = new THREE.Mesh(grindGlass(), mat);
  optic.name = 'First-order apparatus';
  optic.layers.set(CAMERA_ONLY);
  const mirror = new THREE.Mesh(grindGlass(false), mat);
  mirror.name = 'Unpolished silhouette';
  mirror.layers.set(REFLECTION_ONLY);
  return [optic, mirror];
}
