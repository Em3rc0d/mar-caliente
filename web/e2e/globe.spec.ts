import { expect, test } from "@playwright/test";

const noOverflow = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

const sinWebGL = (page: import("@playwright/test").Page) => page.addInitScript(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    return type.startsWith("webgl") ? null : (get as Function).call(this, type, ...rest);
  } as never;
});

test("en celular se ven el globo, la fecha y el titular", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?quieto");
  await expect(page.locator("#titular")).toContainText("más caliente de lo normal");
  await expect(page.locator("#fecha")).toHaveText("21 de diciembre de 2026");
  await expect(page.locator("#globo:not(.flat)")).toBeVisible();
  await expect(page.locator("#demo")).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("sin WebGL aparece el mapa plano con los mismos datos", async ({ page }) => {
  await sinWebGL(page);
  await page.goto("/?quieto");
  await expect(page.locator("#globo.flat")).toBeVisible();
  await expect(page.locator("#sin3d")).toBeVisible();
  await expect(page.locator("#ayuda")).toContainText("promedio de cada fecha entre 1991 y 2020");
  await expect(page.locator("#titular")).toContainText("más caliente de lo normal");
  expect(await noOverflow(page)).toBe(true);
});

test("el teclado cruza un hueco y dice la fecha real", async ({ page }) => {
  await page.goto("/?quieto");
  await expect(page.locator("#fecha")).toHaveText("21 de diciembre de 2026");
  const range = page.getByLabel("Fecha", { exact: true });
  await range.evaluate((el: HTMLInputElement) => { el.value = "220"; el.dispatchEvent(new Event("input")); });
  await expect(page.locator("#fecha")).toHaveText("9 de agosto de 2026");
  await range.press("ArrowRight");
  await expect(page.locator("#fecha")).toHaveText("15 de agosto de 2026");
});

test("si faltan los datos, la página dice qué hacer", async ({ page }) => {
  await page.route("**/index.json", (r) => r.abort());
  await page.goto("/");
  await expect(page.locator("#titular")).toContainText("No se pudieron cargar los datos del mar");
});

test("2027 se recorre día a día sin inventar cifras", async ({ page }) => {
  await page.goto("/?quieto");
  await page.locator("#cap-antes > summary").click();
  const s = page.locator("#tendencia");
  await expect(s).toBeVisible();
  await expect(s.locator(".fecha")).toHaveText("21 de diciembre de 2026");
  await s.locator("input").evaluate((el: HTMLInputElement) => { el.value = "191"; el.dispatchEvent(new Event("input")); });
  await expect(s.locator(".fecha")).toHaveText("8 de enero de 2027");
  await expect(s.locator(".lectura div").nth(1)).toContainText("1983, misma fecha");
  await expect(s.locator(".lectura div").nth(4)).toContainText("Extraordinario");
  await s.getByLabel("Día siguiente").click();
  await expect(s.locator(".fecha")).toHaveText("9 de enero de 2027");
  await s.locator("input").evaluate((el: HTMLInputElement) => { el.value = "426"; el.dispatchEvent(new Event("input")); });
  await expect(s.locator(".lectura div").first()).toContainText("Aún no ocurre");
  expect(await noOverflow(page)).toBe(true);
});

test("si la comparación falla una vez, se reintenta; si sigue fallando, lo dice", async ({ page }) => {
  let n = 0;
  await page.route("**/events.json", (r) => (n++ ? r.continue() : r.abort()));
  await page.goto("/?quieto");
  await page.locator("#cap-antes > summary").click();
  await expect(page.locator("#tendencia .fecha")).toHaveText("21 de diciembre de 2026", { timeout: 8000 });
  await page.route("**/events.json", (r) => r.abort());
  await page.reload();
  await expect(page.locator("#tendencia-error")).toContainText("Vuelve a cargar la página", { timeout: 8000 });
});

test("elegir mi costa cambia frase, datos, gráfico y enlace", async ({ page }) => {
  await page.goto("/?quieto");
  await page.locator("#cap-antes > summary").click();
  await expect(page.locator("#nombre")).toHaveText("Paita");
  await expect(page.locator("#sst")).toHaveText(/^\d+,\d °C$/);
  await expect(page.locator("#en1997")).toHaveText(/°C$/);
  await page.getByLabel("Elige tu costa").selectOption("callao");
  await expect(page.locator("#antes")).toHaveText("El mar frente al ");
  await expect(page.locator("#tendencia .de-donde")).toContainText("frente al Callao");
  await expect(page).toHaveURL(/lugar=callao/);
  await page.getByLabel("Elige tu costa").selectOption("norte");
  await expect(page.locator("#alcance")).toContainText("No representa toda la costa peruana");
  expect(await noOverflow(page)).toBe(true);
});

test("un enlace abre el mismo lugar y la misma fecha", async ({ page }) => {
  await page.goto("/?quieto&lugar=ilo&fecha=2026-07-01");
  await page.locator("#cap-antes > summary").click();
  await expect(page.locator("#nombre")).toHaveText("Ilo");
  await expect(page.locator("#fecha")).toHaveText("1 de julio de 2026");
  await page.goto("/?quieto&lugar=inventado&fecha=2050-01-01");
  await page.locator("#cap-antes > summary").click();
  await expect(page.locator("#nombre")).toHaveText("Paita");
  await expect(page.locator("#fecha")).toHaveText("21 de diciembre de 2026");
});

test("la tarjeta se crea y se puede descargar", async ({ page }) => {
  await page.goto("/?quieto&lugar=chimbote");
  await expect(page.locator("#en1997")).toHaveText(/°C$/);
  await page.getByRole("button", { name: "Crear tarjeta para compartir" }).click();
  const img = page.locator("#tarjeta img");
  await expect(img).toBeVisible();
  await expect(img).toHaveAttribute("alt", /frente a Chimbote.*21 de diciembre/);
  expect(await img.evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight])).toEqual([1080, 1350]);
  const download = page.waitForEvent("download");
  await page.getByText("Descargar imagen").click();
  expect((await download).suggestedFilename()).toBe("mar-caliente-chimbote-2026-12-21.png");
});

test("sin WebGL, la escena dibujada cuenta lo mismo: cinco pasos, dos mares y un balde", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await sinWebGL(page);
  await page.goto("/?quieto&lugar=callao");
  await expect(page.locator("#viaje")).toBeHidden();
  const s = page.locator("#camino"), title = s.locator(".relato h3");
  await expect(s.locator(".relato p")).toContainText("el mar frente al Callao está");
  for (const step of ["El agua tibia", "Arriba se enfría", "El viento la trae", "El agua queda"]) {
    await s.locator(".siguiente").click();
    await expect(title).toContainText(step);
  }
  await s.getByRole("button", { name: "Tapar el balde" }).click();
  await expect(title).toHaveText("Balde tapado, criadero cerrado");
  await s.getByRole("button", { name: "Año normal" }).click();
  await s.getByRole("button", { name: "Destapar el balde" }).click();
  await expect(title).toHaveText("Puede haber dengue sin lluvia");
  for (const t of ["dificultad para respirar", "naproxeno", "ivermectina", "Línea 113"]) await expect(page.locator("#hacer .salud")).toContainText(t);
  await s.getByRole("button", { name: "4. Lluvia" }).click();
  await expect(s.locator(".tapar")).toBeHidden();
  await s.getByRole("button", { name: "Animar" }).click();
  await expect(s.locator(".pausa")).toHaveText("Pausar");
  expect(await noOverflow(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("la lluvia se pide al acercarse, dice su hora y su retraso", async ({ page }) => {
  let asked = 0;
  page.on("request", (r) => { if (r.url().includes("rain-")) asked++; });
  await page.goto("/?quieto");
  await expect(page.locator("#fecha")).not.toBeEmpty();
  expect(asked).toBe(0);
  await page.locator("#cap-lluvia > summary").click();
  await page.locator("#cap-lluvia").scrollIntoViewIfNeeded();
  const s = page.locator("#lluvia");
  await expect(s).toBeVisible();
  expect(asked).toBe(1);
  await s.getByLabel("Hora del mapa de lluvia").evaluate((el: HTMLInputElement) => { el.value = "0"; el.dispatchEvent(new Event("input")); });
  await expect(s.locator(".hora")).toHaveText("Viernes, 18 de diciembre, de 00:00 a 01:00");
  await expect(s.locator(".retraso")).toContainText(/hace \d+ (horas|días)/);
  // En celular el mapa va pegado al botón: si no, se reproduce sin que se vea.
  await page.setViewportSize({ width: 390, height: 844 });
  const button = (await s.locator(".reproducir").boundingBox())!, map = (await s.locator("canvas").boundingBox())!;
  expect(map.y - button.y - button.height).toBeLessThan(40);
  await s.locator(".reproducir").click();
  await expect(s.locator(".hora")).not.toHaveText("Viernes, 18 de diciembre, de 00:00 a 01:00");
  expect(await noOverflow(page)).toBe(true);
});

test("sin mapa de lluvia, el resto sigue y se enlaza al Senamhi", async ({ page }) => {
  await page.route("**/rain.json", (r) => r.abort());
  await page.goto("/?quieto");
  await page.locator("#cap-lluvia > summary").click();
  await page.locator("#cap-lluvia").scrollIntoViewIfNeeded();
  await expect(page.locator("#lluvia-estado")).toContainText("No se pudo cargar el mapa de lluvia", { timeout: 8000 });
  await expect(page.locator("#lluvia")).toBeHidden();
  await expect(page.locator("#pronostico")).toBeVisible();
});

test("qué viene: se puede ver qué decían antes y cuánto fallaron", async ({ page }) => {
  await page.goto("/?quieto");
  const s = page.locator("#pronostico");
  await expect(page.locator("#ver-2027")).toBeVisible();
  await expect(s.locator(".pasos button")).toHaveCount(4);
  await expect(s.locator(".mes")).toHaveText("Pronóstico de diciembre");
  await expect(s.locator(".clave-banda")).toBeVisible();
  await expect(s.locator(".aciertos dd")).toHaveCount(2);
  await expect(s.locator("input")).toBeHidden();
  await s.getByRole("button", { name: "1. Lo que pasó" }).click();
  await expect(s.locator(".repaso")).toContainText(/^Pasó de .* en enero de 2026/);
  await expect(s.locator(".curva .elegido")).toHaveCount(0);
  await s.getByRole("button", { name: "4. El Enfen" }).click();
  await expect(s.locator(".repaso")).toContainText("magnitud extraordinaria hasta marzo de 2027");
  await expect(s.locator(".curva .fase")).toHaveCount(3);
  await s.getByRole("button", { name: "3. Cuánto fallaron" }).click();
  await expect(s.locator(".mes")).toHaveText("Pronóstico de julio");
  await s.locator("input").evaluate((el: HTMLInputElement) => { el.value = "6"; el.dispatchEvent(new Event("input")); });
  await expect(s.locator(".repaso")).toContainText(/^En julio esperaban .* para diciembre\. Hasta el 21 va en/);
  await expect(s.locator(".clave-banda")).toBeHidden();
  await expect(s).toContainText("El pronóstico oficial para el Perú es el del Enfen");
  expect(await noOverflow(page)).toBe(true);
});

test("la tendencia se reproduce sola, se puede detener y vive sin el Enfen", async ({ page }) => {
  await page.route("**/enfen.json", (r) => r.abort());
  await page.goto("/");
  const s = page.locator("#pronostico");
  await expect(s.locator(".pasos button")).toHaveCount(3);
  // En celular, el texto de cada paso y el gráfico se ven junto al botón.
  await page.setViewportSize({ width: 390, height: 844 });
  const play = (await s.locator(".reproducir").boundingBox())!, curve = (await s.locator(".curva").boundingBox())!;
  expect(play.y).toBeLessThan(curve.y);
  expect(curve.y + curve.height - play.y).toBeLessThan(700);
  await s.locator(".reproducir").click();
  await expect(s.locator(".mes")).toHaveText("Lo que pasó");
  await expect(s.locator(".mes")).toHaveText("Pronóstico de diciembre", { timeout: 8000 });
  await s.locator(".reproducir").click();
  await expect(s.locator(".reproducir")).toHaveText("Ver la tendencia");
});

test("sin pronóstico se enlaza al Enfen", async ({ page }) => {
  await page.route("**/forecast.json", (r) => r.abort());
  await page.goto("/?quieto");
  await expect(page.locator("#pronostico-error")).toBeVisible({ timeout: 8000 });
  await expect(page.locator("#pronostico")).toBeHidden();
});

test("la historia se cuenta en 3D: siete escenas, del océano al balde", async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?quieto&lugar=callao");
  await expect(page.locator("#fecha")).toHaveText("21 de diciembre de 2026");
  await expect(page.locator("#camino")).toBeHidden();
  const s = page.locator("#viaje");
  await s.scrollIntoViewIfNeeded();
  await expect(s).toHaveClass("lista", { timeout: 20_000 });
  const go = (i: number) => page.evaluate((i) => { const e = document.querySelectorAll<HTMLElement>(".escena3d")[i]; scrollTo({ top: e.getBoundingClientRect().top + scrollY + 20, behavior: "instant" }); }, i);
  await go(0);
  await expect(s.locator(".cuenta")).toContainText("1 de enero, frente al Callao");
  for (let i = 1; i < 7; i++) { await go(i); await expect(s).toHaveAttribute("data-paso", String(i)); }
  await expect(s.locator(".hora3d")).toContainText("diciembre, de");
  await expect(s.locator(".escena3d").nth(5)).toContainText("Los modelos esperan");
  await s.getByRole("button", { name: "Tapar el balde" }).click();
  await expect(s.locator(".escena3d h3").last()).toHaveText("Balde tapado, criadero cerrado");
  // Cada tarjeta entra completa en un celular chico.
  await page.setViewportSize({ width: 360, height: 640 });
  for (const c of await s.locator(".tarjeta3d").all()) expect((await c.boundingBox())!.height).toBeLessThan(640 * 0.37 + 40);
  expect(await noOverflow(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("después de la historia vienen la acción y el respaldo", async ({ page }) => {
  await page.goto("/?quieto");
  await expect(page.locator(".oficial")).toContainText("Comunicado Enfen N°");
  const parts = await page.locator("main > [id]:visible").evaluateAll((all) => all.map((e) => e.id));
  expect(parts).toEqual(["tiempo", "viaje", "cap-hacer", "cap-2027", "cap-lluvia", "cap-antes", "entender"]);
  await page.locator("#cap-antes > summary").click();
  await expect(page.locator("#tendencia .precedente")).toContainText("1983");
  await page.locator("#hacer .avisar").click();
  await expect(page.locator("#tarjeta")).toBeVisible();
});

test("busca un distrito, lo cuenta en toda la página y lo recuerda", async ({ page }) => {
  await page.goto("/?quieto");
  await page.getByLabel("¿Dónde vives?").fill("sjl");
  await expect(page.locator("#lugares li").first()).toContainText("San Juan de Lurigancho");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator("#titular")).toContainText("El mar más cercano a San Juan de Lurigancho está");
  await expect(page).toHaveURL(/lugar=150132/);
  await expect(page.locator("#zona")).toContainText("Rímac");
  await expect(page.locator("#zona")).toContainText("no calculamos el riesgo de San Juan de Lurigancho");
  await page.goto("/?quieto");
  await expect(page.locator("#titular")).toContainText("San Juan de Lurigancho");
  await page.getByLabel("Elige tu costa").selectOption("ilo");
  await expect(page.locator("#zona")).toBeHidden();
  await expect(page).toHaveURL(/lugar=ilo/);
});

test("lejos del mar lo dice, y en otro país remite a su servicio oficial", async ({ page }) => {
  await page.goto("/?quieto&lugar=080101");
  await expect(page.locator("#lejos")).toContainText("Cusco está lejos de la costa");
  const search = page.getByLabel("¿Dónde vives?");
  await search.fill("guayaquil");
  await page.locator("#lugares li").first().click();
  await expect(page.locator("#titular")).toContainText("más cercano a Guayaquil está");
  await expect(page.locator("#lejos")).toBeHidden();
  await expect(page.locator(".datos")).toBeHidden();
  await expect(page.locator(".oficial-pais")).toHaveAttribute("href", /inamhi/);
  await search.fill("zzzz");
  await expect(page.locator("#donde [role=status]")).toContainText("No lo encontramos");
});

test("si falla la serie del lugar, conserva el anterior y lo avisa", async ({ page }) => {
  await page.route("**/costa.json", (r) => r.abort());
  await page.goto("/?quieto&lugar=paita");
  await page.getByLabel("¿Dónde vives?").fill("guayaquil");
  await page.locator("#lugares li").first().click();
  await expect(page.locator("#donde [role=status]")).toContainText("No se pudo cargar el mar de Guayaquil");
  await expect(page.locator("#titular")).toContainText("frente a Paita");
});
