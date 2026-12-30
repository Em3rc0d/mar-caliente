import { describe, expect, it } from "vitest";
import type { Day } from "./data";
import type { Forecast } from "./forecast";
import { blend } from "./mundo";
import { keyDays, locate, monthBars, shots } from "./viaje";

const day = (date: string) => ({ date }) as Day;

it("toma el primer día de cada mes del año y el último medido", () => {
  const days = ["2025-12-31", "2026-01-02", "2026-01-03", "2026-02-01", "2026-02-09"].map(day);
  expect(keyDays(days).map((d) => d.date)).toEqual(["2026-01-02", "2026-02-01", "2026-02-09"]);
  expect(keyDays(days.slice(0, 4)).map((d) => d.date)).toEqual(["2026-01-02", "2026-02-01"]);
});

describe("dónde va la historia", () => {
  const tops = [0, 3800, 5550, 7300];
  it("avanza dentro de la parte antes de viajar a la siguiente", () => {
    expect(locate(-50, tops, 1000)).toEqual({ step: 0, next: 0, inside: 0 });
    expect(locate(1400, tops, 1000)).toEqual({ step: 0, next: 0, inside: 0.5 });
    expect(locate(2800, tops, 1000)).toEqual({ step: 0, next: 0, inside: 1 });
    expect(locate(3799, tops, 1000).next).toBe(1);
    expect(locate(3800, tops, 1000)).toMatchObject({ step: 1, next: 0 });
  });
  it("en la última parte se queda", () => expect(locate(99999, tops, 1000)).toMatchObject({ step: 2, next: 0 }));
});

it("las columnas separan lo medido de lo que esperan los modelos", () => {
  const f = { issued: "2026-12", observed: { "2026-11": 5.7, "2026-12": 5.9 }, past: { "2026-12": [5, 4, 3, 2.6] }, band: { low: [4, 3, 2, 1.8], high: [6, 5, 4, 3.2] } } as unknown as Forecast;
  const bars = monthBars(f);
  expect(bars.map((b) => b.value)).toEqual([5.7, 5.9, 4, 3, 2.6]); // diciembre es el medido, no el esperado
  expect(bars.map((b) => b.low === undefined)).toEqual([true, true, false, false, false]);
  expect(bars.map((b) => b.tag)).toEqual([undefined, "dic +5,9", undefined, undefined, "mar +2,6"]);
});

it("la cámara pasa de una toma a otra sin saltos", () => {
  const all = shots({ lat: -5, lon: -81 }, { lat: -5, lon: -80.9 });
  expect(all).toHaveLength(7);
  for (let i = 1; i < all.length; i++) {
    expect(blend(all[i - 1], all[i], 0)).toEqual(all[i - 1]);
    expect(blend(all[i - 1], all[i], 1).span).toBeCloseTo(all[i].span, 9);
  }
});
