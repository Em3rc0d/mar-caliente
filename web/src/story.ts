import { Scene, STEPS, type Mode } from "./scene";
import { ending, place, type PlaceId } from "./places";

type Text = { title: string; body: string };

/** Texto de cada paso. Solo el paso 1 usa datos del día; el resto explica. */
export function storyText(step: number, mode: Mode, covered: boolean, now: { id: PlaceId; anomaly: number | null; date: string }): Text {
  if (mode === "nino") {
    const p = place(now.id);
    return [
      { title: "Todo empieza en el mar", body: `${now.date}: el mar frente ${p.to} ${p.name} ${ending(now.anomaly)}. ${now.anomaly !== null && now.anomaly >= 1 ? "La franja de color muestra ese calor." : "La escena muestra lo que pasa cuando el mar se calienta mucho."}` },
      { title: "El agua tibia se evapora más", body: "El vapor sube con el aire. No se ve a simple vista: aquí lo dibujamos con líneas blancas." },
      { title: "Arriba se enfría y se condensa", body: "Mira la lupa: el vapor se junta en gotitas sobre partículas diminutas del aire. Millones de gotitas forman la nube." },
      { title: "El viento la trae y llueve", body: "La nube avanza hacia la costa y los cerros. Las gotas se juntan, pesan y caen. El mar tibio lo favorece, pero también hacen falta viento y atmósfera propicios." },
      covered
        ? { title: "Balde tapado, criadero cerrado", body: "El zancudo ya no entra a poner huevos. Antes de tapar, escobilla las paredes: los huevos se pegan ahí y resisten secos por meses." }
        : { title: "El agua queda y cría zancudos", body: "Lluvia, baldes y llantas dejan agua quieta. De huevo a zancudo adulto pasan entre 7 y 10 días. Prueba a tapar el balde." },
    ][step];
  }
  return [
    { title: "Un mar frío", body: "Frente a gran parte del Perú el mar suele ser frío, porque sube agua del fondo." },
    { title: "Sube menos vapor", body: "Sobre agua fría hay menos evaporación y el aire casi no sube." },
    { title: "Una nube baja y delgada", body: "Es el cielo gris de Lima en invierno. Las gotas quedan muy pequeñas." },
    { title: "Garúa, casi nunca aguacero", body: "Por eso gran parte de la costa es desierto. En Tumbes y Piura sí suele llover algo en verano." },
    covered
      ? { title: "Balde tapado, criadero cerrado", body: "Taparlo sirve todo el año, llueva o no." }
      : { title: "Puede haber dengue sin lluvia", body: "Basta un balde destapado con agua guardada. Por eso el mar no explica todo el dengue." },
  ][step];
}

export function startStory(root: HTMLElement, still: boolean) {
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const scene = new Scene($("canvas")), steps = $(".pasos"), cover = $<HTMLButtonElement>(".tapar"), pause = $<HTMLButtonElement>(".pausa");
  const next = $<HTMLButtonElement>(".siguiente"), modes = root.querySelectorAll<HTMLButtonElement>("[data-modo]");
  let now: { id: PlaceId; anomaly: number | null; date: string } = { id: "paita", anomaly: null, date: "" }, wants = !still, visible = false;

  steps.append(...STEPS.map((name, i) => {
    const li = document.createElement("li"), b = document.createElement("button");
    b.textContent = `${i + 1}. ${name}`;
    b.addEventListener("click", () => show({ step: i }));
    li.append(b);
    return li;
  }));

  function run() {
    if (wants && visible) scene.start(); else scene.stop();
    pause.textContent = wants ? "Pausar" : "Animar";
  }

  function show(change: Parameters<Scene["set"]>[0]) {
    scene.set("step" in change && change.step !== 4 ? { ...change, covered: false } : change);
    const { title, body } = storyText(scene.step, scene.mode, scene.covered, now);
    $(".relato h3").textContent = title;
    $(".relato p").textContent = body;
    steps.querySelectorAll("button").forEach((b, i) => (i === scene.step ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current")));
    modes.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === scene.mode)));
    cover.hidden = scene.step !== 4;
    cover.textContent = scene.covered ? "Destapar el balde" : "Tapar el balde";
    next.textContent = scene.step === 4 ? "Volver al mar" : `Sigue: ${STEPS[scene.step + 1].toLowerCase()}`;
  }

  modes.forEach((b) => b.addEventListener("click", () => show({ mode: b.dataset.modo as Mode })));
  next.addEventListener("click", () => show({ step: (scene.step + 1) % 5 }));
  cover.addEventListener("click", () => show({ covered: !scene.covered }));
  pause.addEventListener("click", () => { wants = !wants; run(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe($("canvas"));
  show({});
  run();
  return (id: PlaceId, anomaly: number | null, date: string) => { now = { id, anomaly, date }; show({ anomaly }); };
}
