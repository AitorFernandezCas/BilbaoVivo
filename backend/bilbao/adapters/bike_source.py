from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

import httpx
from pydantic import AwareDatetime, BaseModel, Field, StringConstraints, StrictBool

from bilbao.domain import BikeAvailability, BikeSnapshot, BikeStation, SourceError
from .source import validate_coordinates

NonEmptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
Count = Annotated[int, Field(ge=0, strict=True)]


class StationName(BaseModel):
    text: NonEmptyText
    language: str


class StationInformation(BaseModel):
    station_id: NonEmptyText
    name: list[StationName] = Field(min_length=1)
    address: str | None = None
    lon: float = Field(strict=True)
    lat: float = Field(strict=True)


class StationStatus(BaseModel):
    station_id: NonEmptyText
    num_vehicles_available: Count
    num_docks_available: Count | None = None
    is_installed: StrictBool
    is_renting: StrictBool
    is_returning: StrictBool
    last_reported: AwareDatetime


class StationData[Station](BaseModel):
    stations: list[Station] = Field(min_length=1)


class StationFeed[Station](BaseModel):
    version: Literal["3.0"]
    last_updated: AwareDatetime
    data: StationData[Station]


def parse_bike_snapshot(information, status, source_url: str, fetched_at: datetime) -> BikeSnapshot:
    try:
        locations = StationFeed[StationInformation].model_validate(information)
        availability = StationFeed[StationStatus].model_validate(status)
        latest_allowed = fetched_at + timedelta(minutes=1)
        if availability.last_updated > latest_allowed:
            raise ValueError("Fecha de publicación futura")

        by_station = {station.station_id: station for station in availability.data.stations}
        if len(by_station) != len(availability.data.stations):
            raise ValueError("Estado de estación duplicado")

        identifiers = set()
        stations = []
        for location in locations.data.stations:
            if location.station_id in identifiers:
                raise ValueError("Ubicación de estación duplicada")
            identifiers.add(location.station_id)
            validate_coordinates([location.lon, location.lat], 0)
            translations = {item.language: item.text for item in location.name}
            name = translations.get("es") or translations.get("eu") or location.name[0].text
            reported = by_station.get(location.station_id)
            current = None
            if reported is not None:
                if reported.last_reported > latest_allowed:
                    raise ValueError("Fecha de estación futura")
                current = BikeAvailability(
                    reported.num_vehicles_available, reported.num_docks_available, reported.is_installed,
                    reported.is_renting, reported.is_returning, reported.last_reported.astimezone(timezone.utc),
                )
            stations.append(BikeStation(location.station_id, name, location.address, (location.lon, location.lat), current))

        if not any(station.availability is not None for station in stations):
            raise ValueError("El estado no corresponde a las estaciones publicadas")
        return BikeSnapshot(sorted(stations, key=lambda station: station.name.casefold()), availability.last_updated.astimezone(timezone.utc), fetched_at, source_url)
    except (ValueError, TypeError) as error:
        raise SourceError("La fuente devolvió datos no válidos de Bilbaobizi.") from error


class BilbaobiziSource:
    def __init__(self, url: str, timeout: float = 30, transport=None):
        self.url = url.rstrip("/")
        self.timeout = timeout
        self.transport = transport

    def fetch(self) -> BikeSnapshot:
        try:
            with httpx.Client(timeout=self.timeout, follow_redirects=True, transport=self.transport) as client:
                information = client.get(f"{self.url}/station_information").raise_for_status().json()
                status = client.get(f"{self.url}/station_status").raise_for_status().json()
        except (httpx.HTTPError, ValueError) as error:
            raise SourceError("No se pudo descargar la disponibilidad de Bilbaobizi.") from error
        return parse_bike_snapshot(information, status, self.url, datetime.now(timezone.utc))
