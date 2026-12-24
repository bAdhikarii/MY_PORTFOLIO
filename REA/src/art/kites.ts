import { INKS, type Theme } from "./ink";

type Ctx = CanvasRenderingContext2D;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Across from the middle, down, size. The first is the big one; the rest come in pairs.
const FANS = [
  [[0, 0.31, 0.205], [-0.175, 0.36, 0.155], [0.175, 0.36, 0.155], [-0.32, 0.47, 0.125], [0.32, 0.47, 0.125], [-0.435, 0.63, 0.098], [0.435, 0.63, 0.098]],
  [[0, 0.31, 0.205], [-0.215, 0.38, 0.15], [0.215, 0.38, 0.15], [-0.4, 0.57, 0.112], [0.4, 0.57, 0.112]],
  [[0, 0.3, 0.2], [-0.325, 0.47, 0.135], [0.325, 0.47, 0.135]],
];

export function drawKites(c: Ctx, W: number, H: number, cssWidth: number, theme: Theme, t: number, up: number, gust: number) {
  const { blue, red, green, amber, pink } = INKS[theme];
  const cream = amber[5];
  const looks = [
    [red, blue, cream], [amber, blue, cream], [pink, amber, red[2]], [blue, amber, cream],
    [green, amber, cream], [red, blue, cream], [amber, red, cream],
  ] as const;
  const fan = FANS[cssWidth >= 1000 ? 0 : cssWidth >= 640 ? 1 : 2];
  const size = Math.min(H, W * 0.92);
  c.lineCap = c.lineJoin = "round";

  for (let i = fan.length - 1; i >= 0; i--) {
    const [fx, fy, fr] = fan[i];
    const s = i * 1.9;
    const rise = 1 - Math.pow(1 - Math.max(0, Math.min(1, (up - 0.05 * i) / (1 - 0.05 * i))), 2);
    const x = W * (0.5 + fx * mix(0.55, 1, rise)) + size * 0.008 * Math.sin(t * 0.6 + s);
    const y = H * (fy + (1 - rise) * 1.05) + size * 0.012 * Math.sin(t * 0.83 + s);
    const r = size * fr;
    const [main, second, third] = looks[i];

    // The line, fading out as it nears the hand.
    const line = c.createLinearGradient(0, H * 0.72, 0, H);
    line.addColorStop(0, blue[2]);
    line.addColorStop(1, theme === "dark" ? "rgba(82,114,218,0)" : "rgba(55,72,152,0)");
    c.strokeStyle = line;
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo((x + W / 2) / 2, (y + H) / 2 + Math.abs(fx) * H * 0.12, W / 2, H * 1.04);
    c.stroke();

    c.save();
    c.translate(x, y);
    c.rotate(fx * 0.75 + 0.06 * Math.sin(t * 0.6 + s + 0.9) + gust * 0.08 * Math.sin(t * 5 + s));
    c.scale(Math.cos(0.25 * Math.sin(t * 0.4 + s)), 1);

    // Tail ribbon.
    for (let k = 0; k < 14; k++) {
      const a = k / 14;
      const bx = (q: number) => r * (0.05 + 0.16 * q) * Math.sin(q * 5 - t * (2.2 + gust * 3) + s);
      c.strokeStyle = (k >> 2) & 1 ? third : second[2];
      c.lineWidth = r * 0.13 * (1 - a * 0.55);
      c.beginPath();
      c.moveTo(bx(a), r * (0.96 + a * 0.78));
      c.lineTo(bx(a + 1 / 14), r * (0.96 + (a + 1 / 14) * 0.78));
      c.stroke();
    }

    const sail = new Path2D();
    const flap = 0.05 * r * Math.sin(t * 2.4 + s) * (1 + gust);
    sail.moveTo(0, -r * 0.92);
    sail.quadraticCurveTo(r * 0.46, -r * 0.5, r * 0.94, -r * 0.05);
    sail.quadraticCurveTo(r * 0.5, r * 0.34 + flap, 0, r);
    sail.quadraticCurveTo(-r * 0.5, r * 0.34 - flap, -r * 0.94, -r * 0.05);
    sail.quadraticCurveTo(-r * 0.46, -r * 0.5, 0, -r * 0.92);
    const g = c.createLinearGradient(-r, -r * 0.4, r, r * 0.4);
    g.addColorStop(0, main[2]);
    g.addColorStop(0.6, main[3]);
    g.addColorStop(1, main[4]);
    c.fillStyle = g;
    c.fill(sail);
    c.save();
    c.clip(sail);
    // Each sail has its own pattern.
    if (i === 0) {
      c.fillStyle = second[3]; c.fillRect(-r * 0.5, -r, r, r * 2);
      c.fillStyle = third; c.fillRect(-r * 0.36, -r, r * 0.72, r * 2);
      c.fillStyle = second[2]; c.fillRect(-r * 0.1, -r, r * 0.2, r * 2);
    } else if (i === 1 || i === 5) {
      [0.62, 0.48, 0.32, 0.18].forEach((q, k) => {
        c.fillStyle = [second[3], main[4], third, second[2]][k];
        c.beginPath(); c.moveTo(0, -r * q); c.lineTo(r * q, 0); c.lineTo(0, r * q); c.lineTo(-r * q, 0); c.fill();
      });
    } else if (i === 2) {
      [[0.02, amber[3]], [0.26, red[3]]].forEach(([q, col]) => {
        c.fillStyle = col as string;
        c.beginPath(); c.moveTo(-r, r);
        for (let k = -10; k <= 10; k++) c.lineTo((k / 10) * r, r * ((q as number) + 0.08 * Math.sin(k * 0.7)));
        c.lineTo(r, r); c.fill();
      });
    } else if (i === 3) {
      c.fillStyle = cream; c.beginPath(); c.arc(0, 0, r * 0.48, 0, 7); c.fill();
      c.fillStyle = amber[3];
      for (let k = 0; k < 8; k++) { c.beginPath(); c.arc(r * 0.27 * Math.cos(k * 0.785), r * 0.27 * Math.sin(k * 0.785), r * 0.12, 0, 7); c.fill(); }
    } else {
      c.lineWidth = r * 0.13;
      for (let k = -4; k < 7; k++) {
        c.strokeStyle = k & 1 ? third : second[3];
        c.beginPath(); c.moveTo(-r, r * (k * 0.26 - 0.6)); c.lineTo(0, r * (k * 0.26)); c.lineTo(r, r * (k * 0.26 - 0.6)); c.stroke();
      }
    }
    c.restore();
    c.strokeStyle = main[1];
    c.lineWidth = Math.max(1, r * 0.018);
    c.stroke(sail);
    c.strokeStyle = amber[0];
    c.lineWidth = Math.max(1, r * 0.028);
    c.beginPath();
    c.moveTo(0, -r * 0.92); c.lineTo(0, r);
    c.moveTo(-r * 0.94, -r * 0.05); c.quadraticCurveTo(0, r * 0.22, r * 0.94, -r * 0.05);
    c.stroke();
    c.restore();
  }
}
