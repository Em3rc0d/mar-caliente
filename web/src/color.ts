/** Del azul del mar frío al magenta de los afiches chicha. El 0 queda casi blanco. */
export const STOPS: [number, string][] = [
  [-14, "#0a2547"], [-6, "#123c6b"], [-3, "#2f7fa8"], [-1, "#9cc7cf"], [0, "#e4ebe8"],
  [1, "#f6e3a1"], [2.5, "#fbb23a"], [4, "#f4672b"], [6, "#e4157b"], [8.5, "#8a0f7a"], [14, "#25063a"],
];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export const byteToAnomaly = (b: number) => ((b - 1) / 254) * 28 - 14;

export function anomalyColor(v: number): [number, number, number] {
  const x = Math.max(-14, Math.min(14, v));
  const i = Math.max(1, STOPS.findIndex(([t]) => t >= x));
  const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i];
  const k = (x - a) / (b - a), p = rgb(ca), q = rgb(cb);
  return [0, 1, 2].map((c) => Math.round(p[c] + (q[c] - p[c]) * k)) as [number, number, number];
}

export const css = (v: number) => `rgb(${anomalyColor(v).join(" ")})`;

/** 0 = sin dato. */
export function colorAt(byte: number): [number, number, number, number] {
  return byte === 0 ? [0, 0, 0, 0] : [...anomalyColor(byteToAnomaly(byte)), 255];
}

export const palette = () => new Uint8Array(Array.from({ length: 256 }, (_, i) => colorAt(i)).flat());
