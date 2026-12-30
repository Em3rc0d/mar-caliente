import { css } from "./color";
import type { Day } from "./data";
import { anomalyAt, sentence, type PlaceId } from "./places";

const utc = (date: string) => new Date(`${date}T12:00:00Z`);
export const longDate = (date: string) =>
  new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(utc(date));
const offset = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** Índice del primer día con dato a `step` días o más; el último si no hay. */
export function nextDay(days: Day[], i: number, step: number): number {
  const j = days.findIndex((d, k) => k > i && offset(days[i].date, d.date) >= step);
  return j < 0 ? days.length - 1 : j;
}

/** Índice del día con dato más cercano a una posición del calendario. */
export function nearest(days: Day[], pos: number): number {
  let best = 0;
  days.forEach((d, i) => {
    if (Math.abs(offset(days[0].date, d.date) - pos) < Math.abs(offset(days[0].date, days[best].date) - pos)) best = i;
  });
  return best;
}

export class Timeline {
  private input: HTMLInputElement;
  private i = 0;
  private canvas: HTMLCanvasElement;
  private place: PlaceId = "norte";

  constructor(root: HTMLElement, private days: Day[], onPick: (i: number) => void) {
    const span = offset(days[0].date, days[days.length - 1].date);
    this.canvas = root.querySelector("canvas")!;
    this.canvas.width = span + 1;
    this.canvas.height = 1;
    const months = root.querySelector(".months")!;
    for (let m = new Date(utc(days[0].date)); m <= utc(days[days.length - 1].date); m.setUTCMonth(m.getUTCMonth() + 1, 1)) {
      const label = document.createElement("span");
      label.textContent = new Intl.DateTimeFormat("es-PE", { month: "short", timeZone: "UTC" }).format(m).replace(".", "");
      label.style.left = `${(offset(days[0].date, m.toISOString().slice(0, 10)) / (span + 1)) * 100}%`;
      months.append(label);
    }
    this.input = root.querySelector("input")!;
    this.input.max = String(span);
    this.input.addEventListener("input", () => {
      const pos = Number(this.input.value), going = Math.sign(pos - this.pos(this.i));
      let i = nearest(days, pos);
      if (i === this.i && going) i = Math.max(0, Math.min(days.length - 1, i + going)); // cruza los huecos con el teclado
      onPick(i);
    });
  }

  setPlace(id: PlaceId) {
    this.place = id;
    const ctx = this.canvas.getContext("2d")!; // los huecos quedan transparentes y se ve el rayado de fondo
    ctx.clearRect(0, 0, this.canvas.width, 1);
    for (const d of this.days) {
      const v = anomalyAt(d, id);
      if (v === null) continue;
      ctx.fillStyle = css(v);
      ctx.fillRect(offset(this.days[0].date, d.date), 0, 1, 1);
    }
  }

  private pos = (i: number) => offset(this.days[0].date, this.days[i].date);

  set(i: number) {
    this.i = i;
    this.input.value = String(this.pos(i));
    this.input.setAttribute("aria-valuetext", `${longDate(this.days[i].date)}: ${sentence(this.place, anomalyAt(this.days[i], this.place))}`);
    this.input.style.setProperty("--at", `${(this.pos(i) / Math.max(1, Number(this.input.max))) * 100}%`);
  }
}
