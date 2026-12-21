// The companion island uses the same meshes, shader attributes and procedural
// vegetation as the original garden. The shader expects world-space vertices,
// so transformed copies are baked into independent geometry, not Object3D poses.
function createSecondIsland({ scene, terrain, tree, planting, Builder, DetailedBuilder, point, color, material, groundHeight, grassBlade, flower }) {
  const X = 16.2, scale = .82, islandSize = 1.16;
  // Scale every world-space vertex and wind origin around the island centre,
  // keeping the house, shore, vegetation, visitor and dock in proportion.
  function enlargeIsland(geometry) {
    for (const name of ['position', 'origin']) {
      const attr = geometry.getAttribute(name);
      for (let i = 0; i < attr.count; i++) {
        attr.setXYZ(i, X + (attr.getX(i) - X) * islandSize,
          attr.getY(i) * islandSize, attr.getZ(i) * islandSize);
      }
      attr.needsUpdate = true;
    }
  }
  // Broaden the back, front and outer shore while leaving the bridge-facing
  // (negative X) edge fixed. Plant vertices follow their roots so foliage keeps
  // its shape; terrain is stretched smoothly vertex by vertex.
  function extendShore(geometry, terrainMesh = false) {
    const position = geometry.getAttribute('position');
    const origin = geometry.getAttribute('origin');
    const ease = t => { t = Math.max(0, Math.min(1, t)); return t*t*(3-2*t); };
    const offsetX = x => 2.0 * ease((x - X - 1.4) / 3.0);
    const offsetZ = z => -1.8 * ease((-z - 1.5) / 2.3) + 2.7 * ease((z - 1.6) / 2.2);
    for (let i = 0; i < position.count; i++) {
      const px=position.getX(i), pz=position.getZ(i);
      const ox=origin.getX(i), oz=origin.getZ(i);
      const dx=offsetX(terrainMesh ? px : ox), dz=offsetZ(terrainMesh ? pz : oz);
      position.setX(i, px + dx);
      position.setZ(i, pz + dz);
      origin.setX(i, ox + (terrainMesh ? offsetX(ox) : dx));
      origin.setZ(i, oz + (terrainMesh ? offsetZ(oz) : dz));
    }
    position.needsUpdate = true;
    origin.needsUpdate = true;
  }
  // Grade the existing terrain under the house into a low, natural clearing.
  // The edges blend back to the original slope instead of adding a raised base.
  function gradeHouseSite(geometry) {
    const p=geometry.getAttribute('position'), n=geometry.getAttribute('normal');
    const traits=geometry.getAttribute('traits'), index=geometry.getIndex();
    const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
    const influence=(x,z)=>(1-smooth((Math.abs(x-X)-1.72)/1.05)) *
      (1-smooth((Math.abs(z+1)-.95)/.95));
    for(let i=0;i<p.count;i++) {
      if(Math.abs(traits.getX(i)-1)>.01) continue;
      const weight=influence(p.getX(i),p.getZ(i));
      if(weight<=0) continue;
      p.setY(i,p.getY(i)*(1-weight)+.82*weight);
      const nx=n.getX(i)*(1-weight), ny=n.getY(i)*(1-weight)+weight, nz=n.getZ(i)*(1-weight);
      const length=Math.hypot(nx,ny,nz)||1;
      n.setXYZ(i,nx/length,ny/length,nz/length);
    }
    // Remove original large rocks directly under the new floor, without
    // affecting the rocks and stepping stones around the clearing.
    if(index) for(let i=0;i<index.count;i+=3) {
      const a=index.getX(i),c=index.getX(i+1),d=index.getX(i+2);
      const x=(p.getX(a)+p.getX(c)+p.getX(d))/3-X;
      const z=(p.getZ(a)+p.getZ(c)+p.getZ(d))/3;
      if(Math.abs(traits.getX(a)-2)<.01 && Math.abs(x)<1.95 && z>-2.12 && z<.05) {
        index.setX(i+1,a);index.setX(i+2,a);
      }
    }
    p.needsUpdate=true;n.needsUpdate=true;if(index)index.needsUpdate=true;
  }
  function copyGardenMesh(source, factor = scale, height = 0, recolor = false, terrainMesh = false) {
    const copy = source.clone();
    copy.geometry = source.geometry.clone();
    const position = copy.geometry.getAttribute('position');
    const origin = copy.geometry.getAttribute('origin');
    // The upper pavilion is scaled around the original pavilion centre so that
    // the two floors share their axis, rather than scaling around the lake.
    const anchorX = .28, anchorZ = -1.22;
    const tx = X - anchorX * (scale - factor);
    const tz = anchorZ * (scale - factor);
    for (const attr of [position, origin]) {
      for (let i = 0; i < attr.count; i++) {
        attr.setXYZ(i, tx - attr.getX(i) * factor,
          attr.getY(i) * factor + height, tz + attr.getZ(i) * factor);
      }
      attr.needsUpdate = true;
    }
    // Mirror the composition: the flowering tree and the rocky approach now
    // sit on the opposite shore. Normals must be mirrored along with vertices.
    const normal = copy.geometry.getAttribute('normal');
    for (let i = 0; i < normal.count; i++)
      normal.setXYZ(i, -normal.getX(i), normal.getY(i), normal.getZ(i));
    normal.needsUpdate = true;
    if (recolor) {
      const pigment = copy.geometry.getAttribute('pigment');
      for (let i = 0; i < pigment.count; i++) {
        const r = pigment.getX(i), g = pigment.getY(i), blue = pigment.getZ(i);
        // Warm vermilion timber and blue-green slate distinguish the residence
        // from the pale original without losing its modeled surface variation.
        if (r > g * 1.13 && r > blue * 1.15)
          pigment.setXYZ(i, Math.min(1, r * 1.15), g * .67, blue * .64);
        else if (blue >= r * .91 && g >= r * .91 && r < .53)
          pigment.setXYZ(i, r * .78, g * .94, blue * 1.02);
      }
      pigment.needsUpdate = true;
    }
    if(terrainMesh) gradeHouseSite(copy.geometry);
    extendShore(copy.geometry, terrainMesh);
    enlargeIsland(copy.geometry);
    copy.frustumCulled = false;
    scene.add(copy);
    return copy;
  }
  // The original's terrain includes its individually modeled shoreline rocks,
  // moss, stepping stones and winding approach. The other copies include the
  // original's detailed flowering tree, groundcover and animated foliage.
  copyGardenMesh(terrain, scale, 0, false, true);
  copyGardenMesh(tree);
  copyGardenMesh(planting);

  // Fill the house's own banks with the same individual grass blades and
  // multi-petal flowers the original garden generates, sampled directly from
  // its terrain function. These are real wind- and season-aware shader meshes,
  // not simplified spheres or painted textures.
  const garden = new DetailedBuilder();
  let gardenSeed=927341;
  const gardenRandom=()=>((gardenSeed=(gardenSeed*1664525+1013904223)>>>0)/4294967296);
  const gardenColors=[0xff6385,0xff9daf,0xffd4a8,0xffe2b7,0xf5a183,0xeaaeb5];
  for(let i=0;i<3500;i++) {
    const x=(gardenRandom()*2-1)*5.8, z=(gardenRandom()*2-1)*3.5;
    const y=groundHeight(-x/scale,z/scale)*scale;
    // Do not grow vegetation through the house, stairway or wooden landing.
    if(y<.05 || y>1.58 || (Math.abs(x)<2.25 && z>-2.4 && z<.5) ||
       (Math.abs(x)<.68 && z>.25 && z<3.05)) continue;
    const base=point(X+x,y-.015,z), tint=color(i%3===0?0x6c8b4d:0x78935b,.83+gardenRandom()*.25);
    garden.kind=5;
    const bladeHeight=.10+gardenRandom()*.14;
    for(let j=0;j<5;j++) grassBlade(garden,base,bladeHeight, gardenRandom()*Math.PI*2,tint);
    if(i%13===0) {
      flower(garden,base,.14+gardenRandom()*.14,.028+gardenRandom()*.035,
        gardenColors[Math.floor(gardenRandom()*gardenColors.length)]);
    }
  }
  // Distinct fern-like fans soften the terrace edges and the dock approach.
  for(const [x,z] of [[-2.5,.05],[-2.6,-1.8],[2.4,-1.6],[2.45,.15],[-1.15,1.45],[1.15,1.5]]) {
    const y=groundHeight(-x/scale,z/scale)*scale;
    if(y<0) continue;
    const root=point(X+x,y,z);
    garden.kind=5; garden.root=root;
    for(let j=0;j<15;j++) {
      const angle=j*2.4, length=.16+gardenRandom()*.24;
      garden.leaf(root,point(Math.cos(angle)*length,length*.7,Math.sin(angle)*length),
        point(-Math.sin(angle)*.045,.03,Math.cos(angle)*.045),
        color(0x4a6f3e),color(0x91ad6b),.04);
    }
  }
  const gardenMesh=garden.mesh(material);
  extendShore(gardenMesh.geometry);
  enlargeIsland(gardenMesh.geometry);
  scene.add(gardenMesh);

  const b = new Builder(), P = point, C = color;
  const V = (x,y,z) => P(X+x,y,z);
  const box = (x,y,z,w,h,d,c,angle=0) => b.box(V(x,y,z),w,h,d,c,angle);
  const line = (x,y,z,xx,yy,zz,r,c,end=r) => b.line(V(x,y,z),V(xx,yy,zz),r,c,7,end);
  const ball = (x,y,z,w,h,d,c,segments=12) => b.ball(V(x,y,z),P(w,h,d),c,segments,8);
  const face = (pts,c) => b.face(...pts.map(p=>V(...p)),c);
  const timber=C(0x765139), timberLight=C(0x9a704d), timberDark=C(0x49372d);
  const stone=C(0x949589), darkStone=C(0x646d63), rope=C(0xd0b995);
  const lantern=C(0xf4d99d), ink=C(0x303735), skin=C(0xd8ac8c);

  // The building sits at the level of the graded island itself: no mound,
  // brickwork, or raised stone foundation beneath the floor.
  const redWood=C(0x754333), redDark=C(0x4a3029), wall=C(0xd7c8aa);
  const paper=C(0xe9d6aa), slate=C(0x4c5c59), slateEdge=C(0x323f3e);
  const moss=C(0x728365), zc=-1.0, deck=.90;
  // Timber sill and boards continue beyond the walls to form a veranda.
  box(0,deck-.04,zc,4.25,.17,2.67,redDark);
  for(let i=0;i<30;i++) box(-2.05+i*.14,deck+.055,zc, .13,.055,2.54, i%4?timber:timberLight);
  function storey(width,depth,base,height,upper=false) {
    box(0,base+height/2,zc,width,height,depth,wall);
    const front=zc+depth/2, back=zc-depth/2;
    for(const x of [-width/2,-width/4,0,width/4,width/2]) {
      for(const z of [front,back]) {
        box(x,base+height/2,z,.115,height+.14,.115,redWood);
        // projecting carved beam ends and stone footing
        box(x,base+height+.02,z,.18,.12,.19,redDark);
        box(x,base+.03,z,.16,.10,.16,stone);
      }
    }
    for(const side of [-1,1]) for(const z of [zc-depth/4,zc,zc+depth/4])
      box(side*width/2,base+height/2,z,.10,height+.06,.10,redWood);
    for(const y of [base+.11,base+height-.06]) {
      for(const z of [front,back]) box(0,y,z,width+.12,.10,.09,redDark);
      for(const x of [-width/2,width/2]) box(x,y,zc,.09,.10,depth,redDark);
    }
    // Fine wood lattice laid over recessed shoji panels on the front and sides.
    const panelHeight=height*.64, panelWidth=width*.19;
    for(const x of [-width*.36,-width*.12,width*.12,width*.36]) {
      // Lower-floor centre becomes a dark, recessed entrance.
      const door=!upper && Math.abs(x)<width*.2;
      box(x,base+height*.52,front+.015,panelWidth, panelHeight,.035,door?redDark:paper);
      if(!door) {
        for(let k=-2;k<=2;k++) box(x+k*panelWidth/5,base+height*.52,front+.043,.018,panelHeight,.022,redWood);
        for(let k=-2;k<=2;k++) box(x,base+height*.52+k*panelHeight/5,front+.045,panelWidth,.018,.022,redWood);
      } else {
        line(x,base+.20,front+.05,x,base+height*.78,front+.05,.015,timberLight);
        ball(x+(x<0?.08:-.08),base+height*.46,front+.07,.025,.025,.018,C(0xc4a56c),8);
      }
    }
    for(const side of [-1,1]) for(const z of [zc-depth*.25,zc+depth*.25]) {
      box(side*(width/2+.02),base+height*.53,z,.04,panelHeight,depth*.37,paper);
      for(let k=-2;k<=2;k++) box(side*(width/2+.045),base+height*.53,z+k*depth*.07,.02,panelHeight,.018,redWood);
      for(let k=-1;k<=1;k++) box(side*(width/2+.047),base+height*.53+k*panelHeight*.25,z,.02,.018,depth*.37,redWood);
    }
  }
  storey(3.35,1.86,deck+.09,1.14);
  // A deliberately narrower second floor sits within the broad first roof.
  storey(2.15,1.34,2.33,.98,true);
  // Roof panels are segmented and swept upward at the corners, with individual
  // standing tile seams, deep fascia, ridge caps and exposed rafters underneath.
  function roof(y,width,depth,rise) {
    const a=width/2, d=depth/2, segments=16;
    const edgeY=x=>y+.16*Math.pow(Math.abs(x)/a,6);
    const ridgeY=x=>y+rise+.035*Math.pow(Math.abs(x)/a,4);
    for(let i=0;i<segments;i++) {
      const x0=-a+width*i/segments,x1=-a+width*(i+1)/segments;
      for(const side of [-1,1]) {
        face([[x0,edgeY(x0),zc+side*d],[x1,edgeY(x1),zc+side*d],
              [x1*.76,ridgeY(x1),zc],[x0*.76,ridgeY(x0),zc]],i%3===0?slateEdge:slate);
        line(x0,edgeY(x0)+.012,zc+side*d,x0*.76,ridgeY(x0)+.012,zc,.014,slateEdge);
        line(x0,edgeY(x0)-.08,zc+side*(d-.04),x1,edgeY(x1)-.08,zc+side*(d-.04),.045,redDark);
        if(i%2===0) line(x0,edgeY(x0)-.09,zc+side*(d-.07),x0*.8,y+.15,zc+side*.38,.026,redWood);
      }
      line(x0*.76,ridgeY(x0)+.025,zc,x1*.76,ridgeY(x1)+.025,zc,.055,slateEdge);
    }
    for(const side of [-1,1]) {
      for(let i=0;i<segments;i++) {
        const x0=-a+width*i/segments,x1=-a+width*(i+1)/segments;
        line(x0,edgeY(x0),zc+side*d,x1,edgeY(x1),zc+side*d,.065,slateEdge);
      }
      line(-a,edgeY(-a),zc+side*d,-a-.17,edgeY(-a)+.12,zc+side*(d+.08),.055,slateEdge);
      line(a,edgeY(a),zc+side*d,a+.17,edgeY(a)+.12,zc+side*(d+.08),.055,slateEdge);
    }
  }
  roof(2.23,4.20,2.65,.43);
  roof(3.34,2.94,2.10,.48);
  // Veranda rail, with an open entrance and steps descending to the landing.
  const railZ=zc+1.24;
  for(const x of [-1.98,-1.35,-.72,.72,1.35,1.98]) {
    box(x,deck+.38,railZ,.07,.68,.07,redDark);
    ball(x,deck+.74,railZ,.052,.04,.052,timberLight,8);
  }
  for(const [x,w] of [[-1.36,1.24],[1.36,1.24]]) {
    box(x,deck+.66,railZ,w,.06,.06,redWood);
    box(x,deck+.27,railZ,w,.05,.05,redWood);
    for(let i=0;i<8;i++) box(x-w*.43+i*w*.12,deck+.46,railZ,.025,.36,.025,redWood);
  }
  // Each tread follows the hillside down to the dock rather than ending in air.
  for(let i=0;i<5;i++) {
    const y=deck-.10-i*.12,z=.35+i*.19;
    box(0,y,z,1.05,.12,.23,stone);
    if(i%2===0) for(const side of [-1,1]) ball(side*.59,y-.05,z,.15,.11,.15,moss,8);
  }
  for(let i=0;i<7;i++) {
    const z=1.38+i*.20, natural=groundHeight(0,z/scale)*scale;
    box(0,Math.max(.30,natural)+.025,z,.88,.07,.17,stone);
  }
  // Potted shrubs by the entrance provide a soft transition to the garden.
  for(const x of [-.74,.74]) {
    ball(x,deck+.14,.08,.16,.17,.15,darkStone,10);
    for(let k=0;k<9;k++) {
      const a=k*2.4, r=.12*Math.sqrt(k/9);
      ball(x+Math.cos(a)*r,deck+.39+(k%3)*.06,.08+Math.sin(a)*r,.10,.09,.09,C(k%3?0x6a875b:0xa0a873),8);
    }
  }

  // Individually spaced, weathered planks laid on two structural stringers.
  // Their near end meets the original island's stepping-stone approach.
  for (let i=0; i<30; i++) {
    const z=2.75+i*.145, y=.29-(i/29)*.035;
    box(-.25,y,z,1.28,.085,.133,i%4===0?timberLight:timber);
    if(i%3===0) for(const x of [-.78,.28]) ball(x,y+.047,z,.018,.008,.018,timberDark,6);
  }
  for(const x of [-.72,.22]) {
    box(x,.2,4.86,.10,.14,4.63,timberDark);
    for(const z of [2.9,3.65,4.4,5.18,5.9,6.63]) {
      line(x,-.32,z,x,.35,z,.065,timberDark);
      box(x,.36,z,.16,.06,.16,timberLight);
    }
  }
  // A wider landing and a pair of short mooring bollards.
  for(let i=0;i<9;i++) box(-.25,.265,7.0+i*.145,1.75,.08,.133,i%3?timber:timberLight);
  for(const x of [-.96,.46]) {
    line(x,-.3,7.53,x,.48,7.53,.075,timberDark);
    ball(x,.49,7.53,.105,.045,.105,timberLight);
  }
  // A clinker-built skiff: curved sheer lines, overlapping hull strakes,
  // thwarts, ribs and an oar, rather than a single ellipsoid.
  const bx=1.18,bz=6.50;
  const hull=[[-1.2,.035,.02],[-1.02,.25,.10],[-.65,.40,.14],[0,.46,.15],[.65,.40,.14],[1.02,.25,.10],[1.2,.035,.02]];
  for(let j=0;j<hull.length-1;j++) {
    const [z0,w0,y0]=hull[j], [z1,w1,y1]=hull[j+1];
    for(const side of [-1,1]) {
      face([[bx,-.02,bz+z0],[bx+side*w0,y0+.13,bz+z0],[bx+side*w1,y1+.13,bz+z1],[bx,-.02,bz+z1]],j%2?timber:timberLight);
      line(bx+side*w0,y0+.13,bz+z0,bx+side*w1,y1+.13,bz+z1,.035,timberDark);
      line(bx+side*w0*.5,y0+.035,bz+z0,bx+side*w1*.5,y1+.035,bz+z1,.012,timberDark);
    }
  }
  for(const z of [-.55,.35]) {
    box(bx,.23,bz+z,.66,.07,.16,timberLight);
    line(bx-.32,.11,bz+z,bx+.32,.11,bz+z,.025,timberDark);
  }
  line(bx-.2,.29,bz-.75,bx+.5,.32,bz+.95,.025,timberLight);
  box(bx+.48,.32,bz+.96,.16,.035,.36,timberLight,-.35);
  line(.46,.42,7.53,.79,.24,7.09,.014,rope);

  // Stone lanterns, assembled from base, stem, illuminated-looking chamber,
  // lattice, wide cap and jewel. Their warm pigment follows the garden light.
  function stoneLantern(x,z,y) {
    box(x,y+.05,z,.44,.10,.44,darkStone);
    box(x,y+.13,z,.34,.07,.34,stone);
    line(x,y+.16,z,x,y+.59,z,.095,stone);
    box(x,y+.61,z,.38,.08,.38,darkStone);
    box(x,y+.79,z,.28,.29,.28,lantern);
    for(const dx of [-.145,.145]) for(const dz of [-.145,.145]) line(x+dx,y+.64,z+dz,x+dx,y+.94,z+dz,.018,darkStone);
    for(const dz of [-.15,.15]) box(x,y+.78,z+dz,.3,.025,.025,darkStone);
    box(x,y+.98,z,.47,.075,.47,darkStone);
    ball(x,y+1.055,z,.09,.085,.09,stone);
  }
  stoneLantern(-1.08,2.36,.31);
  stoneLantern(.65,2.34,.32);

  // A small visitor in a layered indigo robe, facing uphill towards the house.
  // Tapered tubes, separate sleeves, hair and a sash keep the silhouette legible.
  const hx=-.20,hz=3.35,robe=C(0x405c68),robeLight=C(0x587781),hair=C(0x242d2b);
  for(const dx of [-.085,.085]) {
    line(hx+dx,.36,hz,hx+dx,.57,hz,.046,ink,.055);
    ball(hx+dx,.35,hz-.035,.07,.035,.11,ink);
  }
  b.tube([V(hx,.54,hz),V(hx,.88,hz),V(hx,1.04,hz)],[.20,.15,.12],robe,12,0,true);
  box(hx,.78,hz,.31,.075,.25,C(0xc4ac83));
  for(const side of [-1,1]) {
    line(hx+side*.15,.95,hz,hx+side*.22,.72,hz-.04,.075,robeLight,.055);
    ball(hx+side*.22,.70,hz-.04,.043,.055,.045,skin);
  }
  line(hx,1.00,hz,hx,1.09,hz,.055,skin);
  ball(hx,1.18,hz,.115,.14,.10,skin);
  ball(hx,1.265,hz+.01,.12,.07,.105,hair);
  ball(hx,1.30,hz+.055,.055,.055,.055,hair);

  const extra=b.mesh(material);
  enlargeIsland(extra.geometry);
  scene.add(extra);
  return extra;
}
