# Revisión de integridad de datos

30 de diciembre de 2026. Datos revisados: 28 de diciembre de 2026, preliminar.

**Veredicto:** los cálculos son correctos y reproducibles. La anomalía de Paita, +8,8 °C, no sale de un error de coordenadas, fechas ni promedios. Es una estimación, no una medición directa, y su valor exacto depende del «normal» elegido. La actualización por horario ya corrió una vez de punta a punta; falta comprobar que sea constante.

## Cómo se revisó
`auditoria/auditar.py` no usa código del proyecto. Vuelve a los archivos de la NOAA, busca las celdas con otra fórmula y recalcula. El resultado completo está en [`auditoria-2026-12-30.json`](auditoria-2026-12-30.json).

| Prueba | Resultado |
|---|---|
| Normal recalculado, 30 años × 11 días (330 archivos) | Igual al publicado; diferencia máxima 0,01 °C |
| Muestra al azar: 60 fechas × 6 puertos contra el archivo original | 360 de 360 coinciden; diferencia máxima 0,01 °C |
| SHA-256 de 2026, archivos finales de la muestra | 13 de 13 iguales |
| Archivos de la base 1991-2020 | 10 958 de 10 958 existen |
| Días de 1982-83, 1997-98 y 2016-17 | Completos |
| Días de 2026 | Falta el 15 de noviembre; se muestra vacío |
| Segundo satélite (Coral Reef Watch) | **No respondió. Pendiente** |

## Los seis puertos
Cada puerto es el promedio simple de las celdas de mar con centro a 50 km o menos.

| Puerto | Punto | Celdas de mar | Temperatura | Normal | Anomalía |
|---|---|---|---|---|---|
| Tumbes | 3,50° S, 80,60° O | 7 de 10 | 29,94 | 24,60 | +5,34 |
| Paita | 5,09° S, 81,20° O | 6 de 10 | 29,31 | 20,55 | +8,76 |
| Chimbote | 9,08° S, 78,65° O | 6 de 9 | 27,56 | 19,85 | +7,71 |
| Callao | 12,06° S, 77,20° O | 8 de 11 | 26,59 | 20,17 | +6,43 |
| Pisco | 13,71° S, 76,30° O | 6 de 12 | 25,88 | 19,48 | +6,40 |
| Ilo | 17,64° S, 71,40° O | 7 de 9 | 25,65 | 21,45 | +4,19 |

## Paita, en detalle
- Las seis celdas marcan entre 29,21 y 29,43 °C: ninguna arrastra el promedio.
- El 28 de diciembre más caliente de 1991-2020 fue el de 1997, con 25,72 °C. 2026 lo supera por 3,6 °C.
- **Contraste en el agua:** la Marina (DHN) publicó 29,9 °C para el puerto ese día, 0,6 °C más que nuestra cifra. Su anomalía es mayor, +11,0, porque usa el normal del propio puerto. Lectura manual de su tabla; no la usamos como fuente.
- El mismo contraste en otros puertos: Chimbote 29,3 (nosotros 27,6), Callao 26,0 (26,6) e Ilo 24,6 (25,6). La diferencia va de 0,6 a 1,7 °C, esperable entre un muelle y un área de 50 km.

## Hallazgos y correcciones
1. **«Observado» era un rótulo incorrecto.** OISST combina satélites, barcos y boyas, y completa con un método estadístico donde faltan mediciones. Que no falten días no significa que cada celda se midió. *Corregido: «Estimación de la NOAA».*
2. **Un solo día de 1997 es frágil.** En esa semana, Paita varió entre +5,2 y +6,1; en 1982 hay saltos de hasta 3,2 °C entre un día y otro. *Corregido: la portada y la tarjeta usan el promedio de siete días. En Paita, +5,7.*
3. **El «normal» elegido mueve la cifra.** Con la base 1971-2000 del archivo de la NOAA, Paita sería +7,5 y Tumbes +6,9. *Corregido: se explica en la web.* La conclusión no cambia: es muy anómalo con ambas.
4. **Los insumos no son idénticos entre épocas.** La NOAA mejoró el producto desde enero de 2016. *Corregido: se advierte que la comparación vale para diferencias grandes, no para décimas.*
5. **La serie histórica no guardaba su procedencia por día.** *Corregido: `events/fuentes.json` registra archivo, origen y SHA-256.*
6. **La activación por horario tardó en empezar.** Hasta las 10:34 a. m. no había ninguna corrida con evento `schedule`. La primera se creó a las 12:03 p. m. **En observación.**

### Rectificación sobre el horario
La primera versión de este informe daba como causa probable que la última cuenta que editó el cron fue la de Claude. **Esa hipótesis queda descartada:** la corrida de las 12:03 salió sin cambiar el cron y con `Em3rc0d` como actor. La causa del retraso no está determinada; GitHub documenta que los horarios pueden atrasarse o perderse con carga alta.

### Primera corrida por horario, de punta a punta
| Paso | Evidencia |
|---|---|
| Evento | `schedule`, creado el 30 de diciembre a las 17:03:43 UTC, sobre `80239fa` |
| Consulta | Encontró las versiones finales del 12 y el 14 de diciembre en ERDDAP |
| Validación | Ningún día rechazado, ningún aviso abierto |
| Cambio | Los dos preliminares se reemplazaron. Paita: 12 dic, +8,97 → +8,73; 14 dic, +8,86 → +8,63 |
| Publicación | Ramas `datos` y `sitio` con el mismo índice; la web muestra «publicados el 30 de diciembre a las 12:04 p. m.» |

**Aún no demostrado:** la entrada de un día nuevo por horario. El último dato sigue siendo del 28 de diciembre.

## Qué se puede afirmar
- **Sí:** «Según la estimación de la NOAA, el mar frente a Paita está cerca de 9 °C más caliente que el promedio 1991-2020 para la fecha».
- **Sí:** «Está más caliente que en la misma época de 1997, con el mismo producto».
- **No:** «El termómetro marcó 29,3 °C», «es exactamente 3,1 °C más que en 1997» ni «por eso habrá inundaciones».

## Referencias
- Huang y otros (2021), mejoras de OISST v2.1: https://repository.library.noaa.gov/view/noaa/33412
- Quispe y otros (2019), satélites frente a mediciones en el mar peruano: https://hdl.handle.net/20.500.12958/3396
- Tabla diaria de la DHN: https://www.naylamp.dhn.mil.pe/tsm_tabla.php

## Criterio de salida
- [x] Seis puertos, anomalías, climatología y series verificados
- [x] Comparación con 1997 con método documentado
- [x] Primera corrida por horario verificada de punta a punta
- [ ] Entrada de un día nuevo por horario
- [ ] Siete días de actualización por horario
- [ ] Contraste con un segundo satélite
- [ ] Celular real: globo y botón Compartir
- [ ] Cinco pruebas de comprensión
