import { css } from "./color";
import { signed, type Outlook } from "./trend";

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

/** De dónde a dónde fue el mar en los meses del gráfico. */
export function story(f: Forecast): string {
  const first = Object.keys(f.past).sort()[0], seen = Object.keys(f.observed).filter((m) => m >= first).sort(), a = seen[0], b = seen.at(-1)!;
  const until = f.partial?.month === b ? `, hasta el ${Number(f.partial.until.slice(8))}` : "";
  return `Pasó de ${signed(f.observed[a])} en ${withYear(a, "")} a ${signed(f.observed[b])} en ${withYear(b, "")}${until}. El cero es lo normal.`;
}

/** Posición de una fecha en meses: 0 es el centro del primer mes. */
export function monthPosition(date: string, first: string): number {
  const [y, m, d] = date.split("-").map(Number), days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return (y - Number(first.slice(0, 4))) * 12 + m - Number(first.slice(5)) + (d - 1) / days - 0.5;
}

type Step = "real" | "modelos" | "antes" | "enfen";
const W = 1000;
function chart(f: Forecast, step: Step, chosen: string, outlook: Outlook | null, small: boolean) {
  const starts = Object.keys(f.past).sort(), first = starts[0], months = Array.from({ length: starts.length + 8 }, (_, i) => addMonths(first, i));
  const start = step === "antes" ? chosen : f.issued, phases = step === "enfen" ? outlook!.phases : [];
  const font = small ? 34 : 15, row = font * 1.5, base = small ? 780 : 420, H = base + (phases.length ? phases.length * row + font * 0.9 : 0);
  const left = small ? 64 : 42, top = small ? 24 : 14, bottom = small ? 92 : 46;
  const obs = months.map((m) => f.observed[m]), all = [...Object.values(f.observed), ...Object.values(f.past).flat(), ...f.band.high, ...f.band.low];
  const lo = Math.min(0, Math.floor(Math.min(...all))), hi = Math.ceil(Math.max(...all));
  const x = (i: number) => left + ((i + 0.5) / months.length) * (W - left), y = (v: number) => base - bottom - ((v - lo) / (hi - lo)) * (base - top - bottom);
  const line = (v: number[], from: number) => v.map((n, i) => `${i ? "L" : "M"}${x(from + i).toFixed(1)} ${y(n).toFixed(1)}`).join("");
  const grid = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((v) => v % 2 === 0)
    .map((v) => `<line class="${v ? "guia" : "cero"}" x1="${left}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 8}" y="${y(v) + font * 0.35}" text-anchor="end">${v > 0 ? "+" : ""}${String(v).replace("-", "−")}</text>`).join("");
  const ticks = months.map((m, i) => (small ? i % 3 : 0) ? "" : `<text x="${x(i)}" y="${base - bottom + font * 1.5}" text-anchor="middle">${monthName(m, "short")}</text>${m.endsWith("-01") || (i === 0 && !months.slice(1, 4).some((n) => n.endsWith("-01"))) ? `<text class="rotulo" x="${x(i)}" y="${base - bottom + font * 2.6}" text-anchor="middle">${m.slice(0, 4)}</text>` : ""}`).join("");
  // Lo que falta por pasar va sobre un fondo más oscuro.
  const last = months.findLastIndex((m) => m in f.observed), ahead = x(last + 0.5);
  const runs: [number, number][][] = []; // un mes sin dato corta la línea
  obs.forEach((n, i) => { if (n === undefined) return; if (obs[i - 1] === undefined) runs.push([]); runs.at(-1)!.push([x(i), y(n)]); });
  const real = runs.map((r) => `M${r.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L")}`), stops = Array.from({ length: 21 }, (_, i) => `<stop offset="${i * 5}%" stop-color="${css(lo + (i / 20) * (hi - lo))}"/>`).join("");
  const area = runs.map((r, i) => `<path class="calor" d="${real[i]}L${r.at(-1)![0].toFixed(1)} ${y(0)}L${r[0][0].toFixed(1)} ${y(0)}Z"/>`).join("");
  const at = months.indexOf(start), n = f.band.low.length;
  const band = start === f.issued ? `<path class="banda" d="${line(f.band.high, at)}${f.band.low.map((_, i) => `L${x(at + n - 1 - i).toFixed(1)} ${y(f.band.low[n - 1 - i]).toFixed(1)}`).join("")}Z"/>` : "";
  const others = step === "antes" ? starts.filter((s) => s !== start).map((s) => `<path class="otro" d="${line(f.past[s], months.indexOf(s))}"/>`).join("") : "";
  const model = step === "real" ? "" : `${band}${others}<path class="elegido" d="${line(f.past[start], at)}"/><circle class="inicio" cx="${x(at)}" cy="${y(f.past[start][0])}" r="${small ? 12 : 6}"/>`;
  const bars = phases.map((p, k) => {
    const end = new Date(Date.parse(p.to) + 86_400_000).toISOString().slice(0, 10), edge = (d: string) => Math.max(left, Math.min(W, x(monthPosition(d, first))));
    const a = edge(p.from), b = edge(end), t = base + font * 0.4 + k * row;
    return b > a ? `<rect class="fase f${k}" x="${a}" y="${t}" width="${b - a}" height="${font * 1.15}"/><text class="rotulo" x="${a - font * 0.5}" y="${t + font * 0.95}" text-anchor="end">${p.label}</text>` : "";
  }).join("");
  const label = { real: "Lo que pasó en el mar del norte", modelos: "Lo que pasó y lo que esperan los modelos", antes: `Lo que pasó y lo que esperaba el pronóstico de ${monthName(start)}`, enfen: "Lo que pasó, lo que esperan los modelos y las etapas que espera el Enfen" }[step];
  // Lo nuevo de cada paso se descubre de izquierda a derecha.
  const shown = `<path class="real" d="${real.join("")}"/>`, from = step === "real" ? left : step === "enfen" ? 0 : x(step === "antes" ? 0 : at) - font;
  return `<svg viewBox="0 0 ${W} ${H}" font-size="${font}" role="img" aria-label="${label}">
    <defs><linearGradient id="grados" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${y(lo)}" y2="${y(hi)}">${stops}</linearGradient>
    <clipPath id="descubre"><rect x="${from}" y="0" width="${W - from}" height="${H}"/></clipPath></defs>
    <rect class="futuro" x="${ahead}" y="${top}" width="${W - ahead}" height="${base - top - bottom}"/>
    ${step === "real" ? `${grid}${ticks}<g clip-path="url(#descubre)">${area}${shown}</g>` : step === "enfen" ? `${area}${grid}${ticks}${model}${shown}<g clip-path="url(#descubre)">${bars}</g>` : `${area}${grid}${ticks}<g clip-path="url(#descubre)">${model}</g>${shown}`}</svg>`;
}

export function startForecast(root: HTMLElement, f: Forecast, outlook: Promise<Outlook>, still = false, demo = false) {
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const starts = Object.keys(f.past).sort(), input = $<HTMLInputElement>("input"), narrow = matchMedia("(max-width: 40rem)"), v = verdict(f);
  $(".respuesta h3").textContent = v.title;
  $(".respuesta p").textContent = v.body;
  const { calm, hot, lead, since } = f.skill, error = (s: Score) => (s.error === null ? "Sin dato" : signed(s.error).slice(1));
  $(".aciertos").innerHTML = `
    <div><dt>En meses comunes</dt><dd>${error(calm)} de error</dd><p>Promedio en ${calm.n} pronósticos hechos ${lead} meses antes, desde ${since.slice(0, 4)}. A veces se pasan y a veces se quedan cortos.</p></div>
    <div><dt>Con el mar muy caliente (${signed(f.skill.hot_from)} o más)</dt><dd>${error(hot)} de error</dd><p>Se quedaron cortos ${hot.short} de ${hot.n} veces, en ${list(hot.years)}. Son pocos eventos: es una señal, no una regla.</p></div>`;
  let official: Outlook | null = null, step: Step = "modelos", frame = 0, timer = 0;
  const steps: { id: Step; label: string; wait: number }[] = [
    { id: "real", label: "Lo que pasó", wait: 4500 }, { id: "modelos", label: "Lo que esperan", wait: 6500 }, { id: "antes", label: "Cuánto fallaron", wait: 7000 }];
  const play = $<HTMLButtonElement>(".reproducir"), stop = () => { clearTimeout(timer); timer = 0; play.textContent = "Ver la tendencia"; };

  function show(animate = false) {
    const s = starts[Number(input.value)];
    input.setAttribute("aria-valuetext", `Pronóstico de ${withYear(s, f.issued)}`);
    const [title, text] = {
      real: ["Lo que pasó", story(f)], modelos: [`Pronóstico de ${monthName(f.issued)}`, review(f, f.issued)],
      antes: [`Pronóstico de ${monthName(s)}`, review(f, s)], enfen: ["Lo que espera el Enfen", official?.summary ?? ""],
    }[step];
    $(".mes").textContent = title;
    $(".repaso").textContent = text.replaceAll(" °C", "\u00a0°C");
    $(".curva").innerHTML = chart(f, step, s, official, narrow.matches);
    $(".elegir").hidden = step !== "antes";
    $(".clave-modelo").hidden = step === "real";
    $(".clave-otros").hidden = step !== "antes";
    $(".clave-banda").hidden = step === "real" || (step === "antes" && s !== f.issued);
    root.querySelectorAll<HTMLElement>(".pasos button").forEach((b) => (b.dataset.paso === step ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    cancelAnimationFrame(frame);
    if (!animate || still) return;
    const rect = $(".curva").querySelector("#descubre rect")!, full = Number(rect.getAttribute("width")), t0 = performance.now();
    const grow = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / 1800));
      rect.setAttribute("width", String(full * k * (2 - k)));
      if (k < 1) frame = requestAnimationFrame(grow);
    };
    rect.setAttribute("width", "0");
    frame = requestAnimationFrame(grow);
  }
  function go(id: Step) { step = id; show(true); }
  function buttons() {
    $(".pasos").innerHTML = steps.map((p, i) => `<li><button data-paso="${p.id}">${i + 1}. ${p.label}</button></li>`).join("");
    root.querySelectorAll<HTMLElement>(".pasos button").forEach((b) => b.addEventListener("click", () => { stop(); go(b.dataset.paso as Step); }));
  }
  function run(i: number) {
    go(steps[i].id);
    timer = window.setTimeout(() => (i + 1 < steps.length ? run(i + 1) : stop()), steps[i].wait);
  }
  play.addEventListener("click", () => { if (timer) return stop(); play.textContent = "Detener"; run(0); });
  input.max = String(starts.length - 1);
  input.value = String(Math.max(0, starts.length - 6)); // cinco meses atrás ya se puede comparar con lo que pasó
  input.addEventListener("input", () => { stop(); show(); });
  narrow.addEventListener("change", () => show());
  outlook.then((o) => { official = o; steps.push({ id: "enfen", label: "El Enfen", wait: 6000 }); buttons(); show(); }, () => {});
  $(".detalle").textContent = `${f.models} modelos y ${f.scenarios} escenarios, publicados en ${withYear(f.issued, "")}.`;
  $(".aviso-demo").hidden = !demo;
  root.hidden = false;
  buttons();
  show();
}
