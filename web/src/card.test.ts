import { expect, it } from "vitest";
import { cardLines } from "./card";

it("la tarjeta siempre lleva lugar, valor, fecha, estado y fuente", () => {
  const t = cardLines({ id: "paita", date: "2026-12-28", preliminary: true, anomaly: 8.76, sst: "", past: "", layer: null as never });
  expect(t.title).toBe("El mar frente a Paita está 8,8 °C más caliente de lo normal");
  expect(t.date).toBe("28 de diciembre de 2026, dato preliminar");
  expect(t.source).toContain("NOAA OISST");
  expect(t.link).toBe("mar-caliente.pages.dev");
});
