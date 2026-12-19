import { WINDOW_IMAGE } from './window-reflection';

// Two reflections in the coated objective. Reuse the silhouette the windows see,
// because the static cubemap has neither the rotating cage nor the burner.
export const OBJECTIVE = `
fn fieldGlass(p:vec3f,table:vec2f,V:vec3f,N:vec3f,room:texture_cube<f32>,s:sampler,
             m:vec4f,key:vec4f)->vec3f{
  let local=chartLocal(table-vec2f(-.466,.166),-.49);
  let face=select(-1.,1.,local.y>.0);
  let eye=face<.0;
  let h=select(.026,.013,eye);
  let center=select(.045,.031,eye);
  let xy=vec2f(local.x-sign(local.x)*center,p.y-select(.9195,.9225,eye))/h;
  let axis=face*vec3f(sin(-.91),0.,cos(-.91));
  let lateral=vec3f(axis.z,0.,-axis.x)*face;
  let offset=lateral*xy.x+vec3f(0.,xy.y,0.);
  let shape=normalize(axis+.617*offset);
  let R=reflect(-V,normalize(mix(shape,N,.14)));
  let ghost=reflect(-V,normalize(axis-.24*offset));
  let view=textureSampleLevel(room,s,probeVector(p,R),1.13).rgb;
  let back=textureSampleLevel(room,s,probeVector(p,ghost),2.15).rgb;
  let lamp=virtualLantern(p,R,m,key);
  let front=mix(skylightColor(view,key),lamp.rgb,lamp.a);
  let coating=vec3f(.053,.116,.143)+vec3f(.026,.079,.025)*abs(xy.y);
  let surface=front*coating+skylightColor(back,key)*vec3f(.034,.012,.049);
  let iris=vec3f(.048,.145,.139)*(.04+.112*smoothstep(.19,.83,length(xy)));
  let vignette=1.-smoothstep(.91,1.039,length(xy));
  let glint=pow(max(.0,dot(R,normalize(vec3f(0.,1.95,0.)-p))),139.)*vec3f(1.32,.563,.181)*m.z;
  return (surface+glint+iris*key.x)*(.29+.71*vignette);
}
${WINDOW_IMAGE}`;
