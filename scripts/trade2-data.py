#!/usr/bin/env python3
"""Resume as listas do site da trade do PoE 2 (data/items e data/stats) em trade.json.

Os dados do Exiled Exchange 2 não têm todas as bases, gemas e mods; o original completa o que falta
com essas listas, baixadas do site a cada uso. Aqui elas vão junto com o app (ver update-trade-data.sh).
Uso: trade2-data.py items.json stats.json trade.json
"""
import json
import sys

items_in, stats_in, out = sys.argv[1:4]
items = set()
uniques = {}
for group in json.load(open(items_in, encoding="utf-8"))["result"]:
    for entry in group["entries"]:
        items.update(t for t in (entry.get("type"), entry.get("text")) if t)
        if entry.get("flags", {}).get("unique") and entry["name"] not in uniques.setdefault(entry["type"], []):
            uniques[entry["type"]].append(entry["name"])
stats = {}
for group in json.load(open(stats_in, encoding="utf-8"))["result"]:
    for entry in group["entries"]:
        stats.setdefault(entry["text"], {}).setdefault(group["id"], []).append(entry["id"])
assert len(items) > 2000 and len(stats) > 2000 and len(uniques) > 200, "the trade site lists look incomplete"
with open(out, "w", encoding="utf-8", newline="\n") as f:
    json.dump({"items": sorted(items), "uniques": uniques, "stats": stats}, f, ensure_ascii=False, separators=(",", ":"))
print(f"{len(items)} items, {len(stats)} stat texts, {len(uniques)} bases with uniques")
