"""Use exact BFS canton outlines at each reviewed territorial change."""
import json
import sys
from collections import defaultdict
from pathlib import Path

from geopackage_polygons import coordinates, read_polygons

chronologies = defaultdict(list)
for argument in sys.argv[1:]:
    day, file = argument.split("=", 1)
    table = "Cantons_G0_" + day.replace("-", "")
    rows = list(read_polygons(Path(file), table, "KTNR", "KTKZ"))
    if len(rows) != 25 or len({code for _, code, *_ in rows}) != 25:
        raise ValueError(f"Expected 25 distinct cantons on {day}")
    for _, code, outline, crs in rows:
        previous = chronologies[code]
        if previous and outline.equals(previous[-1][1]):
            continue
        previous.append((day, outline, crs))

rows = []
for code, chronology in chronologies.items():
    for index, (day, outline, crs) in enumerate(chronology):
        next_day = chronology[index + 1][0] if index + 1 < len(chronology) else None
        rows.append({"id": f"{code}@{day}", "code": code, "start": day,
                     "next": next_day, "coords": coordinates(outline, crs)})
print(json.dumps(rows, allow_nan=False, ensure_ascii=True, separators=(",", ":")))
