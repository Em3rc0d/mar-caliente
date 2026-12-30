import { geoEquirectangular, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import atlas from "world-atlas/countries-50m.json";

const PERU = "604";
export const INK = "#12282d", LAND = "#40544f", PERU_LAND = "#1d302e", BORDER = "#8fa39c";

const topo = atlas as never as Parameters<typeof feature>[0];
const countries = feature(topo, topo.objects.countries as never) as unknown as GeoJSON.FeatureCollection;

/** Países en proyección equirrectangular, con `west` y `north` en la esquina superior izquierda. */
export function paintLand(ctx: CanvasRenderingContext2D, pxPerDegree: number, west: number, north: number, colors: { land?: string; peru?: string; border: string } = { land: LAND, peru: PERU_LAND, border: BORDER }) {
  const projection = geoEquirectangular().scale((pxPerDegree * 180) / Math.PI).translate([-west * pxPerDegree, north * pxPerDegree]);
  const path = geoPath(projection, ctx);
  ctx.lineWidth = Math.max(0.35, pxPerDegree / 16);
  for (const f of countries.features) {
    ctx.beginPath();
    path(f as never);
    const fill = f.id === PERU ? colors.peru : colors.land;
    if (fill) { // sin relleno: solo contornos
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.strokeStyle = colors.border;
    ctx.stroke();
  }
}

/** Todo el planeta, transparente en el mar. */
export function drawLand(width: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = width / 2;
  paintLand(canvas.getContext("2d")!, width / 360, -180, 90);
  return canvas;
}
