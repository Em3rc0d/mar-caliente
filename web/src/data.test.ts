import { describe, expect, it, vi } from "vitest";
import { ageInDays, freshness, LayerCache, limaToday, type Index } from "./data";
import { nextDay, longDate, headline } from "./timeline";
import { colorAt, byteToAnomaly } from "./color";

const day = (date: string, layer = `layers/${date}.png`) =>
  ({ date, stage: "preliminary", layer, nino12: 6.4, coast: {} }) as Index["days"][number];

describe("antigüedad del dato", () => {
  it.each([[28, "ok"], [26, "ok"], [25, "late"], [22, "late"], [21, "stale"]])("día %i", (d, want) => {
    expect(freshness(`2026-12-${d}`, "2026-12-29")).toBe(want);
  });
  it("usa la fecha de Lima, no la UTC", () => {
    expect(limaToday(new Date("2026-12-30T03:26:00Z"))).toBe("2026-12-29");
    expect(ageInDays("2026-12-21", "2026-12-29")).toBe(8);
  });
});

describe("huecos", () => {
  const days = [day("2026-12-08"), day("2026-12-09"), day("2026-12-12")];
  it("salta los días que faltan", () => expect(nextDay(days, 1, 1)).toBe(2));
  it("siempre termina en el último", () => expect(nextDay(days, 0, 7)).toBe(2));
  it("dice la fecha real", () => expect(longDate("2026-12-12")).toBe("12 de diciembre de 2026"));
});

describe("titular", () => {
  it("más caliente", () => expect(headline(6.41)).toBe("El mar frente al norte del Perú está 6,4 °C más caliente de lo normal"));
  it("más frío", () => expect(headline(-0.84)).toContain("0,8 °C más frío de lo normal"));
  it("casi normal", () => expect(headline(0.04)).toBe("El mar frente al norte del Perú está como suele estar en esta fecha"));
});

describe("color", () => {
  it("sin dato es transparente", () => expect(colorAt(0)[3]).toBe(0));
  it("128 es normal", () => expect(byteToAnomaly(128)).toBeCloseTo(0));
  it("la escala llega a los valores vistos en Paita (+11 °C)", () => expect(byteToAnomaly(255)).toBeGreaterThan(12.7));
  it("lo caliente se distingue de lo frío", () => expect(colorAt(230)).not.toEqual(colorAt(26)));
});

describe("capas", () => {
  const idx = (l: string): Index => ({ latest: { date: "2026-12-09", stage: "final" }, missing: [], days: [day("2026-12-09", l)] });
  it("si la capa fue reemplazada, recarga el índice una sola vez", async () => {
    const reload = vi.fn(async () => idx("nueva.png"));
    const read = vi.fn(async (u: string) => { if (u !== "nueva.png") throw new Error("404"); return "ok" as never; });
    expect(await new LayerCache(read, reload).get(day("2026-12-09", "vieja.png"))).toBe("ok");
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("si sigue fallando, no insiste", async () => {
    const reload = vi.fn(async () => idx("tampoco.png"));
    const read = vi.fn(async () => { throw new Error("404"); });
    const c = new LayerCache(read as never, reload);
    await expect(c.get(day("2026-12-09", "vieja.png"))).rejects.toThrow();
    await expect(c.get(day("2026-12-09", "vieja.png"))).rejects.toThrow();
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("guarda 30 capas como máximo", async () => {
    const c = new LayerCache((async () => ({ close() {} })) as never, async () => idx("x"));
    for (let i = 0; i < 40; i++) await c.get(day("2026-01-01", `${i}.png`));
    expect(c.size).toBe(30);
  });
});
