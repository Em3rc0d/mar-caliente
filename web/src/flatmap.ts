import { palette } from "./color";
import type { View } from "./globe";
import { drawLand } from "./land";

/** Mapa plano del Pacífico para equipos sin WebGL. */
export class FlatMap implements View {
  private land = drawLand(1440);
  private lut = palette();

  constructor(private canvas: HTMLCanvasElement) {
    canvas.width = 680;
    canvas.height = 240;
    canvas.classList.add("flat");
  }

  show(layer: ImageBitmap) {
    const ctx = this.canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.clearRect(0, 0, 680, 240);
    ctx.drawImage(layer, 0, 0);
    const px = ctx.getImageData(0, 0, 680, 240);
    for (let i = 0; i < px.data.length; i += 4) px.data.set(this.lut.subarray(px.data[i] * 4, px.data[i] * 4 + 4), i);
    ctx.putImageData(px, 0, 0);
    // 1440 px = 360°: 120°E está en x = 1200 y el mapa cruza el antimeridiano.
    ctx.drawImage(this.land, 1200, 240, 240, 240, 0, 0, 240, 240);
    ctx.drawImage(this.land, 0, 240, 440, 240, 240, 0, 440, 240);
  }

  flyToPeru() {}
  zoom() {}
  dispose() {}
}
