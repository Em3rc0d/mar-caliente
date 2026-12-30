import { expect, test } from "@playwright/test";

const noOverflow = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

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
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith("webgl") ? null : (get as Function).call(this, type, ...rest);
    } as never;
  });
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
  await expect(page.locator("#tendencia .fecha")).toHaveText("21 de diciembre de 2026", { timeout: 8000 });
  await page.route("**/events.json", (r) => r.abort());
  await page.reload();
  await expect(page.locator("#tendencia-error")).toContainText("Vuelve a cargar la página", { timeout: 8000 });
});

test("elegir mi costa cambia frase, datos, gráfico y enlace", async ({ page }) => {
  await page.goto("/?quieto");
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
  await expect(page.locator("#nombre")).toHaveText("Ilo");
  await expect(page.locator("#fecha")).toHaveText("1 de julio de 2026");
  await page.goto("/?quieto&lugar=inventado&fecha=2050-01-01");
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
