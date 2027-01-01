import { INKS, type Theme } from "./ink";

// Fallback for browsers without CanvasRenderingContext2D.roundRect.
if (typeof CanvasRenderingContext2D !== "undefined" && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x: number, y: number, w: number, h: number, r: number | DOMPointInit | (number | DOMPointInit)[]) {
    const radii = typeof r === "number" ? [r] : Array.isArray(r) ? r : [r];
    const [tl, tr, br, bl] = [radii[0] ?? 0, radii[1] ?? radii[0] ?? 0, radii[2] ?? radii[0] ?? 0, radii[3] ?? radii[0] ?? 0] as number[];
    const num = (v: number | DOMPointInit) => (typeof v === "number" ? v : v.x ?? 0);
    const [a, b, c, d] = [num(tl), num(tr), num(br), num(bl)];
    this.moveTo(x + a, y);
    this.lineTo(x + w - b, y);
    this.quadraticCurveTo(x + w, y, x + w, y + b);
    this.lineTo(x + w, y + h - c);
    this.quadraticCurveTo(x + w, y + h, x + w - c, y + h);
    this.lineTo(x + d, y + h);
    this.quadraticCurveTo(x, y + h, x, y + h - d);
    this.lineTo(x, y + a);
    this.quadraticCurveTo(x, y, x + a, y);
    this.closePath();
    return this;
  };
}

type Ctx = CanvasRenderingContext2D;
export type SceneName = "boat" | "balloon" | "radio" | "studio";
export const SCENE_SIZE: [number, number] = [1200, 640];

const lin = (c: Ctx, x0: number, y0: number, x1: number, y1: number, cols: string[]) => {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  cols.forEach((s, i) => g.addColorStop(i / (cols.length - 1), s));
  return g;
};
const poly = (c: Ctx, p: number[][], fill: string | CanvasGradient, edge?: string) => {
  c.beginPath();
  p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (edge) {
    c.strokeStyle = edge;
    c.lineWidth = 3;
    c.stroke();
  }
};
function sparks(c: Ctx, col: string, t: number) {
  c.strokeStyle = col;
  c.lineWidth = 3;
  for (let i = 0; i < 9; i++) {
    const x = (i * 397 + 90) % 1160;
    const y = 50 + ((i * 211) % 260);
    c.globalAlpha = 0.35 + 0.35 * Math.sin(t + i * 1.7);
    c.beginPath();
    c.moveTo(x - 6, y); c.lineTo(x + 6, y);
    c.moveTo(x, y - 6); c.lineTo(x, y + 6);
    c.stroke();
  }
  c.globalAlpha = 1;
}

export function drawScene(c: Ctx, name: SceneName, theme: Theme, t: number) {
  const { blue, red, green, amber, pink } = INKS[theme];
  c.lineJoin = c.lineCap = "round";
  if (name === "boat") {
    sparks(c, blue[3], t);
    // Lighthouse on its rock.
    poly(c, [[812, 470], [860, 398], [950, 384], [1030, 430], [1070, 470]], lin(c, 830, 390, 1050, 470, [blue[3], blue[0]]), blue[0]);
    poly(c, [[898, 392], [912, 170], [966, 170], [982, 392]], lin(c, 895, 0, 985, 0, [red[5], red[4], red[2]]), red[0]);
    for (const [y, h] of [[215, 40], [300, 44]]) {
      const k = (v: number) => (v - 170) / 222;
      poly(c, [[912 - 14 * k(y), y], [966 + 16 * k(y), y], [966 + 16 * k(y + h), y + h], [912 - 14 * k(y + h), y + h]], lin(c, 900, 0, 980, 0, [red[3], red[1]]));
    }
    poly(c, [[904, 170], [974, 170], [974, 158], [904, 158]], blue[0]);
    poly(c, [[917, 158], [961, 158], [961, 118], [917, 118]], lin(c, 917, 0, 961, 0, [amber[5], amber[3]]), blue[0]);
    poly(c, [[908, 118], [939, 84], [970, 118]], blue[1], blue[0]);
    c.globalAlpha = 0.5 + 0.12 * Math.sin(t * 1.4);
    poly(c, [[917, 130], [917, 146], [520, 236], [520, 60]], lin(c, 917, 0, 520, 0, [amber[3], "rgba(246,200,120,0)"]));
    c.globalAlpha = 1;
    // Boat, rocking.
    c.save();
    c.translate(430, 440 + 6 * Math.sin(t));
    c.rotate(0.045 * Math.sin(t * 0.9 + 1));
    c.strokeStyle = amber[0];
    c.lineWidth = 9;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -312); c.stroke();
    c.beginPath(); c.moveTo(12, -300); c.quadraticCurveTo(170, -150, 162, -40); c.lineTo(12, -40); c.closePath();
    c.fillStyle = lin(c, 10, -280, 170, -40, [blue[5], blue[4], blue[2]]); c.fill();
    c.strokeStyle = blue[0]; c.lineWidth = 3; c.stroke();
    c.beginPath(); c.moveTo(-12, -262); c.quadraticCurveTo(-122, -130, -130, -40); c.lineTo(-12, -40); c.closePath();
    c.fillStyle = lin(c, -130, -40, -10, -250, [red[2], red[4], red[5]]); c.fill();
    c.strokeStyle = red[0]; c.stroke();
    poly(c, [[-176, -20], [196, -20], [140, 52], [-122, 52]], lin(c, 0, -20, 0, 52, [amber[4], amber[2], amber[0]]), amber[0]);
    c.strokeStyle = amber[1];
    for (const y of [2, 24]) { c.beginPath(); c.moveTo(-160 + y, y); c.lineTo(180 - y, y); c.stroke(); }
    poly(c, [[0, -312], [58, -296 + 5 * Math.sin(t * 3)], [0, -276]], red[2]);
    c.restore();
    for (let row = 0; row < 5; row++) {
      const y = 474 + row * 25;
      c.beginPath();
      c.moveTo(130 - row * 24, y);
      for (let x = 130 - row * 24; x <= 1080 + row * 14; x += 14) c.lineTo(x, y + 9 * Math.sin(x * 0.026 + t * (1 + row * 0.12) + row * 2));
      c.strokeStyle = blue[row % 2 ? 3 : 1];
      c.lineWidth = 9 - row;
      c.stroke();
    }
  } else if (name === "balloon") {
    sparks(c, pink[3], t);
    for (const [y, a, w, col] of [[560, 70, 330, green[3]], [604, 60, 240, green[1]]] as const) {
      c.beginPath();
      c.moveTo(150, 640);
      for (let x = 150; x <= 1050; x += 15) c.lineTo(x, y - a * Math.sin(((x - 150) / 900) * Math.PI) * (0.7 + 0.3 * Math.sin(x / w * 6)));
      c.lineTo(1050, 640);
      c.fillStyle = lin(c, 0, y - a, 0, 640, [col, green[4]]);
      c.fill();
    }
    const craft = (x: number, y: number, k: number, hue: typeof pink, alt: typeof pink, p: number) => {
      c.save();
      c.translate(x, y + 9 * Math.sin(t * 0.8 + p));
      c.rotate(0.03 * Math.sin(t * 0.6 + p));
      c.scale(k, k);
      const body = new Path2D("M0 -200C116 -200 172 -116 160 -34C150 44 74 96 40 136L-40 136C-74 96 -150 44 -160 -34C-172 -116 -116 -200 0 -200Z");
      c.fillStyle = lin(c, -150, -120, 150, 60, [hue[5], hue[3], hue[1]]);
      c.fill(body);
      c.save();
      c.clip(body);
      for (const s of [-1, 0, 1]) {
        c.beginPath();
        c.moveTo(s * 40, -210);
        c.bezierCurveTo(s * 126 - 26, -120, s * 118 - 24, 20, s * 30 - 8, 140);
        c.lineTo(s * 30 + 8, 140);
        c.bezierCurveTo(s * 118 + 24, 20, s * 126 + 26, -120, s * 40, -210);
        c.fillStyle = lin(c, -150, -120, 150, 60, [alt[5], alt[4], alt[2]]);
        c.fill();
      }
      c.restore();
      c.strokeStyle = hue[0]; c.lineWidth = 3; c.stroke(body);
      c.strokeStyle = blue[1];
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 38, 136); c.lineTo(s * 30, 196); c.stroke(); }
      poly(c, [[-36, 196], [36, 196], [28, 244], [-28, 244]], lin(c, -36, 0, 36, 0, [amber[4], amber[2], amber[1]]), amber[0]);
      c.restore();
    };
    craft(930, 210, 0.42, blue, amber, 2);
    craft(300, 260, 0.52, amber, red, 4);
    craft(600, 270, 1.08, pink, blue, 0);
  } else if (name === "studio") {
    // A small desk by a window: the same ink press, a quieter picture.
    sparks(c, green[3], t);
    c.beginPath(); c.roundRect(116, 56, 470, 400, 22);
    c.fillStyle = lin(c, 120, 60, 580, 450, [blue[5], blue[4], blue[3]]); c.fill();
    c.strokeStyle = blue[1]; c.lineWidth = 9; c.stroke();
    // Mountains seen through the glass.
    for (const [x, y, r] of [[190, 370, 130], [340, 300, 170], [500, 380, 105]]) {
      c.beginPath(); c.moveTo(x - r, 430); c.lineTo(x, y); c.lineTo(x + r, 430); c.fill();
      c.fillStyle = blue[2];
      c.beginPath(); c.moveTo(x - r * .36, y + r * .4); c.lineTo(x, y); c.lineTo(x + r * .3, y + r * .3); c.lineTo(x + r, 430); c.lineTo(x - r, 430); c.fill();
      c.fillStyle = blue[4];
    }
    c.strokeStyle = blue[1]; c.lineWidth = 9;
    c.beginPath(); c.moveTo(343, 56); c.lineTo(343, 456); c.moveTo(116, 270); c.lineTo(586, 270); c.stroke();
    c.strokeStyle = amber[1]; c.lineWidth = 8;
    c.beginPath(); c.moveTo(586, 30); c.lineTo(586, 610); c.stroke();
    // Desk, notebook, lamp and a cup.
    poly(c, [[648, 470], [1130, 470], [1130, 500], [648, 500]], lin(c, 648, 470, 1130, 500, [amber[4], amber[2]]), amber[0]);
    for (const x of [690, 1080]) { c.fillStyle = amber[1]; c.fillRect(x, 500, 16, 120); }
    poly(c, [[720, 452], [900, 452], [912, 470], [708, 470]], lin(c, 720, 450, 900, 470, [red[5], red[4]]), red[1]);
    c.strokeStyle = red[2]; c.lineWidth = 3;
    for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(750, 456 + i * 3); c.lineTo(880, 456 + i * 3); c.stroke(); }
    // Lamp with a warm pool of light.
    c.strokeStyle = blue[1]; c.lineWidth = 10;
    c.beginPath(); c.moveTo(1010, 468); c.lineTo(1010, 306); c.quadraticCurveTo(1010, 262, 964, 252); c.stroke();
    poly(c, [[916, 256], [982, 220], [1020, 280], [946, 296]], lin(c, 920, 220, 1020, 296, [amber[5], amber[3], amber[1]]), amber[0]);
    c.globalAlpha = .45;
    c.beginPath(); c.ellipse(970, 430, 180, 74, 0, 0, 7); c.fillStyle = amber[4]; c.fill(); c.globalAlpha = 1;
    poly(c, [[960, 420], [1010, 420], [1004, 468], [966, 468]], lin(c, 960, 420, 1010, 468, [green[4], green[2]]), green[0]);
    c.strokeStyle = green[1]; c.lineWidth = 5; c.beginPath(); c.arc(1010, 438, 14, -1.4, 1.4); c.stroke();
    // A sprig in a jar, done as small paired leaves.
    c.strokeStyle = green[1]; c.lineWidth = 5;
    c.beginPath(); c.moveTo(692, 466); c.quadraticCurveTo(676, 340, 706, 272); c.stroke();
    for (let i = 0; i < 5; i++) {
      const y = 300 + i * 30, s = i % 2 ? 1 : -1;
      c.beginPath(); c.ellipse(690 + s * 15, y, 25, 10, s * .55, 0, 7);
      c.fillStyle = i % 2 ? green[4] : green[3]; c.fill();
    }
    poly(c, [[668, 466], [716, 466], [710, 520], [674, 520]], lin(c, 668, 0, 716, 0, [blue[5], blue[3]]), blue[1]);
  } else {
    sparks(c, amber[2], t);
    c.fillStyle = lin(c, 200, 0, 1000, 0, ["rgba(192,106,26,0)", amber[3], "rgba(192,106,26,0)"]);
    c.fillRect(200, 520, 800, 26);
    c.strokeStyle = blue[1]; c.lineWidth = 8;
    c.beginPath(); c.moveTo(760, 210); c.lineTo(880, 62); c.stroke();
    c.fillStyle = red[2]; c.beginPath(); c.arc(880, 62, 12, 0, 7); c.fill();
    c.beginPath(); c.roundRect(350, 200, 500, 326, 46);
    c.fillStyle = lin(c, 350, 200, 850, 526, [amber[4], amber[3], amber[1]]); c.fill();
    c.strokeStyle = amber[0]; c.lineWidth = 4; c.stroke();
    c.beginPath(); c.roundRect(382, 232, 436, 262, 28);
    c.fillStyle = lin(c, 380, 230, 820, 490, [blue[1], blue[0]]); c.fill();
    c.save(); c.beginPath(); c.arc(506, 364, 96, 0, 7); c.fillStyle = lin(c, 410, 270, 600, 460, [amber[5], amber[3]]); c.fill(); c.clip();
    c.fillStyle = blue[0];
    for (let y = 272; y < 460; y += 19) for (let x = 414; x < 604; x += 19) { c.beginPath(); c.arc(x + ((y / 19) & 1 ? 9 : 0), y, 5 + 1.4 * Math.sin(t * 4 + x * 0.05 + y * 0.04), 0, 7); c.fill(); }
    c.restore();
    c.fillStyle = lin(c, 640, 0, 796, 0, [red[5], red[4]]); c.fillRect(636, 268, 156, 62);
    c.strokeStyle = blue[0]; c.lineWidth = 3;
    for (let i = 0; i < 11; i++) { c.beginPath(); c.moveTo(648 + i * 13, 276); c.lineTo(648 + i * 13, i % 5 ? 292 : 304); c.stroke(); }
    const n = 714 + 52 * Math.sin(t * 0.5);
    c.strokeStyle = red[2]; c.lineWidth = 5; c.beginPath(); c.moveTo(n, 272); c.lineTo(n, 326); c.stroke();
    for (const x of [668, 758]) {
      c.beginPath(); c.arc(x, 416, 36, 0, 7); c.fillStyle = lin(c, x - 30, 386, x + 30, 446, [red[4], red[2], red[0]]); c.fill();
      c.strokeStyle = red[5]; c.lineWidth = 5; c.beginPath(); c.moveTo(x, 416); c.lineTo(x + 25 * Math.cos(t * 0.5 + x), 416 + 25 * Math.sin(t * 0.5 + x)); c.stroke();
    }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      c.globalAlpha = 0.75 - i * 0.16;
      c.strokeStyle = i % 2 ? red[2] : blue[2]; c.lineWidth = 7;
      const r = 70 + i * 44 + 8 * Math.sin(t * 2 - i);
      c.beginPath(); c.arc(600 + s * 236, 360, r, s > 0 ? -0.6 : Math.PI - 0.6, s > 0 ? 0.6 : Math.PI + 0.6); c.stroke();
    }
    c.globalAlpha = 1;
  }
}

export const scenePalette = (theme: Theme) => {
  const s = INKS[theme];
  return [...s.blue, ...s.red, ...s.green, ...s.amber, ...s.pink];
};
