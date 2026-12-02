#!/usr/bin/env python3
"""Compile nearby stop-to-stop walks from a local OpenStreetMap PBF extract."""
import argparse
from collections import defaultdict
from hashlib import sha256
from heapq import heappop, heappush
import json
from math import asin, cos, floor, radians, sin, sqrt
from pathlib import Path

import osmium

WALK_ROADS = {
    "footway", "path", "pedestrian", "steps", "living_street", "residential",
    "unclassified", "tertiary", "secondary", "primary", "service", "track",
}
RESTRICTED = {"private", "no", "use_sidepath", "customers"}
OPEN = {"yes", "designated", "permissive"}
SNAP_M = 25
CANDIDATE_M = 300
SEARCH_M = 2500


def distance(a, b):
    lng, lat = map(radians, a)
    other_lng, other_lat = map(radians, b)
    d = sin((other_lat - lat) / 2) ** 2 + cos(lat) * cos(other_lat) * sin((other_lng - lng) / 2) ** 2
    return 12742000 * asin(min(1, sqrt(d)))


class Grid:
    def __init__(self, lat):
        self.lat_cell = CANDIDATE_M / 110574
        self.lng_cell = CANDIDATE_M / (111320 * max(0.01, cos(radians(lat))))
        self.cells = defaultdict(list)

    def key(self, point):
        return floor(point[0] / self.lng_cell), floor(point[1] / self.lat_cell)

    def add(self, key, point):
        self.cells[self.key(point)].append((key, point))

    def nearby(self, point, limit):
        x, y = self.key(point)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for key, other in self.cells.get((x + dx, y + dy), ()):
                    metres = distance(point, other)
                    if metres <= limit:
                        yield metres, key


class Streets(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.graph = defaultdict(list)
        self.positions = {}
        self.blocked = set()

    def node(self, n):
        tags = n.tags
        foot = tags.get("foot")
        if foot in RESTRICTED or (foot not in OPEN and (
                tags.get("access") in RESTRICTED or
                tags.get("barrier") in {"wall", "fence", "gate", "lift_gate", "block"})):
            self.blocked.add(n.id)

    def way(self, w):
        tags = w.tags
        foot = tags.get("foot")
        if (tags.get("highway") not in WALK_ROADS and foot not in OPEN) or not tags.get("highway"):
            return
        if foot in RESTRICTED or (foot not in OPEN and tags.get("access") in RESTRICTED):
            return
        if tags.get("area") == "yes" or tags.get("highway") in {"proposed", "construction"} or tags.get("access:conditional") or tags.get("foot:conditional"):
            return
        direction = tags.get("oneway:foot")
        points = [(n.ref, (n.lon, n.lat)) if n.location.valid() and n.ref not in self.blocked else None for n in w.nodes]
        for a, b in zip(points, points[1:]):
            if a is None or b is None:
                continue
            self.positions[a[0]], self.positions[b[0]] = a[1], b[1]
            metres = distance(a[1], b[1])
            if direction != "-1":
                self.graph[a[0]].append((b[0], metres))
            if direction not in {"yes", "1", "true"}:
                self.graph[b[0]].append((a[0], metres))


def walks(streets, timetable):
    stops = {(lat, lng): (lng / 1e5, lat / 1e5) for _, lat, lng, *_ in timetable["stops"] if lat or lng}
    if not stops:
        return [], {}
    mean_lat = sum(p[1] for p in stops.values()) / len(stops)
    road_grid, stop_grid = Grid(mean_lat), Grid(mean_lat)
    snaps = {}
    for node, pt in streets.positions.items():
        road_grid.add(node, pt)
    for stop, pt in stops.items():
        stop_grid.add(stop, pt)
        match = min(road_grid.nearby(pt, SNAP_M), default=None)
        if match is not None:
            snaps[stop] = match

    links, candidate_count = [], 0
    for origin, point in sorted(stops.items()):
        also = [(d, target) for d, target in stop_grid.nearby(point, CANDIDATE_M) if target != origin]
        candidate_count += len(also)
        if not also or origin not in snaps:
            continue
        snap_distance, start = snaps[origin]
        targets = defaultdict(list)
        for _, target in also:
            if target in snaps:
                m, node = snaps[target]
                targets[node].append((m, target))
        queue, costs, via = [(0, start)], {start: 0}, {}
        while queue and targets:
            metres, node = heappop(queue)
            if metres != costs[node]:
                continue
            for extra, target in targets.pop(node, ()):
                coords, cursor = [], node
                while True:
                    coords.append([round(value, 6) for value in streets.positions[cursor]])
                    if cursor == start:
                        break
                    cursor = via[cursor]
                links.append([*origin, *target, round(metres + snap_distance + extra), coords[::-1]])
            for neighbour, length in streets.graph[node]:
                cost = metres + length
                if cost <= SEARCH_M and cost < costs.get(neighbour, float("inf")):
                    costs[neighbour], via[neighbour] = cost, node
                    heappush(queue, (cost, neighbour))
    return links, {"uniqueStopPositions": len(stops), "snapped": len(snaps), "candidatePairs": candidate_count, "mappedPairs": len(links)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("timetable", type=Path)
    parser.add_argument("extract", type=Path)
    parser.add_argument("source", help="Upstream public PBF URL")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    timetable = json.loads(args.timetable.read_bytes())
    streets = Streets()
    streets.apply_file(args.extract, locations=True, idx="flex_mem")
    links, stats = walks(streets, timetable)
    if not links:
        raise ValueError("The extract contains no pedestrian connection between timetable stops")
    header = osmium.io.Reader(str(args.extract)).header()
    with args.extract.open("rb") as f:
        extract_hash = sha256()
        while chunk := f.read(1024 * 1024):
            extract_hash.update(chunk)
    bundle = {"v": 1, "id": timetable["id"], "source": args.source, "asOf": header.get("osmosis_replication_timestamp"),
              "sha256": extract_hash.hexdigest(), "publisher": "OpenStreetMap contributors",
              "licence": "ODbL-1.0", "licenceUrl": "https://www.openstreetmap.org/copyright",
              "stats": stats, "links": sorted(links)}
    temp = args.output.with_suffix(".tmp")
    temp.write_text(json.dumps(bundle, separators=(",", ":")) + "\n", encoding="utf-8")
    temp.replace(args.output)
    print(json.dumps({**stats, "asOf": bundle["asOf"], "bytes": args.output.stat().st_size}))


if __name__ == "__main__":
    main()
