import * as THREE from 'three/webgpu';

type Ink = CanvasRenderingContext2D;
const TAU = 2 * Math.PI;
const serif = 'Georgia, "Times New Roman", serif';
const sans = 'Arial, sans-serif';

function circle(c: Ink, x: number, y: number, r: number, color: string, fill = false) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  if (fill) {
    c.fillStyle = color;
    c.fill();
  } else {
    c.strokeStyle = color;
    c.stroke();
  }
}

function line(c: Ink, x: number, y: number, u: number, v: number) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(u, v);
  c.stroke();
}

function type(
  c: Ink,
  words: string,
  x: number,
  y: number,
  size: number,
  color: string,
  font = serif,
  weight = 'normal',
) {
  c.font = `${weight} ${size}px ${font}`;
  c.fillStyle = color;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(words, x, y);
}

function rose(c: Ink, x: number, y: number, r: number, ink: string) {
  c.save();
  c.translate(x, y);
  c.lineWidth = 1.7;
  for (const k of [0.92, 0.99, 0.72, 0.18]) circle(c, 0, 0, r * k, ink);
  for (let i = 0; i < 120; i++) {
    c.rotate(TAU / 120);
    line(c, 0, -r * 0.93, 0, -r * (i % 5 === 4 ? 0.81 : 0.885));
  }
  for (let i = 0; i < 16; i++) {
    const len = i % 4 === 0 ? 1 : i % 2 === 0 ? 0.75 : 0.49;
    c.beginPath();
    c.moveTo(-r * 0.078, 0);
    c.lineTo(0, -r * len);
    c.lineTo(r * 0.078, 0);
    c.stroke();
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0, -r * len);
    c.lineTo(r * 0.078, 0);
    c.closePath();
    c.fillStyle = ink;
    c.fill();
    c.rotate(TAU / 16);
  }
  c.restore();
}

function chart(c: Ink, random: () => number) {
  const ink = '#384749';
  const red = '#984c34';
  c.fillStyle = '#bfc8b5';
  c.fillRect(0, 0, 1088, 768);
  c.strokeStyle = '#676f62';
  c.lineWidth = 0.68;
  for (let i = 0; i < 18; i++) line(c, 16 + i * 62, 0, 16 + i * 62, 768);
  for (let j = 0; j < 13; j++) line(c, 0, 13 + j * 62, 1088, 13 + j * 62);
  for (let j = 0; j < 246; j++) {
    const x = random() * 1088,
      y = random() * 768;
    type(c, String(Math.round(14 + random() * 12 + x / 30)), x, y, 11, '#445956');
  }
  function land(x: number, y: number, size: number, ratio: number, rot: number) {
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    c.scale(1, ratio);
    const coast = Array.from({ length: 196 }, (_, i) => {
      const a = (i / 196) * TAU;
      return (
        size *
        (0.73 +
          0.18 * Math.cos(a * 3) +
          0.097 * Math.sin(a * 6.3) +
          0.054 * Math.sin(a * 13) +
          0.13 * random())
      );
    });
    for (let k = 4; k >= 0; k--) {
      c.lineWidth = k ? 0.85 : 2;
      c.strokeStyle = k ? '#577376' : ink;
      c.beginPath();
      coast.forEach((r, i) => {
        const a = (i / coast.length) * TAU;
        const d = r + 8 * k * k + 4 * k * random();
        c.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      });
      c.closePath();
      c.stroke();
      if (k === 0) {
        c.fillStyle = '#d1b580';
        c.fill();
      }
    }
    c.restore();
  }
  land(64, 96, 302, 1.16, 0.46);
  land(279, 319, 114, 0.41, -0.65);
  land(469, 226, 63, 0.31, -0.22);
  land(522, 191, 22, 0.49, 0.44);
  land(112, 751, 306, 0.59, 0.5);
  land(872, 523, 91, 0.33, -0.82);
  c.strokeStyle = ink;
  c.lineWidth = 5;
  c.strokeRect(9, 9, 1070, 750);
  c.lineWidth = 1;
  c.strokeRect(16, 16, 1056, 736);
  for (let i = 0; i < 104; i += 2) {
    c.fillStyle = ink;
    c.fillRect(22 + 10 * i, 12, 10, 5);
    c.fillRect(22 + 10 * i, 752, 10, 5);
  }
  rose(c, 782, 244, 117, ink);
  type(c, 'N', 782, 107, 29, ink);
  type(c, 'ROOK HEAD', 183, 187, 27, ink, serif, 'bold');
  type(c, 'B L A C K   C H A N N E L', 595, 402, 15, ink);
  type(c, 'The Sisters', 876, 581, 16, ink, serif, 'italic');
  circle(c, 327, 293, 9, red, true);
  circle(c, 327, 293, 17, red);
  c.setLineDash([12, 7]);
  c.strokeStyle = red;
  c.lineWidth = 2;
  line(c, 327, 293, 925, 49);
  line(c, 327, 293, 655, 736);
  c.setLineDash([]);
  type(c, 'Fl. W. 16 sec.', 377, 266, 16, red);
  c.fillStyle = '#dfd1ae';
  c.fillRect(701, 614, 323, 107);
  c.strokeStyle = ink;
  c.strokeRect(701, 614, 323, 107);
  type(c, 'NORTH   ATLANTIC', 864, 642, 23, ink, serif, 'bold');
  type(c, 'ROOK  HEAD    TO    WHITBY  SOUND', 864, 677, 14, ink);
  type(c, 'SOUNDINGS IN FATHOMS    /    SHEET  17', 864, 701, 10, ink);
  c.strokeStyle = 'rgba(62,38,24,.32)';
  c.lineWidth = 2;
  for (const x of [348, 702]) line(c, x, 0, x, 768);
  line(c, 0, 375, 1088, 375);
}

function logbook(c: Ink) {
  const ink = '#3f4138';
  c.fillStyle = '#dfd0ae';
  c.fillRect(0, 0, 912, 622);
  c.strokeStyle = '#74634e';
  c.lineWidth = 1.6;
  c.strokeRect(38, 98, 836, 480);
  type(c, 'LIGHTKEEPER’S   JOURNAL', 451, 80, 22, ink, serif, 'bold');
  type(c, 'No. 074', 801, 80, 17, ink);
  for (let i = 0; i < 4; i++) {
    const x = 125 + i * 222.7;
    circle(c, x, 61, 6.9, '#765338', true);
    circle(c, x, 61, 4.8, '#382c24', true);
  }
  for (let i = 0; i < 12; i++) line(c, 38, 138 + 40 * i, 874, 138 + 40 * i);
  for (const x of [140, 236, 352, 719]) line(c, x, 98, x, 578);
  const titles = ['Hour', 'Wind', 'Glass', 'Remarks', 'Initials'];
  const centers = [87, 187, 297, 532, 793];
  titles.forEach((s, i) => type(c, s.toUpperCase(), centers[i]!, 118, 17, ink));
  const entries = [
    ['15.00', 'NW', '29.54', 'Low swell, a hard sky', 'P. Bell'],
    ['15.30', 'NW', '29.51', 'Trimmed the wick', 'P. Bell'],
    ['16.00', 'WNW', '29.43', 'Squall from the west', 'P. Bell'],
    ['16.20', 'W', '29.40', 'Sisters lost in rain', 'P. Bell'],
    ['16.40', 'W', '29.39', 'Light lit at 4:39', 'J. Linn'],
    ['17.00', 'W', '29.42', 'White flash every 16 s', 'J. Linn'],
    ['17.25', 'WSW', '29.45', 'A break on the horizon', 'J. Linn'],
  ];
  entries.forEach((row, j) =>
    row.forEach((s, i) => {
      const y = 159 + j * 40 + Math.sin(j + i) * 2;
      type(
        c,
        s,
        centers[i]!,
        y,
        i === 3 ? 27 : 23,
        '#2c3e4c',
        '"Bradley Hand","Snell Roundhand",cursive',
        'italic',
      );
    }),
  );
  c.save();
  c.translate(802, 562);
  c.rotate(-0.38);
  c.strokeStyle = 'rgba(111,69,32,.155)';
  for (let i = 0; i < 7; i++) {
    c.lineWidth = 1.3 + 0.83 * Math.cos(7 * i);
    c.beginPath();
    c.arc(
      Math.sin(2 * i),
      Math.cos(i * 3),
      99 + i * 0.81,
      2.88 + 0.42 * Math.sin(i),
      5.165 + 0.54 * Math.sin(i * 0.78),
    );
    c.stroke();
  }
  c.restore();
  const fade = c.createLinearGradient(0, 0, 0, 105);
  fade.addColorStop(0, 'rgba(92,51,24,.6)');
  fade.addColorStop(1, 'rgba(101,56,21,0)');
  c.fillStyle = fade;
  c.fillRect(0, 0, 912, 105);
}

function plate(c: Ink) {
  const brass = '#dcac61';
  const dark = '#211b17';
  c.fillStyle = dark;
  c.fillRect(0, 0, 928, 816);
  c.strokeStyle = brass;
  for (const d of [18, 29, 51]) {
    c.lineWidth = d === 29 ? 6 : 2;
    c.beginPath();
    c.roundRect(d, d, 928 - d * 2, 816 - d * 2, 38);
    c.stroke();
  }
  c.lineWidth = 3;
  line(c, 152, 291, 776, 291);
  line(c, 152, 479, 776, 479);
  rose(c, 464, 147, 64, brass);
  type(c, 'T R I N I T Y    O P T I C A L    W O R K S', 464, 250, 25, brass);
  type(c, 'ROOK HEAD', 464, 372, 103, brass, serif, 'bold');
  type(c, 'N O R T H    A T L A N T I C', 464, 442, 23, brass);
  type(c, 'FIRST   ORDER     •     SIX   PANELS', 464, 533, 32, brass);
  type(c, 'Nº   4176', 464, 624, 74, brass);
  type(c, 'B R I S T O L       ·       1 9 0 7', 464, 722, 28, brass);
}

function receiver(c: Ink) {
  const paint = '#1c3938',
    pale = '#deca94';
  c.fillStyle = paint;
  c.fillRect(0, 0, 1008, 670);
  c.strokeStyle = pale;
  c.lineWidth = 3;
  c.strokeRect(19, 19, 970, 632);
  type(c, 'PILOT', 503, 59, 36, pale, serif, 'bold');
  type(c, 'ON', 883, 260, 22, pale, sans, 'bold');
  for (const [x, caption, r] of [
    [199, 'VOLUME', 143],
    [504, 'BAND', 96],
    [810, 'TUNING', 143],
  ] as const) {
    type(c, caption, x, 597, 24, pale, sans, 'bold');
    for (let i = 0; i <= 28; i++) {
      const a = -2.19 + i * 0.1565;
      const l = r + (i % 4 === 0 ? 17 : 6);
      c.lineWidth = i % 4 === 0 ? 5 : 2;
      line(
        c,
        x + Math.sin(a) * r,
        485 - Math.cos(a) * r,
        x + Math.sin(a) * l,
        485 - Math.cos(a) * l,
      );
    }
  }
  c.fillStyle = '#e2c58d';
  c.fillRect(45, 703, 936, 240);
  type(c, 'K C / S', 513, 748, 25, '#4c3929', sans, 'bold');
  for (let j = 0; j < 10; j++)
    type(c, String(240 + j * 50), 102 + j * 91, 795, 31, '#3f2c22', sans, 'bold');
}

function instrument(c: Ink, compass: boolean) {
  const ink = '#1d2120',
    face = '#d7c399';
  c.fillStyle = face;
  c.fillRect(0, 0, 384, 384);
  c.strokeStyle = ink;
  if (compass) {
    rose(c, 192, 192, 166, ink);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5;
      type(
        c,
        'NESW'.charAt(i),
        192 + Math.sin(a) * 125,
        192 - Math.cos(a) * 125,
        29,
        ink,
        serif,
        'bold',
      );
    }
  } else {
    for (let i = 0; i < 81; i++) {
      const a = -2.36 + 0.059 * i;
      const d = i % 10 === 0 ? 133 : 147;
      c.lineWidth = i % 10 === 0 ? 6 : 2;
      line(
        c,
        192 + d * Math.sin(a),
        192 - d * Math.cos(a),
        192 + 164 * Math.sin(a),
        192 - 164 * Math.cos(a),
      );
      if (i % 10 === 0)
        type(c, String(i / 10), 192 + 108 * Math.sin(a), 192 - 108 * Math.cos(a), 27, ink);
    }
    type(c, 'BAR', 192, 265, 25, ink, sans, 'bold');
  }
  c.strokeStyle = '#942920';
  c.lineWidth = 8;
  line(c, 178, 219, compass ? 243 : 294, compass ? 56 : 103);
  circle(c, 192, 192, 13, ink, true);
}

export function markings() {
  const el = document.createElement('canvas');
  el.width = el.height = 2048;
  const c = el.getContext('2d')!;
  let seed = 67;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  function ink(x: number, y: number, w: number, h: number, draw: () => void) {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    draw();
    c.restore();
  }
  ink(0, 0, 1088, 768, () => chart(c, random));
  ink(1120, 0, 912, 622, () => logbook(c));
  ink(0, 798, 928, 816, () => plate(c));
  ink(960, 792, 1008, 943, () => receiver(c));
  ink(0, 1650, 384, 384, () => instrument(c, true));
  ink(442, 1640, 384, 384, () => instrument(c, false));
  const tex = new THREE.CanvasTexture(el);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 8;
  return tex;
}
