import { DATA, limaToday, type Day } from "./data";
import { degrees, longDate } from "./timeline";

export interface EventSeries { start: string; series: (number | null)[] }
export interface Outlook {
  number: number; year: number; date: string; url: string; summary: string; rain: string;
  phases: { from: string; to: string; label: string }[];
}

const DAY_MS = 86_400_000;
const FROM = "2026-07-01", TO = "2027-08-31";
/** Colores comprobados para daltonismo sobre este fondo. */
export const PAST = [
  { base: 1982, name: "1982-83", color: "#2277bb" },
  { base: 1997, name: "1997-98", color: "#9a6a00" },
  { base: 2016, name: "2016-17", color: "#a3126b" },
];

const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);
const plus = (d: string, n: number) => new Date(Date.parse(d) + n * DAY_MS).toISOString().slice(0, 10);
export const signed = (v: number) => `${Math.abs(v) < 0.05 ? "" : v < 0 ? "−" : "+"}${degrees(v)} °C`;

/** Misma fecha del calendario en otro evento; 2026 equivale a su primer año. */
export const inYear = (date: string, base: number) => `${Number(date.slice(0, 4)) - 2026 + base}${date.slice(4)}`;

export const valueOn = (e: EventSeries, date: string): number | null => e.series[gap(e.start, date)] ?? null;

export const phaseOn = (o: Outlook, date: string): string | null =>
  o.phases.find((p) => p.from <= date && date <= p.to)?.label ?? null;

export function readout(date: string, seen: Map<string, number>, today: string) {
  const v = seen.get(date);
  return { now: v !== undefined ? signed(v) : date > today ? "Aún no ocurre" : "Sin dato todavía" };
}

type Point = number | null;
const W = 1000, SPAN = gap(FROM, TO);

function svgChart(now: Point[], past: Point[][], outlook: Outlook, small: boolean) {
  const H = small ? 640 : 420, font = small ? 32 : 15, top = small ? 84 : 44, bottom = small ? 48 : 28, left = small ? 64 : 40;
  const all = [now, ...past].flat().filter((v): v is number => v !== null);
  const lo = Math.min(-2, Math.floor(Math.min(...all) / 2) * 2), hi = Math.ceil(Math.max(...all, 4) / 2) * 2;
  const x = (i: number) => left + (i / SPAN) * (W - left - 4), y = (v: number) => H - bottom - ((v - lo) / (hi - lo)) * (H - top - bottom);
  const path = (s: Point[]) => {
    let d = "", pen = false; // un hueco corta la línea
    s.forEach((v, i) => { d += v === null ? "" : `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = v !== null; });
    return d;
  };
  const ticks: string[] = [];
  const step = small ? 4 : 2;
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(`<line class="${v ? "guia" : "cero"}" x1="${left}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 8}" y="${y(v) + font * 0.35}" text-anchor="end">${v > 0 ? "+" : ""}${String(v).replace("-", "−")}</text>`);
  const months: string[] = [];
  for (let i = 0; i <= SPAN; i++) {
    const d = plus(FROM, i), m = Number(d.slice(5, 7));
    if (!d.endsWith("-01") || (small && m % 2 === 0)) continue;
    const name = new Intl.DateTimeFormat("es-PE", { month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00Z`)).replace(".", "");
    months.push(`<text x="${x(i)}" y="${H - 6}">${m === 1 ? (small ? "2027" : "Ene 2027") : name}</text>`);
  }
  const bands = outlook.phases.map((p, k) => {
    const a = x(gap(FROM, p.from)), b = x(gap(FROM, p.to) + 1), label = small && b - a < 180 ? (p.label === "Fin esperado" ? "Fin" : p.label) : p.label;
    return `<rect class="fase f${k}" x="${a}" width="${b - a - 3}" y="${top}" height="${H - top - bottom}"/><text class="rotulo" x="${a + 4}" y="${top - font * 0.5}">${label}</text>`;
  });
  return { H, x, y, svg: `<svg viewBox="0 0 ${W} ${H}" font-size="${font}" role="img" aria-label="Anomalía diaria de 2026-27 junto a 1982-83, 1997-98 y 2016-17">
    ${bands.join("")}${ticks.join("")}${months.join("")}
    ${past.map((s, i) => `<path class="pasado" stroke="${PAST[i].color}" d="${path(s)}"/>`).join("")}
    <path class="actual" d="${path(now)}"/>
    <line class="cursor" y1="${top}" y2="${H - bottom}"/><g class="puntos"></g></svg>` };
}

function monthTable(now: Point[], past: Point[][]) {
  const rows = new Map<string, Point[][]>();
  for (let i = 0; i <= SPAN; i++) {
    const m = plus(FROM, i).slice(0, 7);
    if (!rows.has(m)) rows.set(m, [[], [], [], []]);
    [now, ...past].forEach((s, k) => rows.get(m)![k].push(s[i]));
  }
  const mean = (s: Point[]) => {
    const ok = s.filter((v): v is number => v !== null);
    return ok.length < s.length / 2 ? "–" : signed(ok.reduce((a, b) => a + b, 0) / ok.length);
  };
  const month = (m: string) => new Intl.DateTimeFormat("es-PE", { month: "long", timeZone: "UTC" }).format(new Date(`${m}-15`)) + (m.endsWith("-01") || m.endsWith("-07") ? ` ${m.slice(0, 4)}` : "");
  return `<table><thead><tr><th>Mes</th><th>2026-27</th>${PAST.map((p) => `<th>${p.name}</th>`).join("")}</tr></thead><tbody>${[...rows].map(([m, s]) => `<tr><th>${month(m)}</th>${s.map((v) => `<td>${mean(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

async function json(url: string, retries = 1) {
  try {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return await r.json();
  } catch (error) {
    if (!retries) throw error;
    await new Promise((done) => setTimeout(done, 1500));
    return json(url, retries - 1);
  }
}

/** La sección aparece solo si hay eventos pasados y perspectiva; si no, se avisa y el globo sigue solo. */
export async function startTrend(root: HTMLElement, days: Day[], demo = false) {
  let events: Record<string, EventSeries>, outlook: Outlook;
  try {
    [events, outlook] = await Promise.all([json(`${DATA}events.json`), json(`${import.meta.env.BASE_URL}content/enfen.json`)]);
  } catch {
    document.querySelector<HTMLElement>("#tendencia-error")!.hidden = false;
    return;
  }
  const $ = <T extends Element = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const seen = new Map(days.map((d) => [d.date, d.nino12])), today = limaToday();
  const dates = Array.from({ length: SPAN + 1 }, (_, i) => plus(FROM, i));
  const now = dates.map((d) => seen.get(d) ?? null);
  const past = PAST.map((p) => dates.map((d) => valueOn(events[p.base], inYear(d, p.base))));
  const input = $<HTMLInputElement>("input"), narrow = matchMedia("(max-width: 40rem)");
  let chart = svgChart(now, past, outlook, narrow.matches), at = 0;

  function pick(i: number) {
    at = Math.max(0, Math.min(SPAN, i));
    const date = dates[at], values = [now[at], ...past.map((s) => s[at])];
    input.value = String(at);
    input.setAttribute("aria-valuetext", longDate(date));
    $(".fecha").textContent = longDate(date);
    $<HTMLButtonElement>(".antes").disabled = at === 0;
    $<HTMLButtonElement>(".despues").disabled = at === SPAN;
    const phase = phaseOn(outlook, date);
    $(".lectura").innerHTML = [
      ["actual", "2026-27", readout(date, seen, today).now],
      ...PAST.map((p, k) => [p.color, `${longDate(inYear(date, p.base)).split(" de ").at(-1)}, misma fecha`, past[k][at] === null ? "Sin dato" : signed(past[k][at]!)]),
      ["", "Enfen espera", phase ?? (date < outlook.phases[0].from ? "Ya ocurrió" : "No lo detalla")],
    ].map(([c, k, v]) => `<div><dt>${c ? `<i style="${c === "actual" ? "" : `background:${c}`}" class="${c === "actual" ? "actual" : ""}"></i>` : ""}${k}</dt><dd>${v}</dd></div>`).join("");
    const cx = chart.x(at), line = $<SVGLineElement>(".cursor");
    line.setAttribute("x1", String(cx));
    line.setAttribute("x2", String(cx));
    $(".puntos").innerHTML = values.map((v, k) => (v === null ? "" : `<circle cx="${cx}" cy="${chart.y(v)}" r="${narrow.matches ? 11 : 6}" fill="${k ? PAST[k - 1].color : "#12282d"}"/>`)).join("");
  }

  function draw() {
    chart = svgChart(now, past, outlook, narrow.matches);
    $(".grafico").innerHTML = chart.svg;
    pick(at);
  }

  input.max = String(SPAN);
  input.addEventListener("input", () => pick(Number(input.value)));
  $(".antes").addEventListener("click", () => pick(at - 1));
  $(".despues").addEventListener("click", () => pick(at + 1));
  const box = $(".grafico");
  const follow = (e: PointerEvent) => {
    const r = box.getBoundingClientRect(), a = chart.x(0), b = chart.x(SPAN);
    pick(Math.round((((e.clientX - r.left) / r.width) * W - a) / (b - a) * SPAN));
  };
  box.addEventListener("pointerdown", follow);
  box.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.buttons) follow(e); });
  narrow.addEventListener("change", draw);

  $(".tabla").innerHTML = monthTable(now, past);
  $(".resumen").textContent = outlook.summary;
  $(".lluvia").textContent = outlook.rain;
  const link = document.createElement("a");
  link.href = outlook.url;
  link.textContent = `Comunicado Enfen N° ${outlook.number}-${outlook.year}`;
  $(".fuente").append(link, `, del ${longDate(outlook.date)}. Para avisos de lluvia consulta al Senamhi, y para emergencias, al Indeci.`);
  at = Math.max(0, Math.min(SPAN, gap(FROM, days[days.length - 1].date))); // abre en el último día medido
  draw();
  $(".aviso-demo").hidden = !demo;
  root.hidden = false;
}
