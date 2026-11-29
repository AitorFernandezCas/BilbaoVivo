from datetime import datetime, timedelta, timezone
from typing import Literal

import httpx
from pydantic import AliasChoices, AwareDatetime, BaseModel, Field, FiniteFloat, TypeAdapter

from bilbao.domain import AirReading, AirSnapshot, AirStation, SourceError
from .source import validate_coordinates

BILBAO = "counties/48/municipalities/020"
POLLUTANTS = {"CO", "NO2", "O3", "PM10", "PM2,5", "SO2"}


class StationLocation(BaseModel):
    county_id: str = Field(alias="countyId")
    municipality_id: str = Field(alias="municipalityId")


class StationProperties(BaseModel):
    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    address: str | None = None
    location: StationLocation


class StationPoint(BaseModel):
    type: Literal["Point"]
    coordinates: list


class StationFeature(BaseModel):
    type: Literal["Feature"]
    geometry: StationPoint
    properties: StationProperties


class Stations(BaseModel):
    type: Literal["FeatureCollection"]
    features: list[StationFeature]


class Measurement(BaseModel):
    name: str
    value: FiniteFloat | None = None
    unit: str | None = None
    quality: str | None = Field(default=None, validation_alias=AliasChoices("airquality", "airQuality"))


class StationHour(BaseModel):
    id: str
    quality: str | None = Field(default=None, alias="airQualityStation")
    measurements: list[Measurement]


class HourlyMeasurements(BaseModel):
    date: AwareDatetime
    station: list[StationHour]


hourly_payload = TypeAdapter(list[HourlyMeasurements])


def has_quality(quality: str | None) -> bool:
    return bool(quality and quality.strip().casefold() not in {"", "sin datos"})


def parse_air_snapshot(station_payload, measurement_payload, fetched_at: datetime) -> AirSnapshot:
    try:
        locations = {}
        for feature in Stations.model_validate(station_payload).features:
            station = feature.properties
            if (station.location.county_id, station.location.municipality_id) != ("48", "020"):
                continue
            validate_coordinates(feature.geometry.coordinates, 0)
            if station.id in locations:
                raise ValueError("Estación duplicada")
            locations[station.id] = feature

        observations: dict[str, AirStation] = {}
        for hour in hourly_payload.validate_python(measurement_payload):
            if hour.date > fetched_at:
                continue
            for observation in hour.station:
                feature = locations.get(observation.id)
                previous = observations.get(observation.id)
                quality = (observation.quality or "").strip()
                if not feature or not has_quality(quality) or (previous and previous.observed_at >= hour.date):
                    continue
                # Las horas sin datos pueden incluir concentraciones provisionales de cero.
                readings = [
                    AirReading(reading.name, reading.value, reading.unit)
                    for reading in observation.measurements
                    if reading.name in POLLUTANTS and reading.value is not None and reading.unit and has_quality(reading.quality)
                ]
                if not readings:
                    continue
                longitude, latitude = feature.geometry.coordinates[:2]
                observations[observation.id] = AirStation(
                    observation.id, feature.properties.name, feature.properties.address,
                    (longitude, latitude), quality, hour.date.astimezone(timezone.utc), readings,
                )
        if not observations:
            raise ValueError("No hay lecturas horarias clasificadas para Bilbao")
        return AirSnapshot(sorted(observations.values(), key=lambda station: station.name), fetched_at)
    except (ValueError, TypeError) as error:
        raise SourceError("La fuente no devolvió mediciones válidas de calidad del aire para Bilbao.") from error


class EuskadiAirSource:
    def __init__(self, url: str, timeout: float = 30, transport=None):
        self.url = url.rstrip("/")
        self.timeout = timeout
        self.transport = transport

    def fetch(self) -> AirSnapshot:
        now = datetime.now(timezone.utc)
        start = (now - timedelta(hours=48)).strftime("%Y-%m-%dT%H:%M")
        end = now.strftime("%Y-%m-%dT%H:%M")
        try:
            with httpx.Client(timeout=self.timeout, follow_redirects=True, transport=self.transport) as client:
                stations = client.get(f"{self.url}/stations/{BILBAO}").raise_for_status().json()
                hourly = client.get(f"{self.url}/measurements/hourly/{BILBAO}/from/{start}/to/{end}").raise_for_status().json()
        except (httpx.HTTPError, ValueError) as error:
            raise SourceError("No se pudo descargar la calidad del aire de Bilbao.") from error
        return parse_air_snapshot(stations, hourly, datetime.now(timezone.utc))
