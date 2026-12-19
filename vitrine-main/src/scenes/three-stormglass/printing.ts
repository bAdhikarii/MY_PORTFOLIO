export const PRINTING = `
fn chartLocal(p:vec2f,a:f32)->vec2f{
  return mat2x2f(cos(a),sin(a),-sin(a),cos(a))*p;
}
fn inRect(uv:vec2f)->bool {
  return min(uv.x,uv.y)>.0 && max(uv.x,uv.y)<1.;
}
fn printed(uv:vec2f,sheetRect:vec4f,atlas:texture_2d<f32>,ink:sampler,lod:f32)->vec3f{
  let coord=(sheetRect.xy+clamp(uv,vec2f(.005),vec2f(.995))*sheetRect.zw)/2048.;
  return textureSampleLevel(atlas,ink,coord,lod).rgb;
}
fn label(p:vec3f,N:vec3f,table:vec2f,lod:f32,atlas:texture_2d<f32>,ink:sampler) -> vec4f{
  let y=p.y;
  if(abs(p.z)>.5684 && abs(p.z)<.5696 && abs(N.z)>.89){
    let uv=vec2f(.5+sign(p.z)*p.x/.313,.5-(y-.382)/.277);
    if(inRect(uv)){return vec4f(printed(uv,vec4f(0.,798.,928.,816.),atlas,ink,lod),.56);}
  }
  if(abs(p.x)>.5198 && abs(p.x)<.5235 && abs(N.x)>.9){
    let dial=vec2f(.5-sign(p.x)*p.z/.15,.5-(y-.389)/.15);
    if(inRect(dial)){return vec4f(printed(dial,vec4f(442.,1640.,384.,384.),atlas,ink,lod),.12);}
  }
  if(p.x<1.45||y<.8899||y>1.12){return vec4f(0.);}
  let sheet=chartLocal(table-vec2f(.038,.043),.128);
  let radio=chartLocal(table-vec2f(-.436,-.143),-.136);
  let front=vec2f(radio.x,-(y-.889));
  let chart=sheet/vec2f(.616,.435)+.5;
  let journal=chartLocal(sheet-vec2f(.084,.048),-.237)/vec2f(.344,.232)+.5;
  let needle=(sheet+vec2f(.254,.139))/.082+.5;
  if (N.y>.84) {
    if(inRect(needle)&&y>.921&&y<.923){return vec4f(printed(needle,vec4f(0.,1650.,384.,384.),atlas,ink,lod),.12);}
    if(inRect(journal)&&y>.930&&y<.931){return vec4f(printed(journal,vec4f(1120.,0.,912.,622.),atlas,ink,lod),.004);}
    if(inRect(chart)&&y<.8916){return vec4f(printed(chart,vec4f(0.,0.,1088.,768.),atlas,ink,lod),.004);}
  }
  let rx=(front+vec2f(0.,.119))/vec2f(.298,.196)+.5;
  let bands=(front+vec2f(.023,.166))/vec2f(.203,.053)+.5;
  if(inRect(rx)&&abs(radio.y-.1045)<.00064){return vec4f(printed(rx,vec4f(960.,792.,1008.,670.),atlas,ink,lod),.14);}
  if(inRect(bands)&&abs(radio.y-.116)<.00035){return vec4f(printed(bands,vec4f(1005.,1495.,936.,240.),atlas,ink,lod),.025);}
  return vec4f(0.);
}
`;
