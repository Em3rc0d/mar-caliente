import * as THREE from "three";
import { anomalyColor, palette } from "./color";
import { drawLand, LAND as LAND_COLOR, paintLand, PERU_LAND } from "./land";
import { byteToRain, rainColor, type RainMeta } from "./rain";

/** Una toma: hacia dónde mira la cámara y qué se ve. Los ángulos van en grados y las medidas en radios de la Tierra. */
export interface Shot {
  lon: number; lat: number; up: number; heading: number; pitch: number; span: number; tall: number;
  relief: number; vapor: number; cloud: number; rain: number; months: number; house: number;
}
export interface MonthBar { label: string; value: number; low?: number; high?: number; tag?: string }

const rad = THREE.MathUtils.degToRad;
export const onSphere = (lon: number, lat: number, r = 1) =>
  new THREE.Vector3(Math.cos(rad(lat)) * Math.cos(rad(lon)), Math.sin(rad(lat)), -Math.cos(rad(lat)) * Math.sin(rad(lon))).multiplyScalar(r);

/** Entre dos tomas; el tamaño se interpola en proporción para que el acercamiento sea parejo. */
export function blend(a: Shot, b: Shot, k: number): Shot {
  const out = {} as Shot;
  for (const key of Object.keys(a) as (keyof Shot)[]) out[key] = key === "span" || key === "tall" ? a[key] * (b[key] / a[key]) ** k : a[key] + (b[key] - a[key]) * k;
  return out;
}

const SEA = `uniform sampler2D seaA, seaB; uniform float seaMix;
const vec2 SIZE = vec2(680., 240.);
vec2 cell(sampler2D t, vec2 c) { float v = texture2D(t, (clamp(c, vec2(0.), SIZE - 1.) + .5) / SIZE).r; return v < .002 ? vec2(0.) : vec2(v, 1.); }
vec2 field(sampler2D t, vec2 p) { vec2 f = fract(p), b = floor(p);
  return mix(mix(cell(t, b), cell(t, b + vec2(1., 0.)), f.x), mix(cell(t, b + vec2(0., 1.)), cell(t, b + 1.), f.x), f.y); }
// x: anomalía en 0-1 (como en la capa), y: cuánto mar hay
vec2 sea(vec2 g) { vec2 p = g * SIZE - .5, s = mix(field(seaA, p), field(seaB, p), seaMix); return vec2(s.y > .01 ? s.x / s.y : 0., s.y); }
float edge(vec2 g) { vec2 e = min(g, 1. - g) * vec2(170., 60.); return smoothstep(0., 6., min(e.x, e.y)); }`;

const globeVertex = `varying vec2 vUv; varying vec3 vN, vP;
void main() { vUv = uv; vN = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }`;
const globeFragment = `precision highp float; varying vec2 vUv; varying vec3 vN, vP; uniform sampler2D lut, land; ${SEA}
void main() {
  float lon = mod(vUv.x * 360. + 180., 360.), lat = vUv.y * 180. - 90.; vec3 color = vec3(.835, .875, .87);
  vec2 g = vec2((lon - 120.) / 170., (30. - lat) / 60.);
  if (all(greaterThan(g, vec2(0.))) && all(lessThan(g, vec2(1.)))) { vec2 s = sea(g);
    if (s.y > .05) color = mix(color, texture2D(lut, vec2(s.x * 255. / 256. + .5 / 256., .5)).rgb, edge(g)); }
  vec4 l = texture2D(land, vUv); color = mix(color, l.rgb / max(l.a, .001), l.a);
  float rim = 1. - max(dot(normalize(vN), normalize(-vP)), 0.);
  gl_FragColor = vec4(mix(color, vec3(.77, .82, .82), pow(rim, 3.5) * .85), 1.); }`;

// El mar frente a América, levantado según su anomalía.
const reliefVertex = `attribute vec2 place; varying vec2 vG; varying vec3 vP; uniform float relief; ${SEA}
void main() { vG = vec2((place.x + 360. - 120.) / 170., (30. - place.y) / 60.); vec2 s = sea(vG);
  float degrees = (s.x * 255. - 1.) / 254. * 28. - 14., fade = smoothstep(-128., -114., place.x) * smoothstep(-26., -20., place.y) * (1. - smoothstep(12., 18., place.y));
  float h = max(degrees, 0.) * .0105 * relief * smoothstep(.2, 1., s.y) * fade;
  vec4 p = modelViewMatrix * vec4(position * (1.0006 + h), 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }`;
const reliefFragment = `precision highp float; varying vec2 vG; varying vec3 vP; uniform sampler2D lut; uniform float relief; uniform vec3 sun; ${SEA}
void main() { vec2 s = sea(vG); if (s.y < .05 || relief < .01) discard;
  vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); float light = .74 + .42 * max(dot(n, sun), 0.);
  gl_FragColor = vec4(texture2D(lut, vec2(s.x * 255. / 256. + .5 / 256., .5)).rgb * mix(1., light, min(relief, 1.)), 1.); }`;

const groundVertex = `attribute float high; uniform float home; varying vec2 vUv; varying vec3 vP; varying float vH;
void main() { vUv = uv; vH = high; vec4 p = modelViewMatrix * vec4(normalize(position) * (1.0012 + high * (1. - .6 * home)), 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }`;
const groundFragment = `precision highp float; varying vec2 vUv; varying vec3 vP; varying float vH; uniform sampler2D map; uniform vec3 sun; uniform float amount, home;
void main() { vec4 c = texture2D(map, vUv); if (c.a < .5) discard;
  vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); float light = .72 + .5 * max(dot(n, sun), 0.);
  vec3 base = c.rgb / c.a; vec3 high = mix(base, vec3(.62, .66, .6), smoothstep(.003, .03, vH) * .8);
  vec3 color = mix(base, high * light, amount * smoothstep(.0003, .003, vH));
  gl_FragColor = vec4(mix(color, vec3(.8, .85, .85), home * smoothstep(.004, .07, -vP.z) * .72), 1.); }`;

const vaporVertex = `attribute vec3 seed; uniform float time, amount, px; varying float vA;
vec3 at(float lon, float lat, float r) { lon = radians(lon); lat = radians(lat); return vec3(cos(lat) * cos(lon), sin(lat), -cos(lat) * sin(lon)) * r; }
void main() { float t = fract(seed.z + time * .11); vec3 p = at(seed.x + t * t * 4. + sin(t * 9. + seed.z * 40.) * .25, seed.y, 1.004 + t * .085);
  vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; vA = amount * smoothstep(0., .15, t) * (1. - smoothstep(.65, 1., t));
  gl_PointSize = px * (.0045 + t * .009) / -v.z; }`;
const vaporFragment = `precision mediump float; varying float vA; void main() { float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(1., 1., 1., vA * smoothstep(.5, .1, d) * .75); }`;

const LAND = { west: -82.5, east: -66, north: 3, south: -20, step: 0.1 };
const noise = (a: number, b: number) => (Math.sin(a * 5.1 + b * 2.3) + Math.sin(a * 2.7 - b * 6.1) + Math.sin(a * 11.3 + b * 9.7) * 0.6) / 2.6;

const rnd = (i: number) => Math.abs(Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1;

export class World {
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.01, 10);
  covered = false;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private uniforms = { seaA: { value: null as THREE.Texture | null }, seaB: { value: null as THREE.Texture | null }, seaMix: { value: 0 }, lut: { value: null as THREE.Texture | null }, sun: { value: new THREE.Vector3(-0.45, 0.6, 0.65).normalize() }, relief: { value: 0 }, amount: { value: 0 }, home: { value: 0 }, time: { value: 0 }, px: { value: 1000 } };
  private vaporAmount = { value: 0 };
  private coast: number[] = [];
  private relief: THREE.Mesh; private ground: THREE.Mesh; private vapor: THREE.Points;
  private clouds: THREE.InstancedMesh; private puffs: { at: THREE.Vector3; r: number }[] = [];
  private rain: THREE.InstancedMesh; private hours: Uint8Array[] = []; private rainMeta: RainMeta | null = null; private hour = -1;
  private months = new THREE.Group(); private house = new THREE.Group(); private lid = new THREE.Group(); private bugs: THREE.Object3D[] = [];
  private light = new THREE.DirectionalLight(0xffffff, 2.3);
  private marker = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 20, 14), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
  private shift = { x: 0, y: 0 }; private tan = { h: 0.3, v: 0.34 };
  private seas: THREE.Texture[] = [];
  private named = true;
  private ports: { sign: THREE.Sprite; wide: number }[] = [];
  private door: THREE.Sprite | null = null;
  private name: { sign: THREE.Sprite; wide: number } | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    THREE.ColorManagement.enabled = false; // los colores ya vienen en sRGB, igual que en el globo
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    const lut = new THREE.DataTexture(palette(), 256, 1, THREE.RGBAFormat), max = this.renderer.capabilities.maxTextureSize;
    lut.magFilter = THREE.LinearFilter;
    lut.needsUpdate = true;
    this.uniforms.lut.value = lut;
    const world = new THREE.CanvasTexture(drawLand(Math.min(4096, max)));
    world.premultiplyAlpha = true;
    world.anisotropy = 8;
    const u = this.uniforms;
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 192, 128), new THREE.ShaderMaterial({ vertexShader: globeVertex, fragmentShader: globeFragment, uniforms: { ...u, land: { value: world } } })));
    this.coast = this.readCoast();
    this.relief = this.makeRelief();
    this.ground = this.makeGround();
    this.vapor = this.makeVapor();
    this.clouds = this.makeClouds();
    this.rain = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshLambertMaterial(), 80 * 110);
    this.rain.frustumCulled = false;
    this.rain.count = 0;
    this.makeHouse();
    this.scene.add(this.relief, this.ground, this.vapor, this.clouds, this.rain, this.months, this.house, this.marker, new THREE.HemisphereLight(0xffffff, 0xb9c6c2, 2.5), this.light, this.light.target);
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  /** Primera longitud con tierra en cada fila, mirando desde el Pacífico. */
  private readCoast() {
    const c = document.createElement("canvas"), w = (LAND.east - LAND.west) / LAND.step, h = (LAND.north - LAND.south) / LAND.step;
    c.width = Math.round(w); c.height = Math.round(h);
    const x = c.getContext("2d", { willReadFrequently: true })!;
    paintLand(x, 1 / LAND.step, LAND.west, LAND.north);
    const px = x.getImageData(0, 0, c.width, c.height).data;
    return Array.from({ length: c.height }, (_, r) => {
      let i = 0;
      while (i < c.width && px[(r * c.width + i) * 4 + 3] < 128) i++;
      return LAND.west + i * LAND.step;
    });
  }

  coastAt(lat: number) {
    const r = Math.max(0, Math.min(this.coast.length - 1, Math.round((LAND.north - lat) / LAND.step)));
    return this.coast[r];
  }

  /** Relieve esquemático: una cordillera paralela a la costa, no alturas medidas. */
  private heightAt(lon: number, lat: number) {
    let c = 0, n = 0;
    for (let d = -0.6; d <= 0.6; d += 0.2) { c += this.coastAt(lat + d); n++; }
    const d = lon - c / n, ridge = Math.exp(-(((d - 2.7) / 1.25) ** 2)), wide = Math.exp(-(((d - 4.4) / 1.8) ** 2)) * 0.45;
    return d <= 0.15 ? 0 : (ridge + wide) * 0.027 * (0.82 + 0.3 * noise(lon, lat)) * Math.min(1, (d - 0.15) / 0.6);
  }

  private grid(west: number, east: number, north: number, south: number, step: number, each: (lon: number, lat: number, k: number) => number) {
    const nx = Math.round((east - west) / step), ny = Math.round((north - south) / step), pos = new Float32Array((nx + 1) * (ny + 1) * 3), uv = new Float32Array((nx + 1) * (ny + 1) * 2), index: number[] = [];
    for (let j = 0, k = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, k++) {
      const lon = west + i * step, lat = north - j * step;
      onSphere(lon, lat, 1 + each(lon, lat, k)).toArray(pos, k * 3);
      uv[k * 2] = i / nx; uv[k * 2 + 1] = 1 - j / ny;
      if (i < nx && j < ny) index.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    return { g, count: (nx + 1) * (ny + 1) };
  }

  private makeRelief() {
    const at: number[] = [], { g } = this.grid(-128, -70, 18, -26, 0.25, (lon, lat) => { at.push(lon, lat); return 0; });
    g.setAttribute("place", new THREE.Float32BufferAttribute(at, 2));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: reliefVertex, fragmentShader: reliefFragment, uniforms: this.uniforms, side: THREE.DoubleSide }));
    m.frustumCulled = false;
    return m;
  }

  private makeGround() {
    const high: number[] = [], { g } = this.grid(LAND.west, LAND.east, LAND.north, LAND.south, 0.1, (lon, lat) => { const h = this.heightAt(lon, lat); high.push(h); return 0.0012 + h; });
    g.setAttribute("high", new THREE.Float32BufferAttribute(high, 1));
    const c = document.createElement("canvas"), k = 90;
    c.width = (LAND.east - LAND.west) * k; c.height = (LAND.north - LAND.south) * k;
    paintLand(c.getContext("2d")!, k, LAND.west, LAND.north, { land: LAND_COLOR, peru: PERU_LAND, border: "#5d746d" });
    const map = new THREE.CanvasTexture(c);
    map.premultiplyAlpha = true;
    map.anisotropy = 8;
    return new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: groundVertex, fragmentShader: groundFragment, uniforms: { ...this.uniforms, map: { value: map } }, side: THREE.DoubleSide }));
  }

  private makeVapor() {
    const n = 1700, seed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const lat = -0.5 - 15 * rnd(i);
      seed.set([this.coastAt(lat) - 0.6 - 9 * rnd(i + 0.31), lat, rnd(i + 0.67)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("seed", new THREE.BufferAttribute(seed, 3));
    const p = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: vaporVertex, fragmentShader: vaporFragment, uniforms: { time: this.uniforms.time, px: this.uniforms.px, amount: this.vaporAmount }, transparent: true, depthWrite: false }));
    p.frustumCulled = false;
    return p;
  }

  private makeClouds() {
    for (let c = 0; c < 20; c++) {
      const lat = -1.5 - c * 0.72, lon = this.coastAt(lat) + 0.2 + rnd(c) * 2.6;
      for (let i = 0; i < 11; i++) {
        const k = c * 20 + i, flat = i / 10 - 0.5;
        this.puffs.push({ at: onSphere(lon + flat * 2 + (rnd(k + 1) - 0.5) * 0.4, lat + (rnd(k + 2) - 0.5) * 0.8, 1.066 + rnd(k + 3) * 0.012 * (1 - Math.abs(flat) * 1.6)), r: 0.0085 + rnd(k + 4) * 0.009 * (1.3 - Math.abs(flat) * 1.6) });
      }
    }
    const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ color: "#ffffff" }), this.puffs.length);
    m.frustumCulled = false;
    return m;
  }

  private box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D = this.house) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
    m.position.set(x, y + h / 2, z);
    parent.add(m);
    return m;
  }

  private makeHouse() {
    const round = (r1: number, r2: number, h: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D = this.house) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 40), new THREE.MeshLambertMaterial({ color }));
      m.position.set(x, y + h / 2, z);
      parent.add(m);
      return m;
    };
    round(7.5, 9, 0.3, "#c2a266", 0, -0.24, 0);
    this.box(1.7, 1.05, 1.2, "#f2e6cf", 0.45, 0.06, -0.5);
    this.box(2, 0.13, 1.5, "#b04a2f", 0.45, 1.11, -0.5);
    this.box(0.4, 0.7, 0.04, "#1d302e", 0.75, 0.06, 0.12);
    this.box(0.4, 0.34, 0.04, "#7fa9ae", 0.05, 0.45, 0.12);
    round(0.34, 0.25, 0.52, "#2f7fa8", -0.95, 0.06, 0.75);
    round(0.3, 0.3, 0.02, "#a9d3e2", -0.95, 0.572, 0.75);
    const puddle = round(0.42, 0.42, 0.012, "#7fb6cd", 0.75, 0.06, 1.15);
    puddle.scale.z = 0.55;
    round(0.39, 0.39, 0.06, "#12282d", 0, 0, 0, this.lid);
    round(0.08, 0.08, 0.07, "#12282d", 0, 0.06, 0, this.lid);
    this.house.add(this.lid);
    for (let i = 0; i < 9; i++) {
      const bug = new THREE.Group(), wing = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.8, side: THREE.DoubleSide });
      this.box(0.035, 0.03, 0.12, "#12282d", 0, 0, 0, bug);
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.045), wing);
        w.position.set(s * 0.06, 0.035, 0);
        w.rotation.set(-Math.PI / 2, 0, 0);
        bug.add(w);
      }
      this.bugs.push(bug);
      this.house.add(bug);
    }
  }

  /** Orienta un grupo sobre la esfera: y hacia el cielo y z hacia quien mira con ese rumbo. */
  private stand(g: THREE.Object3D, lon: number, lat: number, r: number, heading: number, scale: number) {
    const up = onSphere(lon, lat), back = this.forward(lon, lat, heading).negate(), side = new THREE.Vector3().crossVectors(up, back);
    g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, back));
    g.position.copy(up.multiplyScalar(r));
    g.scale.setScalar(scale);
  }

  private forward(lon: number, lat: number, heading: number) {
    const east = new THREE.Vector3(-Math.sin(rad(lon)), 0, -Math.cos(rad(lon))), north = new THREE.Vector3().crossVectors(onSphere(lon, lat), east);
    return north.multiplyScalar(Math.cos(rad(heading))).addScaledVector(east, Math.sin(rad(heading)));
  }

  /** Muestra las cifras que caben sin pisarse; la del lugar elegido va primero. */
  private showPorts(relief: number, dist: number) {
    const taken: number[][] = [], tall = this.canvas.clientHeight, wide = this.canvas.clientWidth;
    const area = (o: THREE.Sprite) => {
      this.camera.updateMatrixWorld();
      const at = o.position.clone().project(this.camera), unit = tall / (2 * Math.tan(rad(this.camera.fov / 2)) * this.camera.position.distanceTo(o.position));
      const w = o.scale.x * unit, h = o.scale.y * unit, x = (at.x + 1) / 2 * wide, y = (1 - at.y) / 2 * tall;
      return [x - o.center.x * w, y - h * 0.42, x + (1 - o.center.x) * w, y + h * 0.42];
    };
    const free = (r: number[]) => r[0] > 0 && r[2] < wide && taken.every((t) => r[2] < t[0] || r[0] > t[2] || r[3] < t[1] || r[1] > t[3]);
    if (this.name?.sign.visible) taken.push(area(this.name.sign));
    for (const { sign, wide: w } of this.ports) {
      sign.visible = false;
      if (relief < 0.9) continue;
      sign.scale.set(w, 1, 1).multiplyScalar(dist * 0.024);
      sign.position.setLength(1.004 + relief * 0.03);
      const r = area(sign);
      if ((sign.visible = free(r))) taken.push(r);
    }
  }

  /** Los demás puertos, con su cifra: se ven en la escena del relieve. */
  setPorts(ports: { lat: number; lon: number; text: string }[]) {
    for (const p of this.ports) this.scene.remove(p.sign);
    this.ports = ports.map((p) => {
      const sign = this.sign(p.text);
      sign.center.set(1.05, 0.5);
      sign.position.copy(onSphere(p.lon, p.lat));
      this.scene.add(sign);
      return { sign, wide: sign.scale.x };
    });
  }

  /** `home` es el nombre que lleva el cartel de la casa, si la persona dijo dónde vive. */
  setPlace(p: { lat: number; lon: number; name: string; id: string }, home = "") {
    this.named = p.id !== "norte"; // una franja entera no es un punto
    if (this.name) this.scene.remove(this.name.sign);
    const sign = this.sign(p.name);
    this.name = { sign, wide: sign.scale.x };
    sign.center.set(1.08, 0.5); // a la izquierda del punto, sobre el mar
    sign.position.copy(onSphere(p.lon, p.lat, 1.004));
    this.scene.add(sign);
    this.marker.position.copy(onSphere(p.lon, p.lat, 1.0015));
    const lat = Math.max(-18, Math.min(-3.6, p.lat)), lon = this.coastAt(lat) + 0.16;
    this.stand(this.house, lon, lat, 1.0016, HOUSE_HEADING, 0.0011);
    if (this.door) this.house.remove(this.door);
    this.door = home ? this.sign(home) : null;
    if (this.door) {
      this.door.scale.multiplyScalar(Math.min(0.42, 3 / this.door.scale.x));
      this.door.position.set(0, 1.75, 0);
      this.house.add(this.door);
    }
    return { lon, lat };
  }

  setSeas(images: ImageBitmap[]) {
    this.seas = images.map((i) => {
      const t = new THREE.Texture(i);
      t.minFilter = t.magFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.needsUpdate = true;
      return t;
    });
    this.setSea(this.seas.length - 1);
  }

  /** Mes con decimales: 2,5 es a mitad de camino entre la tercera y la cuarta capa. */
  setSea(at: number) {
    if (!this.seas.length) return;
    const a = Math.max(0, Math.min(this.seas.length - 1, Math.floor(at)));
    this.uniforms.seaA.value = this.seas[a];
    this.uniforms.seaB.value = this.seas[Math.min(this.seas.length - 1, a + 1)];
    this.uniforms.seaMix.value = Math.max(0, Math.min(1, at - a));
  }

  setRain(sheet: ImageBitmap, meta: RainMeta) {
    const { width: w, height: h } = meta.box, c = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = c.getContext("2d", { willReadFrequently: true })!;
    for (let k = 0; k < meta.hours; k++) {
      x.clearRect(0, 0, w, h);
      x.drawImage(sheet, -(k % meta.columns) * w, -Math.floor(k / meta.columns) * h);
      const px = x.getImageData(0, 0, w, h).data, out = new Uint8Array((w / 2) * (h / 2));
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const o = (j >> 1) * (w / 2) + (i >> 1); out[o] = Math.max(out[o], px[(j * w + i) * 4]); }
      this.hours.push(out);
    }
    this.rainMeta = meta;
  }

  setHour(k: number) {
    if (!this.rainMeta || k === this.hour || !this.hours[k]) return;
    this.hour = k;
    const { box, top } = this.rainMeta, w = box.width / 2, m = new THREE.Matrix4(), q = new THREE.Quaternion(), y = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), color = new THREE.Color();
    let n = 0;
    this.hours[k].forEach((b, i) => {
      if (!b) return;
      const mm = byteToRain(b, top);
      if (mm < 0.2) return;
      const lon = box.west + ((i % w) + 0.5) * box.step * 2, lat = box.north - (Math.floor(i / w) + 0.5) * box.step * 2, up = onSphere(lon, lat);
      q.setFromUnitVectors(y, up);
      s.set(0.0027, Math.sqrt(mm) * 0.0105, 0.0027);
      this.rain.setMatrixAt(n, m.compose(up.clone().multiplyScalar(1.0012 + this.heightAt(lon, lat)), q, s));
      const [r, g, bl] = rainColor(mm);
      this.rain.setColorAt(n++, color.setRGB(r / 255, g / 255, bl / 255));
    });
    this.rain.count = n;
    this.rain.instanceMatrix.needsUpdate = true;
    if (this.rain.instanceColor) this.rain.instanceColor.needsUpdate = true;
  }

  setMonths(bars: MonthBar[]) {
    this.months.clear();
    const gap = 0.034, H = 0.05, x = (i: number) => (i - (bars.length - 1) / 2) * gap;
    const add = (i: number, lo: number, hi: number, w: number, color: string, opacity = 1) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, Math.max(0.003, (hi - lo) * H), w), new THREE.MeshLambertMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 }));
      m.position.set(x(i), ((lo + hi) / 2) * H, 0);
      this.months.add(m);
    };
    const slab = new THREE.Mesh(new THREE.BoxGeometry(bars.length * gap + 0.02, 0.008, 0.07), new THREE.MeshLambertMaterial({ color: "#12282d" }));
    slab.position.y = -0.006;
    this.months.add(slab);
    const ceiling = Math.max(...bars.slice(bars.findIndex((b) => b.tag) + 2).map((b) => b.high ?? b.value)); // el rótulo va por encima de los rangos vecinos
    bars.forEach((b, i) => {
      const color = `rgb(${anomalyColor(b.value).join(",")})`, sure = b.low === undefined;
      add(i, 0, Math.max(0, b.value), 0.024, color, sure ? 1 : 0.62);
      if (!sure) add(i, Math.max(0, b.low!), b.high!, 0.009, "#b80f62", 0.75);
      if (b.tag) this.label(b.tag, x(i), (sure ? b.value : ceiling) * H + 0.045, 0.048);
      if (b.label) this.label(b.label, x(i), -0.045, 0.042);
    });
    this.stand(this.months, MONTHS.lon, MONTHS.lat, 1.05, 0, 1);
  }

  private label(text: string, x: number, y: number, h: number) {
    const s = this.sign(text);
    s.scale.multiplyScalar(h);
    s.position.set(x, y, 0.03);
    this.months.add(s);
  }

  /** Un rótulo que siempre mira a la cámara, de alto 1. */
  private sign(text: string) {
    const c = document.createElement("canvas"), g = c.getContext("2d")!, font = '750 64px "Archivo Variable", sans-serif';
    g.font = font;
    c.width = g.measureText(text).width + 28; c.height = 88;
    Object.assign(g, { font, fillStyle: "#12282d", strokeStyle: "#dde5e4", lineWidth: 12, lineJoin: "round", textBaseline: "middle" });
    g.strokeText(text, 14, 46);
    g.fillText(text, 14, 46);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
    s.scale.set(c.width / c.height, 1, 1);
    s.renderOrder = 5;
    return s;
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // La tarjeta de texto tapa abajo en celular y a la izquierda en escritorio: la escena se corre al espacio libre.
    this.shift = w < 700 ? { x: 0, y: h * 0.15 } : { x: -w * 0.17, y: 0 };
    this.tan.v = Math.tan(rad(this.camera.fov / 2)) * (w < 700 ? 0.7 : 0.95);
    this.tan.h = Math.tan(rad(this.camera.fov / 2)) * this.camera.aspect * (w < 700 ? 0.96 : 0.64);
    this.camera.setViewOffset(w, h, this.shift.x, this.shift.y, w, h);
    this.uniforms.px.value = (h * this.renderer.getPixelRatio()) / (2 * Math.tan(rad(this.camera.fov / 2)));
  }

  render(s: Shot, time: number) {
    const dist = Math.max(s.span / 2 / this.tan.h, s.tall / 2 / this.tan.v), up = onSphere(s.lon, s.lat), ahead = this.forward(s.lon, s.lat, s.heading), p = rad(s.pitch);
    const target = up.clone().multiplyScalar(1 + s.up), cam = this.camera;
    cam.position.copy(target).addScaledVector(ahead, -Math.cos(p) * dist).addScaledVector(up, Math.sin(p) * dist);
    cam.up.copy(ahead).multiplyScalar(Math.sin(p)).addScaledVector(up, Math.cos(p));
    cam.lookAt(target);
    cam.near = dist * 0.06;
    cam.far = dist + 4;
    cam.updateProjectionMatrix();
    this.light.position.copy(target).addScaledVector(up, 1.1).addScaledVector(ahead, -0.6).addScaledVector(new THREE.Vector3().crossVectors(ahead, up), -0.8);
    this.light.target.position.copy(target);
    const u = this.uniforms;
    u.time.value = time;
    u.relief.value = s.relief;
    u.home.value = s.house;
    u.amount.value = Math.min(1, s.relief * 2 + s.cloud + s.rain + s.house);
    this.relief.visible = s.relief > 0.01;
    this.ground.visible = dist < 1.6;
    this.vaporAmount.value = s.vapor;
    this.vapor.visible = s.vapor > 0.01;
    this.clouds.visible = s.cloud > 0.01;
    if (this.clouds.visible) {
      const m = new THREE.Matrix4(), q = new THREE.Quaternion();
      this.puffs.forEach((c, i) => {
        const grow = Math.max(0, Math.min(1, s.cloud * 1.6 - (i % 11) * 0.05)) * (1 + 0.04 * Math.sin(time * 0.9 + i));
        this.clouds.setMatrixAt(i, m.compose(c.at, q, new THREE.Vector3().setScalar(Math.max(1e-5, c.r * grow))));
      });
      this.clouds.instanceMatrix.needsUpdate = true;
    }
    this.rain.visible = s.rain > 0.5;
    const rise = Math.max(0, s.months * 2.5 - 1.5); // solo de cerca: si no, la cámara las atraviesa
    this.months.visible = rise > 0.02;
    this.months.scale.set(1, Math.max(0.01, rise), 1);
    this.marker.visible = this.named && s.house < 0.5 && s.months < 0.5;
    this.marker.scale.setScalar(Math.max(0.6, dist * 0.75));
    if (this.name) {
      this.name.sign.visible = this.marker.visible && this.named && dist < 1.8 && s.cloud < 0.5;
      this.name.sign.scale.set(this.name.wide, 1, 1).multiplyScalar(dist * 0.036);
      this.name.sign.position.setLength(1.004 + s.relief * 0.03);
      this.marker.position.setLength(1.0015 + s.relief * 0.03);
    }
    this.showPorts(s.relief, dist);
    this.house.visible = s.house > 0.02;
    if (this.house.visible) {
      const goal = this.covered ? 0.585 : 0.03, side = this.covered ? 0 : -0.75; // la tapa espera en el suelo, al lado
      this.lid.position.lerp(new THREE.Vector3(-0.95 + side, goal, 0.75), this.lid.position.lengthSq() ? 0.14 : 1);
      this.bugs.forEach((b, i) => {
        const a = time * (0.9 + (i % 4) * 0.22) + i * 2.1, r = 0.35 + (i % 3) * 0.22;
        b.visible = !this.covered || b.scale.x > 0.05;
        b.scale.setScalar(THREE.MathUtils.lerp(b.scale.x, this.covered ? 0 : 1.15, 0.08));
        b.position.set(-0.75 + Math.cos(a) * r, 0.95 + (i % 5) * 0.13 + Math.sin(a * 1.7) * 0.1, 0.8 + Math.sin(a) * r * 0.8);
        b.rotation.y = -a;
      });
    }
    this.renderer.render(this.scene, cam);
  }

  /** Para equipos lentos: menos puntos por pantalla. */
  lighten() {
    this.renderer.setPixelRatio(1);
    this.resize();
  }

  get lastHour() { return this.hours.length - 1; }
}

export const HOUSE_HEADING = 60, MONTHS = { lon: -98, lat: -4 };
