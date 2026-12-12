#!/usr/bin/env bash
# Atualiza os dados de mods/bases do price check e mostra o que mudou no código portado, para revisar
# à mão: Awakened PoE Trade (PoE 1, src/trade/apt) e Exiled Exchange 2 (PoE 2, src/trade/ee2), os dois
# MIT, mais as listas do site da trade do PoE 2. Rode a cada liga nova e depois os testes.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="$ROOT/src/renderer/public/trade-data"

# update <repositório> <clone local> <código portado> <pasta dos dados>
update() {
  local url=$1 ref=$2 port=$3 data=$4 old new
  # Clone raso: "pull" acusa históricos divergentes quando o original anda; basta ir para o commit novo.
  if [ -d "$ref/.git" ]; then
    git -C "$ref" fetch -q --depth 1 origin HEAD
    git -C "$ref" checkout -q --detach FETCH_HEAD
  else
    git clone -q --depth 1 "$url" "$ref"
  fi
  old=$(cut -d' ' -f1 "$port/UPSTREAM")
  new=$(git -C "$ref" rev-parse HEAD)
  cp "$ref"/renderer/public/data/en/{stats,items}.ndjson "$data/"
  cp "$ref"/renderer/public/data/en/client_strings.js "$port/assets/data/client_strings.en.js"
  sed -i "s#import('../../../src/assets/data/interfaces')#import('./interfaces')#" "$port/assets/data/client_strings.en.js"
  git -C "$ref" log -1 --format='%H %cs' > "$port/UPSTREAM"
  echo "$url: $old -> $new"
  if [ "$old" != "$new" ]; then
    git -C "$ref" fetch -q --depth 200 origin "$old" 2>/dev/null || true
    echo "Upstream changes in ported code (merge by hand if needed):"
    git -C "$ref" diff --stat "$old" "$new" -- renderer/src/parser renderer/src/web/price-check/filters renderer/src/web/price-check/trade renderer/src/web/price-check/item-editor/augment.ts renderer/src/assets/data 2>/dev/null || echo "  (history not available; compare the files manually)"
  fi
}

update https://github.com/SnosMe/awakened-poe-trade.git ~/refs/awakened-poe-trade "$ROOT/src/trade/apt" "$DATA"
update https://github.com/Kvan7/Exiled-Exchange-2.git ~/refs/exiled-exchange-2 "$ROOT/src/trade/ee2" "$DATA/poe2"

# O que os dados do Exiled Exchange 2 não têm vem das listas do site da trade.
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
for list in items stats; do
  curl -sSf --compressed -A "ExilesCompanion-data-update" -o "$TMP/$list.json" "https://www.pathofexile.com/api/trade2/data/$list"
  sleep 1
done
python3 -I "$ROOT/scripts/trade2-data.py" "$TMP/items.json" "$TMP/stats.json" "$DATA/poe2/trade.json"
