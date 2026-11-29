import json
import math
from datetime import datetime, timezone
from typing import Literal

import httpx
from pydantic import BaseModel

from bilbao.domain import NoiseReading, NoiseSnapshot, NoiseStation, SourceError
from .source import observation_time, validate_coordinates


class StationProperties(BaseModel):
    name: str
    address: str | None = None


class StationPoint(BaseModel):
    type: Literal["Point"]
    coordinates: list


class StationFeature(BaseModel):
    type: Literal["Feature"]
    geometry: StationPoint
    properties: StationProperties


class StationCollection(BaseModel):
    type: Literal["FeatureCollection"]
    features: list[StationFeature]


def parse_noise_snapshot(locations, measurements, source_url: str, fetched_at: datetime) -> NoiseSnapshot:
    try:
        collection = StationCollection.model_validate(locations)
        stations = {}
        for feature in collection.features:
            station_id = feature.properties.name.strip()
            if not station_id or station_id in stations:
                raise ValueError("Identificador de sonómetro ausente o duplicado")
            validate_coordinates(feature.geometry.coordinates, 0)
            stations[station_id] = feature

        if not stations or not isinstance(measurements, list):
            raise ValueError("La red de sonómetros o sus mediciones no son válidas")
        latest = {}
        for sample in measurements:
            station_id = sample["nombre_dispositivo"].strip()
            if station_id not in stations:
                continue
            value = sample["decibelios"]
            if value in (None, ""):
                continue
            decibels = float(value)
            observed_at = observation_time(sample["fecha_medicion"])
            if isinstance(value, bool) or not math.isfinite(decibels) or observed_at is None:
                raise ValueError("Medición de ruido no válida")
            previous = latest.get(station_id)
            if previous is None or observed_at >= previous.observed_at:
                latest[station_id] = NoiseReading(decibels, observed_at)

        if not latest:
            raise ValueError("Las ubicaciones no tienen mediciones válidas")
        return NoiseSnapshot([
            NoiseStation(
                station_id, (feature.properties.address or "").strip() or None,
                tuple(feature.geometry.coordinates[:2]), latest.get(station_id),
            )
            for station_id, feature in stations.items()
        ], fetched_at, source_url)
    except (AttributeError, KeyError, OverflowError, TypeError, ValueError) as error:
        raise SourceError("La fuente municipal no devolvió ubicaciones y mediciones de ruido válidas.") from error


class BilbaoNoiseSource:
    def __init__(self, measurements_url: str, locations_url: str, timeout: float = 30, transport=None):
        self.measurements_url = measurements_url
        self.locations_url = locations_url
        self.timeout = timeout
        self.transport = transport

    def fetch(self) -> NoiseSnapshot:
        try:
            with httpx.Client(timeout=self.timeout, follow_redirects=True, transport=self.transport) as client:
                locations = self._download(client, self.locations_url)
                measurements = self._download(client, self.measurements_url)
        except (httpx.HTTPError, ValueError) as error:
            raise SourceError("No se pudieron descargar los datos de ruido de Bilbao.") from error
        return parse_noise_snapshot(locations, measurements, self.measurements_url, datetime.now(timezone.utc))

    @staticmethod
    def _download(client: httpx.Client, url: str):
        response = client.get(url, headers={"Accept": "application/geo+json, application/json", "User-Agent": "BilbaoDigitalTwin/0.1"})
        response.raise_for_status()
        # El GeoJSON municipal declara ISO-8859-1 para los nombres de las calles.
        return json.loads(response.text)
