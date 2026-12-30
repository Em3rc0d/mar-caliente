import { expect, test } from "vitest";
import { addMonths, monthPosition, review, story, verdict, type Forecast } from "./forecast";

const flat = (v: number) => Array(9).fill(v) as number[];
const f: Forecast = {
  issued: "2026-12", observed: { "2026-07": 3.6, "2026-10": 5.2, "2026-11": 5.7, "2026-12": 5.92 }, partial: { month: "2026-12", until: "2026-12-28" },
  past: { "2026-07": [3.2, 3.4, 3.4, 3.4, 3.5, 3.6, 3.3, 2.8, 2.6], "2026-10": flat(5.8), "2026-12": [5, 4, 3.1, 2.6, 2.6, 2.6, 2.1, 1.3, 0.7] },
  band: { low: flat(1.8), high: flat(3.1) }, models: 5, scenarios: 92,
  skill: { lead: 3, since: "2018-04", hot_from: 1.5, calm: { n: 80, error: 0.6, short: 30, years: ["2018"] }, hot: { n: 17, error: 1.4, short: 17, years: ["2023", "2026"] } },
};

test("suma meses", () => expect([addMonths("2026-12", 3), addMonths("2026-01", 11)]).toEqual(["2027-03", "2026-12"]));

test("la respuesta sale de los datos y advierte solo cuando toca", () => {
  expect(verdict(f).title).toBe("Los modelos esperan que el mar se enfríe, pero tómalo con cuidado");
  expect(verdict(f).body.replaceAll("\u00a0", " ")).toBe("En diciembre, el mar del norte va en +5,9 °C sobre lo normal. Para marzo de 2027 esperan +2,6 °C. En los meses de mar muy caliente (+1,5 °C o más), se quedaron cortos 17 de 17 veces.");
  expect(verdict({ ...f, observed: { "2026-12": 0.2 } }).title).toBe("Los modelos esperan que el mar se caliente más");
  expect(verdict({ ...f, observed: { "2026-12": 2.5 }, skill: { ...f.skill, hot: { ...f.skill.hot, n: 3, short: 3 } } }).title).toBe("Los modelos esperan que el mar siga parecido");
});

test("el repaso distingue mes a medias, corto, pasado y último", () => {
  expect(review(f, "2026-07")).toBe("En julio esperaban +3,6 °C para diciembre. Hasta el 28 va en +5,9 °C. Se quedó corto por 2,3 °C.");
  expect(review(f, "2026-10")).toContain("Casi acertó.");
  expect(review({ ...f, partial: null, past: { ...f.past, "2026-10": flat(7) } }, "2026-10")).toContain("Fue +5,9 °C. Se pasó por 1,1 °C.");
  expect(review(f, "2026-12")).toContain("8 de cada 10 escenarios quedan entre +1,8 °C y +3,1 °C");
});

test("la historia dice de dónde a dónde fue el mar y si el mes va a medias", () => {
  expect(story(f)).toBe("Pasó de +3,6 °C en julio de 2026 a +5,9 °C en diciembre de 2026, hasta el 28. El cero es lo normal.");
  expect(story({ ...f, partial: null })).not.toContain("hasta el");
});

test("ubica fechas en el eje de meses, también al cambiar de año", () => {
  expect(monthPosition("2026-01-01", "2026-01")).toBe(-0.5);
  expect(monthPosition("2027-04-01", "2026-01")).toBe(14.5);
  expect(monthPosition("2026-12-14", "2026-02")).toBeCloseTo(9.92, 2);
});
