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
check_route /solar-battery-recharge-time static/solar-battery-recharge-time/index.htm
check_route /static/solar-battery-recharge-time/calculator.js static/solar-battery-recharge-time/calculator.js
check_route /static/solar-battery-recharge-time/calculator.css static/solar-battery-recharge-time/calculator.css
check_route /power-bank-charges static/power-bank-charges/index.htm
check_route /power-bank-charges/es static/power-bank-charges/index_es.htm
check_route /power-bank-charges/de static/power-bank-charges/index_de.htm
check_route /static/power-bank-charges/calculator.js static/power-bank-charges/calculator.js
check_route /static/power-bank-charges/calculator.css static/power-bank-charges/calculator.css
check_route /sitemap.xml sitemap.xml
check_route /battery-charge-time static/battery-charge-time/index.htm
check_route /mah-wh static/mah-wh/index.htm
check_route /mah-wh/es static/mah-wh/index_es.htm
check_route /mah-wh/de static/mah-wh/index_de.htm
check_route /static/mah-wh/calculator.js static/mah-wh/calculator.js
check_route /static/mah-wh/calculator.css static/mah-wh/calculator.css
check_route /battery-runtime static/battery-runtime/index.htm
check_route /static/battery-runtime/calculator.js static/battery-runtime/calculator.js
check_route /static/battery-runtime/calculator.css static/battery-runtime/calculator.css
check_route /electricity-cost static/electricity-cost/index.htm
check_route /static/electricity-cost/calculator.js static/electricity-cost/calculator.js
check_route /static/electricity-cost/calculator.css static/electricity-cost/calculator.css
check_route /battery-bank static/battery-bank/index.htm
check_route /static/battery-bank/calculator.js static/battery-bank/calculator.js
check_route /static/battery-bank/calculator.css static/battery-bank/calculator.css


check_redirect() {
  local route="$1" target="$2" attempt query actual
  for attempt in 1 2 3 4 5 6; do
    query="?release-check=$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-$attempt"
    if actual="$(curl --fail --silent --show-error --max-time 12 -H 'Cache-Control: no-cache' \
        --output /dev/null --write-out '%{http_code} %{redirect_url}' "$origin$route$query")" &&
        [[ "$actual" == "301 $origin$target$query" ]]; then
      printf 'Verified %s%s redirects to %s\n' "$origin" "$route" "$target"
      return
    fi
    if [[ "$attempt" != 6 ]]; then sleep 5; fi
  done
  echo "::error::$origin$route did not return the expected permanent redirect to $target."
  return 1
}
check_redirect /mah-wh/sp /mah-wh/es
