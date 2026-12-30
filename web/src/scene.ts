import { css } from "./color";
import { INK } from "./land";

export const STEPS = ["Mar", "Vapor", "Nube", "Lluvia", "Zancudo"] as const;
export type Mode = "nino" | "normal";

const H = 520, SEA = 392;
const RAIN = "#1f5f8b", VAPOR = "#ffffff", WATER = "#4d9bc1";
interface Dot { x: number; y: number; v: number; k: number }
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Esquema animado: del mar a la casa. No representa un día ni un lugar reales. */
export class Scene {
  step = 0;
  mode: Mode = "nino";
  covered = false;
  /** Anomalía de la costa elegida: pinta la capa de agua superficial. */
  anomaly: number | null = null;
  private ctx: CanvasRenderingContext2D;
  private w = 900;
  private t = 0;
  private wet = 0;
  private bucket = 0;
  private vapor: Dot[] = [];
  private rain: Dot[] = [];
  private lens: Dot[] = [];
  private drop = 4;
  private frame = 0;
  private last = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  get running() { return this.frame !== 0; }

  start() {
    if (this.frame) return;
    this.last = performance.now();
    const loop = (now: number) => {
      // Mismo ritmo en pantallas de 60 y 120 Hz, sin saltos al volver a la pestaña.
      for (let n = Math.min(4, Math.round((now - this.last) / 16.7)); n > 0; n--) this.tick(), (this.last = now);
      this.draw();
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  set(change: Partial<Pick<Scene, "step" | "mode" | "covered" | "anomaly">>) {
    if (change.mode && change.mode !== this.mode) this.vapor = [], this.rain = [], this.wet = this.bucket = 0;
    Object.assign(this, change);
    if (!this.running) this.settle();
  }

  /** Cuadro completo para cuando no hay movimiento. */
  settle() {
    for (let i = 0; i < 700; i++) this.tick();
    if (this.hot) this.drop = 22; // en el cuadro fijo, la gotita ya creció
    this.draw();
  }

  private resize() {
    const { clientWidth: cw, clientHeight: ch } = this.canvas, d = Math.min(devicePixelRatio || 1, 2);
    if (!cw || !ch) return;
    this.canvas.width = cw * d;
    this.canvas.height = ch * d;
    this.w = (H * cw) / ch;
    if (!this.running) this.settle();
  }

  private get hot() { return this.mode === "nino"; }
  private get shore() { return this.w * 0.46; }
  private get house() { return this.w * 0.62; }
  private get hills() { return this.w * 0.76; }
  private get small() { return this.w < 620; }
  private ground(x: number) {
    if (x < this.shore) return SEA;
    if (x < this.hills) return SEA - 6;
    return SEA - 6 - ((x - this.hills) / (this.w - this.hills)) * 190;
  }

  private tick() {
    this.t++;
    const { w, hot, step } = this;
    if (step >= 1 && Math.random() < (hot ? 0.34 : 0.05)) this.vapor.push({ x: rnd(10, this.shore * 0.92), y: SEA - 4, v: rnd(0.8, 1.4), k: rnd(0, 6) });
    for (const p of this.vapor) p.y -= p.v, p.x += 0.28;
    this.vapor = this.vapor.filter((p) => p.y > (hot ? 175 : 300));

    const raining = step >= 3 && hot;
    if (raining) for (let i = 0; i < (this.small ? 3 : 7); i++) this.rain.push({ x: rnd(this.shore + 5, w), y: 165, v: rnd(9, 12), k: 0 });
    for (const p of this.rain) p.y += p.v, p.x += 1.1;
    this.rain = this.rain.filter((p) => p.y < this.ground(p.x) && p.x < w + 10);
    this.wet += raining ? (1 - this.wet) * 0.004 : -this.wet * 0.01;
    const target = !hot ? (step === 4 ? 0.45 : 0) : step >= 3 ? 1 : 0; // el balde con agua guardada existe aunque no llueva
    this.bucket += (target - this.bucket) * 0.006;

    if (step === 2) { // lupa: el vapor se pega a una gotita que crece hasta caer
      if (this.lens.length < 26 && Math.random() < (hot ? 0.5 : 0.12)) {
        const a = rnd(0, 6.28);
        this.lens.push({ x: Math.cos(a) * 78, y: Math.sin(a) * 78, v: rnd(0.35, 0.7), k: a });
      }
      for (const p of this.lens) {
        const r = Math.hypot(p.x, p.y) || 1;
        p.x += (-p.x / r) * p.v + Math.sin(this.t / 9 + p.k) * 0.7;
        p.y += (-p.y / r) * p.v + Math.cos(this.t / 11 + p.k) * 0.7;
        if (r < this.drop + 3) p.v = 0, (this.drop = Math.min(30, this.drop + 0.42));
      }
      this.lens = this.lens.filter((p) => p.v > 0);
      if (this.drop >= 30 && hot) this.drop = 4;
      if (!hot) this.drop = Math.min(this.drop, 9); // en la garúa las gotas quedan pequeñas
    }
  }

  private draw() {
    const { ctx, w, hot, step } = this, k = this.canvas.height / H;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.lineCap = ctx.lineJoin = "round";
    const wet = hot && step >= 3;
    ctx.fillStyle = wet ? "#b3c0c3" : hot ? "#dfe7e3" : "#cfd8d8";
    ctx.fillRect(0, 0, w, H);
    if (hot && !wet) this.disc(this.shore * 0.3, 96, 34, "#fbb23a");

    this.range(0.5, 150, wet ? "#9dadad" : "#bccac5", 5);
    this.range(0.64, 190, "#7e938c", 4);
    if (step >= 2) this.clouds();
    this.sea();
    this.land();
    if (step >= 1) this.drawVapor();
    if (step >= 3) this.wind();
    this.home();
    if (wet) this.drawRain();
    if (step === 2) this.condensation();
    if (step === 4) this.breeding();
  }

  private disc(x: number, y: number, r: number, c: string) {
    this.ctx.fillStyle = c;
    this.ctx.beginPath();
    this.ctx.arc(x, y, r, 0, 7);
    this.ctx.fill();
  }

  private range(from: number, peak: number, c: string, n: number) {
    const { ctx, w } = this, x0 = w * from, dx = (w - x0) / n;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(x0, SEA);
    for (let i = 1; i <= n; i++) ctx.lineTo(x0 + dx * i, SEA - (i / n) * (SEA - peak) - (i % 2 ? 34 : -14));
    ctx.lineTo(w, H);
    ctx.lineTo(x0, H);
    ctx.fill();
  }

  private land() {
    const { ctx, w } = this;
    ctx.fillStyle = "#d8bd86";
    ctx.beginPath();
    ctx.moveTo(this.shore - 34, H);
    ctx.quadraticCurveTo(this.shore - 12, SEA + 14, this.shore + 22, SEA - 4);
    ctx.lineTo(this.hills, SEA - 6);
    ctx.lineTo(w, SEA - 6);
    ctx.lineTo(w, H);
    ctx.fill();
    ctx.fillStyle = "#40544f";
    ctx.beginPath();
    ctx.moveTo(this.hills - 20, SEA + 6);
    ctx.quadraticCurveTo(w * 0.86, SEA - 40, w, this.ground(w));
    ctx.lineTo(w, H);
    ctx.lineTo(w * 0.8, H);
    ctx.fill();
    if (this.wet > 0.05) { // quebrada
      ctx.strokeStyle = WATER;
      ctx.lineWidth = 9 * this.wet;
      ctx.beginPath();
      ctx.moveTo(w, this.ground(w) + 62);
      ctx.bezierCurveTo(w * 0.93, SEA - 20, w * 0.9, SEA + 30, w * 0.82, SEA + 44);
      ctx.bezierCurveTo(w * 0.7, SEA + 66, w * 0.6, SEA + 52, this.shore - 8, SEA + 74);
      ctx.stroke();
    }
  }

  private sea() {
    const { ctx, hot, t } = this, end = this.shore + 40;
    const wave = (y: number, a: number, s: number) => {
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= end; x += 10) ctx.lineTo(x, y + Math.sin(x / s + t / 26) * a);
      ctx.lineTo(end, H);
      ctx.fill();
    };
    ctx.fillStyle = "#1b4a55";
    if (hot) { // la capa tibia de arriba lleva el color real de la costa elegida
      ctx.fillStyle = css(Math.max(this.anomaly ?? 4, 1));
      wave(SEA, 4, 26);
      ctx.fillStyle = "#1b4a55";
      wave(SEA + 62, 5, 34);
    } else wave(SEA, 3, 26);
  }

  private drawVapor() {
    const { ctx, t } = this;
    ctx.strokeStyle = VAPOR;
    ctx.lineWidth = 2.6;
    for (const p of this.vapor) {
      ctx.globalAlpha = Math.min(1, (SEA - p.y) / 50) * (this.step >= 3 ? 0.45 : 0.9);
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) ctx.lineTo(p.x + Math.sin(i * 1.3 + t / 16 + p.k) * 5, p.y + i * 6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private clouds() {
    const { ctx, w, hot, step, t } = this;
    if (!hot) { // nube baja y pareja
      ctx.fillStyle = "#eef2f0";
      for (let x = -30; x < w * 0.86; x += 62) {
        ctx.beginPath();
        ctx.ellipse(x + Math.sin(t / 90 + x) * 6, 288 + Math.sin(x) * 5, 62, 19, 0, 0, 7);
        ctx.fill();
      }
      return;
    }
    const rain = step >= 3, from = rain ? this.shore : w * 0.06, n = this.small ? 3 : 4, gap = (w - this.shore) / (n - 0.6);
    for (let i = 0; i < n; i++) {
      const x = from + gap * (i + (rain ? 0.15 : 0.3)) + Math.sin(t / 80 + i * 2) * 9, y = 138 + (i % 2) * 14, s = this.small ? 0.85 : 1.15;
      for (const [dy, c] of [[10, rain ? "#66777c" : "#c9d3d3"], [0, rain ? "#8b9a9e" : "#fbfcfb"]] as const) {
        ctx.fillStyle = c;
        ctx.beginPath();
        for (const [a, b, r] of [[-46, 6, 28], [-18, -16, 36], [20, -24, 40], [50, 2, 30], [0, 10, 34]]) {
          ctx.moveTo(x + a * s + r * s, y + (b + dy) * s);
          ctx.arc(x + a * s, y + (b + dy) * s, r * s, 0, 7);
        }
        ctx.fill();
      }
    }
  }

  private wind() {
    const { ctx, w, t, hot } = this;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const p = (t / 240 + i / 3) % 1, x = p * this.shore * 0.9, y = (hot ? 215 : 330) + i * 22;
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w * 0.07, y);
      ctx.moveTo(x + w * 0.07 - 9, y - 7);
      ctx.lineTo(x + w * 0.07, y);
      ctx.lineTo(x + w * 0.07 - 9, y + 7);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawRain() {
    const { ctx } = this;
    ctx.strokeStyle = RAIN;
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    for (const p of this.rain) ctx.moveTo(p.x, p.y), ctx.lineTo(p.x - 1.8, p.y - 16);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private home() {
    const { ctx } = this, x = this.house, y = SEA + 14, s = this.small ? 0.82 : 1;
    if (this.wet > 0.03) {
      ctx.fillStyle = WATER;
      ctx.beginPath();
      ctx.ellipse(x + 62 * s, y + 12, 34 * this.wet, 7 * this.wet, 0, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = "#f2e6cf";
    ctx.fillRect(x - 40 * s, y - 62 * s, 80 * s, 66 * s);
    ctx.fillStyle = "#b04a2f";
    ctx.fillRect(x - 48 * s, y - 70 * s, 96 * s, 10 * s);
    ctx.fillStyle = "#1d302e";
    ctx.fillRect(x - 8 * s, y - 34 * s, 20 * s, 38 * s);
    ctx.fillStyle = "#7fa9ae";
    ctx.fillRect(x - 32 * s, y - 46 * s, 16 * s, 16 * s);
    this.pail(x - 62 * s, y + 6, 0.8 * s);
  }

  private pail(x: number, y: number, s: number) {
    const { ctx } = this;
    ctx.fillStyle = "#2f7fa8";
    ctx.beginPath();
    ctx.moveTo(x - 17 * s, y - 34 * s);
    ctx.lineTo(x + 17 * s, y - 34 * s);
    ctx.lineTo(x + 12 * s, y);
    ctx.lineTo(x - 12 * s, y);
    ctx.fill();
    ctx.fillStyle = this.covered && this.step === 4 ? INK : this.bucket > 0.2 ? "#a9d3e2" : "#1b4a55";
    ctx.beginPath();
    ctx.ellipse(x, y - 34 * s, (this.covered && this.step === 4 ? 20 : 17) * s, 4.5 * s, 0, 0, 7);
    ctx.fill();
  }

  private glass(x: number, y: number, r: number, tx: number, ty: number, fill: string, inside: () => void) {
    const { ctx } = this;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.save();
    this.disc(x, y, r, fill);
    ctx.clip();
    ctx.translate(x, y);
    inside();
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.stroke();
  }

  private condensation() {
    const { ctx } = this, r = this.small ? 76 : 88, x = this.w - r - 18, y = r + 18;
    this.glass(x, y, r, this.w * (this.small ? 0.5 : 0.56), this.hot ? 160 : 288, "#eaf1f0", () => {
      ctx.strokeStyle = "#7d9094";
      ctx.lineWidth = 2;
      for (const p of this.lens) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, 7);
        ctx.stroke();
      }
      this.disc(0, 0, this.drop, WATER);
      this.disc(-this.drop * 0.3, -this.drop * 0.35, this.drop * 0.22, "#fff");
    });
  }

  private breeding() {
    const { ctx, t, small } = this, s = small ? 0.82 : 1, r = small ? 84 : 104, x = this.w * (small ? 0.27 : 0.24), y = r + 22;
    const open = !this.covered;
    this.glass(x, y, r, this.house - 62 * s, SEA - 14, "#e6efee", () => {
      ctx.fillStyle = "#a9d3e2";
      ctx.fillRect(-r, -6, r * 2, r + 6);
      ctx.lineWidth = 3;
      if (open) for (let i = 0; i < 6; i++) { // larvas
        const lx = Math.sin(i * 2.4) * r * 0.62, ly = 22 + ((i * 23) % (r * 0.55)) + Math.sin(t / 30 + i) * 6;
        ctx.strokeStyle = "#5d4a35";
        ctx.beginPath();
        for (let j = 0; j <= 6; j++) ctx.lineTo(lx + Math.sin(j * 0.9 + t / 7 + i) * 4, ly + j * 3.4);
        ctx.stroke();
      }
      ctx.fillStyle = "#2f7fa8";
      ctx.fillRect(-r, -r, 14, r * 2);
      ctx.fillRect(r - 14, -r, 14, r * 2);
      if (open) this.mosquito(Math.sin(t / 40) * 14, -40 + Math.sin(t / 19) * 9, 2.1);
      else {
        ctx.fillStyle = INK;
        ctx.fillRect(-r, -26, r * 2, 14);
      }
    });
    if (open) for (let i = 0; i < (this.hot ? 7 : 2); i++) {
      const a = t / 45 + i * 1.7;
      this.mosquito(this.house - 30 * s + Math.cos(a) * (30 + i * 9), SEA - 74 + Math.sin(a * 1.5) * 24, 0.8);
    }
  }

  private mosquito(x: number, y: number, s: number) {
    const { ctx, t } = this, flap = Math.sin(t * 0.9) * 3;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = "rgb(255 255 255 / 0.75)";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.7;
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(-3, -6 - flap * 0.4, 3, 7.5, d * 0.6, 0, 7);
      ctx.fill();
      ctx.stroke();
    }
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const [a, b] of [[-5, 9], [0, 11], [4, 9]]) ctx.moveTo(a * 0.4, 1), ctx.lineTo(a, 5), ctx.lineTo(a * 1.7, b);
    ctx.moveTo(6, 0);
    ctx.lineTo(12, 4);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(-4, 1.5, 7, 2.1, -0.25, 0, 7);
    ctx.fill();
    this.disc(4, -0.5, 2.8, INK);
    ctx.fillStyle = "#fff"; // rayas del Aedes aegypti
    ctx.fillRect(-7, 0.6, 1.2, 2.2);
    ctx.fillRect(-3.5, 0, 1.2, 2.4);
    ctx.restore();
  }
}
