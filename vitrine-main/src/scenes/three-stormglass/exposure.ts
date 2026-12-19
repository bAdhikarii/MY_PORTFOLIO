import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import {
  getViewPosition,
  pass,
  renderOutput,
  sampler,
  screenCoordinate,
  screenUV,
  uniform,
  vec4,
  wgslFn,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { shaft, shutter } from './shutter';
import type { SceneParams } from './config/constants';
import { type Shoreline, SURFACE_NOISE } from './headland';
import { FOCUS, SEA_LEVEL } from './config/constants';
import { CONTACT } from './contact';
import { LENS } from './camera-lens';
import { type Lighting } from './lighting';

import { SKY_LIGHT } from './weather-state';

const air = wgslFn(`
fn atmosphere(eye:vec3f,segment:vec3f,m:vec4f,key:vec4f,sceneColor:vec3f,uv:vec2f,focal:vec2f,part:vec3f,shutterAngle:f32,exposed:f32,
  frame:texture_2d<f32>,fs:sampler,zBuffer:texture_depth_multisampled_2d,shadow:texture_2d<f32>,sunM:mat4x4f,coast:texture_2d<f32>,cs:sampler)->vec3f{
  let focus=vec3f(0.,1.95,0.);
  let p=eye-focus;
  let ray=normalize(segment);
  let outside=smoothstep(4.6,9.8,length(p));
  let far=min(length(segment),mix(13.,278.,outside));
  let glare=illuminant(key);
  let orbit=vec2f(sin(m.x),cos(m.x));
  let turn=mat2x2f(.5,-.8660254,.8660254,.5);
  var axis=orbit;
  var luma=0.;
  // Clip a camera segment against each finite elliptical exit pupil, including
  // the near end. Taking the back depth alone would light the front of opaque ribs.
  for(var i=0;i<6;i++){
    let normal=vec2f(axis.y,-axis.x);
    let B=vec2f(dot(p.xz,normal)*1.08,p.y);
    let D=vec2f(dot(ray.xz,normal)*1.08,ray.y);
    let dd=max(.000001,dot(D,D));
    let center=-dot(D,B)/dd;
    let facing=dot(ray.xz,axis);
    let s=dot(p.xz,axis);
    let approach=s+clamp(center,0.,far)*facing;
    let width=1.+outside*.033*max(0.,approach-4.);
    let h=B+center*D;
    let off=dot(h,h);
    let w=sqrt(max(.0,(.316*width*width-off)/dd));
    let rear=(.94-s)/(facing+1e-7);
    let lo=max(max(center-w,0.),select(rear,0.,facing<0.));
    let hi=min(min(center+w,far),select(far,rear,facing<0.));
    let t=.5*(lo+hi);
    let x=B+t*D;
    let radial=dot(x,x)/(width*width);
    let d=s+t*facing;
    let core=exp(-radial*28.)*.69+exp(-radial*9.)*.38;
    let falloff=(.139+core)*(1.-smoothstep(.14,.315,radial));
    let phase=.494+.12*pow(1.-facing,2.)+.18*pow(max(0.,-facing),11.);
    let detail=.93+.07*cos(sqrt(radial)*161.);
    let shaft=max(.0,hi-lo)*falloff*phase*detail;
    let indoor=1./(1.+.065*max(0.,d));
    var atmosphere=.0;
    if(shaft>.00001 && outside>.0){
      // Use the same terrain profile as the breakers to clip a lobe
      // passing through a sea stack behind the visible part of the ray.
      var visibility=1.;
      var distance=18.;
      let axisPoint=axis*max(1.,d);
      let offset=x.x*normal/1.08;
      for(var j=0;j<23;j++){
        if(distance>=min(131.,d)||visibility<.01){break;}
        let height=textureSampleLevel(coast,cs,(distance*axis+offset)/288.+.5,0.).xy;
        let ridge=height.y*38.-18.+(${SEA_LEVEL});
        visibility*=1.-smoothstep(-.54,.45,ridge-${FOCUS}-x.y);
        distance+=max(1.44,(height.x-.5)*63.);
      }
      let haze=exp(-(.012*max(.0,d)+.003*max(.0,t))*key.y);
      let against=clamp(-facing,.0,1.);
      let angular=.128+1.24*pow(against,6.)+2.63*pow(against,24.);
      let wisps=weathering(axisPoint*.196+vec2f(x.x,x.y)*.237-m.y*vec2f(.626,.288));
      let obscured=.47+.95*wisps;
      atmosphere=visibility*haze*angular*obscured*(1.13+.61*key.y)/(width*width);
    }
    luma+=shaft*mix(indoor,atmosphere,outside);
    axis=turn*axis;
  }
  let shafts=mix(vec3f(1.,.461,.166),vec3f(1.,.689,.414),outside)*m.z*luma*.035;
  let angle=max(0.,dot(ray,glare));
  let sky=vec3f(.181,.271,.359)*.32+vec3f(.731,.379,.166)*pow(angle,17.)*key.w;
  let density=min(6.,far)*.0089*key.y;
  let haze=exp(-density);
  let fog=sky*(1.-haze)*key.x;
  let vignette=1.-1.01*dot(uv-.5,uv-.5);
  let ao=occlusion(segment,uv*vec2f(textureDimensions(frame)),zBuffer);
  let lightPaths=sunMist(eye,ray,far,shadow,sunM,glare,uv*vec2f(textureDimensions(frame)));
  let rays=mix(vec3f(1.,.741,.411)*key.w,vec3f(.89,1.256,1.72),lunar(key))*lightPaths*(.002+.057*pow(angle,25.))*exposed*key.y*key.x;
  let pitch=max(.0001,min(length(dpdx(segment)),length(dpdy(segment))));
  let projected=abs(part.z)*length((eye+segment).xz-part.xy)*shutterAngle/pitch;
  let lowPass=select(.0, .854+.883*smoothstep(.21,1.04,projected),projected>.0);
  let blurred=lensSample(uv,frame,fs,zBuffer,focal,length(segment),sceneColor,lowPass);
  return (blurred*mix(ao,1.,smoothstep(.27,1.27,blurred.g))*haze+fog+rays+shafts*key.y)*vignette;
}
${SKY_LIGHT}
${LENS}
${CONTACT}
${SURFACE_NOISE}`);

const emulsion = wgslFn(`
fn emulsion(inputColor:vec3f,pix:vec2f)->vec4f{
  let n1=fract(52.982*fract(dot(pix,vec2f(.06711056,.00583715))));
  let n2=fract(63.247*fract(dot(pix,vec2f(.04414753,.08896688))));
  let grain=(n1+n2-1.)*(.010+.013*inputColor.g);
  let c=clamp(inputColor,vec3f(0.),vec3f(1.));
  let fade=vec3f(.034,.034,.031);
  let grade=c*(1.17-.087*c)-.061+fade*(1.-c)*(1.-c)+vec3f(.0,.005,.015)*(1.-c);
  let luma=dot(grade,vec3f(.229,.665,.106));
  let film=mix(vec3f(luma),grade,1.078)+vec3f(-.004,.003,.014)*(1.-luma);
  // A continuous toe preserves dim detail in the shadow of the window mullions.
  let floorTint=vec3f(.013,.017,.021);
  let low=film-floorTint;
  let print=floorTint+.5*(low+sqrt(low*low+.00034));
  return vec4f(print+grain,1.);
}`);

export function photography(
  ctx: ThreeWebGPUContext,
  lighting: Lighting,
  focus: THREE.Vector2,
  params: SceneParams,
  bed: Shoreline['bed'],
) {
  const { camera, renderer, scene, disposables } = ctx;
  const track = disposables.track.bind(disposables);
  const pipeline = track(new THREE.RenderPipeline(renderer));
  const capture = track(pass(scene, camera, { samples: 4 }));
  const frame = capture.getTextureNode('output');
  const zBuffer = capture.getTextureNode('depth');
  const depth = zBuffer.r;
  const eye = uniform(camera.position);
  const inverseProjection = uniform(camera.projectionMatrixInverse);
  const view = getViewPosition(screenUV, depth, inverseProjection);
  const segment = uniform(camera.matrixWorld).mul(vec4(view, 0)).xyz;
  const { motion, light } = lighting;
  const shutterAngle = uniform(0);
  const part = shaft(eye.add(segment)) as THREE.Node<'vec3'>;
  const scatter = air(
    eye,
    segment,
    motion,
    light,
    frame.rgb,
    screenUV,
    uniform(focus),
    part,
    shutterAngle,
    lighting.front.sunlight(eye),
    frame,
    sampler(frame),
    zBuffer,
    lighting.shade,
    lighting.sunMatrix,
    bed,
    sampler(bed),
  ) as THREE.Node<'vec3'>;
  const halo = track(bloom(frame, 0.048, 0.36, 1.35));
  halo.smoothWidth.value = 0.46;
  halo.setResolutionScale(0.4);
  const film = renderOutput(vec4(scatter.add(halo.rgb), 1));
  pipeline.outputColorTransform = false;
  const color = emulsion(film.rgb, screenCoordinate.xy) as THREE.Node<'vec4'>;
  const render = shutter(ctx, pipeline, color, eye, segment, part, lighting);
  return (dt: number) => {
    // A 1/60 s shutter defines a consistent optical footprint at every refresh rate.
    shutterAngle.value = params.drive ? Math.PI / (30 * params.seconds) : 0;
    render(dt);
  };
}
