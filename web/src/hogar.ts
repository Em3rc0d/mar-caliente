import type { Day } from "./data";
import { place, PLACES, type PlaceId } from "./places";

/** Un distrito del Perú o una ciudad de la costa pacífica. `sea` es un puerto con historia, un punto de costa o nada. */
export type PortId = Exclude<PlaceId, "norte" | "mio">;
export interface Home { key: string; name: string; parent: string; zone: string; sea: PortId | number | null; lat: number; lon: number; alias?: string }
export interface PlaceList { points: [number, number][]; parents: string[]; places: [string, string, number, string, PortId | number | null, number, number, string?][] }
export interface CoastSeries { from: string; days: number; values: (number | null)[][] }

export const readHomes = (l: PlaceList): Home[] =>
  l.places.map(([key, name, parent, zone, sea, lat, lon, alias]) => ({ key, name, parent: l.parents[parent], zone, sea, lat, lon, alias }));

/** Sin tildes ni mayúsculas; la eñe también vale como ene. */
export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");

const SMALL = new Set(["de", "del", "la", "las", "los", "el", "y"]);
/** San Juan de Lurigancho también es SJL. */
export const initials = (name: string) => fold(name).split(" ").filter((w) => !SMALL.has(w)).map((w) => w[0]).join("");

export function search(homes: Home[], text: string, limit = 8): Home[] {
  const q = fold(text).replace(/,/g, "");
  if (q.length < 2) return [];
  const rank = (h: Home) => {
    const names = h.alias ? [fold(h.name), fold(h.alias)] : [fold(h.name)], parent = fold(h.parent).replace(/,/g, "");
    if (names.includes(q)) return parent.startsWith(q) ? 0 : 1; // la capital antes que sus tocayos
    if (q.length >= 3 && initials(h.name) === q) return h.zone === "L" ? 2 : 3;
    if (names.some((n) => n.startsWith(q))) return 4;
    if (names.some((n) => n.includes(` ${q}`))) return 5;
    if (names.some((n) => `${n} ${parent}`.startsWith(q)) || ` ${parent}`.includes(` ${q}`)) return 6;
    return 99;
  };
  return homes.map((h) => ({ h, r: rank(h) + (inPeru(h) ? 0 : 0.5) })).filter((x) => x.r < 99)
    .sort((a, b) => a.r - b.r || a.h.name.length - b.h.name.length || a.h.name.localeCompare(b.h.name)).slice(0, limit).map((x) => x.h);
}

export const inPeru = (h: Home) => h.zone.length === 1;

/** El puerto con historia desde 1982 más cercano; fuera del Perú o lejos del mar, la franja norte. */
export function pastOf(h: Home): PlaceId {
  if (h.sea === null || !inPeru(h)) return "norte";
  if (typeof h.sea === "string") return h.sea;
  return PLACES.filter((p) => p.id !== "norte").reduce((a, b) => (Math.abs(b.lat - h.lat) < Math.abs(a.lat - h.lat) ? b : a)).id;
}

/** La serie diaria de un punto de costa, por fecha. Los valores vienen en décimas. */
export function valuesAt(c: CoastSeries, point: number, days: Day[]): Map<string, number> {
  if (c.from !== days[0].date || c.days !== days.length) throw new Error("costa.json no corresponde a estos días");
  const out = new Map<string, number>();
  c.values[point].forEach((v, i) => { if (v !== null) out.set(days[i].date, v / 10); });
  return out;
}

export interface Advice { zones: Record<string, { title: string; items: [string, string][] }>; beach: string }
/** Servicios oficiales. Honduras y Nicaragua van sin enlace: no pudimos comprobar su página. */
const SERVICES: Record<string, [string, string]> = {
  EC: ["INAMHI, de Ecuador", "https://www.inamhi.gob.ec/"], CO: ["IDEAM, de Colombia", "https://www.ideam.gov.co/fenomeno-del-nino"], CL: ["Dirección Meteorológica de Chile", "https://www.meteochile.gob.cl/"],
  PA: ["IMHPA, de Panamá", "https://www.imhpa.gob.pa/"], CR: ["Instituto Meteorológico Nacional, de Costa Rica", "https://www.imn.ac.cr/"], SV: ["Ministerio de Medio Ambiente, de El Salvador", "https://www.snet.gob.sv/"],
  GT: ["INSIVUMEH, de Guatemala", "https://www.insivumeh.gob.gt/"], MX: ["Servicio Meteorológico Nacional, de México", "https://smn.conagua.gob.mx/"],
};

/** «Qué mirar» en la zona de la persona. Resume lo oficial; no calcula riesgo. */
export function showZone(root: HTMLElement, h: Home | null, advice: Advice | null, source: string) {
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  root.hidden = !h;
  if (!h) return;
  const foreign = !inPeru(h), service = SERVICES[h.zone], link = $<HTMLAnchorElement>(".oficial-pais"), z = advice?.zones[h.zone];
  $("h2").textContent = `Qué mirar en ${h.name}`;
  $(".avisos-pe").hidden = foreign;
  link.hidden = !service;
  if (service) [link.textContent, link.href] = service;
  $(".zona-titulo").textContent = foreign ? "El mismo océano, otros efectos" : z?.title ?? "";
  $(".mirar").replaceChildren(...(foreign || !advice ? [] : [...(z?.items ?? []), ...(h.sea === null ? [] : [["Playa", advice.beach]])]).map(([name, text]) => {
    const box = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = name;
    dd.textContent = text;
    box.append(dt, dd);
    return box;
  }));
  $(".nota").textContent = foreign
    ? "Los avisos que resumimos son del Perú. Lo que El Niño puede causar donde vives lo informa el servicio oficial de tu país."
    : advice ? `Resumen del ${source}. Habla de toda la zona, no de tu calle: aquí no calculamos el riesgo de ${h.name}.` : "No se pudo cargar el resumen oficial. Vuelve a cargar la página en un momento.";
}

/** Buscador «¿Dónde vives?». La lista se descarga cuando la persona empieza a usarlo. */
export function startSearch(root: HTMLElement, load: () => Promise<Home[]>, pick: (h: Home) => void) {
  const input = root.querySelector<HTMLInputElement>("input")!, box = root.querySelector<HTMLElement>("[role=listbox]")!, state = root.querySelector<HTMLElement>("[role=status]")!;
  let homes: Home[] = [], found: Home[] = [], at = -1;
  const close = () => { box.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); at = -1; };
  function mark(i: number) {
    at = i;
    [...box.children].forEach((e, k) => e.setAttribute("aria-selected", String(k === i)));
    input.setAttribute("aria-activedescendant", `opcion-${i}`);
    box.children[i].scrollIntoView({ block: "nearest" });
  }
  function choose(h: Home) {
    input.value = "";
    state.textContent = "";
    input.blur(); // en el celular también baja el teclado
    close();
    pick(h);
  }
  async function look() {
    if (!homes.length) {
      try { homes = await load(); } catch { state.textContent = "No se pudo cargar la lista de lugares. Revisa tu conexión y escribe otra vez."; return; }
    }
    const q = fold(input.value);
    found = search(homes, q);
    box.replaceChildren(...found.map((h, i) => {
      const o = document.createElement("li"), b = document.createElement("strong"), s = document.createElement("span");
      o.id = `opcion-${i}`;
      o.setAttribute("role", "option");
      o.setAttribute("aria-selected", "false");
      b.textContent = h.alias && fold(h.alias).startsWith(q) && !fold(h.name).startsWith(q) ? `${h.alias} (${h.name})` : h.name;
      s.textContent = h.parent;
      o.append(b, s);
      o.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") e.preventDefault(); }); // no perder el foco antes del clic
      o.addEventListener("click", () => choose(h));
      return o;
    }));
    at = -1;
    input.removeAttribute("aria-activedescendant");
    box.hidden = !found.length;
    input.setAttribute("aria-expanded", String(!!found.length));
    state.textContent = q.length >= 2 && !found.length ? "No lo encontramos. Están los distritos del Perú y las ciudades de la costa pacífica, de México al norte de Chile." : "";
  }
  input.addEventListener("input", () => void look());
  if (input.value) void look(); // escribió mientras cargaba la página
  input.addEventListener("focus", () => void load().then((h) => { homes = h; }, () => {}));
  root.addEventListener("focusout", (e) => { if (!root.contains(e.relatedTarget as Node | null)) setTimeout(() => { if (!root.contains(document.activeElement)) close(); }, 150); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") return close();
    if (!found.length || box.hidden) return;
    if (e.key === "ArrowDown") { e.preventDefault(); mark((at + 1) % found.length); }
    if (e.key === "ArrowUp") { e.preventDefault(); mark(at <= 0 ? found.length - 1 : at - 1); }
    if (e.key === "Enter") { e.preventDefault(); choose(found[Math.max(0, at)]); }
  });
}

export const portName = (h: Home) => (typeof h.sea === "string" ? place(h.sea).name : null);
