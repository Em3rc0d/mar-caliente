import type { Day } from "./data";
import { DATA, loadJson } from "./data";
import { addMonths, monthName, verdict, type Forecast } from "./forecast";
import { blend, HOUSE_HEADING, MONTHS, World, type MonthBar, type Shot } from "./mundo";
import { anomalyAt, degrees, facing, place, PLACES, type PlaceId } from "./places";
import { hourLabel, type RainMeta } from "./rain";
import { storyText } from "./story";

const clamp = (v: number) => Math.max(0, Math.min(1, v)), smooth = (k: number) => k * k * (3 - 2 * k);

/** Una capa por mes y la del último día: bastan para ver el año sin bajar 360. */
export function keyDays(days: Day[]): Day[] {
  const year = days.at(-1)!.date.slice(0, 4), firsts = days.filter((d, i) => d.date.startsWith(year) && d.date.slice(0, 7) !== days[i - 1]?.date.slice(0, 7));
  return firsts.at(-1) === days.at(-1) ? firsts : [...firsts, days.at(-1)!];
}

/** Meses medidos y, después, los que esperan los modelos con su rango. */
export function monthBars(f: Forecast): MonthBar[] {
  const seen = Object.keys(f.observed).sort().slice(-12), last = seen.at(-1)!, model = f.past[f.issued];
  const bars: MonthBar[] = seen.map((m) => ({ label: m.endsWith("-01") || m === seen[0] ? m.slice(0, 4) : "", value: f.observed[m] }));
  bars.at(-1)!.tag = `${monthName(last, "short")} +${degrees(f.observed[last])}`;
  model.forEach((v, i) => {
    const m = addMonths(f.issued, i);
    if (m <= last) return;
    bars.push({ label: m.endsWith("-01") ? m.slice(0, 4) : "", value: v, low: f.band.low[i], high: f.band.high[i], tag: i === 3 ? `${monthName(m, "short")} ${v < 0 ? "−" : "+"}${degrees(v)}` : undefined });
  });
  return bars;
}

/** Dónde va la historia: parte, cuánto falta para la siguiente (0 a 1) y avance dentro de la parte. */
export function locate(y: number, tops: number[], view: number): { step: number; next: number; inside: number } {
  const last = tops.length - 2; // el final de la última parte cierra la lista
  let step = 0;
  while (step < last && y >= tops[step + 1]) step++;
  const left = tops[step + 1] - y, room = tops[step + 1] - tops[step] - view;
  return { step, next: step === last ? 0 : clamp((view - left) / (view * 0.65)), inside: room > 0 ? clamp((y - tops[step]) / room) : 1 };
}

const EMPTY = { relief: 0, vapor: 0, cloud: 0, rain: 0, months: 0, house: 0 };
export function shots(p: { lat: number; lon: number }, home: { lat: number; lon: number }): Shot[] {
  const lat = Math.max(-13, Math.min(-5, p.lat)), near = { lon: p.lon - 2.5, lat, up: 0.02 };
  return [
    { lon: -108, lat: -2, up: 0, heading: 0, pitch: 90, span: 1.95, tall: 2.35, ...EMPTY },
    { lon: p.lon - 4, lat: lat - 1, up: 0.02, heading: 24, pitch: 44, span: 0.52, tall: 0.5, ...EMPTY, relief: 1 },
    { ...near, heading: 46, pitch: 24, span: 0.3, tall: 0.28, ...EMPTY, relief: 0.5, vapor: 1, up: 0.02 },
    { lon: p.lon + 0.6, lat, heading: 58, pitch: 19, span: 0.29, tall: 0.24, ...EMPTY, relief: 0.4, vapor: 0.55, cloud: 1, up: 0.03 },
    { lon: -77.4, lat: -8.6, up: 0.01, heading: 12, pitch: 50, span: 0.38, tall: 0.42, ...EMPTY, rain: 1 },
    { lon: MONTHS.lon, lat: MONTHS.lat, up: 0.13, heading: 0, pitch: 13, span: 0.76, tall: 0.5, ...EMPTY, months: 1 },
    { ...home, up: 0.0026, heading: HOUSE_HEADING, pitch: 9, span: 0.0052, tall: 0.0045, ...EMPTY, house: 1 },
  ];
}

export function startJourney(root: HTMLElement, days: Day[], read: (d: Day) => Promise<ImageBitmap>, still: boolean) {
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!, canvas = $<HTMLCanvasElement>("canvas"), world = new World(canvas);
  const steps = [...root.querySelectorAll<HTMLElement>(".escena3d")], cards = steps.map((s) => s.querySelector<HTMLElement>(".tarjeta3d")!), keys = keyDays(days), cover = $<HTMLButtonElement>(".tapar");
  let id: PlaceId = "paita", path = shots(place(id), world.setPlace(place(id))), rain: RainMeta | null = null, frame = 0, shown = -1, said = "";

  const text = (i: number, title: string, body: string) => {
    steps[i].querySelector("h3")!.textContent = title;
    steps[i].querySelector(".dice")!.textContent = body.replaceAll(" °C", "\u00a0°C");
  };
  function house() {
    const { title, body } = storyText(4, "nino", world.covered, { id, anomaly: null, date: "" });
    text(6, title, body);
    cover.textContent = world.covered ? "Destapar el balde" : "Tapar el balde";
  }
  cover.addEventListener("click", () => { world.covered = !world.covered; house(); if (still) settle(); });

  function counter(at: number) {
    const day = keys[Math.min(keys.length - 1, Math.round(at))], v = anomalyAt(day, id), now = `${day.date}${id}`;
    if (now === said) return;
    said = now;
    $(".cuenta strong").textContent = v === null ? "Sin dato" : `${v < 0 ? "−" : "+"}${degrees(v)}\u00a0°C`;
    $(".cuenta span").textContent = `${Number(day.date.slice(8))} de ${monthName(day.date.slice(0, 7))}, ${id === "mio" ? "tu mar más cercano" : facing(id)}`;
  }

  function draw(now: number) {
    const box = root.getBoundingClientRect(), view = innerHeight, y = -box.top;
    const tops = [...steps.map((s) => s.offsetTop), steps.at(-1)!.offsetTop + steps.at(-1)!.offsetHeight];
    const { step, next, inside } = locate(y, tops, view), k = still ? Math.round(next) : smooth(next);
    const shot = step + 1 < path.length ? blend(path[step], path[step + 1], k) : path[step];
    // Lo que no cabe en las dos tomas se apaga a mitad del viaje.
    const sea = step === 0 ? inside * (keys.length - 1) : keys.length - 1;
    world.setSea(still ? Math.round(sea) : sea);
    counter(sea);
    $(".cuenta").classList.toggle("fuera", step > 0 || next > 0.6);
    const t = still ? 2 : now / 1000;
    if (rain && shot.rain > 0.5) {
      const h = still ? world.lastHour : Math.floor(t * 7) % (rain.hours + 10); // al final se queda un momento
      world.setHour(Math.min(h, world.lastHour));
      const label = hourLabel(rain.start, Math.min(h, world.lastHour));
      $(".hora3d").textContent = label[0].toUpperCase() + label.slice(1);
    }
    if (step !== shown) { shown = step; root.dataset.paso = String(step); }
    // Una idea a la vez: la tarjeta que sale se apaga antes de que entre la otra.
    if (!still) cards.forEach((c, i) => {
      const o = i === step ? 1 - clamp(next * 2.4) : i === step + 1 ? clamp((next - 0.5) * 3) : 0;
      c.style.opacity = o.toFixed(2);
      c.style.pointerEvents = o > 0.5 ? "" : "none";
    });
    world.render(shot, t);
  }
  let before = 0, slow = 0, light = false;
  const loop = (now: number) => {
    draw(now);
    slow = now - before > 45 && now - before < 500 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 25 && !light) { light = true; world.lighten(); }
    before = now;
    frame = requestAnimationFrame(loop);
  };
  /** Sin animación: solo los cuadros que hacen falta para que la tapa y los zancudos lleguen a su sitio. */
  function settle(left = 50) { requestAnimationFrame((t) => { draw(t); if (left) settle(left - 1); }); }

  let asked = false;
  async function load() {
    asked = true;
    world.setSeas(await Promise.all(keys.map(read)));
    root.classList.add("lista");
    if (still) settle();
    const meta = await loadJson<RainMeta>(`${DATA}rain.json`), r = await fetch(DATA + meta.image);
    if (!r.ok) throw new Error(meta.image);
    world.setRain(await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" }), meta);
    rain = meta;
    if (still) settle();
  }
  new IntersectionObserver(([e]) => {
    cancelAnimationFrame(frame);
    if (!e.isIntersecting) return;
    if (!asked) load().catch(() => { $(".hora3d").textContent = "No se pudieron cargar todos los datos de esta escena."; });
    if (still) settle(); else frame = requestAnimationFrame(loop);
  }, { rootMargin: "150px" }).observe(root);
  if (still) addEventListener("scroll", () => requestAnimationFrame(draw), { passive: true });
  house();

  return {
    /** `home` es el distrito o la ciudad, si está en la costa. El relieve y la lluvia solo cubren de Ecuador a Tacna. */
    setPlace(next: PlaceId, home = "") {
      id = next;
      const p = place(id), here = p.lat < 2.5 && p.lat > -18.8, spot = here ? p : place("paita"), last = days.at(-1)!, mine = home !== "" && here, v = anomalyAt(last, id);
      const tag = mine && v !== null ? `Tu mar ${v < 0 ? "−" : "+"}${degrees(v)}` : spot.name;
      path = shots(spot, world.setPlace({ ...spot, name: tag }, mine && p.lat < -3.3 ? home : ""));
      // Si no caben todos, primero los más calientes.
      world.setPorts(PLACES.filter((q) => q.id !== "norte" && Math.abs(q.lat - spot.lat) > 0.9).flatMap((q) => {
        const w = anomalyAt(last, q.id);
        return w === null ? [] : [{ lat: q.lat, lon: q.lon, w, text: `${q.name} ${w < 0 ? "−" : "+"}${degrees(w)}` }];
      }).sort((a, b) => b.w - a.w));
      said = "";
      house();
      if (still) requestAnimationFrame(draw);
    },
    setForecast(f: Forecast) {
      const v = verdict(f);
      text(5, v.title, v.body.slice(v.body.indexOf(". ") + 2)); // la cifra de hoy ya se ve en las columnas
      void document.fonts.load('750 64px "Archivo Variable"').catch(() => {}).then(() => { world.setMonths(monthBars(f)); if (still) requestAnimationFrame(draw); });
    },
  };
}
