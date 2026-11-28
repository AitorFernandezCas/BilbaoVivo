import math
from datetime import datetime, timezone
from typing import Any, Literal
from zoneinfo import ZoneInfo

import httpx
from pydantic import BaseModel, ConfigDict, ValidationError
from shapely.geometry import shape

from bilbao.domain import SourceError, TrafficSection, TrafficSnapshot


class InputGeometry(BaseModel):
    type: Literal["Polygon", "MultiPolygon"]
    coordinates: list


class InputFeature(BaseModel):
    type: Literal["Feature"]
    properties: dict[str, Any]
    geometry: InputGeometry


class InputCollection(BaseModel):
    model_config = ConfigDict(extra="ignore")
    type: Literal["FeatureCollection"]
    features: list[InputFeature]
    crs: dict | None = None


def metric(value: Any) -> float | None:
    if value is None or value == "":
        return None
    result = float(value)
    if not math.isfinite(result) or result < 0:
        raise ValueError("Métrica no válida")
    return result


def observation_time(value: Any) -> datetime | None:
    if value is None or value == "":
        return None
    result = datetime.fromisoformat(str(value))
    if result.tzinfo is None:
        # FechaHora no incluye offset: se interpreta como hora civil de Bilbao.
        result = result.replace(tzinfo=ZoneInfo("Europe/Madrid"))
    return result.astimezone(timezone.utc)


def validate_coordinates(value: Any, depth: int):
    if depth == 0:
        if not isinstance(value, list) or len(value) < 2:
            raise ValueError("Posición no válida")
        lon, lat = value[:2]
        if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) for v in (lon, lat)):
            raise ValueError("Coordenadas no numéricas")
        # La fuente es municipal; evita aceptar coordenadas proyectadas o ejes invertidos.
        if not (-3.3 <= lon <= -2.5 and 43.0 <= lat <= 43.6):
            raise ValueError("Coordenadas fuera del entorno de Bilbao / WGS84")
    else:
        if not isinstance(value, list) or not value:
            raise ValueError("Geometría vacía")
        for item in value:
            validate_coordinates(item, depth - 1)


def parse_snapshot(payload: Any, source_url: str, fetched_at: datetime) -> TrafficSnapshot:
    try:
        collection = InputCollection.model_validate(payload)
        if collection.crs:
            name = str(collection.crs.get("properties", {}).get("name", ""))
            if name not in ("urn:ogc:def:crs:OGC:1.3:CRS84", "urn:ogc:def:crs:EPSG::4326", "EPSG:4326"):
                raise ValueError("Sistema de coordenadas no admitido")
        if not collection.features:
            raise ValueError("Respuesta vacía")
        sections = []
        identifiers = set()
        for feature in collection.features:
            props = feature.properties
            section_id = str(props["CodigoSeccion"]).strip()
            if not section_id or props["CodigoSeccion"] is None or section_id in identifiers:
                raise ValueError("Identificador de sección ausente o duplicado")
            identifiers.add(section_id)
            geometry = feature.geometry.model_dump()
            validate_coordinates(geometry["coordinates"], 2 if geometry["type"] == "Polygon" else 3)
            # Algunos polígonos municipales se cruzan a sí mismos. Se preservan;
            # se comprueba que tengan área y anillos cerrados, sin inventar geometrías.
            polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
            for polygon in polygons:
                for ring in polygon:
                    if len(ring) < 4 or ring[0] != ring[-1]:
                        raise ValueError("Anillo abierto o incompleto")
            if shape(geometry).is_empty or shape(geometry).area <= 0:
                raise ValueError("Polígono sin área")
            sections.append(TrafficSection(
                section_id=section_id, geometry=geometry,
                occupancy=metric(props.get("Ocupacion")),
                intensity=metric(props.get("Intensidad")),
                speed=metric(props.get("Velocidad")),
                observed_at=observation_time(props.get("FechaHora")),
            ))
        return TrafficSnapshot(sections, fetched_at, source_url)
    except (ValidationError, ValueError, TypeError, KeyError, OverflowError) as error:
        raise SourceError("La fuente devolvió datos de tráfico no válidos.") from error


class BilbaoTrafficSource:
    def __init__(self, url: str, timeout: float = 30, transport=None):
        self.url = url
        self.timeout = timeout
        self.transport = transport

    def fetch(self) -> TrafficSnapshot:
        try:
            with httpx.Client(timeout=self.timeout, follow_redirects=True, transport=self.transport) as client:
                response = client.get(self.url, headers={"Accept": "application/geo+json, application/json", "User-Agent": "BilbaoDigitalTwin/0.1"})
                response.raise_for_status()
                payload = response.json()
        except (httpx.HTTPError, ValueError) as error:
            raise SourceError("No se pudo descargar el tráfico de Bilbao.") from error
        return parse_snapshot(payload, self.url, datetime.now(timezone.utc))
