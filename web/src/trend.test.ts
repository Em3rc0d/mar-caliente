import { describe, expect, it } from "vitest";
import { inYear, phaseOn, readout, valueOn, type EventSeries, type Outlook } from "./trend";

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
