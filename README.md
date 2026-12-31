# Mar Caliente

**¿Cómo está el mar frente a tu costa, y es normal?** Mar Caliente lo responde cada día para seis puertos del Perú durante El Niño 2026-27, con datos abiertos de la NOAA.

**[Abrir la web](https://mar-caliente.pages.dev)**

![Mar Caliente mostrando el mar frente a Paita](docs/portada.png)

## Qué puedes hacer
- Elegir tu costa y ver la temperatura, lo normal para la fecha y la diferencia con 1997.
- Recorrer 2026 en un globo 3D, o en un mapa plano si tu equipo no tiene 3D.
- Bajar por una historia en 3D de siete escenas: el año, el calor en relieve, el vapor, la nube, la lluvia real, 2027 y tu casa.
- Ver por dónde se movió la lluvia en los últimos tres días.
- Mirar qué esperan los modelos para 2027 y cuánto se equivocaron antes.
- Comparar cada día con 1982-83, 1997-98 y 2016-17, junto a la perspectiva oficial del Enfen.
- Crear una tarjeta con fuente y fecha para compartir.

## ¿Dónde vives?

El buscador tiene los distritos del Perú y las ciudades de la costa pacífica, de México al norte de Chile. Cada lugar usa el puerto medido más cercano o la serie de su punto de costa.

- `web/public/lugares.json`: la lista. Se rehace con `web/scripts/lugares.py`. Fuentes: [ubigeo-peru-aumentado](https://github.com/jmcastagnetto/ubigeo-peru-aumentado) (MIT) y [GeoNames](https://www.geonames.org/) (CC BY 4.0).
- `costa.json`: la serie diaria de cada punto. La calcula `web/scripts/costa.py` al publicar, desde las capas del mar.
- `zones` y `beach` en `web/public/content/enfen.json`: el resumen del comunicado por zona. Se revisa a mano con cada comunicado nuevo.

El lugar elegido se guarda solo en el navegador. La web no calcula el riesgo de ningún distrito.

## Cómo funciona

```mermaid
flowchart LR
  A[NOAA OISST<br/>copia pública] --> C[Python en<br/>GitHub Actions]
  B[NOAA ERDDAP<br/>respaldo] --> C
  I[NASA IMERG<br/>lluvia, vía dynamical.org] --> C
  J[NOAA NMME<br/>pronóstico mensual] --> C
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
- **Pronósticos con su historial.** En 101 pronósticos hechos tres meses antes, los modelos fallaron 0,6 °C en meses comunes y 1,2 °C con el mar muy caliente, siempre por debajo (17 de 17, en solo dos eventos). [Detalle](docs/referencias.md).
- **Un solo mundo 3D.** La cámara viaja sobre la misma esfera, del Pacífico entero a un balde. Cada escena dice si muestra datos reales, un pronóstico o un esquema; la cordillera, las nubes y la casa son dibujo. Sin WebGL, una animación en 2D cuenta lo mismo.
- **Fuentes separadas.** Si la lluvia o el pronóstico fallan, se conserva lo anterior y el mar se publica igual.
- **Trazabilidad.** Cada día guarda su archivo de origen y su huella SHA-256.
- **Costo cero.** Sin servidores ni base de datos: archivos estáticos y planes gratuitos.

## Límites
- Es una estimación que combina satélites, barcos y boyas, no una medición directa. Cerca de la costa tiene más error.
- Celdas de unos 28 km: no distingue una playa de otra ni equivale a medir en el muelle.
- El dato llega con uno o dos días de retraso.
- La temperatura del mar no indica por sí sola lluvias ni inundaciones. No es un sistema de alerta: consulta al Senamhi y al Indeci.
- La NOAA cambió insumos del producto en 2016: comparar con 1982 o 1997 sirve para diferencias grandes, no para décimas.
- La lluvia por satélite muestra por dónde pasó, no cuánto cayó: [así la comparamos](docs/fuentes-del-mar-a-tu-casa.md) con estaciones en tierra.
- No calcula el riesgo de dengue. El texto de salud resume al Minsa y no lo ha revisado un profesional.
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
- [NASA GPM IMERG](https://dynamical.org/catalog/nasa-imerg-analysis-late/), procesado por dynamical.org, CC BY 4.0
- [NMME](https://www.cpc.ncep.noaa.gov/products/NMME/), de la NOAA
- Países: [Natural Earth](https://www.naturalearthdata.com/) mediante `world-atlas`

Proyecto independiente, sin relación con la NOAA ni con el Enfen. Código bajo licencia MIT. Más en [definición de producto](docs/producto.md) y [auditoría de las cifras](docs/integridad-datos.md).
