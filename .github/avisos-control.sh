#!/usr/bin/env bash
source "$(dirname "$0")/aviso.sh"

if ! jq -e 'has("errors")' informe.json >/dev/null 2>&1; then
  aviso control true "El control diario falló" "No se generó el informe."
  exit 0
fi
enfen=$(jq -r .enfen informe.json)
aviso control "$(jq '.errors|length>0' informe.json)" "Una fuente de control no se pudo leer" "$(jq -r '.errors|to_entries[]|"- \(.key): \(.value)"' informe.json)"
aviso cpc "$(jq .cpc_alert informe.json)" "Nuestro Niño 1+2 se aleja del CPC" "Cambio: $(jq .cpc_drift informe.json) °C"
aviso enfen "$(jq .enfen_new informe.json)" "Nuevo comunicado del Enfen: N° $enfen" "Revisar y actualizar web/public/content/enfen.json: https://enfen.imarpe.gob.pe/comunicados/"
