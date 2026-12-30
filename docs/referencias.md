# Referencias: quién más muestra o predice El Niño

Revisión del 30 de diciembre de 2026.

## Webs peruanas (abiertas ese día)
- **fen.pe**: portada con estado del Enfen, avisos, río Piura, albergues, bonos y alertas. Muestra los avisos del Senamhi «vía COEN-Indeci». Prohíbe copiar su diseño, código y textos.
- **Visor Niño 360** (irisanalytics.org): buscador por distrito, pronóstico, ríos, dengue por distrito y presupuesto.
- **elnino2027.org**: mapas, estaciones, alertas y mensajes de emergencia para Perú y Ecuador.
- **Monitor FEN Perú** (inberninzon): compara 2026 con otros eventos. El 30 de diciembre mostraba datos del día 12 y «0 avisos activos».
- **tormentas-peru** (jotitaf235): pronóstico de 48 horas verificado con aeropuertos. Solo se leyó su repositorio.

## Pronóstico
- **Enfen**: el oficial para el Perú.
- **CPC/NOAA e IRI**: miden el Pacífico central (Niño 3.4), no la costa peruana.
- **NMME (NOAA)**: NetCDF mensuales, gratis y sin cuenta. Sirven para Niño 1+2. Ver `fuentes/informe-pronosticos.json`.
- **Copernicus C3S**: requiere cuenta y aceptar su licencia. No probado.

## Dengue
- **DIRE** (UC San Diego, Unicef): predice dengue y malaria en Perú y Brasil para autoridades.
- Mills y Donnelly (2024): modelo mensual para Piura, Tumbes y Lambayeque.

## Decisión propuesta
No competir en alertas ni emergencias. Hacer bien lo que no se vio en esas webs: explicar el recorrido del mar a la casa y mostrar cuánto aciertan los pronósticos.

## Comparación de NMME con lo que pasó

Primero se sospechó que parte de la diferencia venía de medir distinto. **Se revisó y no es así:**
- Con las mismas 114 celdas de mar, el dato observado cambia menos de 0,02 °C.
- El índice de Mar Caliente y el mensual oficial de la NOAA difieren como máximo 0,13 °C en 2026.
- De abril de 2018 a 2025, los modelos no tienen sesgo hacia abajo (+0,18 °C a tres meses).

Resultado a tres meses, con 101 pronósticos comparables:
| Meses | Pronósticos | Error medio | Se quedaron cortos |
|---|---|---|---|
| Comunes | 84 | 0,57 °C | 30 |
| Mar muy caliente (+1,5 °C o más) | 17 | 1,17 °C | 17 |

Límites:
- Los 17 meses calientes son solo dos eventos, 2023 y 2026, y los meses seguidos se parecen entre sí. Es una señal, no una regla.
- Los modelos que forman NMME cambiaron con los años.
- Es el mar entre 0° y 10° sur, no un puerto ni la lluvia.
- La cuenta vive en `pipeline/marcaliente/forecast.py`; los datos, en `fuentes/informe-pronosticos.json`.
