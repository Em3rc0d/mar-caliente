import { expect, test } from "vitest";
import { byteToRain, hourLabel, lagHours, rainColor, type RainMeta } from "./rain";
import { storyText } from "./story";

const now = { id: "paita" as const, anomaly: 8.8, date: "28 de diciembre de 2026" };

test("el paso del mar usa el dato y el lugar reales", () => {
  expect(storyText(0, "nino", false, now).body).toContain("frente a Paita está 8,8 °C más caliente de lo normal");
  expect(storyText(0, "nino", false, { ...now, anomaly: null }).body).toContain("no tiene dato para esta fecha");
  expect(storyText(0, "nino", false, { ...now, anomaly: -2 }).body).not.toContain("franja de color");
});

test("ningún paso promete dengue ni calcula riesgo", () => {
  for (const mode of ["nino", "normal"] as const) for (let i = 0; i < 5; i++) for (const c of [true, false])
    expect(storyText(i, mode, c, now).body).not.toMatch(/riesgo|habrá dengue|\d+ casos/i);
  expect(storyText(4, "normal", false, now).body).toContain("no explica todo el dengue");
});

test("la lluvia se lee igual que en Python", () => {
  expect(byteToRain(1, 100)).toBe(0);
  expect(byteToRain(128, 100)).toBeCloseTo(25);
  expect(byteToRain(255, 100)).toBe(100);
  expect(rainColor(0.1)[3]).toBe(0);
  expect(rainColor(3)).toEqual([47, 127, 168, 255]);
  expect(rainColor(500)).toEqual([11, 7, 48, 255]);
});

test("las horas van en hora de Lima y se dice el retraso", () => {
  expect(hourLabel("2026-12-27T03:00Z", 0)).toBe("sábado, 26 de diciembre, de 22:00 a 23:00");
  expect(hourLabel("2026-12-27T03:00Z", 1)).toBe("sábado, 26 de diciembre, de 23:00 a 00:00");
  const m = { start: "2026-12-27T03:00Z", hours: 72 } as RainMeta;
  expect(lagHours(m, Date.parse("2026-12-30T18:00Z"))).toBe(15);
});
