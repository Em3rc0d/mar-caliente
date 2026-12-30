# Mar Caliente: diseño

Globo 3D en español que muestra El Niño 2026-27 desde la costa peruana y lo compara con 1982-83, 1997-98 y 2017. Versión con comentarios: https://claude.ai/artifact/2BfZicvxdwoFvBb9TXmdbn

## Intención
- Que cualquier persona en Perú entienda qué tan caliente está su mar frente a los eventos que recuerda.
- Proyecto público que demuestre ingeniería de datos, geoespacial, 3D y CI/CD.
- Publicar mientras el evento sigue activo.

## Restricciones
- Costo S/ 0. Ningún servicio que pida tarjeta. Sin cuenta de AWS. Repo público.
- Sin pronósticos propios, alertas de emergencia ni mapas de inundación.
- Nunca se inventa ni interpola un día faltante.
- Primero celular. Textos en español.

## Datos
- Principal: OISST v2.1 de la NOAA, bucket público `noaa-cdr-sea-surface-temp-optimum-interpolation-pds`, sin cuenta.
- Respaldo: el mismo producto en ERDDAP de CoastWatch. NCEI se retiró: su robots.txt no permite automatizar esa carpeta.
- Control: índice semanal Niño 1+2 del CPC.
- Contexto: comunicados del Enfen; el sistema detecta uno nuevo y una persona aprueba el texto.
- Preliminar: suele llegar al día siguiente; en diciembre hubo un atraso de 5 días. Final: unos 16 días después y reemplaza al preliminar.
- Anomalía propia: SST menos climatología 1991-2020, ventana de 11 días. La del archivo usa 1971-2000 y no se usa.

## Producto
1. Globo con recorrido diario de 2026 que termina frente a Perú.
2. Comparador alineado por fecha del calendario.
3. «Tu costa»: Tumbes, Paita, Chimbote, Callao, Pisco e Ilo, con tarjeta para compartir.
4. «Qué significa», con enlaces a Enfen, Senamhi e Indeci.
5. Fecha y estado del dato siempre visibles.

## Enfoques
- La web consulta a la NOAA: frágil y lenta en celular. Descartado.
- AWS sin servidores: exige cuenta y puede cobrar. Descartado por el dueño.
- **GitHub Actions + Cloudflare Pages: elegido.** Gratis y con historial visible.
