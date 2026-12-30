#!/usr/bin/env bash
# aviso <tipo> <true|false> <título> <texto>: un issue abierto por tipo; se cierra solo al recuperarse.
set -euo pipefail
run="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"

aviso() { # tipo, activo, título, texto
  gh label create "$1" --force >/dev/null
  local n; n=$(gh issue list --label "$1" --state open --json number --jq '.[0].number // empty')
  if [ "$2" = true ] && [ -z "$n" ]; then gh issue create --title "$3" --label "$1" --body "$4"$'\n\n'"$run"
  elif [ "$2" = false ] && [ -n "$n" ]; then gh issue close "$n" --comment "Recuperado: $run"; fi
}
