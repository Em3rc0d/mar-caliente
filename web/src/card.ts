import { css } from "./color";
import { paintLayer, REGION } from "./flatmap";
import { INK, paintLand } from "./land";
import { place, sentence, type PlaceId } from "./places";
import { longDate } from "./timeline";

export interface CardData { id: PlaceId; date: string; preliminary: boolean; anomaly: number | null; sst: string; past: string; layer: ImageBitmap }

const W = 1080, H = 1350, M = 72, FONT = '"Archivo Variable", system-ui, sans-serif';
const PERU = { west: -100, north: 5, lonSpan: 32, latSpan: 24 }; // costa peruana y el mar de enfrente

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.replace(" °C", "\u00a0°C").split(" ")) {
    if (line && ctx.measureText(`${line} ${word}`).width > width) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  return [...lines, line];
}

export const cardLines = (d: CardData) => ({
  title: sentence(d.id, d.anomaly),
  date: `${longDate(d.date)}${d.preliminary ? ", dato preliminar" : ""}`,
  source: "Fuente: NOAA OISST. Normal: promedio 1991-2020.",
  link: "mar-caliente.pages.dev",
});

/** PNG de 1080 × 1350 para compartir. */
export async function drawCard(d: CardData): Promise<Blob> {
  await document.fonts.load(`800 80px ${FONT}`);
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d")!, text = cardLines(d);
  canvas.width = W;
  canvas.height = H;
  const p = place(d.id), VIEW = p.lat > 2 || p.lat < -18.8 ? { ...PERU, west: p.lon - 22, north: Math.min(28, Math.max(-5, p.lat + 11)) } : PERU;
  ctx.fillStyle = "#dde5e4";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = INK;
  ctx.textBaseline = "alphabetic";
  ctx.font = `800 34px ${FONT}`;
  ctx.fillText("Mar Caliente", M, 98);
  ctx.font = `800 74px ${FONT}`;
  let y = 190;
  for (const line of wrap(ctx, text.title, W - 2 * M)) { ctx.fillText(line, M, y); y += 80; }
  ctx.font = `500 32px ${FONT}`;
  ctx.fillText(text.date, M, y);
  y += 40;

  const mapH = H - y - 220, scale = Math.max(W / VIEW.lonSpan, mapH / VIEW.latSpan);
  const sea = document.createElement("canvas");
  sea.width = REGION.width;
  sea.height = REGION.height;
  paintLayer(sea.getContext("2d", { willReadFrequently: true })!, d.layer);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y, W, mapH);
  ctx.clip();
  ctx.translate(0, y);
  ctx.fillStyle = css(0);
  ctx.fillRect(0, 0, W, mapH);
  ctx.imageSmoothingQuality = "high";
  const k = scale / REGION.perDegree;
  ctx.drawImage(sea, -(VIEW.west + 360 - REGION.west) * scale, -(REGION.north - VIEW.north) * scale, REGION.width * k, REGION.height * k);
  paintLand(ctx, scale, VIEW.west, VIEW.north);
  ctx.beginPath();
  ctx.arc((p.lon - VIEW.west) * scale, (VIEW.north - p.lat) * scale, 15, 0, 7);
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = INK;
  const facts: [string, string][] = [["Temperatura del mar", d.sst], ["Esa semana de 1997", d.past]];
  facts.filter(([, value]) => value !== "Sin dato" && value !== "–").forEach(([label, value], i) => {
    const x = M + i * 480;
    ctx.font = `500 28px ${FONT}`;
    ctx.fillText(label, x, H - 160);
    ctx.font = `800 48px ${FONT}`;
    ctx.fillText(value, x, H - 108);
  });
  ctx.font = `500 25px ${FONT}`;
  ctx.fillText(text.source, M, H - 46);
  ctx.textAlign = "right";
  ctx.font = `700 25px ${FONT}`;
  ctx.fillText(text.link, W - M, H - 46);
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("sin imagen"))), "image/png"));
}
