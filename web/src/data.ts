export type Stage = "preliminary" | "final";
export interface Day {
  date: string;
  stage: Stage;
  layer: string;
  nino12: number;
  coast: Record<string, number | null>;
}
export interface Index {
  latest: { date: string; stage: Stage };
  missing: string[];
  days: Day[];
  generated_at?: string;
  demo?: boolean;
}

export const DATA = `${import.meta.env.BASE_URL}datos/`;
const MAX_LAYERS = 30;
const DAY_MS = 86_400_000;

export const limaToday = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(now);

export const ageInDays = (date: string, today: string) =>
  Math.round((Date.parse(today) - Date.parse(date)) / DAY_MS);

export function freshness(latest: string, today: string): "ok" | "late" | "stale" {
  const age = ageInDays(latest, today);
  return age <= 3 ? "ok" : age <= 7 ? "late" : "stale";
}

export async function loadIndex(): Promise<Index> {
  const r = await fetch(`${DATA}index.json`, { cache: "no-cache" });
  if (!r.ok) throw new Error(`index.json: ${r.status}`);
  const index = (await r.json()) as Index;
  if (!index.days.length) throw new Error("index.json no tiene días");
  return index;
}

/** JSON complementario: un reintento y luego falla. */
export async function loadJson<T>(url: string, retries = 1): Promise<T> {
  try {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return (await r.json()) as T;
  } catch (error) {
    if (!retries) throw error;
    await new Promise((done) => setTimeout(done, 1500));
    return loadJson<T>(url, retries - 1);
  }
}

export async function readLayer(layer: string): Promise<ImageBitmap> {
  const r = await fetch(DATA + layer);
  if (!r.ok) throw new Error(`${layer}: ${r.status}`);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}

/** Una capa puede haber sido reemplazada por su versión final: se recarga el índice una vez. */
export class LayerCache {
  private cache = new Map<string, Promise<ImageBitmap>>();
  private fresh: Promise<Index> | null = null;

  constructor(
    private read: (layer: string) => Promise<ImageBitmap> = readLayer,
    private reload: () => Promise<Index> = loadIndex,
  ) {}

  get size() {
    return this.cache.size;
  }

  get(day: Day): Promise<ImageBitmap> {
    const hit = this.cache.get(day.layer);
    if (hit) {
      this.cache.delete(day.layer);
      this.cache.set(day.layer, hit);
      return hit;
    }
    const job = this.read(day.layer).catch(async (error) => {
      this.fresh ??= this.reload();
      const now = (await this.fresh).days.find((d) => d.date === day.date);
      if (!now || now.layer === day.layer) throw error;
      return this.read(now.layer);
    });
    job.catch(() => this.cache.delete(day.layer));
    this.cache.set(day.layer, job);
    if (this.cache.size > MAX_LAYERS) this.cache.delete(this.cache.keys().next().value!);
    return job;
  }
}
