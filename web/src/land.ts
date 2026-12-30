import { geoEquirectangular, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import atlas from "world-atlas/countries-50m.json";

const PERU = "604";
export const INK = "#12282d", LAND = "#40544f", PERU_LAND = "#1d302e", BORDER = "#8fa39c";

/** Tierra en proyección equirrectangular, transparente en el mar. */
export function drawLand(width: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = width / 2;
  const ctx = canvas.getContext("2d")!;
  const projection = geoEquirectangular().scale(width / (2 * Math.PI)).translate([width / 2, width / 4]);
  const path = geoPath(projection, ctx);
  const topo = atlas as never as Parameters<typeof feature>[0];
  const countries = feature(topo, topo.objects.countries as never) as unknown as GeoJSON.FeatureCollection;
  ctx.lineWidth = width / 4096;
  for (const f of countries.features) {
    ctx.beginPath();
    path(f as never);
    ctx.fillStyle = f.id === PERU ? PERU_LAND : LAND;
    ctx.fill();
    ctx.strokeStyle = BORDER;
    ctx.stroke();
  }
  return canvas;
}
