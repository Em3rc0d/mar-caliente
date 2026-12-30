import { palette } from "./color";
import type { View } from "./globe";
import { drawLand } from "./land";

export const REGION = { west: 120, north: 30, perDegree: 4, width: 680, height: 240 };
const lut = palette();

/** Colorea una capa (gris de 8 bits) en un lienzo de 680 × 240. */
export function paintLayer(ctx: CanvasRenderingContext2D, layer: ImageBitmap) {
  const { width, height } = REGION;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(layer, 0, 0);
  const px = ctx.getImageData(0, 0, width, height);
  for (let i = 0; i < px.data.length; i += 4) px.data.set(lut.subarray(px.data[i] * 4, px.data[i] * 4 + 4), i);
  ctx.putImageData(px, 0, 0);
}

/** Mapa plano del Pacífico para equipos sin WebGL. */
export class FlatMap implements View {
  private land = drawLand(1440);
  private layer: ImageBitmap | null = null;
  private place: { lat: number; lon: number } | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    canvas.width = REGION.width;
    canvas.height = REGION.height;
    canvas.classList.add("flat");
  }

  show(layer: ImageBitmap) {
    this.layer = layer;
    const ctx = this.canvas.getContext("2d", { willReadFrequently: true })!;
    paintLayer(ctx, layer);
    // 1440 px = 360°: 120°E está en x = 1200 y el mapa cruza el antimeridiano.
    ctx.drawImage(this.land, 1200, 240, 240, 240, 0, 0, 240, 240);
    ctx.drawImage(this.land, 0, 240, 440, 240, 240, 0, 440, 240);
    if (!this.place) return;
    ctx.beginPath();
    ctx.arc((this.place.lon + 360 - REGION.west) * 4, (REGION.north - this.place.lat) * 4, 5, 0, 7);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
  }

  goTo(place: { lat: number; lon: number }) {
    this.place = place;
    if (this.layer) this.show(this.layer);
  }
  zoom() {}
  dispose() {}
}
