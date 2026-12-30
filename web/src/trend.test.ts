import { describe, expect, it } from "vitest";
import { inYear, lasted, phaseOn, precedent, readout, valueOn, type EventSeries, type Outlook } from "./trend";

const e1997: EventSeries = { start: "1997-12-30", series: [4.1, null, 4.3] };
const outlook = { phases: [
  { from: "2026-12-14", to: "2027-03-31", label: "Extraordinario" },
  { from: "2027-04-01", to: "2027-05-31", label: "Fuerte" },
] } as Outlook;

describe("misma fecha en otro evento", () => {
  it("2027 equivale al segundo año", () => {
    expect(inYear("2027-01-08", 1997)).toBe("1998-01-08");
    expect(inYear("2026-12-29", 1982)).toBe("1982-12-29");
    expect(inYear("2027-03-01", 2016)).toBe("2017-03-01");
  });
  it("lee el valor de esa fecha y respeta los huecos", () => {
    expect(valueOn(e1997, "1997-12-30")).toBe(4.1);
    expect(valueOn(e1997, "1997-12-31")).toBeNull();
    expect(valueOn(e1997, "1998-01-01")).toBe(4.3);
    expect(valueOn(e1997, "1998-01-02")).toBeNull();
    expect(valueOn(e1997, "1997-01-01")).toBeNull();
  });
});

describe("lectura de un día", () => {
  const seen = new Map([["2026-12-21", 6.4]]);
  it("un día medido", () => expect(readout("2026-12-21", seen, "2026-12-29").now).toBe("+6,4 °C"));
  it("un día pasado sin dato", () => expect(readout("2026-12-25", seen, "2026-12-29").now).toBe("Sin dato todavía"));
  it("un día futuro nunca muestra una cifra", () => expect(readout("2027-01-08", seen, "2026-12-29").now).toBe("Aún no ocurre"));
});

describe("perspectiva oficial", () => {
  it("usa la fase del Enfen", () => expect(phaseOn(outlook, "2027-04-10")).toBe("Fuerte"));
  it("no rellena lo que el Enfen no dice", () => expect(phaseOn(outlook, "2027-06-10")).toBeNull());
});

describe("cuánto duró un Niño pasado", () => {
  const year = (v: (m: number) => number): EventSeries => ({ start: "1998-01-01", series: Array.from({ length: 243 }, (_, i) => v(new Date(Date.UTC(1998, 0, 1 + i)).getUTCMonth() + 1)) });
  it("cuenta los meses seguidos con +1 °C o más", () => expect(lasted(year((m) => (m <= 5 || m === 7 ? 3 : 0.5)), 1997)).toBe("1998-05"));
  it("no dice nada si ya había terminado o faltan datos", () => {
    expect(lasted(year(() => 0.4), 1997)).toBeNull();
    expect(lasted({ start: "1998-01-01", series: [3, 3] }, 1997)).toBeNull();
  });
});

it("dice cuánto duró y no afirma más de lo que cubre la serie", () => {
  const hot = (start: string, months: number): EventSeries => ({ start, series: Array.from({ length: 243 }, (_, i) => (new Date(Date.parse(start) + i * 86_400_000).getUTCMonth() < months ? 3 : 0)) });
  expect(precedent({ 1982: hot("1983-01-01", 8), 1997: hot("1998-01-01", 5) }, "norte").replace("\u00a0", " "))
    .toBe("En 1983, el mar frente a Ecuador y el norte del Perú siguió 1 °C o más sobre lo normal por lo menos hasta agosto. En 1998, hasta mayo.");
});
