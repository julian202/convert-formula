#!/usr/bin/env bash
set -euo pipefail
origin="$1"
case "$origin" in
  https://convert-formula.com|https://rel-*-dot-*.appspot.com) ;;
  *) echo "Not a Convert Formula release URL." >&2; exit 1 ;;
esac
site="$(cd "$(dirname "$0")/../convert-formula/FilesToDeploy" && pwd)"
response="$(mktemp)"
trap 'rm -f "$response"' EXIT
check_route() {
  local route="$1" file="$2" attempt
  for attempt in 1 2 3 4 5 6; do
    if curl --fail --silent --show-error --max-time 12 -H 'Cache-Control: no-cache' \
        --output "$response" "$origin$route?release-check=$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-$attempt" &&
        cmp -s "$site/$file" "$response"; then
      printf 'Verified %s%s\n' "$origin" "$route"
      return
    fi
    if [[ "$attempt" != 6 ]]; then sleep 5; fi
  done
  echo "::error::$origin$route did not match the release files. Check the version before retrying or rolling back."
  return 1
}
check_route / index.htm
check_route /w-wh static/w-wh/index.htm
check_route /about static/about/index.htm
check_route /battery-charge-time static/battery-charge-time/index.htm
check_route /mah-wh static/mah-wh/index.htm
check_route /mah-wh/es static/mah-wh/index_es.htm
check_route /mah-wh/de static/mah-wh/index_de.htm
check_route /static/mah-wh/calculator.js static/mah-wh/calculator.js
check_route /static/mah-wh/calculator.css static/mah-wh/calculator.css
check_route /battery-runtime static/battery-runtime/index.htm
check_route /static/battery-runtime/calculator.js static/battery-runtime/calculator.js
check_route /static/battery-runtime/calculator.css static/battery-runtime/calculator.css
check_route /battery-bank static/battery-bank/index.htm
check_route /static/battery-bank/calculator.js static/battery-bank/calculator.js
check_route /static/battery-bank/calculator.css static/battery-bank/calculator.css
