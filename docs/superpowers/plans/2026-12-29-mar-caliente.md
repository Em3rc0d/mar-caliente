# Mar Caliente Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publicar un globo 3D de El Niño visto desde Perú, con datos de la NOAA que se actualizan solos cada día.

**Architecture:** Un paquete Python corre en GitHub Actions, valida OISST, calcula la anomalía 1991-2020 y deja capas PNG y JSON en la rama `datos`. Una web estática lee solo esos archivos y se despliega en Cloudflare Pages.

**Tech Stack:** Python 3.13, numpy, netCDF4, Pillow, requests, pytest · TypeScript, Vite, three.js, Vitest, Playwright · GitHub Actions, Wrangler.

**Spec:** `docs/superpowers/specs/2026-12-29-mar-caliente-design.md`

## Global Constraints

- Costo S/ 0: solo planes gratuitos, sin tarjeta ni cuenta de AWS. Repo público.
- Cloudflare Pages gratis: 500 despliegues al mes, 20 000 archivos, 25 MiB por archivo. Desplegar solo si cambió algo.
- Ningún día faltante se estima ni interpola.
- La anomalía usa siempre 1991-2020 con ventana de 11 días; nunca la variable `anom` del archivo.
- Textos visibles en español. Nunca «alerta», «pronóstico» o «en vivo» sobre datos propios.
- Región de datos: 30°S a 30°N y 120°E a 290°E. Grilla `240 × 680`, 0,25°. El globo muestra el planeta; fuera de la región el mar queda neutro.
- Longitudes internas de 0 a 360. Fechas ISO; «hoy» para el visitante es America/Lima.

## Review Focus

1. La fuente devuelve HTML o un archivo cortado con extensión `.nc`: se aparta, se avisa y queda el último dato bueno. (Tarea 1)
2. Dos corridas a la vez: ninguna pisa a la otra. (Tarea 4)
3. Celular sin WebGL: ve un mapa plano con los mismos datos, no una pantalla vacía. (Tarea 6)
4. Hay huecos en la serie: la línea se corta y el reproductor los salta diciendo la fecha real. (Tarea 6)
5. Un índice en caché apunta a una capa ya reemplazada: la web recarga el índice una vez. (Tarea 6)

## Archivos

| Ruta | Responsabilidad |
|---|---|
| `pipeline/marcaliente/source.py` | Listar, descargar y abrir OISST; respaldos |
| `pipeline/marcaliente/grid.py` | Recorte, máscaras, promedio Niño 1+2 y puntos de costa |
| `pipeline/marcaliente/climatology.py` | Base 1991-2020 |
| `pipeline/marcaliente/validate.py` | Reglas de aceptación |
| `pipeline/marcaliente/store.py` | Capas, JSON e índice |
| `pipeline/marcaliente/checks.py` | Control CPC y detección de Enfen |
| `pipeline/marcaliente/cli.py` | Comandos `probe`, `climatology`, `events`, `update`, `check` |
| `web/src/{data,align,color,globe,flatmap,timeline,coast,card,main}.ts` | Interfaz |
| `web/public/content/enfen.json` | Resumen aprobado a mano |
| `.github/workflows/{ci,probe,build-base,update,check}.yml` | Automatización |

---

### Task 1: Leer y validar un día real

**Files:** Create `pipeline/pyproject.toml`, `source.py`, `grid.py`, `validate.py`, `cli.py`, `.github/workflows/ci.yml`, `.github/workflows/probe.yml`. Test `pipeline/tests/test_source.py`, `test_grid.py`, `test_validate.py`, `conftest.py` (genera un NetCDF sintético de 720 × 1440 con `sst(time,zlev,lat,lon)`).

**Interfaces — Produces:**
- `Remote(date: date, stage: Literal["preliminary","final"], key: str, etag: str)`
- `list_remote(year: int, month: int) -> list[Remote]`
- `fetch(r: Remote) -> tuple[bytes, str]` (contenido y origen: `s3` o `erddap`)
- `open_sst(raw: bytes, expected: date) -> np.ndarray` float32 `(240, 680)`, tierra = NaN; lanza `BadFile`
- `nino12(field) -> float` (0-10°S, 270-280°E, ponderado por coseno de latitud)
- `COAST: dict[str, tuple[float, float]]`; `coast_values(field) -> dict[str, float]`
- `validate(sst, prev_sst, jump, max_jump) -> list[str]` (vacía = aceptado)

- [ ] **Step 1: Pruebas que fallan**

```python
def test_parses_both_stages(s3_xml):
    rs = parse_listing(s3_xml)
    assert [(r.date.isoformat(), r.stage) for r in rs] == [
        ("2026-12-01", "final"), ("2026-12-01", "preliminary")]

@pytest.mark.parametrize("raw", [b"<html>503</html>", b"", b"\x89HDF\r\n\x1a\n cortado"])
def test_bad_bytes_raise_badfile(raw):
    with pytest.raises(BadFile): open_sst(raw, date(2026, 12, 1))

def test_internal_date_must_match(nc_dec_1):
    with pytest.raises(BadFile, match="fecha"): open_sst(nc_dec_1, date(2026, 12, 2))

def test_crop_shape_and_orientation(nc_dec_1):
    a = open_sst(nc_dec_1, date(2026, 12, 1))
    assert a.shape == (240, 680)          # fila 0 = -29.875, columna 0 = 120.125

def test_nino12_uses_only_its_box():
    f = np.zeros((240, 680), "f4"); f[80:120, 600:640] = 5
    assert nino12(f) == pytest.approx(5)

def test_fallback_order(monkeypatch): ...  # S3 falla -> origen "erddap"; aserción: fetch(r)[1] == "erddap"

def test_validation_rules(field):
    assert validate(field, field, 0.1, 1.0) == []
    assert "rango" in validate(field + 40, field, 0.1, 1.0)[0]
    assert "salto" in validate(field, field, 1.6, 1.0)[0]
    assert "celdas" in validate(with_2pct_less_ocean(field), field, 0.1, 1.0)[0]
```

- [ ] **Step 2:** `cd pipeline && pytest -q` → falla por módulos inexistentes.
- [ ] **Step 3: Implementar.** Rango válido −3 a 45 °C. Celdas de mar: diferencia máxima 1 %. Salto: rechaza si supera `1.5 × max_jump`, porque este evento ya rebasa registros. Costa: promedio de celdas a 50 km o menos de Tumbes (−3.50, 279.40), Paita (−5.09, 278.80), Chimbote (−9.08, 281.35), Callao (−12.06, 282.80), Pisco (−13.71, 283.70) e Ilo (−17.64, 288.60). Tres intentos por origen, espera de 2, 8 y 30 s.
- [ ] **Step 4:** `pytest -q` → todo pasa.
- [ ] **Step 5: `probe.yml`** (manual): lista los últimos 40 días, procesa el más reciente y escribe en el resumen de la corrida: fecha, etapa, retraso, origen, Niño 1+2 en SST y seis puntos de costa.
- [ ] **Step 6:** Commit, push y ejecutar `probe`. Aceptado si cada punto tiene al menos 3 celdas de mar y las SST están entre 14 y 34 °C. **Si la copia pública lleva más de 7 días sin datos, detenerse y decidir la fuente con el dueño.**

### Task 2: Base 1991-2020

**Files:** Create `climatology.py`, `.github/workflows/build-base.yml`. Test `tests/test_climatology.py`.

**Interfaces — Consumes:** `list_remote`, `fetch`, `open_sst`, `nino12`. **Produces:**
- `doy(d: date) -> int` 0-365, con 29 de febrero = 59 y 1 de marzo = 60 siempre
- `accumulate(days) -> tuple[sum: f4[366,240,680], count: u1[366,240,680]]`
- `finish(parts) -> np.ndarray` int16 en centésimas de °C, `-32768` = sin dato
- `load_base(path) -> Base` con `.anomaly(sst, d) -> np.ndarray` y `.max_jump: float`

- [ ] **Step 1: Pruebas:** `doy(date(2023,3,1)) == doy(date(2024,3,1)) == 60`; con SST constante 20 el resultado es 20.00 en los 366 días; el 29 de febrero tiene valor aunque la parte solo contenga años no bisiestos; la ventana del 1 de enero incluye del 27 de diciembre al 6 de enero.
- [ ] **Step 2:** Ejecutar y ver fallar.
- [ ] **Step 3: Implementar.** Para cada día: `suma(sum[ventana]) / suma(count[ventana])`, ventana circular de ±5. `max_jump` = mayor cambio diario absoluto de la anomalía Niño 1+2 en 1991-2020.
- [ ] **Step 4:** Ejecutar y ver pasar.
- [ ] **Step 5: Workflow manual** con seis trabajos de cinco años; cada archivo se borra tras sumarse; partes con retención de 1 día; un trabajo final publica `base-1991-2020.npz` en el Release `base-v1`.
- [ ] **Step 6:** Commit, push y ejecutar. Aceptado si hay 10 958 días procesados o los faltantes quedan listados en el Release.

### Task 3: Capas, series y eventos

**Files:** Create `store.py`; añadir trabajo `events` a `build-base.yml`. Test `tests/test_store.py`.

**Interfaces — Consumes:** `Base`, `Remote`, `coast_values`, `nino12`. **Produces:**
- `encode(anom) -> bytes`: PNG gris de 8 bits; 0 = sin dato; 1-255 = −10 a +10 °C; fila 0 = norte
- `put_day(root, remote, origin, sha256, anom)`; `write_index(root, now)`
- `index.json`: `{schema:1, generated_at, latest:{date,stage}, days:[{date,stage,layer,nino12,coast,source_key,origin,sha256}], missing:[date]}`
- `events.json`: `{"1982":{start,frames:[{date,layer,nino12,coast}]},"1997":…,"2016":…}`

- [ ] **Step 1: Pruebas:** decodificar `encode` difiere 0,04 °C o menos; valores sobre 10 saturan en 255; `put_day` final reemplaza al preliminar y deja una sola entrada y un solo archivo; preliminar nunca reemplaza a final; un hueco aparece en `missing`; el nombre de la capa contiene los 8 primeros caracteres de su hash.
- [ ] **Step 2:** Ver fallar. **Step 3:** Implementar; `index.json` se escribe en temporal y se renombra al final. **Step 4:** Ver pasar.
- [ ] **Step 5: Generar eventos** cada 5 días: 1982-01-01 a 1983-07-31, 1997-01-01 a 1998-07-31 y 2016-12-01 a 2017-06-30. Publicar `events.zip` en el Release `base-v1`.
- [ ] **Step 6:** Commit y ejecutar. Aceptado si Niño 1+2 es positivo en diciembre de 1982, diciembre de 1997 y marzo de 2017.

### Task 4: Actualización diaria

**Files:** Modify `cli.py`; create `.github/workflows/update.yml`. Test `tests/test_update.py`.

**Interfaces — Produces:** `plan_updates(remote, published, today) -> list[Remote]`; `update(root, today) -> Report(added, replaced, rejected, latest_age_days)`

- [ ] **Step 1: Pruebas:**

```python
def test_five_late_days_are_all_taken(): assert len(plan_updates(prelim("12-10","12-14"), upto("12-09"), D("12-15"))) == 5
def test_final_replaces_preliminary(): assert plan_updates([final("12-07")], {D("12-07"): "preliminary"}, D("12-23"))[0].stage == "final"
def test_nothing_new_is_empty(): assert plan_updates([final("12-07")], {D("12-07"): "final"}, D("12-23")) == []
def test_window_grows_after_outage(): ...   # último publicado hace 45 días: se piden todos los faltantes
def test_rejected_day_keeps_last_good(tmp_path): ...  # latest no cambia y Report.rejected contiene la fecha
def test_second_run_changes_no_bytes(tmp_path): ...   # hash del directorio idéntico
```

- [ ] **Step 2:** Ver fallar. **Step 3:** Implementar; la ventana empieza 30 días antes del último día publicado, o el 2026-01-01 si no hay ninguno. Un día rechazado se reintenta y puede aceptarse a mano con `update --accept YYYY-MM-DD`. **Step 4:** Ver pasar.
- [ ] **Step 5: Workflow** `cron: "17 */3 * * *"` y manual, `concurrency: {group: datos, cancel-in-progress: false}`, permisos `contents: write` e `issues: write`. Restaura `datos`, actualiza y, solo si hubo cambios, reemplaza la rama con un único commit.
- [ ] **Step 6: Avisos.** Un issue abierto por tipo (`fallo`, `rechazado`, `sin-datos-3-dias`), sin duplicados; se cierra solo al recuperarse.
- [ ] **Step 7:** Commit y ejecutar dos veces. Aceptado si la segunda corrida no crea commit.

### Task 5: Controles semanales

**Files:** Create `checks.py`, `.github/workflows/check.yml`. Test `tests/test_checks.py`.

**Interfaces — Produces:** `parse_cpc(text) -> dict[date, float]`; `cpc_drift(ours, cpc) -> float | None`; `latest_enfen(html) -> tuple[int, int] | None` (número, año)

- [ ] **Step 1: Pruebas:** `latest_enfen("Comunicado Oficial Enfen N° 22-2026 … N° 21-2026") == (22, 2026)`; HTML sin comunicados devuelve `None` y abre aviso; `cpc_drift` con diferencia constante es 0; con menos de 6 semanas en común devuelve `None`.
- [ ] **Step 2:** Ver fallar. **Step 3:** Implementar. Comparar semanas de 7 días centradas en miércoles; `drift` = diferencia de la última semana menos la mediana de las 12 anteriores; aviso si supera 0,7 °C. **Step 4:** Ver pasar.
- [ ] **Step 5: Workflow:** CPC los martes y Enfen a diario. Un comunicado nuevo abre un issue con el enlace; nunca modifica `enfen.json`.
- [ ] **Step 6:** Commit y ejecutar.

### Task 6: Globo y línea de tiempo

**Files:** Create `web/` (Vite), `data.ts`, `color.ts`, `globe.ts`, `flatmap.ts`, `timeline.ts`, `main.ts`. Test `web/src/*.test.ts`, `web/e2e/globe.spec.ts`.

**Interfaces — Produces:** `loadIndex(): Promise<Index>`; `freshness(latest, today): "ok"|"late"|"stale"`; `loadLayer(day): Promise<ImageBitmap>`; `View { show(layer): void; flyToPeru(): void; dispose(): void }`, implementada por `Globe` y `FlatMap`

- [ ] **Step 1: Pruebas:** 3 días → `ok`, 4 y 7 → `late`, 8 → `stale`, usando la fecha de Lima; un 404 de capa recarga el índice una sola vez; el reproductor pasa del 9 al 12 si faltan 10 y 11 y muestra «12 de diciembre»; `color(0)` es neutro y sin dato es transparente.
- [ ] **Step 2:** Ver fallar. **Step 3:** Implementar. Color en el shader; tierra desde `world-atlas`; escala divergente legible con daltonismo y leyenda en °C; `prefers-reduced-motion` desactiva el recorrido automático; máximo 30 capas en memoria. Dirección visual: aplicar `frontend-design` antes del CSS.
- [ ] **Step 4:** Ver pasar. **Step 5: Playwright** a 390 × 844: globo visible, fecha visible, sin desborde horizontal; con WebGL desactivado aparece el mapa plano.
- [ ] **Step 6:** Commit y enviar captura al dueño para aprobar el aspecto **antes** de la Tarea 7.

### Task 7: Comparador, Tu costa y contexto

**Files:** Create `align.ts`, `coast.ts`, `card.ts`, `web/public/content/enfen.json`; modify `main.ts`. Test `align.test.ts`, `card.test.ts`, `web/e2e/story.spec.ts`.

**Interfaces — Produces:** `aligned(event, date): Frame | null`; `drawCard(place, value, date): Promise<Blob>` (PNG 1080 × 1350)

- [ ] **Step 1: Pruebas:** 2026-12-29 se alinea con el último cuadro igual o anterior a 1982-12-29, 1997-12-29 y 2016-12-29; 2026-06-01 en el evento de 2017 devuelve `null` y muestra «Ese año el calentamiento aún no empezaba»; la tarjeta incluye lugar, valor, fecha y «Fuente: NOAA OISST».
- [ ] **Step 2:** Ver fallar. **Step 3:** Implementar. Textos fijos: «frente a Paita», «más caliente de lo normal para esta fecha (1991-2020)» y «La temperatura del mar no indica por sí sola si habrá lluvias o inundaciones en tu zona». Compartir con Web Share y descarga como alternativa. Nota breve sobre por qué la cifra difiere de otras. **Step 4:** Ver pasar.
- [ ] **Step 5:** Redactar `enfen.json` con número, fecha, resumen y enlace; el dueño lo aprueba. Commit.

### Task 8: Publicar

**Files:** Modify `update.yml`; create `README.md`, `LICENSE` (MIT).

**Requisito del dueño:** crear el proyecto de Pages y guardar `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` como secretos del repo. Nunca se pegan en el chat.

- [ ] **Step 1:** Desplegar con Wrangler tras un cambio en `datos` o en `web/`, solo si pasan las pruebas y hay menos de 20 000 archivos.
- [ ] **Step 2:** README con demo, diagrama, fuentes, método, límites y cómo correrlo.
- [ ] **Step 3:** Verificar en un celular real y con Lighthouse móvil: rendimiento de 80 o más y accesibilidad de 95 o más.
- [ ] **Step 4:** Observar 7 días. Terminado si se actualiza sin intervención y al menos un preliminar fue reemplazado por su final.

## Cambios respecto al documento comentado

- Las capas cubren el Pacífico tropical, no todo el planeta: la base completa sería demasiado pesada para un flujo gratuito.
- Coral Reef Watch queda fuera; el control semanal del CPC cubre esa necesidad con menos piezas.
- El salto máximo se calcula con 1991-2020 y tolera 50 % extra, para no rechazar datos reales de un evento sin precedentes.

## Ampliación: tendencias 2027 (pedida el 29 de diciembre)

- [x] Vista día a día: lo medido, 1983, 1998 y 2017 en la misma fecha, y la perspectiva del Enfen. Un día futuro nunca muestra una cifra propia.
- [x] La escala pasa de ±10 a ±14 °C: la Marina reportó más de +12 °C en Talara.
- [x] Los eventos pasados guardan serie diaria; las capas siguen cada 5 días.
- [ ] Temperatura diaria por puerto desde la DHN de la Marina (`naylamp.dhn.mil.pe/tsm_tabla.php`): Talara, Paita, Lobos de Afuera, Chimbote, Callao, San Juan, Mollendo e Ilo. Es una medición en puerto con su propio «normal»; se muestra aparte y nunca se mezcla con OISST. Pendiente: condiciones de uso.
- [ ] Lluvia diaria y perspectiva del Senamhi. Pendiente: confirmar descarga permitida y estable.

## Ampliación: producto (aprobada el 30 de diciembre)

Alcance y razones en `docs/producto.md`.

- [x] «Tu costa» como portada: lugar en la frase, temperatura, normal, 1997, gráfico y globo por puerto.
- [x] Tarjeta para compartir y enlaces por lugar y fecha.
- [x] Etiquetas Observado, Análisis de Mar Caliente y Perspectiva oficial; método y límites.
- [x] Explicación breve de El Niño, README y licencia.
- [ ] Prueba de 10 segundos con cinco personas de la costa.
