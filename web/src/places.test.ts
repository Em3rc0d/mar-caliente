import { describe, expect, it } from "vitest";
import { anomalyAt, facts, weekAround, isPlace, pastSeries, place, sentence } from "./places";
import type { Day } from "./data";

const day = { date: "2026-12-28", nino12: 5.4, coast: { paita: 8.76, ilo: null } } as unknown as Day;
const normals = { paita: Array(366).fill(20) };

describe("lugares", () => {
  it("lee el puerto o la franja norte", () => {
    expect(anomalyAt(day, "paita")).toBe(8.76);
    expect(anomalyAt(day, "norte")).toBe(5.4);
    expect(anomalyAt(day, "ilo")).toBeNull();
  });
  it("no presenta la franja 0°-10° sur como toda la costa peruana", () =>
    expect(place("norte").name).toBe("Ecuador y el norte del Perú"));
  it("rechaza lugares inventados en el enlace", () => {
    expect(isPlace("paita")).toBe(true);
    expect(isPlace("miraflores")).toBe(false);
    expect(isPlace("toString")).toBe(false);
  });
});

describe("frase", () => {
  it("concuerda con el artículo", () => {
    expect(sentence("callao", 6.43)).toBe("El mar frente al Callao está 6,4 °C más caliente de lo normal");
    expect(sentence("paita", 8.76)).toBe("El mar frente a Paita está 8,8 °C más caliente de lo normal");
  });
  it("frío, normal y sin dato", () => {
    expect(sentence("ilo", -1.2)).toContain("1,2 °C más frío de lo normal");
    expect(sentence("ilo", 0.04)).toContain("está como suele estar en esta fecha");
    expect(sentence("ilo", null)).toContain("no tiene dato para esta fecha");
  });
});

describe("temperatura en °C", () => {
  it("es normal más anomalía", () => expect(facts(day, "paita", normals)).toEqual({ sst: "28,8 °C", normal: "20,0 °C" }));
  it("sin referencia no inventa", () => expect(facts(day, "paita", null)).toEqual({ sst: "Sin dato", normal: "Sin dato" }));
});

it("los años anteriores usan la serie del mismo lugar", () => {
  const e = { start: "1997-01-01", series: [1], coast: { paita: [2] } };
  expect(pastSeries(e, "norte")!.series).toEqual([1]);
  expect(pastSeries(e, "paita")!.series).toEqual([2]);
  expect(pastSeries({ start: "1997-01-01", series: [1] }, "paita")).toBeNull();
});

describe("semana de otro año", () => {
  const e = { start: "1997-12-01", series: [1, 2, 3, 4, 5, 6, 7, null, null, null] };
  it("promedia siete días, no uno solo", () => expect(weekAround(e, "1997-12-04")).toBe(4));
  it("con menos de cinco días no da cifra", () => expect(weekAround(e, "1997-12-09")).toBeNull());
  it("no sale de la serie", () => expect(weekAround(e, "1996-01-01")).toBeNull());
});
