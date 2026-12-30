# Del mar a tu casa: reglas y prueba de fuentes

Rama `del-mar-a-tu-casa`. Prueba del 30 de diciembre de 2026. Nada de esto está en la web publicada.

## Reglas del producto

El océano es el protagonista. Mar Caliente no es un portal de dengue. Tres cosas no se mezclan:

1. **Relación científica:** el mar, las lluvias y las condiciones que pueden favorecer brotes. Se explica, con su fuente.
2. **Información sanitaria:** casos y recomendaciones oficiales. Se cita, con fecha de corte.
3. **Riesgo local:** no se estima sin un modelo validado.

## Resultado

| Fuente | Resultado | Decisión |
|---|---|---|
| Lluvia: NASA IMERG, copia de dynamical.org | Funciona sin cuenta. Versión rápida con 5,2 h de retraso; tardía con 16,2 h. Sin huecos en 24 h. CC BY 4.0 | Usar la tardía |
| Temperatura del aire: METAR de aeropuertos | Funciona. 9 de 9 aeropuertos con dato de la última hora; 4 no informan las 24 horas | Usar, como «temperatura en el aeropuerto» |
| Avisos del Senamhi | La web rechaza la conexión. IDESEP responde, pero `view_aviso` llegó vacía mientras regía el aviso 544 | No automatizar; enlazar |
| Dengue: CDC Perú | Datos abiertos responde 418. En el tablero, robots.txt da 503. PDF semanal: 18,5 MB y descarga incompleta tras 150 s | No automatizar; enlazar |

## Por qué importa

- **Vacío no es «sin avisos».** Con `view_aviso` la web habría dicho que no había avisos en un día de lluvia extrema.
- **`view_aviso24h` sí tiene fecha de hoy**, pero su texto habla de activación de quebradas, no de lluvia. No se sabe qué significa cada nivel, y marca nivel 3 en Ilo sin que lo hayamos contrastado. No se usa hasta confirmarlo con el Senamhi.
- **La lluvia por satélite es una estimación.** En las mismas 24 horas, Tumbes da 39,2 mm en la versión rápida y 28,6 mm en la tardía. Falta contrastarla con pluviómetros.
- **Bloqueos:** no se rodean.

## Evidencia y errores propios

- `fuentes/informe-ronda-1.json`, `informe-ronda-2.json` e `informe.json` (última ronda). La tercera ronda superó los 15 minutos y no dejó informe.
- En la ronda 1 se visitó una vez el tablero del CDC pese a que su robots.txt daba 503. Desde la ronda 2, un 5xx impide la visita.
- `aviso_hidro_priv` aparece en la lista pública de IDESEP. No se abrió.

## Sin resolver

- Significado de los niveles de `view_aviso24h` y condiciones de uso de IDESEP (el servicio declara «NONE», que puede ser el valor de fábrica).
- Contraste de IMERG con estaciones de lluvia.
- Continuidad de dynamical.org: es un tercero, no la NASA.

## Lluvia por satélite frente a tierra

**Sirve para ver por dónde llovió, no cuánto.** Datos en `fuentes/informe-estaciones.json`.

Aeropuertos, 1 de noviembre a 28 de diciembre de 2026. «Vio» = 1 mm o más en el día de Lima.
| Aeropuerto | Días con lluvia reportada | El satélite la vio | Lluvia que nadie reportó |
|---|---|---|---|
| Piura | 28 | 22 | 4 |
| Chiclayo | 15 | 9 | 5 |
| Trujillo | 12 | 7 | 1 |
| Lima | 10 (garúa) | 0 | 0 |

Tumbes y Talara tienen pocos días con reportes completos, y no se usan en la cuenta.

Cantidad, enero a mayo de 2023 (GHCN-Daily): sumando 67 días de Piura, Chiclayo, Trujillo y Lima, tierra midió 259 mm y el satélite 691 mm, 2,7 veces más. Límites: son pocos días, el día de medición no es seguro y esas estaciones pueden reportar de menos. Todavía no hay cantidades de 2026 en esa red.

## Funciona así

- «Del mar a tu casa» (`web/src/scene.ts`, `story.ts`), el mapa de lluvia (`rain.ts`) y «¿Qué viene y cuánto creerle?» (`forecast.ts`).
- `pipeline/marcaliente/extras.py` corre dentro de «Actualizar datos», cuatro veces al día. La lluvia avanza cuando hay horas nuevas. El pronóstico se baja cuando la NOAA publica otra emisión, hacia el día 8 de cada mes.
- Si algo falla, se conserva lo anterior y el mar se publica igual. Se abre un aviso si la lluvia pasa de 48 horas o si el día 15 aún no hay pronóstico del mes.
- Ensayo en `fuentes/ensayo.json`.

## Antes de pasar a main

- Borrar `.github/workflows/ensayo.yml`.
- Probar en un celular real.
- Aprobar el texto de salud.
