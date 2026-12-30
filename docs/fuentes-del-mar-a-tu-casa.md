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

## Prototipo

- «Del mar a tu casa» (`web/src/scene.ts`, `story.ts`): esquema de cinco pasos, con El Niño y en un año normal. Solo la franja de color del mar usa el dato del día.
- «Así se movió la lluvia» (`web/src/rain.ts`, `pipeline/marcaliente/rain.py`): 72 horas de IMERG tardía. La muestra real está en `fuentes/muestra/`.
- «¿Qué viene y cuánto creerle?» (`web/src/forecast.ts`, `pipeline/marcaliente/forecast.py`): pronóstico NMME y su historial.
- Antes de publicar falta: actualización diaria de la lluvia y mensual del pronóstico, contraste con estaciones, prueba en un celular real y aprobación del texto de salud.
