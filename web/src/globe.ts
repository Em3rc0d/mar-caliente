import * as THREE from "three";
import { palette } from "./color";
import { drawLand } from "./land";

export interface View {
  show(layer: ImageBitmap): void;
  goTo(place: { lat: number; lon: number }, ms: number): void;
  zoom(factor: number): void;
  dispose(): void;
}

const PACIFIC = { lon: -140, lat: 0 };
const FAR = 3.7, NEAR = 1.75, HOME = 2.75;

const vertexShader = `varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main() { vUv = uv; vN = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }`;

// Región de datos: 120°E a 290°E y 30°S a 30°N, 680 × 240 celdas, norte arriba.
const fragmentShader = `precision highp float;
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
uniform sampler2D data, lut, land; uniform float ready;
const vec2 SIZE = vec2(680., 240.);
vec2 cell(vec2 c) { float v = texture2D(data, (clamp(c, vec2(0.), SIZE - 1.) + .5) / SIZE).r; return v < .002 ? vec2(0.) : vec2(v, 1.); }
void main() {
  float lon = mod(vUv.x * 360. - 180. + 360., 360.), lat = vUv.y * 180. - 90.;
  vec3 color = vec3(.835, .875, .87);
  vec2 g = vec2((lon - 120.) / 170., (30. - lat) / 60.);
  if (ready > .5 && all(greaterThan(g, vec2(0.))) && all(lessThan(g, vec2(1.)))) {
    vec2 p = g * SIZE - .5, f = fract(p), b = floor(p);
    vec2 s = mix(mix(cell(b), cell(b + vec2(1., 0.)), f.x), mix(cell(b + vec2(0., 1.)), cell(b + 1.), f.x), f.y);
    if (s.y > .05) {
      vec3 hot = texture2D(lut, vec2(s.x / s.y * 255. / 256. + .5 / 256., .5)).rgb;
      vec2 e = min(g, 1. - g) * vec2(170., 60.);
      color = mix(color, hot, smoothstep(0., 6., min(e.x, e.y)) );
    }
  }
  vec4 l = texture2D(land, vUv);
  color = mix(color, l.rgb / max(l.a, .001), l.a);
  float rim = 1. - max(dot(normalize(vN), normalize(-vP)), 0.);
  gl_FragColor = vec4(mix(color, vec3(.77, .82, .82), pow(rim, 3.5) * .85), 1.);
}`;

function onSphere(lonDeg: number, latDeg: number, r: number) {
  const lon = THREE.MathUtils.degToRad(lonDeg), lat = THREE.MathUtils.degToRad(latDeg);
  return new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)).multiplyScalar(r);
}

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export class Globe implements View {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 10);
  private material: THREE.ShaderMaterial;
  private at = { ...PACIFIC, r: FAR };
  private target = { ...PACIFIC };
  private marker = new THREE.Mesh(
    new THREE.RingGeometry(0.016, 0.026, 40),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
  );
  private flight: { from: { lon: number; lat: number; r: number }; start: number; ms: number } | null = null;
  private frame = 0;
  private observer: ResizeObserver;
  private off = new AbortController();

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // los colores ya vienen en sRGB
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const lut = new THREE.DataTexture(palette(), 256, 1, THREE.RGBAFormat);
    lut.magFilter = THREE.LinearFilter;
    lut.needsUpdate = true;
    const land = new THREE.CanvasTexture(drawLand(Math.min(4096, this.renderer.capabilities.maxTextureSize)));
    land.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    land.premultiplyAlpha = true;
    this.material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader,
      uniforms: { data: { value: null }, lut: { value: lut }, land: { value: land }, ready: { value: 0 } },
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), this.material), this.marker);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.listen();
    this.resize();
  }

  show(layer: ImageBitmap) {
    const t = new THREE.Texture(layer);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    this.material.uniforms.data.value?.dispose();
    this.material.uniforms.data.value = t;
    this.material.uniforms.ready.value = 1;
    this.draw();
  }

  goTo(place: { lat: number; lon: number }, ms: number) {
    this.target = { lon: place.lon - 7, lat: place.lat * 0.8 }; // deja ver el mar, no solo el puerto
    this.marker.position.copy(onSphere(place.lon, place.lat, 1.004));
    this.marker.lookAt(this.marker.position.clone().multiplyScalar(2));
    if (!ms) {
      Object.assign(this.at, this.target, { r: HOME });
      return this.draw();
    }
    this.flight = { from: { ...this.at }, start: performance.now(), ms };
    this.draw();
  }

  zoom(factor: number) {
    this.flight = null;
    this.at.r = Math.max(NEAR, Math.min(FAR, this.at.r * factor));
    this.draw();
  }

  dispose() {
    this.off.abort();
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    this.renderer.dispose();
  }

  private listen() {
    const signal = this.off.signal;
    let last: PointerEvent | null = null;
    this.canvas.addEventListener("pointerdown", (e) => { last = e; this.flight = null; this.canvas.setPointerCapture(e.pointerId); }, { signal });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!last || last.pointerId !== e.pointerId) return;
      const k = (this.at.r - 1) * 70 / this.canvas.clientHeight;
      this.turn(-(e.clientX - last.clientX) * k, (e.clientY - last.clientY) * k);
      last = e;
    }, { signal });
    for (const n of ["pointerup", "pointercancel"] as const) this.canvas.addEventListener(n, () => (last = null), { signal });
    this.canvas.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key];
      if (step) { e.preventDefault(); this.flight = null; this.turn(step[0], step[1]); }
      if (e.key === "+") this.zoom(0.85);
      if (e.key === "-") this.zoom(1.18);
    }, { signal });
  }

  private turn(lon: number, lat: number) {
    this.at.lon += lon;
    this.at.lat = Math.max(-60, Math.min(60, this.at.lat + lat));
    this.draw();
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const fit = Math.tan(THREE.MathUtils.degToRad(22)) / Math.min(1, w / h); // el globo cabe entero en el lado corto
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(fit));
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  /** Dibuja solo cuando algo cambia: ahorra batería. */
  private draw() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame((now) => {
      if (this.flight) {
        const { from, start, ms } = this.flight, t = Math.max(0, Math.min(1, (now - start) / ms)), k = ease(t);
        this.at.lon = from.lon + (this.target.lon - from.lon) * k;
        this.at.lat = from.lat + (this.target.lat - from.lat) * k;
        this.at.r = from.r + (HOME - from.r) * k;
        if (t === 1) this.flight = null;
      }
      this.camera.position.copy(onSphere(this.at.lon, this.at.lat, this.at.r));
      this.camera.lookAt(0, 0, 0);
      this.renderer.render(this.scene, this.camera);
      if (this.flight) this.draw();
    });
  }
}
