import { loadJson, DATA } from "./data";
import { paintLand } from "./land";
import { place, PLACES, type PlaceId } from "./places";

export interface RainMeta {
  image: string; start: string; hours: number; columns: number; top: number;
  box: { west: number; north: number; step: number; width: number; height: number };
}

export const byteToRain = (b: number, top: number) => ((b - 1) / 254) ** 2 * top;

/** mm por hora → color. Menos de 0,2 no se pinta. */
export const RAIN_STOPS: [number, string][] = [[0.2, "#a8d0dd"], [1, "#6fb1cc"], [3, "#2f7fa8"], [8, "#1b4f86"], [20, "#1a1f5c"], [100, "#0b0730"]];
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

export function rainColor(mm: number): [number, number, number, number] {
  if (mm < RAIN_STOPS[0][0]) return [0, 0, 0, 0];
  const i = Math.max(1, RAIN_STOPS.findIndex(([v]) => v >= Math.min(mm, 100)));
  const [a, ca] = RAIN_STOPS[i - 1], [b, cb] = RAIN_STOPS[i], k = (Math.min(mm, 100) - a) / (b - a), p = rgb(ca), q = rgb(cb);
  return [...[0, 1, 2].map((c) => Math.round(p[c] + (q[c] - p[c]) * k)), 255] as [number, number, number, number];
}

export function hourLabel(start: string, i: number): string {
  const from = new Date(Date.parse(start) + i * 3_600_000), to = new Date(from.getTime() + 3_600_000);
  const day = new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Lima" }).format(from);
  const hour = (d: Date) => new Intl.DateTimeFormat("es-PE", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Lima" }).format(d);
  return `${day}, de ${hour(from)} a ${hour(to)}`;
}

/** Horas entre el fin del último dato y ahora. */
export const lagHours = (m: RainMeta, now = Date.now()) => Math.round((now - Date.parse(m.start)) / 3_600_000 - m.hours);

const SCALE = 5, CITIES = [["Piura", -5.19, -80.63, 1], ["Chiclayo", -6.77, -79.84, 1], ["Iquitos", -3.75, -73.25, 1], ["Cusco", -13.53, -71.97, 1]] as const;

export interface Spot { name: string; lat: number; lon: number }

export async function startRain(root: HTMLElement, still: boolean) {
  const meta = await loadJson<RainMeta>(`${DATA}rain.json`), { box, columns, hours } = meta;
  const r = await fetch(DATA + meta.image);
  if (!r.ok) throw new Error(`${meta.image}: ${r.status}`);
  const sheet = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const canvas = $<HTMLCanvasElement>("canvas"), ctx = canvas.getContext("2d")!, range = $<HTMLInputElement>("input"), button = $<HTMLButtonElement>(".reproducir");
  canvas.width = box.width * SCALE;
  canvas.height = box.height * SCALE;
  const lut = Uint8Array.from({ length: 1024 }, (_, i) => (i < 4 ? [125, 144, 148, 160][i] : rainColor(byteToRain(i >> 2, meta.top))[i & 3]));
  const tile = Object.assign(document.createElement("canvas"), { width: box.width, height: box.height }), small = tile.getContext("2d", { willReadFrequently: true })!;
  const base = Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height });
  const ground = base.getContext("2d")!;
  ground.fillStyle = "#c3d0d0";
  ground.fillRect(0, 0, base.width, base.height);
  paintLand(ground, SCALE / box.step, box.west, box.north, { land: "#dfe5df", peru: "#f7f6ee", border: "#7f918b" });
  let at = hours - 1, id: PlaceId = "paita", home: Spot | null = null, timer = 0;

  const xy = (lat: number, lon: number) => [((lon - box.west) / box.step) * SCALE, ((box.north - lat) / box.step) * SCALE];

  function draw() {
    small.clearRect(0, 0, box.width, box.height);
    small.drawImage(sheet, -(at % columns) * box.width, -Math.floor(at / columns) * box.height);
    const px = small.getImageData(0, 0, box.width, box.height);
    for (let i = 0; i < px.data.length; i += 4) px.data.set(lut.subarray(px.data[i] * 4, px.data[i] * 4 + 4), i);
    small.putImageData(px, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, 0, 0);
    ctx.drawImage(tile, 0, 0, canvas.width, canvas.height);
    paintBorders();
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const label = (name: string, lat: number, lon: number, right: boolean, strong: boolean) => {
      const [x, y] = xy(lat, lon);
      ctx.beginPath();
      ctx.arc(x, y, strong ? 11 : 5, 0, 7);
      ctx.fillStyle = strong ? "#b80f62" : "#12282d";
      ctx.lineWidth = strong ? 5 : 3;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
      ctx.fill();
      ctx.font = `${strong ? 800 : 600} ${strong ? 38 : 30}px "Archivo Variable", sans-serif`;
      ctx.textAlign = right ? "left" : "right";
      ctx.lineWidth = 8;
      ctx.strokeText(name, x + (right ? 17 : -17), y);
      ctx.fillText(name, x + (right ? 17 : -17), y);
    };
    const clear = (a: number, o: number) => !home || Math.hypot(a - home.lat, o - home.lon) > 1.3; // dos nombres encima no se leen
    for (const [n, a, o] of CITIES) if (clear(a, o)) label(n, a, o, true, false);
    for (const p of PLACES) if (p.id !== "norte" && p.id !== id && clear(p.lat, p.lon)) label(p.name, p.lat, p.lon, false, false);
    // El lugar de la persona va en su sitio, aunque esté lejos del mar.
    if (home) label(home.name, home.lat, home.lon, home.lon < box.west + (box.width * box.step) / 2, true);
    else if (id !== "norte" && id !== "mio") { const p = place(id); label(p.name, p.lat, p.lon, false, true); }
    range.value = String(at);
    const when = hourLabel(meta.start, at);
    range.setAttribute("aria-valuetext", when);
    $(".hora").textContent = when[0].toUpperCase() + when.slice(1);
  }

  function paintBorders() {
    paintLand(ctx, SCALE / box.step, box.west, box.north, { border: "#40544f" });
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
    button.textContent = "Ver cómo se mueve";
  }

  button.addEventListener("click", () => {
    if (timer) return stop();
    button.textContent = "Detener";
    if (at === hours - 1) at = -1;
    timer = window.setInterval(() => {
      at++;
      draw();
      if (at === hours - 1) stop();
    }, still ? 600 : 160);
  });
  range.max = String(hours - 1);
  range.addEventListener("input", () => { stop(); at = +range.value; draw(); });
  new IntersectionObserver(([e]) => { if (!e.isIntersecting && timer) stop(); }).observe(canvas);
  const lag = lagHours(meta);
  $(".retraso").textContent = lag > 48
    ? `Atención: esta lluvia es de hace ${Math.round(lag / 24)} días. Aún no llegan datos más recientes.`
    : `El último dato terminó hace ${lag} horas. No es la lluvia de este momento ni un pronóstico.`;
  await document.fonts.load('800 38px "Archivo Variable"').catch(() => {});
  draw(); // se muestra ya dibujado
  root.hidden = false;
  return (next: PlaceId, spot: Spot | null = null) => { id = next; home = spot; draw(); };
}
