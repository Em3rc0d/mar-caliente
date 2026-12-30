#!/usr/bin/env bash
source "$(dirname "$0")/aviso.sh"

fallo=false; [ "$JOB" = success ] || fallo=true
aviso fallo "$fallo" "La actualización falló" "La web sigue con el último dato bueno."
if [ -s informe.json ] && jq -e . informe.json >/dev/null 2>&1; then
  aviso rechazado "$(jq '.rejected|length>0' informe.json)" "Hay días rechazados" "$(jq -r '.rejected|to_entries[]|"- \(.key): \(.value)"' informe.json)"
  edad=$(jq '.latest_age_days // 999' informe.json)
  aviso sin-datos "$([ "$edad" -gt 3 ] && echo true || echo false)" "La NOAA lleva días sin publicar" "El último dato tiene $edad días."
fi
if [ -s informe-extras.json ] && jq -e . informe-extras.json >/dev/null 2>&1; then
  aviso lluvia "$(jq .rain.alert informe-extras.json)" "El mapa de lluvia no se actualiza" "$(jq -r '"Antigüedad: \(.rain.age_hours // "sin datos") horas. Error: \(.rain.error // "ninguno")"' informe-extras.json)"
  aviso pronostico "$(jq .forecast.alert informe-extras.json)" "El pronóstico del mar no se actualiza" "$(jq -r '"Última emisión: \(.forecast.issued // "sin datos"). Error: \(.forecast.error // "ninguno")"' informe-extras.json)"
fi
