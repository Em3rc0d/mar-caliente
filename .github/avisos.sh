#!/usr/bin/env bash
# Un issue abierto por tipo de problema; se cierra solo al recuperarse.
set -euo pipefail
run="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"

aviso() { # tipo, activo, título, texto
  gh label create "$1" --force >/dev/null
  local n; n=$(gh issue list --label "$1" --state open --json number --jq '.[0].number // empty')
  if [ "$2" = true ] && [ -z "$n" ]; then gh issue create --title "$3" --label "$1" --body "$4"$'\n\n'"$run"
  elif [ "$2" = false ] && [ -n "$n" ]; then gh issue close "$n" --comment "Recuperado: $run"; fi
}

fallo=false; [ "$JOB" = success ] || fallo=true
aviso fallo "$fallo" "La actualización falló" "La web sigue con el último dato bueno."
if [ -s informe.json ] && jq -e . informe.json >/dev/null 2>&1; then
  aviso rechazado "$(jq '.rejected|length>0' informe.json)" "Hay días rechazados" "$(jq -r '.rejected|to_entries[]|"- \(.key): \(.value)"' informe.json)"
  edad=$(jq '.latest_age_days // 999' informe.json)
  aviso sin-datos "$([ "$edad" -gt 3 ] && echo true || echo false)" "La NOAA lleva días sin publicar" "El último dato tiene $edad días."
fi
