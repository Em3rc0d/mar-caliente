import "@fontsource-variable/archivo/wdth.css";
import "./style.css";
import { STOPS } from "./color";
import { ageInDays, freshness, LayerCache, limaToday, loadIndex, type Index } from "./data";
import { FlatMap } from "./flatmap";
import { Globe, type View } from "./globe";
import { headline, longDate, nextDay, Timeline } from "./timeline";
import { startTrend } from "./trend";

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const STEP_DAYS = 7, STEP_MS = 150;

function makeView(): View {
  const canvas = $<HTMLCanvasElement>("#globo");
  try {
    return new Globe(canvas);
  } catch {
    const flat = canvas.cloneNode() as HTMLCanvasElement; // un lienzo que falló con WebGL no sirve para 2D
    canvas.replaceWith(flat);
    document.body.classList.add("sin-3d");
    $("#ayuda").textContent = "Tu equipo no puede mostrar el globo, así que ves un mapa plano con los mismos datos.";
    return new FlatMap(flat);
  }
}

function showFreshness(index: Index) {
  const { date } = index.latest, state = freshness(date, limaToday()), note = $("#frescura");
  note.dataset.state = state;
  if (state === "ok") note.textContent = `Último dato: ${longDate(date)}.`;
  if (state === "late") note.textContent = `Último dato: ${longDate(date)}. La NOAA aún no publica datos más recientes.`;
  if (state === "stale") note.textContent = `Los datos se detuvieron el ${longDate(date)}, hace ${ageInDays(date, limaToday())} días. Se actualizarán cuando la NOAA vuelva a publicar.`;
}

async function start() {
  const index = await loadIndex(), { days } = index, layers = new LayerCache(), view = makeView();
  const last = days.length - 1, button = $<HTMLButtonElement>("#recorrer");
  let current = -1, asked = 0, playing = 0;

  $("#demo").hidden = !index.demo;
  showFreshness(index);
  $("#rampa").style.background = `linear-gradient(90deg, ${STOPS.filter(([v]) => v >= -4 || v === -3).map(([v, c]) => `${c} ${((v + 4) / 18) * 100}%`).join(", ")})`;

  async function go(i: number) {
    const ticket = ++asked, day = days[i];
    try {
      const layer = await layers.get(day);
      if (ticket !== asked) return;
      current = i;
      view.show(layer);
      timeline.set(i);
      $("#titular").textContent = headline(day.nino12);
      $("#fecha").textContent = longDate(day.date);
      $("#etapa").hidden = day.stage === "final";
      $("#error").hidden = true;
    } catch {
      if (ticket !== asked) return;
      if (current >= 0) timeline.set(current);
      $("#error").textContent = `No se pudo cargar el ${longDate(day.date)}. Revisa tu conexión y elige otra fecha.`;
      $("#error").hidden = false;
    }
  }

  function stop() {
    playing++;
    button.textContent = "Recorrer el evento";
  }

  async function play() {
    const run = ++playing;
    button.textContent = "Detener";
    view.flyToPeru((days.length / STEP_DAYS) * STEP_MS);
    for (let i = 0; run === playing; i = nextDay(days, i, STEP_DAYS)) {
      await Promise.all([go(i), new Promise((r) => setTimeout(r, STEP_MS))]);
      if (i === last) break;
    }
    if (run === playing) stop();
  }

  const timeline = new Timeline($("#tiempo"), days, (i) => { stop(); void go(i); });
  button.addEventListener("click", () => (button.textContent === "Detener" ? stop() : void play()));
  $("#acercar").addEventListener("click", () => view.zoom(0.82));
  $("#alejar").addEventListener("click", () => view.zoom(1.22));
  void startTrend($("#tendencia"), days, index.demo);
  document.body.classList.add("listo");

  if (matchMedia("(prefers-reduced-motion: reduce)").matches || new URLSearchParams(location.search).has("quieto")) {
    view.flyToPeru(0);
    await go(last);
  } else await play();
}

start().catch(() => {
  $("#titular").textContent = "No se pudieron cargar los datos del mar";
  $("#frescura").textContent = "Revisa tu conexión y vuelve a cargar la página.";
});
