"""Build the game's local map from OpenStreetMap's map API or an XML extract.

Rebuild from the official API with:
    python3 scripts/build-map.py --download public/map.json

The coverage follows Nominatim's Priyutovsky settlement-council boundary
(relation 4791293), extended west to include the mapped western entrance.
Large requests are tiled and automatically subdivided if the API reports a
node/response limit. Existing XML-input usage remains supported:
    python3 scripts/build-map.py input.osm public/map.json
"""

import json
import math
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

LAT0, LON0 = 53.89722, 53.93778
WEST, SOUTH, EAST, NORTH = 53.8995, 53.8747, 53.9666, 53.9176
X_SCALE = 111320 * math.cos(math.radians(LAT0))
API = "https://api.openstreetmap.org/api/0.6/map"
USER_AGENT = "PriyutovoGameMap/1.0 (OpenStreetMap coverage rebuild)"
TILE_DEGREES = 0.025
MAX_TILE_NODES = 40000
MIN_TILE_DEGREES = 0.0005
REQUEST_INTERVAL = 1.1
last_request = 0.0

# Round the limits inward so the rounded output remains inside the bbox.
west, south = (WEST - LON0) * X_SCALE, -(SOUTH - LAT0) * 111320
east, north = (EAST - LON0) * X_SCALE, -(NORTH - LAT0) * 111320
X_MIN, X_MAX = math.ceil(west * 10) / 10, math.floor(east * 10) / 10
Z_MIN, Z_MAX = math.ceil(north * 10) / 10, math.floor(south * 10) / 10


def project(lon, lat):
    return (lon - LON0) * X_SCALE, -(lat - LAT0) * 111320


def inside(point):
    x, z = point
    return X_MIN <= x <= X_MAX and Z_MIN <= z <= Z_MAX


def clip_segment(a, b):
    """Clip a line segment to the map rectangle using Liang–Barsky."""
    dx, dz = b[0] - a[0], b[1] - a[1]
    start, end = 0.0, 1.0
    for p, q in ((-dx, a[0] - X_MIN), (dx, X_MAX - a[0]),
                 (-dz, a[1] - Z_MIN), (dz, Z_MAX - a[1])):
        if p == 0:
            if q < 0:
                return None
            continue
        ratio = q / p
        if p < 0:
            start = max(start, ratio)
        else:
            end = min(end, ratio)
        if start > end:
            return None
    return ([round(a[0] + start * dx, 1), round(a[1] + start * dz, 1)],
            [round(a[0] + end * dx, 1), round(a[1] + end * dz, 1)])


def clipped_lines(points):
    lines, current = [], []
    for a, b in zip(points, points[1:]):
        segment = clip_segment(a, b)
        if segment is None or segment[0] == segment[1]:
            if len(current) >= 2:
                lines.append(current)
            current = []
            continue
        start, end = segment
        if current and current[-1] == start:
            current.append(end)
        else:
            if len(current) >= 2:
                lines.append(current)
            current = [start, end]
    if len(current) >= 2:
        lines.append(current)
    return lines


def tile_bounds(west_edge, south_edge, east_edge, north_edge, step):
    """Yield adjacent, non-overlapping request rectangles over the coverage."""
    lat = south_edge
    while lat < north_edge:
        top = min(lat + step, north_edge)
        lon = west_edge
        while lon < east_edge:
            right = min(lon + step, east_edge)
            yield lon, lat, right, top
            lon = right
        lat = top


def fetch_tile(bounds, rate_retries=0):
    """Fetch one API tile; recursively split rejected or oversized requests."""
    global last_request
    w, s, e, n = bounds
    delay = REQUEST_INTERVAL - (time.monotonic() - last_request)
    if delay > 0:
        time.sleep(delay)
    url = API + "?" + urllib.parse.urlencode(
        {"bbox": f"{w:.7f},{s:.7f},{e:.7f},{n:.7f}"}
    )
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            data = response.read()
        last_request = time.monotonic()
        root = ET.fromstring(data)
        if root.tag != "osm":
            raise ValueError(f"Unexpected OSM API response for bbox {bounds}")
        if len(root.findall("node")) > MAX_TILE_NODES:
            raise OverflowError("response exceeds safe node limit")
        return root
    except urllib.error.HTTPError as error:
        last_request = time.monotonic()
        message = error.read().decode("utf-8", "replace")
        if error.code == 429:
            if rate_retries >= 3:
                raise RuntimeError(f"OSM API rate limit persisted for bbox {bounds}") from error
            time.sleep(10)
            return fetch_tile(bounds, rate_retries + 1)
        if error.code not in {400, 413, 509}:
            raise RuntimeError(
                f"OSM API HTTP {error.code} for bbox {bounds}: {message[:300]}"
            ) from error
        reason = message[:200]
    except (OverflowError, ET.ParseError, urllib.error.URLError, TimeoutError) as error:
        last_request = time.monotonic()
        if isinstance(error, urllib.error.URLError) and "timed out" not in str(error).lower():
            raise RuntimeError(f"OSM API request failed for bbox {bounds}: {error}") from error
        reason = str(error)

    width, height = e - w, n - s
    if max(width, height) <= MIN_TILE_DEGREES:
        raise RuntimeError(f"OSM API bbox cannot be reduced further: {bounds} ({reason})")
    if width >= height:
        middle = (w + e) / 2
        children = ((w, s, middle, n), (middle, s, e, n))
    else:
        middle = (s + n) / 2
        children = ((w, s, e, middle), (w, middle, e, n))
    merged = ET.Element("osm")
    entities = {}
    for child in children:
        for element in fetch_tile(child):
            if element.tag in {"node", "way", "relation"}:
                entities[(element.tag, element.get("id"))] = element
    for element in entities.values():
        merged.append(element)
    return merged


def download_osm():
    """Download a deterministic set of API tiles and merge duplicate objects."""
    entities = {}
    for bounds in tile_bounds(WEST, SOUTH, EAST, NORTH, TILE_DEGREES):
        tile = fetch_tile(bounds)
        for element in tile:
            if element.tag in {"node", "way", "relation"}:
                entities[(element.tag, element.get("id"))] = element
    root = ET.Element("osm")
    for element in sorted(
        entities.values(),
        key=lambda item: (item.tag, int(item.get("id", "0"))),
    ):
        root.append(element)
    return root


def build_map(root):
    nodes = {
        node.get("id"): project(float(node.get("lon")), float(node.get("lat")))
        for node in root.findall("node")
        if node.get("lon") is not None and node.get("lat") is not None
    }
    features = []
    road_classes = {
        "motorway", "motorway_link", "trunk", "trunk_link",
        "primary", "primary_link", "secondary", "secondary_link",
        "tertiary", "tertiary_link", "unclassified", "residential",
        "living_street", "service", "road", "track", "busway", "raceway",
    }
    retained_tags = (
        "name", "highway", "building", "building:levels", "addr:street",
        "addr:housenumber", "material", "building:material",
        "building:colour", "roof:material", "roof:colour", "roof:shape",
        "roof:levels", "roof:height", "roof:direction", "roof:orientation",
        "service", "surface", "access", "ref",
    )
    for way in sorted(root.findall("way"), key=lambda item: int(item.get("id", "0"))):
        tags = {tag.get("k"): tag.get("v") for tag in way.findall("tag")}
        if "building" in tags:
            kind = "building"
        elif tags.get("highway") in road_classes:
            kind = "road"
        elif tags.get("railway") in {"rail", "platform"}:
            kind = tags["railway"]
        else:
            continue
        refs = [nd.get("ref") for nd in way.findall("nd")]
        if len(refs) < 2 or any(ref not in nodes for ref in refs):
            continue
        points = [nodes[ref] for ref in refs]
        if kind == "building":
            if len(refs) < 4 or refs[0] != refs[-1] or not all(map(inside, points)):
                continue
            polygon = []
            for x, z in points:
                point = [round(x, 1), round(z, 1)]
                if not polygon or point != polygon[-1]:
                    polygon.append(point)
            if (len(polygon) < 4 or len({tuple(p) for p in polygon}) < 3
                    or polygon[0] != polygon[-1]):
                continue
            area = sum(a[0] * b[1] - b[0] * a[1]
                       for a, b in zip(polygon, polygon[1:]))
            if not math.isfinite(area) or abs(area) < 0.01:
                continue
            geometries = [polygon]
        else:
            geometries = clipped_lines(points)
        for geometry in geometries:
            feature = {"type": kind, "points": geometry, "id": way.get("id")}
            for key in retained_tags:
                if key in tags:
                    feature[key] = tags[key]
            for key, value in sorted(tags.items()):
                if key.startswith("roof:") and key not in feature:
                    feature[key] = value
            features.append(feature)
    return {"origin": [LAT0, LON0], "features": features}


def write_map(root, output_path):
    result = build_map(root)
    with open(output_path, "w", encoding="utf-8") as output:
        json.dump(result, output, ensure_ascii=False, separators=(",", ":"))
        output.write("\n")
    counts = {}
    for feature in result["features"]:
        counts[feature["type"]] = counts.get(feature["type"], 0) + 1
    print(f"Wrote {len(result['features'])} features: {counts}")
    print(f"Coverage bbox W,S,E,N: {WEST},{SOUTH},{EAST},{NORTH}")
    print(f"Projected bounds x=[{X_MIN}, {X_MAX}], z=[{Z_MIN}, {Z_MAX}]")


def main(args):
    if len(args) == 3 and args[1] != "--download":
        root = ET.parse(args[1]).getroot()
        write_map(root, args[2])
    elif len(args) == 3 and args[1] == "--download":
        write_map(download_osm(), args[2])
    else:
        raise SystemExit(
            "Usage: python3 scripts/build-map.py input.osm output.json\n"
            "   or: python3 scripts/build-map.py --download output.json"
        )


if __name__ == "__main__":
    main(sys.argv)
