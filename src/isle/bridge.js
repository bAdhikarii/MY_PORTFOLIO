// A timber soribashi links the two shores. The garden shader uses world-space
// geometry, so all planks, posts and rails are authored in lake coordinates.
function createIslandBridge({ Builder, point, color, material }) {
  const b = new Builder(), P = point, C = color;
  const red = C(0x8a4935), redLight = C(0xa85e41);
  const dark = C(0x50362d), endGrain = C(0xb57950), bronze = C(0xb99a62);
  const start = 5.65, end = 10.8, centerZ = 1.35, width = 1.38;
  const height = t => .38 + .53 * Math.sin(Math.PI * t);
  const pt = (x,y,z) => P(x,y,z);
  const beam = (a,c,r,pigment) => b.line(pt(...a),pt(...c),r,pigment,7);
  // Close-set planks follow the arch, with little end-grain plugs.
  const count = 42, spacing=(end-start)/count;
  for(let i=0;i<count;i++) {
    const t=(i+.5)/count, x=start+(end-start)*t, y=height(t);
    b.box(pt(x,y,centerZ),spacing*.94,.105,width,i%5===0?redLight:red);
    if(i%3===0) for(const z of [centerZ-width*.39,centerZ+width*.39])
      b.ball(pt(x,y+.055,z),pt(.017,.008,.017),endGrain,6,4);
  }
  // Curved longitudinal stringers follow the underside of the deck.
  const stringerSegments=32;
  for(const z of [centerZ-width*.4,centerZ+width*.4]) {
    const points=[];
    for(let i=0;i<=stringerSegments;i++) {
      const t=i/stringerSegments;
      points.push(pt(start+(end-start)*t,height(t)-.13,z));
    }
    b.tube(points,.085,dark,8);
  }
  // The gently curved handrails, shaped lower rails and closely spaced balusters.
  for(const side of [-1,1]) {
    const z=centerZ+side*(width/2-.055), top=[], lower=[];
    for(let i=0;i<=32;i++) {
      const t=i/32, x=start+(end-start)*t, y=height(t);
      top.push(pt(x,y+.67,z)); lower.push(pt(x,y+.24,z));
    }
    b.tube(top,.06,redLight,8);
    b.tube(lower,.036,red,7);
    for(let i=0;i<=24;i++) {
      const t=i/24, x=start+(end-start)*t, y=height(t), post=i%4===0;
      beam([x,y+.02,z],[x,y+(post?.71:.63),z],post?.052:.025,post?red:redLight);
      if(post) {
        b.ball(pt(x,y+.74,z),pt(.085,.065,.085),bronze,10,6);
        b.box(pt(x,y+.035,z),.15,.07,.15,dark);
      }
    }
    // Decorative upswept finials at both approaches.
    for(const [x,t,direction] of [[start,0,-1],[end,1,1]]) {
      const y=height(t);
      beam([x,y+.66,z],[x+direction*.18,y+.77,z],.05,redLight);
      b.ball(pt(x+direction*.18,y+.77,z),pt(.065,.065,.065),bronze,10,6);
    }
  }
  // Submerged piers and diagonal braces make the span read as supported.
  for(const t of [.20,.80]) for(const side of [-1,1]) {
    const x=start+(end-start)*t, z=centerZ+side*.47, y=height(t);
    beam([x,-.36,z],[x,y-.12,z],.085,dark);
    beam([x,-.03,z],[x+(t<.5?.48:-.48),height(t<.5?t+.09:t-.09)-.13,z],.045,dark);
  }
  // Small stone thresholds blend each end of the bridge into its shore.
  for(const [x,t] of [[start-.09,0],[end+.09,1]]) {
    b.box(pt(x,height(t)-.12,centerZ),.28,.16,1.56,C(0x8b9182));
    for(let i=-2;i<=2;i++)
      b.box(pt(x,height(t)-.03,centerZ+i*.30),.27,.025,.27,C(i%2?0xa8aa99:0x989f8f));
  }
  return b.mesh(material);
}
