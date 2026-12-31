import type { Day } from "./data";
import { valueOn, type EventSeries } from "./trend";

/** Seis puertos y la franja que usan los índices oficiales (Niño 1+2). */
export const PLACES = [
  { id: "tumbes", name: "Tumbes", to: "a", lat: -3.5, lon: -80.6 },
  { id: "paita", name: "Paita", to: "a", lat: -5.09, lon: -81.2 },
  { id: "chimbote", name: "Chimbote", to: "a", lat: -9.08, lon: -78.65 },
  { id: "callao", name: "Callao", to: "al", lat: -12.06, lon: -77.2 },
  { id: "pisco", name: "Pisco", to: "a", lat: -13.71, lon: -76.3 },
  { id: "ilo", name: "Ilo", to: "a", lat: -17.64, lon: -71.4 },
  { id: "norte", name: "Ecuador y el norte del Perú", to: "a", lat: -5, lon: -85 },
] as const;
export type PlaceId = (typeof PLACES)[number]["id"] | "mio";
export interface Place { id: PlaceId; name: string; to: string; lat: number; lon: number }

/** El mar más cercano a donde vive la persona: un puerto conocido o la serie de un punto de costa. */
export interface Mine { name: string; lat: number; lon: number; port: PlaceId | null; values: Map<string, number> | null }
let mine: Mine | null = null;
export const setMine = (m: Mine | null) => { mine = m; };
/** Con qué nombre están sus datos en index.json, normals.json y events.json. */
const source = (id: PlaceId): PlaceId | null => (id === "mio" ? mine?.port ?? null : id);
export const hasPast = (id: PlaceId) => source(id) !== null;
export type Normals = Partial<Record<PlaceId, (number | null)[]>>;

export const place = (id: PlaceId): Place => (id === "mio" ? { id, name: mine!.name, to: "a", lat: mine!.lat, lon: mine!.lon } : PLACES.find((p) => p.id === id)!);
/** «frente a Paita», «frente al Callao» o «más cercano a Comas». */
export const facing = (id: PlaceId) => (id === "mio" ? `más cercano a ${place(id).name}` : `frente ${place(id).to} ${place(id).name}`);
export const isPlace = (id: string | null): id is Exclude<PlaceId, "mio"> => PLACES.some((p) => p.id === id);

export function anomalyAt(day: Day, id: PlaceId): number | null {
  const from = source(id);
  return (from === null ? mine?.values?.get(day.date) : from === "norte" ? day.nino12 : day.coast[from]) ?? null;
}

export const degrees = (v: number) =>
  new Intl.NumberFormat("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(v));

/** Final de la frase; el lugar va aparte porque es el selector. */
export function ending(v: number | null): string {
  if (v === null) return "no tiene dato para esta fecha";
  if (Math.abs(v) < 0.05) return "está como suele estar en esta fecha";
  return `está ${degrees(v)} °C más ${v > 0 ? "caliente" : "frío"} de lo normal`;
}

export const sentence = (id: PlaceId, v: number | null) => `El mar ${facing(id)} ${ending(v)}`;

/** 0-365 con el 29 de febrero siempre en 59, igual que en Python. */
const dayOfYear = (date: string) => Math.round((Date.parse(`2000${date.slice(4)}`) - Date.parse("2000-01-01")) / 86_400_000);

export function facts(day: Day, id: PlaceId, normals: Normals | null) {
  const normal = normals?.[source(id) ?? "mio"]?.[dayOfYear(day.date)] ?? null, anomaly = anomalyAt(day, id);
  const show = (v: number | null) => (v === null ? "Sin dato" : `${v < 0 ? "−" : ""}${degrees(v)} °C`);
  return { sst: show(normal === null || anomaly === null ? null : normal + anomaly), normal: show(normal) };
}

export function pastSeries(e: EventSeries, id: PlaceId): EventSeries | null {
  const from = source(id);
  if (from === "norte") return e;
  const series = from ? e.coast?.[from] : null;
  return series ? { start: e.start, series } : null;
}

/** Promedio de los siete días centrados en la fecha. Un solo día de otro año es demasiado variable. */
export function weekAround(e: EventSeries, date: string): number | null {
  const near = [-3, -2, -1, 0, 1, 2, 3].map((k) => valueOn(e, new Date(Date.parse(date) + k * 86_400_000).toISOString().slice(0, 10)));
  const ok = near.filter((v): v is number => v !== null);
  return ok.length < 5 ? null : ok.reduce((a, b) => a + b, 0) / ok.length;
}
