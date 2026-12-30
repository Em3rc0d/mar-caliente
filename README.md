# Mar Caliente

**¿Cómo está el mar frente a tu costa, y es normal?** Mar Caliente lo responde cada día para seis puertos del Perú durante El Niño 2026-27, con datos abiertos de la NOAA.

**[Abrir la web](https://mar-caliente.pages.dev)**

![Mar Caliente mostrando el mar frente a Paita](docs/portada.png)

## Qué puedes hacer
- Elegir tu costa y ver la temperatura, lo normal para la fecha y la diferencia con 1997.
- Recorrer 2026 en un globo 3D, o en un mapa plano si tu equipo no tiene 3D.
- Comparar cada día con 1982-83, 1997-98 y 2016-17, junto a la perspectiva oficial del Enfen.
- Crear una tarjeta con fuente y fecha para compartir.

## Cómo funciona

```mermaid
flowchart LR
  A[NOAA OISST<br/>copia pública] --> C[Python en<br/>GitHub Actions]
  B[NOAA ERDDAP<br/>respaldo] --> C
  C -->|valida y calcula| D[(rama datos)]
  D --> E[Web en<br/>TypeScript]
  E --> F[(rama sitio)]
  F --> G[Cloudflare Pages]
  C -->|falla o dato raro| H[Aviso en Issues]
```

El proceso está programado cuatro veces al día (la activación por horario sigue [en verificación](docs/integridad-datos.md)). Si nada cambió, no publica nada. Si la fuente falla, la web conserva el último dato bueno y muestra su fecha.

## Decisiones de ingeniería
- **Datos preliminares y finales.** El preliminar se publica primero y el final lo reemplaza unas dos semanas después, sin duplicar el día.
- **Validación antes de publicar.** Se revisan la fecha interna, la grilla, el rango, las celdas de mar y los saltos bruscos. Un día dudoso se aparta y abre un aviso.
- **«Normal» propio.** Promedio 1991-2020 por celda y día del año con ventana de 11 días, calculado con 10 958 archivos.
- **Control externo.** El promedio Niño 1+2 se compara con el índice semanal del CPC. En las cuatro semanas de diciembre de 2026 revisadas, la mayor diferencia fue de 0,08 °C.
- **Trazabilidad.** Cada día guarda su archivo de origen y su huella SHA-256.
- **Costo cero.** Sin servidores ni base de datos: archivos estáticos y planes gratuitos.

## Límites
- Es una estimación que combina satélites, barcos y boyas, no una medición directa. Cerca de la costa tiene más error.
- Celdas de unos 28 km: no distingue una playa de otra ni equivale a medir en el muelle.
- El dato llega con uno o dos días de retraso.
- La temperatura del mar no indica por sí sola lluvias ni inundaciones. No es un sistema de alerta: consulta al Senamhi y al Indeci.
- La NOAA cambió insumos del producto en 2016: comparar con 1982 o 1997 sirve para diferencias grandes, no para décimas.
- Las comparaciones no descuentan el calentamiento del océano a largo plazo.

## Probarlo en tu equipo

```bash
cd pipeline && pip install -e ".[dev]" && pytest
cd ../web && npm ci && npm test
python scripts/datos_de_prueba.py   # datos inventados, marcados como tales
npm run dev
```

## Fuentes
- [NOAA OISST v2.1](https://www.ncei.noaa.gov/products/optimum-interpolation-sst)
- [Índices semanales del CPC](https://www.cpc.ncep.noaa.gov/data/indices/)
- [Comunicados del Enfen](https://enfen.imarpe.gob.pe/comunicados/)
- Países: [Natural Earth](https://www.naturalearthdata.com/) mediante `world-atlas`

Proyecto independiente, sin relación con la NOAA ni con el Enfen. Código bajo licencia MIT. Más en [definición de producto](docs/producto.md) y [auditoría de las cifras](docs/integridad-datos.md).
