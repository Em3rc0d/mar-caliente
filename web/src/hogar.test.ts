import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { Day } from "./data";
import { initials, inPeru, pastOf, readHomes, search, valuesAt, type PlaceList } from "./hogar";
import { anomalyAt, facing, hasPast, sentence, setMine } from "./places";

const list = JSON.parse(readFileSync(new URL("../public/lugares.json", import.meta.url), "utf8")) as PlaceList, homes = readHomes(list);
const first = (q: string) => search(homes, q)[0], key = (k: string) => homes.find((h) => h.key === k)!;
const day = (date: string, callao: number) => ({ date, nino12: 5, coast: { callao } }) as unknown as Day;
afterEach(() => setMine(null));

describe("buscar dónde vives", () => {
  it.each([["sjl", "San Juan de Lurigancho"], ["chorrillos", "Chorrillos"], ["VMT", "Villa María del Triunfo"], ["villa maria del", "Villa María del Triunfo"], ["  MÁNCORA ", "Máncora"], ["breña", "Breña"], ["brena", "Breña"], ["cusco", "Cusco"], ["guayaquil", "Guayaquil"]])("%s → %s", (q, name) => expect(first(q).name).toBe(name));
  it("encuentra por el nombre que usa la gente", () => expect(first("talara").key).toBe("200701"));
  it("no inventa lugares y pide dos letras", () => { expect(search(homes, "zzzz")).toEqual([]); expect(search(homes, "s")).toEqual([]); expect(search(homes, "san").length).toBe(8); });
  it("saca las iniciales", () => expect(initials("Villa María del Triunfo")).toBe("vmt"));
  it("tiene los distritos del Perú, sin claves repetidas", () => {
    expect(homes.filter(inPeru).length).toBeGreaterThan(1870);
    expect(new Set(homes.map((h) => h.key)).size).toBe(homes.length);
    for (const h of homes) if (typeof h.sea === "number") expect(list.points[h.sea]).toHaveLength(2);
  });
});

describe("el mar de cada lugar", () => {
  it("usa el puerto cercano, un punto de costa o nada", () => {
    expect(key("150132").sea).toBe("callao");
    expect(typeof key("ec-guayaquil").sea).toBe("number");
    expect(key("080101").sea).toBeNull();
    expect([pastOf(key("150132")), pastOf(key("ec-guayaquil")), pastOf(key("080101"))]).toEqual(["callao", "norte", "norte"]);
  });
  it("con puerto hereda sus datos", () => {
    setMine({ name: "Comas", lat: -12, lon: -77, port: "callao", values: null });
    expect(anomalyAt(day("2026-12-01", 6.64), "mio")).toBe(6.64);
    expect([hasPast("mio"), facing("mio"), facing("callao")]).toEqual([true, "más cercano a Comas", "frente al Callao"]);
  });
  it("con punto lee la serie, respeta los huecos y no muestra lo que no tiene", () => {
    const days = [day("2026-12-01", 1), day("2026-12-02", 1)], values = valuesAt({ from: "2026-12-01", days: 2, values: [[47, null]] }, 0, days);
    setMine({ name: "Guayaquil", lat: -2.2, lon: -80, port: null, values });
    expect(days.map((d) => anomalyAt(d, "mio"))).toEqual([4.7, null]);
    expect(hasPast("mio")).toBe(false);
    expect(sentence("mio", 4.7)).toBe("El mar más cercano a Guayaquil está 4,7 °C más caliente de lo normal");
  });
  it("rechaza una serie de otros días", () => expect(() => valuesAt({ from: "2025-01-01", days: 1, values: [[1]] }, 0, [day("2026-12-01", 1)])).toThrow());
});
