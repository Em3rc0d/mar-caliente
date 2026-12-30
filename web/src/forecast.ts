import { signed } from "./trend";

export interface Forecast {
  issued: string; observed: Record<string, number>; partial: { month: string; until: string } | null;
  past: Record<string, number[]>; band: { low: number[]; high: number[] }; models: number; scenarios: number;
  skill: { lead: number; since: string; hot_from: number; calm: Score; hot: Score };
}
interface Score { n: number; error: number | null; short: number; years: string[] }

export const addMonths = (m: string, n: number) => {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};
export const monthName = (m: string, style: "long" | "short" = "long") =>
  new Intl.DateTimeFormat("es-PE", { month: style, timeZone: "UTC" }).format(new Date(`${m}-15T12:00Z`)).replace(".", "").toLowerCase();
const withYear = (m: string, base: string) => `${monthName(m)}${m.slice(0, 4) === base.slice(0, 4) ? "" : ` de ${m.slice(0, 4)}`}`;
const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} y ${a.at(-1)}`);

/** La respuesta corta, calculada: cambia sola cuando cambian los datos. */
export function verdict(f: Forecast): { title: string; body: string } {
  const last = Object.keys(f.observed).sort().at(-1)!, now = f.observed[last], target = addMonths(f.issued, 3), next = f.past[f.issued][3];
  const move = next < now - 0.5 ? "se enfríe" : next > now + 0.5 ? "se caliente más" : "siga parecido";
  const { hot } = f.skill, warns = now >= f.skill.hot_from && hot.n >= 5 && hot.short / hot.n >= 0.8;
  return {
    title: `Los modelos esperan que el mar ${move}${warns ? ", pero tómalo con cuidado" : ""}`,
    body: `En ${monthName(last)}, el mar del norte ${f.partial?.month === last ? "va en" : "estuvo en"} ${signed(now)} sobre lo normal. Para ${withYear(target, f.issued)} esperan ${signed(next)}.${warns ? ` En los meses de mar muy caliente (${signed(f.skill.hot_from)} o más), se quedaron cortos ${hot.short} de ${hot.n} veces.` : ""}`.replaceAll(" °C", "\u00a0°C"),
  };
}

/** Qué decía el pronóstico de un mes y qué pasó después. */
export function review(f: Forecast, start: string): string {
  const v = f.past[start], i = v.findLastIndex((_, k) => addMonths(start, k) in f.observed);
  const last = addMonths(start, i), real = f.observed[last], half = f.partial?.month === last;
  if (start === f.issued) {
    const t = addMonths(start, 3);
    return `Es el más reciente. Para ${withYear(t, start)} espera ${signed(v[3])}, y 8 de cada 10 escenarios quedan entre ${signed(f.band.low[3])} y ${signed(f.band.high[3])}.`;
  }
  const d = v[i] - real, how = Math.abs(d) < 0.3 ? "Casi acertó." : `Se ${d < 0 ? "quedó corto" : "pasó"} por ${signed(Math.abs(d)).slice(1)}.`;
  return `En ${monthName(start)} esperaban ${signed(v[i])} para ${monthName(last)}. ${half ? `Hasta el ${Number(f.partial!.until.slice(8))} va en` : "Fue"} ${signed(real)}. ${how}`;
}

const W = 1000;
function chart(f: Forecast, start: string, small: boolean) {
  const starts = Object.keys(f.past).sort(), first = starts[0], months = Array.from({ length: starts.length + 8 }, (_, i) => addMonths(first, i));
  const H = small ? 780 : 420, font = small ? 34 : 15, left = small ? 64 : 42, top = small ? 24 : 14, bottom = small ? 92 : 46;
  const obs = months.map((m) => f.observed[m]), all = [...Object.values(f.observed), ...Object.values(f.past).flat(), ...f.band.high, ...f.band.low];
  const lo = Math.min(0, Math.floor(Math.min(...all))), hi = Math.ceil(Math.max(...all));
  const x = (i: number) => left + ((i + 0.4) / (months.length - 0.2)) * (W - left), y = (v: number) => H - bottom - ((v - lo) / (hi - lo)) * (H - top - bottom);
  const line = (v: number[], from: number) => v.map((n, i) => `${i ? "L" : "M"}${x(from + i).toFixed(1)} ${y(n).toFixed(1)}`).join("");
  const grid = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((v) => v % 2 === 0)
    .map((v) => `<line class="${v ? "guia" : "cero"}" x1="${left}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 8}" y="${y(v) + font * 0.35}" text-anchor="end">${v > 0 ? "+" : ""}${String(v).replace("-", "−")}</text>`).join("");
  const ticks = months.map((m, i) => (small ? i % 3 : 0) ? "" : `<text x="${x(i)}" y="${H - bottom + font * 1.5}" text-anchor="middle">${monthName(m, "short")}</text>${m.endsWith("-01") || (i === 0 && !months.slice(1, 4).some((n) => n.endsWith("-01"))) ? `<text class="rotulo" x="${x(i)}" y="${H - bottom + font * 2.6}" text-anchor="middle">${m.slice(0, 4)}</text>` : ""}`).join("");
  const at = months.indexOf(start), n = f.band.low.length;
  let pen = false; // un mes sin dato corta la línea
  const real = obs.map((n, i) => { const c = n === undefined ? "" : `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(n).toFixed(1)}`; pen = n !== undefined; return c; }).join("");
  const band = start === f.issued ? `<path class="banda" d="${line(f.band.high, at)}${f.band.low.map((_, i) => `L${x(at + n - 1 - i).toFixed(1)} ${y(f.band.low[n - 1 - i]).toFixed(1)}`).join("")}Z"/>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" font-size="${font}" role="img" aria-label="Lo que pasó en el mar del norte y lo que esperaba el pronóstico de ${monthName(start)}">
    ${grid}${ticks}${band}
    ${starts.filter((s) => s !== start).map((s) => `<path class="otro" d="${line(f.past[s], months.indexOf(s))}"/>`).join("")}
    <path class="elegido" d="${line(f.past[start], at)}"/><path class="real" d="${real}"/>
    <circle class="inicio" cx="${x(at)}" cy="${y(f.past[start][0])}" r="${small ? 12 : 6}"/></svg>`;
}

export function startForecast(root: HTMLElement, f: Forecast, demo = false) {
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const starts = Object.keys(f.past).sort(), input = $<HTMLInputElement>("input"), narrow = matchMedia("(max-width: 40rem)"), v = verdict(f);
  $(".respuesta h3").textContent = v.title;
  $(".respuesta p").textContent = v.body;
  const { calm, hot, lead, since } = f.skill, error = (s: Score) => (s.error === null ? "Sin dato" : signed(s.error).slice(1));
  $(".aciertos").innerHTML = `
    <div><dt>En meses comunes</dt><dd>${error(calm)} de error</dd><p>Promedio en ${calm.n} pronósticos hechos ${lead} meses antes, desde ${since.slice(0, 4)}. A veces se pasan y a veces se quedan cortos.</p></div>
    <div><dt>Con el mar muy caliente (${signed(f.skill.hot_from)} o más)</dt><dd>${error(hot)} de error</dd><p>Se quedaron cortos ${hot.short} de ${hot.n} veces, en ${list(hot.years)}. Son pocos eventos: es una señal, no una regla.</p></div>`;
  function show() {
    const s = starts[Number(input.value)];
    input.setAttribute("aria-valuetext", `Pronóstico de ${withYear(s, f.issued)}`);
    $(".mes").textContent = `Pronóstico de ${monthName(s)}`;
    $(".repaso").textContent = review(f, s).replaceAll(" °C", "\u00a0°C");
    $(".curva").innerHTML = chart(f, s, narrow.matches);
    $(".clave-banda").hidden = s !== f.issued;
  }
  input.max = input.value = String(starts.length - 1);
  input.addEventListener("input", show);
  narrow.addEventListener("change", show);
  $(".detalle").textContent = `${f.models} modelos y ${f.scenarios} escenarios, publicados en ${withYear(f.issued, "")}.`;
  $(".aviso-demo").hidden = !demo;
  root.hidden = false;
  show();
}
