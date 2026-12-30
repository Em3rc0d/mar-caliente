import "@fontsource-variable/archivo/wdth.css";
import "./style.css";
import { STOPS } from "./color";
import { ageInDays, freshness, LayerCache, limaToday, loadIndex, loadJson, DATA, type Index } from "./data";
import { FlatMap } from "./flatmap";
import { Globe, type View } from "./globe";
import { drawCard } from "./card";
import { anomalyAt, ending, facts, isPlace, pastSeries, place, PLACES, sentence, weekAround, type Normals, type PlaceId } from "./places";
import { longDate, nextDay, Timeline } from "./timeline";
import { startForecast, type Forecast } from "./forecast";
import { startRain } from "./rain";
import { startStory } from "./story";
import { startJourney } from "./viaje";
import { inYear, showOutlook, signed, startTrend, type Events, type Outlook } from "./trend";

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
    $("#sin3d").hidden = false;
    return new FlatMap(flat);
  }
}

function showFreshness(index: Index) {
  const { date } = index.latest, state = freshness(date, limaToday()), note = $("#frescura");
  note.dataset.state = state;
  if (index.generated_at) {
    const when = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "America/Lima" }).format(new Date(index.generated_at));
    $("#publicado").textContent = `Datos publicados aquí el ${when}, hora de Lima.`;
  }
  if (state === "ok") note.textContent = `Último dato: ${longDate(date)}.`;
  if (state === "late") note.textContent = `Último dato: ${longDate(date)}. La NOAA aún no publica datos más recientes.`;
  if (state === "stale") note.textContent = `Los datos se detuvieron el ${longDate(date)}, hace ${ageInDays(date, limaToday())} días. Se actualizarán cuando la NOAA vuelva a publicar.`;
}

async function start() {
  const index = await loadIndex(), { days } = index, layers = new LayerCache(), view = makeView();
  const last = days.length - 1, button = $<HTMLButtonElement>("#recorrer"), select = $<HTMLSelectElement>("#lugar");
  const query = new URLSearchParams(location.search), still = matchMedia("(prefers-reduced-motion: reduce)").matches || query.has("quieto");
  const wanted = days.findIndex((d) => d.date === query.get("fecha")), asks = query.get("lugar");
  let id: PlaceId = isPlace(asks) ? asks : "paita";
  let current = -1, asked = 0, playing = 0, normals: Normals | null = null, events: Events | null = null, setTrendPlace: ((id: PlaceId) => void) | null = null, setRainPlace: ((id: PlaceId) => void) | null = null;
  // Con WebGL la historia es el viaje en 3D; sin él, la escena dibujada cuenta lo mismo.
  let journey: ReturnType<typeof startJourney> | null = null, tellStory: ReturnType<typeof startStory> = () => {};
  try {
    if (view instanceof FlatMap) throw new Error("sin WebGL");
    journey = startJourney($("#viaje"), days, (d) => layers.get(d), still);
  } catch {
    document.body.classList.add("sin-viaje");
    tellStory = startStory($("#camino"), still);
  }

  $("#demo").hidden = !index.demo;
  showFreshness(index);
  $("#rampa").style.background = `linear-gradient(90deg, ${STOPS.filter(([v]) => v >= -4 || v === -3).map(([v, c]) => `${c} ${((v + 4) / 18) * 100}%`).join(", ")})`;
  select.append(...PLACES.map((p) => new Option(p.name, p.id)));

  const in1997 = (date: string) => {
    if (!events) return "–"; // aún cargando: no es lo mismo que no tener dato
    const e = events && pastSeries(events[1997], id), v = e ? weekAround(e, inYear(date, 1997)) : null;
    return v === null ? "Sin dato" : signed(v);
  };

  /** Escribe todo lo que depende del lugar y del día. */
  function tell() {
    if (current < 0) return;
    const day = days[current], v = anomalyAt(day, id), f = facts(day, id, normals);
    $("#cargando").hidden = true;
    $("#frase").hidden = false;
    $("#antes").textContent = `El mar frente ${place(id).to} `;
    const words = place(id).name.split(" "), tail = document.createElement("span");
    tail.className = "cola"; // la última palabra y la flecha no se separan
    tail.textContent = words.pop()!;
    $("#nombre").replaceChildren(words.length ? `${words.join(" ")} ` : "", tail);
    $("#final").textContent = ` ${ending(v).replace(" °C", "\u00a0°C")}`;
    document.title = `${sentence(id, v)} | Mar Caliente`;
    $("#fecha").textContent = longDate(day.date);
    tellStory(id, v, longDate(day.date));
    $("#etapa").hidden = day.stage === "final";
    $("#sst").textContent = normals ? f.sst : "–";
    $("#normal").textContent = normals ? f.normal : "–";
    $("#en1997").textContent = in1997(day.date);
    $("#alcance").textContent = id === "norte"
      ? "Promedio del mar entre 0° y 10° sur, la franja que usan los índices oficiales de El Niño costero. No representa toda la costa peruana."
      : `Promedio del mar hasta 50 km ${place(id).to === "al" ? "del" : "de"} ${place(id).name}. No es la temperatura de la playa.`;
  }

  function remember() {
    const q = new URLSearchParams({ lugar: id });
    if (current >= 0 && current !== last) q.set("fecha", days[current].date);
    if (query.has("quieto")) q.set("quieto", "");
    history.replaceState(null, "", `?${q}`);
  }

  function setPlace(next: PlaceId, ms: number) {
    id = next;
    select.value = id;
    view.goTo(place(id), ms);
    timeline.setPlace(id);
    journey?.setPlace(id);
    setTrendPlace?.(id);
    setRainPlace?.(id);
    tell();
  }

  async function go(i: number) {
    const ticket = ++asked, day = days[i];
    try {
      const layer = await layers.get(day);
      if (ticket !== asked) return;
      current = i;
      view.show(layer);
      timeline.set(i);
      tell();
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
    for (let i = 0; run === playing; i = nextDay(days, i, STEP_DAYS)) {
      await Promise.all([go(i), new Promise((r) => setTimeout(r, STEP_MS))]);
      if (i === last) break;
    }
    if (run === playing) stop();
    remember();
  }

  async function openCard() {
    const day = days[current], dialog = $<HTMLDialogElement>("#tarjeta"), image = $<HTMLImageElement>("#tarjeta img");
    const text = sentence(id, anomalyAt(day, id)), note = $("#tarjeta-nota");
    const url = `${location.origin}${location.pathname}?lugar=${id}&fecha=${day.date}`;
    const blob = await drawCard({ id, date: day.date, preliminary: day.stage !== "final", anomaly: anomalyAt(day, id), sst: facts(day, id, normals).sst, past: in1997(day.date), layer: await layers.get(day) });
    const file = new File([blob], `mar-caliente-${id}-${day.date}.png`, { type: "image/png" });
    URL.revokeObjectURL(image.src);
    image.src = URL.createObjectURL(blob);
    image.alt = `Tarjeta: ${text}. ${longDate(day.date)}.`;
    note.textContent = "";
    const download = $<HTMLAnchorElement>("#descargar"), send = $<HTMLButtonElement>("#enviar");
    download.href = image.src;
    download.download = file.name;
    send.hidden = !navigator.canShare?.({ files: [file] });
    send.onclick = () => navigator.share({ files: [file], text: `${text}. ${url}` }).catch(() => {});
    $("#copiar").onclick = async () => {
      try {
        await navigator.clipboard.writeText(url);
        note.textContent = "Enlace copiado.";
      } catch {
        note.textContent = `Copia este enlace: ${url}`;
      }
    };
    dialog.showModal();
  }

  const timeline = new Timeline($("#tiempo"), days, (i) => { stop(); void go(i).then(remember); });
  button.addEventListener("click", () => (button.textContent === "Detener" ? stop() : void play()));
  select.addEventListener("change", () => { setPlace(select.value as PlaceId, still ? 0 : 900); remember(); });
  $("#acercar").addEventListener("click", () => view.zoom(0.82));
  $("#alejar").addEventListener("click", () => view.zoom(1.22));
  for (const b of ["#compartir", ".avisar"]) $(b).addEventListener("click", () => openCard().catch(() => {
    $("#error").textContent = "No se pudo crear la tarjeta. Inténtalo otra vez.";
    $("#error").hidden = false;
  }));
  $("#cerrar").addEventListener("click", () => $<HTMLDialogElement>("#tarjeta").close());

  setPlace(id, still ? 0 : 1800);
  document.body.classList.add("listo");
  void loadJson<Normals>(`${DATA}normals.json`).then((n) => { normals = n; tell(); }, () => {});
  const outlook = loadJson<Outlook>(`${import.meta.env.BASE_URL}content/enfen.json`);
  outlook.then((o) => showOutlook($(".oficial"), o), () => {});
  void Promise.all([loadJson<Events>(`${DATA}events.json`), outlook]).then(
    ([e, official]) => {
      events = e;
      setTrendPlace = startTrend($("#tendencia"), days, e, official, index.demo);
      setTrendPlace(id);
      tell();
    },
  ).catch(() => ($("#tendencia-error").hidden = false));
  void loadJson<Forecast>(`${DATA}forecast.json`).then((f) => {
    startForecast($("#pronostico"), f, outlook, still, index.demo);
    journey?.setForecast(f);
  })
    .catch(() => ($("#pronostico-error").hidden = false));
  // La hoja de lluvia pesa medio mega: se pide solo cuando la persona se acerca a esa parte.
  const seen = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    seen.disconnect();
    startRain($("#lluvia"), still).then((set) => { setRainPlace = set; set(id); $("#lluvia-estado").hidden = true;
      // Safari no corrige el salto: si la lluvia creció por encima de donde la persona iba, se la lleva ahí otra vez.
      const target = location.hash && document.getElementById(location.hash.slice(1));
      if (target && !CSS.supports("overflow-anchor", "auto") && $("#lluvia").getBoundingClientRect().top < 0) target.scrollIntoView();
    },
      () => ($("#lluvia-estado").textContent = "No se pudo cargar el mapa de lluvia. Los avisos oficiales están en la página del Senamhi."));
  }, { rootMargin: "600px" });
  seen.observe($("#lluvia-estado"));
  await go(wanted >= 0 ? wanted : last);
  for (const b of ["#compartir", ".avisar"]) $<HTMLButtonElement>(b).disabled = current < 0;
}

start().catch(() => {
  $("#cargando").textContent = "No se pudieron cargar los datos del mar";
  $("#frescura").textContent = "Revisa tu conexión y vuelve a cargar la página.";
});
