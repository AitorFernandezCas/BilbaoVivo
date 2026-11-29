"""Exporta la cartografía de URA dentro del término municipal de Bilbao."""
import json
from datetime import datetime, timezone
from pathlib import Path

import httpx
from shapely import make_valid, union_all
from shapely.geometry import MultiLineString, MultiPolygon, mapping, shape
from shapely.geometry.polygon import orient


ROOT = Path(__file__).resolve().parents[1]
BOUNDARY = ROOT / "frontend/src/bilbao-boundary.json"
DESTINATION = ROOT / "frontend/public/bilbao-water.geojson"
SOURCE = "https://www.geo.euskadi.eus/geoeuskadi/rest/services/V06GIS/URA_CAS/MapServer"
FLOOD_LAYERS = {10: 199, 100: 250, 500: 251}


def query(client, layer, boundary, fields):
    response = client.get(f"{SOURCE}/{layer}/query", params={
        "f": "geojson", "where": "1=1", "outFields": fields,
        "geometry": ",".join(map(str, boundary.bounds)),
        "geometryType": "esriGeometryEnvelope", "inSR": 4326, "outSR": 4326,
    })
    response.raise_for_status()
    collection = response.json()
    if (
        collection.get("type") != "FeatureCollection"
        or collection.get("exceededTransferLimit")
        or (collection.get("properties") or {}).get("exceededTransferLimit")
        or not collection.get("features")
    ):
        raise ValueError(f"Capa {layer} de URA vacía o incompleta")
    return collection["features"]


def parts(geometry, geometry_type):
    if geometry.is_empty:
        return
    if geometry.geom_type == geometry_type:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from parts(part, geometry_type)


def clip(feature, boundary, geometry_type):
    geometry = make_valid(shape(feature["geometry"]))
    return list(parts(geometry.intersection(boundary), geometry_type))


def feature(geometry, **properties):
    return {"type": "Feature", "geometry": mapping(geometry), "properties": properties}


def download(client, boundary):
    features = []
    for river in query(client, 2, boundary, "NOM_MASA"):
        lines = clip(river, boundary, "LineString")
        if lines:
            features.append(feature(MultiLineString(lines), kind="river", name=river["properties"]["NOM_MASA"]))

    estuary = [
        orient(polygon)
        for item in query(client, 5, boundary, "NOM_MASA")
        for polygon in clip(item, boundary, "Polygon")
    ]
    if not features or not estuary:
        raise ValueError("Faltan geometrías de ríos o de la ría en Bilbao")
    features.append(feature(MultiPolygon(estuary), kind="estuary", name="Ría de Bilbao"))

    for period, layer in FLOOD_LAYERS.items():
        polygons = []
        for item in query(client, layer, boundary, "ZONA,FECHA_APRO"):
            properties = item["properties"]
            zone = (properties["ZONA"] or "").casefold()
            if not zone or "pendiente" in zone or (properties["FECHA_APRO"] or 0) <= 0:
                continue
            polygons.extend(clip(item, boundary, "Polygon"))
        if not polygons:
            raise ValueError(f"No hay zonas aprobadas dentro de Bilbao para T{period}")
        dissolved = MultiPolygon([orient(polygon) for polygon in parts(union_all(polygons), "Polygon")])
        features.append(feature(dissolved, kind="flood", return_period=period))

    return {
        "type": "FeatureCollection", "features": features,
        "metadata": {
            "fetched_on": datetime.now(timezone.utc).date().isoformat(),
            "source": SOURCE,
            "attribution": "Eusko Jaurlaritza / Gobierno Vasco · Agencia Vasca del Agua (URA)",
        },
    }


def main():
    boundary = shape(json.loads(BOUNDARY.read_text(encoding="utf-8")))
    with httpx.Client(timeout=45, follow_redirects=True) as client:
        cartography = download(client, boundary)
    DESTINATION.parent.mkdir(parents=True, exist_ok=True)
    temporary = DESTINATION.with_suffix(".tmp")
    temporary.write_text(json.dumps(cartography, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    temporary.replace(DESTINATION)
    print(f"{DESTINATION.name}: {len(cartography['features'])} geometrías, {DESTINATION.stat().st_size} bytes")


if __name__ == "__main__":
    main()
