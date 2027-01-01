import { INKS, rgb, type Theme } from "./ink";

/**
 * The hero: a word raised into a mountain range. At eye level it is a skyline over a lake;
 * from overhead the ridges read as lettering. Drawn as a height field, quantised to two inks.
 */
export const LAND = { w: 12, d: 6.4 };
const TW = 960;
const TH = 512;

const hash = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y);
  const u = x - i, v = y - j;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const p = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * a;
  const q = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * a;
  return p + (q - p) * b;
};

/** Squared distance transform of one row or column. */
function edt(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0;
  v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = 0;
    do {
      const r = v[k];
      s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r);
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q; z[k] = s; z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
}
function distance(solid: Uint8Array, want: number) {
  const g = new Float32Array(TW * TH);
  for (let i = 0; i < g.length; i++) g[i] = solid[i] === want ? 0 : 1e9;
  const n = Math.max(TW, TH);
  const f = new Float32Array(n), d = new Float32Array(n), v = new Int32Array(n), z = new Float32Array(n + 1);
  for (let x = 0; x < TW; x++) {
    for (let y = 0; y < TH; y++) f[y] = g[y * TW + x];
    edt(f, TH, d, v, z);
    for (let y = 0; y < TH; y++) g[y * TW + x] = d[y];
  }
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) f[x] = g[y * TW + x];
    edt(f, TW, d, v, z);
    for (let x = 0; x < TW; x++) g[y * TW + x] = Math.sqrt(d[x]);
  }
  return g;
}

export interface Land { data: Float32Array; w: number; d: number; off: number }

export function raise(word: string): Land {
  const c = document.createElement("canvas");
  c.width = TW; c.height = TH;
  const p = c.getContext("2d", { willReadFrequently: true });
  if (!p) return { data: new Float32Array(TW * TH * 2), w: 0, d: 0, off: 0 };
  const font = (s: number) => `500 ${s}px Poppins, "Noto Sans Devanagari", sans-serif`;
  const unit = TW / LAND.w;
  p.font = font(200);
  p.lineJoin = p.lineCap = "round";
  const m = p.measureText(word);
  const inkW = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const inkH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  const fat = unit * 0.24;
  const s = Math.min((unit * 10 - fat) / inkW, (unit * 5.2 - fat) / inkH);
  p.font = font(200 * s);
  const x = (TW - inkW * s) / 2 + m.actualBoundingBoxLeft * s;
  const y = (TH - inkH * s) / 2 + m.actualBoundingBoxAscent * s;
  p.fillText(word, x, y);
  p.lineWidth = fat;
  p.strokeText(word, x, y);
  const px = p.getImageData(0, 0, TW, TH).data;
  const solid = new Uint8Array(TW * TH);
  for (let i = 0; i < solid.length; i++) solid[i] = px[i * 4 + 3] > 127 ? 1 : 0;
  const inner = distance(solid, 0), outer = distance(solid, 1);

  // Height, and distance from the shore for the contour lines.
  const data = new Float32Array(TW * TH * 2);
  for (let j = 0; j < TH; j++)
    for (let i = 0; i < TW; i++) {
      const at = j * TW + i;
      const wx = i / unit, wy = j / unit;
      const rag = (noise(wx * 5, wy * 5) - 0.5) * 0.17 + (noise(wx * 13, wy * 13) - 0.5) * 0.08;
      const d = (inner[at] - outer[at]) / unit + rag;
      data[at * 2 + 1] = d;
      if (d <= 0) continue;
      let ridge = 0, amp = 0.5, f = 2.6;
      for (let o = 0; o < 5; o++) {
        ridge += amp * (1 - Math.abs(noise(wx * f + o * 9, wy * f - o * 5) * 2 - 1));
        amp *= 0.5; f *= 2.1;
      }
      const peak = 0.4 + 1.15 * Math.pow(noise(wx * 1.35 + 3, wy * 0.9), 1.5);
      const slope = Math.pow(Math.min(1, d / 0.34), 0.85);
      data[at * 2] = Math.min(1.9, slope * (0.25 + ridge) * peak * 1.32);
    }
  return { data, w: (inkW * s + fat) / unit, d: (inkH * s + fat) / unit, off: 0 };
}

const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes, uSun; uniform float uTilt,uTime,uRise,uScale,uCentre,uDark,uSunR; uniform vec4 uQuiet;
uniform vec3 uBlue[6],uRed[6],uPaper; uniform sampler2D uLand;
out vec4 o;
const vec2 SIZE=vec2(${LAND.w.toFixed(1)},${LAND.d.toFixed(1)});
const float TOP=1.9, FAR=16.;
float b2(ivec2 p){ return float(((p.x&1)*2)^((p.y&1)*3)); }
float dither(ivec2 p){ return (b2(p)*4.+b2(p>>1)+.5)/16.; }
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float v=0.,a=.5; for(int i=0;i<4;i++){ v+=a*vn(p); p=p*2.03+7.1; a*=.5; } return v; }
vec2 land(vec2 q){ return textureLod(uLand,q/SIZE+.5,0.).rg; }
float hgt(vec2 q){ return land(q).x*uRise; }
vec4 ink(vec3 r[6],float t,float d){ int i=int(floor(t*5.+d)); return i>5?vec4(uPaper,0.):vec4(r[clamp(i,0,5)],1.); }

bool march(vec3 ro,vec3 rd,int n,out vec3 hit){
  vec3 lo=vec3(-SIZE.x*.5,0.,-SIZE.y*.5),hi=vec3(SIZE.x*.5,TOP,SIZE.y*.5),inv=1./(rd+vec3(1e-6));
  vec3 a=(lo-ro)*inv,b=(hi-ro)*inv,mn=min(a,b),mx=max(a,b);
  float t0=max(max(mn.x,mn.y),max(mn.z,0.)),t1=min(mx.x,min(mx.y,mx.z)); if(t1<=t0) return false;
  float dt=(t1-t0)/float(n),t=t0;
  for(int i=0;i<n;i++){ t+=dt; vec3 p=ro+rd*t; float h=hgt(p.xz);
    if(h>.012&&p.y<h){ float l=t-dt,r=t; for(int k=0;k<5;k++){ float m=(l+r)*.5; vec3 q=ro+rd*m; if(q.y<hgt(q.xz)) r=m; else l=m; } hit=ro+rd*r; return true; } }
  return false;
}
vec4 rock(vec3 p,float d){
  float e=.022; float hx=hgt(p.xz+vec2(e,0))-hgt(p.xz-vec2(e,0)),hz=hgt(p.xz+vec2(0,e))-hgt(p.xz-vec2(0,e));
  vec3 n=normalize(vec3(-hx,2.*e,-hz));
  float low=dot(n,normalize(vec3(.75,.42,.12))),high=dot(n,normalize(vec3(-.62,.6,-.5)));
  float grain=fbm(p.xz*7.+p.y*5.);
  float snow=smoothstep(.55,1.35,p.y)*.28;
  float tl=.02+.9*smoothstep(.28,.98,low+(grain-.5)*.5)+snow*smoothstep(.2,.8,low);
  float th=.03+1.12*smoothstep(.12,.95,high+(grain-.5)*.3);
  float warm=smoothstep(.45,.8,low+(vn(p.xz*2.3)-.5)*.5)*(1.-smoothstep(.1,.45,uTilt));
  float t=mix(tl,th,smoothstep(.15,.8,uTilt));
  return warm>d?ink(uRed,min(1.,t+.12),d):ink(uBlue,min(t,uDark>.5?1.:1.18),d);
}
// The far range and the sun, in units of the picture's height above the horizon.
float skyline(float x){
  float p=max(.255-abs(x+.115)*.62,.185-abs(x+.44)*.42); p=max(p,.205-abs(x-.4)*.66); p=max(p,.085-abs(x-.78)*.25); p=max(p,.095-abs(x-.1)*.12);
  return p+(fbm(vec2(x*9.,3.))-.47)*.085+(vn(vec2(x*60.,1.))-.5)*.012;
}
vec4 sky(vec2 q,float d){
  q.y+=uTilt*1.25; float up=1.-smoothstep(.3,.7,uTilt);
  if(up<=0.||q.y<0.) return vec4(uPaper,0.);
  float top=skyline(q.x)*min(1.15,uRise*1.64);
  if(q.y<top){
    float dep=top-q.y; vec2 s=vec2(q.x*30.+q.y*16.,q.y*21.-q.x*7.);
    float lit=fbm(s)-fbm(s+vec2(.5,-.28))+.45*(vn(s*3.1)-vn(s*3.1+vec2(.6,-.4)));
    float t=.9+lit*1.7-.2*smoothstep(.07,.0,dep);
    float mist=smoothstep(.0,.13,q.y+(fbm(q*11.)-.5)*.13);
    if(mist<d||mist*up<d*.6) return vec4(uPaper,0.);
    return ink(uBlue,uDark>.5?clamp(t*.62-.08,.0,.95):clamp(t,.42,1.19),d);
  }
  vec2 s=q-uSun; float r=length(s)/uSunR;
  if(r<1.) return ink(uRed,.34+.26*smoothstep(.5,-1.,s.y/uSunR)+.1*r*r,d);
  if(r<1.16&&1.16-r>d*.16) return vec4(uRed[3],1.);
  if(r<2.4&&r>1.3){ float a=atan(s.y,s.x),k=a*15./3.14159,near=abs(fract(k)-.5); float w=fract(r*4.6-floor(k)*.37-uTime*.12);
    if((.5-near)*r*uSunR*uRes.y*.21<1.1&&w<.55&&(2.5-r)>d) return vec4(uRed[4],1.); }
  return vec4(uPaper,0.);
}
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy); float d=dither(px); vec2 f=gl_FragCoord.xy;
  float el=mix(.034,1.5707,uTilt); float se=sin(el),ce=cos(el);
  vec3 fw=-vec3(0,se,ce),up=vec3(0,ce,-se); vec2 q=(f-vec2(uRes.x*.5,uCentre))/uScale;
  vec3 ro=-fw*FAR,rd=normalize(fw*FAR+vec3(1,0,0)*q.x+up*q.y);
  float horizon=uCentre+uScale*FAR*tan(min(el,1.4)); vec2 s=vec2(f.x-uRes.x*.5,f.y-horizon)/uRes.y;
  vec3 p; vec4 c;
  if(march(ro,rd,uTilt<.5?130:90,p)) c=rock(p,d);
  else if(rd.y>=0.) c=sky(s,d);
  else {
    vec3 w=ro+rd*(-ro.y/rd.y); float flat_=smoothstep(.25,.7,uTilt);
    // Overhead: long dashes of ripple, and contour lines hugging the shore.
    float shore=-land(w.xz).y; vec2 inside=step(abs(w.xz),SIZE*.5); shore=inside.x*inside.y>.5?shore:9.;
    float wav=fbm(vec2(w.x*1.1+uTime*.05,w.z*7.))*fbm(vec2(w.x*3.-uTime*.03,w.z*15.));
    float edge=1.-smoothstep(uRes.x*.28,uRes.x*.56,abs(f.x-uRes.x*.5));
    float rip=smoothstep(.27,.44,wav)*(.35+.65*edge);
    float ring=shore<.2&&shore>0.?step(fract(shore*16.-uTime*.25),.28)*.95:0.;
    vec2 qd=abs(vec2(f.x-uRes.x*.5,min(abs(f.y-uQuiet.x),abs(f.y-uQuiet.y)))); if(qd.x<uQuiet.w&&qd.y<uQuiet.z) rip=ring=0.;
    vec4 hi=ring>d?vec4(uBlue[3],1.):rip>d?vec4(uBlue[uDark>.5?1:4],1.):vec4(uPaper,0.);
    // Eye level: a broken mirror.
    float depth=max(.0,horizon-f.y)/uRes.y; float row=floor(f.y/2.);
    float sway=(vn(vec2(row*.61,uTime*.9))-.5)*(.03+depth*.42);
    vec4 lo=vec4(uPaper,0.);
    float gap=vn(vec2(f.x*.012+row*3.7,row*1.9+uTime*.28))*.75+.25*vn(vec2(f.x*.05,row*5.));
    if(flat_<1.&&gap>.19+.13*smoothstep(0.,.25,depth)){
      vec3 rr=normalize(vec3(rd.x+sway*.05,-rd.y,rd.z)),hp;
      if(march(vec3(w.x+sway,.002,w.z),rr,60,hp)) { lo=rock(hp,d); }
      else { vec2 m=vec2(s.x+sway*.25,-s.y); lo=sky(m,d); }
      if(lo.a<.5&&gap>.74) lo=vec4(uBlue[uDark>.5?0:4],1.);
    }
    c=flat_>d?hi:lo;
  }
  o=vec4(c.a>.5?c.rgb:uPaper,1.);
}`;

export interface View {
  tilt: number; time: number; rise: number; scale: number; centre: number;
  sun: [number, number]; sunR: number; quiet: [number, number, number, number];
}

export function createTerrain(canvas: HTMLCanvasElement, land: Land) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  if (!gl) return null;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  const frag = compile(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, frag);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error("Terrain shader:", gl.getShaderInfoLog(frag) || gl.getProgramInfoLog(prog));
    return null;
  }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, TW, TH, 0, gl.RG, gl.FLOAT, land.data);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const at = Object.fromEntries(["uRes", "uSun", "uTilt", "uTime", "uRise", "uScale", "uCentre", "uDark", "uSunR", "uQuiet", "uBlue", "uRed", "uPaper"].map((n) => [n, u(n)]));
  const flat = (r: readonly string[]) => new Float32Array(r.flatMap((h) => rgb(h).map((v) => v / 255)));

  let fence: WebGLSync | null = null;
  let began = 0;
  return {
    /** Milliseconds the last frame took, once the GPU has finished it; -1 while it is still working. */
    settled(): number {
      if (!fence) return 0;
      if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost()) return -1;
      gl.deleteSync(fence);
      fence = null;
      return performance.now() - began;
    },
    theme(theme: Theme) {
      gl.uniform3fv(at.uBlue, flat(INKS[theme].blue));
      gl.uniform3fv(at.uRed, flat(INKS[theme].red));
      gl.uniform3fv(at.uPaper, flat([theme === "dark" ? "#0b0c10" : "#ffffff"]));
      gl.uniform1f(at.uDark, theme === "dark" ? 1 : 0);
    },
    draw(v: View) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(at.uRes, canvas.width, canvas.height);
      gl.uniform2f(at.uSun, ...v.sun);
      gl.uniform1f(at.uSunR, v.sunR);
      gl.uniform1f(at.uTilt, v.tilt);
      gl.uniform1f(at.uTime, v.time);
      gl.uniform1f(at.uRise, v.rise);
      gl.uniform1f(at.uScale, v.scale);
      gl.uniform1f(at.uCentre, v.centre);
      gl.uniform4f(at.uQuiet, ...v.quiet);
      began = performance.now();
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    },
    dispose() {
      gl.deleteProgram(prog);
    },
  };
}
