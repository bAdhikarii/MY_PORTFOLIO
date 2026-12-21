// A timber soribashi links the two shores. The garden shader uses world-space
// geometry, so all planks, posts and rails are authored in lake coordinates.
// It lands on the first island's shore path (world y .24) and on the second
// island's west landing terrace (world y .84), flanked at both ends by
// traditional stone street lanterns.
function createIslandBridge({ Builder, point, color, material, groundHeight }) {
  const b = new Builder(), P = point, C = color;
  const red = C(0x8a4935), redLight = C(0xa85e41);
  const dark = C(0x50362d), endGrain = C(0xb57950), bronze = C(0xb99a62);
  const stoneGrey = C(0x8f9484), stoneDark = C(0x6d7263), paperGlow = C(0xf6d79b);
  const start = 5.65, end = 13.15, centerZ = 1.35, width = 1.5;
  const sm01 = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const arch = t => .24 + .62 * t + .42 * Math.sin(Math.PI * t);
  // The second island's terrace already sits at y .84 well before the deck
  // ends, so the island-side approach is eased down onto it (the crown
  // shifts out over the water); the first-island rise is untouched.
  const height = t => arch(t) - .10 * sm01((t - .50) / .26) * (1 - .85 * sm01((t - .84) / .16));
  const pt = (x, y, z) => P(x, y, z);
  const beam = (a, c, r, pigment) => b.line(pt(...a), pt(...c), r, pigment, 7);
  // Close-set planks follow the arch, with little end-grain plugs.
  const count = 58, spacing = (end - start) / count;
  for (let i = 0; i < count; i++) {
    const t = (i + .5) / count, x = start + (end - start) * t, y = height(t);
    b.box(pt(x, y, centerZ), spacing * .94, .105, width, i % 5 === 0 ? redLight : red);
    if (i % 3 === 0) for (const z of [centerZ - width * .39, centerZ + width * .39])
      b.ball(pt(x, y + .055, z), pt(.017, .008, .017), endGrain, 6, 4);
  }
  // Curved longitudinal beams: rim beams at the deck edge, bearers below.
  for (const [zo, r, pig, drop] of [[width / 2 - .07, .095, red, .09], [width * .4, .08, dark, .17]]) {
    for (const side of [-1, 1]) {
      const z = centerZ + side * zo, points = [];
      for (let i = 0; i <= 32; i++) {
        const t = i / 32;
        points.push(pt(start + (end - start) * t, height(t) - drop, z));
      }
      b.tube(points, r, pig, 8);
    }
  }
  // The gently curved handrails, shaped lower rails and closely spaced balusters.
  for (const side of [-1, 1]) {
    const z = centerZ + side * (width / 2 - .055), top = [], lower = [];
    for (let i = 0; i <= 32; i++) {
      const t = i / 32, x = start + (end - start) * t, y = height(t);
      top.push(pt(x, y + .67, z)); lower.push(pt(x, y + .28, z));
    }
    b.tube(top, .06, redLight, 8);
    b.tube(lower, .036, red, 7);
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, x = start + (end - start) * t, y = height(t), post = i % 4 === 0;
      beam([x, y + .02, z], [x, y + (post ? .71 : .63), z], post ? .052 : .025, post ? red : redLight);
      if (post) {
        b.delay = 4;
        b.ball(pt(x, y + .74, z), pt(.085, .065, .085), bronze, 10, 6);
        b.delay = 0;
        b.box(pt(x, y + .035, z), .15, .07, .15, dark);
      }
    }
    // Decorative upswept finials at both approaches.
    for (const [x, t, direction] of [[start, 0, -1], [end, 1, 1]]) {
      const y = height(t);
      beam([x, y + .66, z], [x + direction * .18, y + .77, z], .05, redLight);
      b.delay = 4;
      b.ball(pt(x + direction * .18, y + .77, z), pt(.065, .065, .065), bronze, 10, 6);
      b.delay = 0;
    }
  }
  // Traditional stone street lanterns (ishi-dōrō) flank both bridge ends:
  // base, shaft, platform, lattice firebox with a warm paper core, square
  // cap and jewel -- the same parts as the garden's stone lanterns.
  function streetLantern(x, y, z) {
    b.delay = 3;
    b.box(pt(x, y + .14, z), .36, .18, .36, stoneGrey);
    b.tube([pt(x, y + .22, z), pt(x, y + .74, z)], .078, stoneGrey, 8);
    b.box(pt(x, y + .80, z), .32, .07, .32, stoneGrey);
    b.box(pt(x, y + .875, z), .27, .04, .27, stoneDark);
    b.delay = 0;
    b.box(pt(x, y + 1.00, z), .20, .22, .20, paperGlow);
    b.delay = 3;
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      b.box(pt(x + sx * .105, y + 1.00, z + sz * .105), .04, .25, .04, stoneDark);
    for (const sz of [-1, 1]) for (const ox of [-.055, .055])
      b.box(pt(x + ox, y + 1.00, z + sz * .108), .028, .22, .018, stoneDark);
    for (const sx of [-1, 1]) for (const oz of [-.055, .055])
      b.box(pt(x + sx * .108, y + 1.00, z + oz), .018, .22, .028, stoneDark);
    b.box(pt(x, y + 1.13, z), .28, .04, .28, stoneDark);
    b.box(pt(x, y + 1.21, z), .44, .07, .44, stoneGrey);
    b.box(pt(x, y + 1.28, z), .30, .06, .30, stoneGrey);
    b.ball(pt(x, y + 1.37, z), pt(.075, .09, .075), stoneDark, 8, 5);
    b.delay = 0;
  }
  for (const side of [-1, 1]) {
    const z = centerZ + side * (width / 2 - .19);
    streetLantern(start + .30, height(.30 / (end - start)), z);
    streetLantern(end - .30, height(1 - .30 / (end - start)), z);
  }
  // Paper lanterns hang from the rails over the outer edge mid-span.
  for (const [t, side] of [[.33, -1], [.67, 1]]) {
    const x = start + (end - start) * t, y = height(t);
    const z = centerZ + side * (width / 2 - .055), hz = centerZ + side * (width / 2 + .15);
    beam([x, y + .66, z], [x, y + .60, hz], .018, dark);
    b.ball(pt(x, y + .47, hz), pt(.085, .105, .085), C(0xf7dca8), 10, 7);
    b.ball(pt(x, y + .575, hz), pt(.06, .025, .06), dark, 8, 3);
    b.ball(pt(x, y + .365, hz), pt(.06, .025, .06), dark, 8, 3);
  }
  // Piers with cross beams, diagonal braces and stone footings.
  for (const t of [.25, .75]) {
    const x = start + (end - start) * t, y = height(t);
    for (const side of [-1, 1]) {
      const z = centerZ + side * (width / 2 - .15);
      beam([x, -.40, z], [x, y - .16, z], .09, dark);
      b.delay = 3;
      b.box(pt(x, -.30, z), .5, .26, .5, stoneGrey);
      b.delay = 0;
      beam([x, -.05, z], [x + (t < .5 ? .5 : -.5), height(t < .5 ? t + .09 : t - .09) - .16, z], .045, dark);
    }
    b.box(pt(x, y - .20, centerZ), .16, .12, width - .1, dark);
  }
  // Small stone thresholds blend each end of the bridge into its shore.
  for (const [x, t] of [[start - .10, 0], [end + .10, 1]]) {
    b.delay = 3;
    b.box(pt(x, height(t) - .10, centerZ), .30, .18, width + .2, C(0x8b9182));
    for (let i = -2; i <= 2; i++)
      b.box(pt(x, height(t) - .005, centerZ + i * .32), .29, .025, .29, C(i % 2 ? 0xa8aa99 : 0x989f8f));
    b.delay = 0;
  }
  // Stepping-stone path across the first island, from the monument
  // stair foot east to the bridge threshold: flat stone slabs seated on
  // the island's own ground, in the same style as the second island's
  // landing path. A chunky step block meets the stair's last tread,
  // and two deeper steps ease down the shore bank past the abutment
  // rocks onto the threshold's west end. Nothing existing is altered.
  if (groundHeight) {
    const pathStone = C(0xaca999), pathPale = C(0xc9c4b1);
    const pts = [[2.78, 1.40], [3.30, 1.56], [3.86, 1.48], [4.42, 1.62], [4.92, 1.50], [5.12, 1.50], [5.20, 1.92]];
    const sizes = [[.52, .30, .40], [.49, .12, .35], [.49, .12, .35], [.49, .12, .35], [.49, .12, .35], [.46, .24, .38], [.34, .27, .30]];
    const tops = [.66, 0, 0, 0, 0, .56, .44]; // 0 = seated on the island ground
    b.delay = 3;
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      const [px, pz] = pts[Math.max(i - 1, 0)], [nx, nz] = pts[Math.min(i + 1, pts.length - 1)];
      const ang = Math.atan2(-(nz - pz), nx - px);
      const [w, h, d] = sizes[i];
      const y = tops[i] ? tops[i] - h / 2 : groundHeight(x, z) + .035;
      b.box(pt(x, y, z), w, h, d, i % 2 ? pathPale : pathStone, ang);
    }
    b.delay = 0;
  }
  return b.mesh(material);
}
