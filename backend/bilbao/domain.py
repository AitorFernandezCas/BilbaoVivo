from dataclasses import dataclass
from datetime import date, datetime
from typing import Any


@dataclass(frozen=True)
class TrafficSection:
    section_id: str
    geometry: dict[str, Any]
    occupancy: float | None
    intensity: float | None
    speed: float | None
    observed_at: datetime | None


@dataclass(frozen=True)
class TrafficSnapshot:
    sections: list[TrafficSection]
    fetched_at: datetime
    source_url: str


@dataclass(frozen=True)
class TrafficState:
    snapshot: TrafficSnapshot | None = None
    last_attempt_at: datetime | None = None
    last_error: str | None = None


class SourceError(Exception):
    """La fuente no ofrece una respuesta utilizable."""


@dataclass(frozen=True)
class AirReading:
    name: str
    value: float
    unit: str


@dataclass(frozen=True)
class AirStation:
    station_id: str
    name: str
    address: str | None
    coordinates: tuple[float, float]
    quality: str
    observed_at: datetime
    readings: list[AirReading]


@dataclass(frozen=True)
class AirSnapshot:
    stations: list[AirStation]
    fetched_at: datetime


@dataclass(frozen=True)
class AirState:
    snapshot: AirSnapshot | None = None
    last_attempt_at: datetime | None = None
    last_error: str | None = None


BILBAO_WEATHER_COORDINATES = (-2.9245, 43.2598)


@dataclass(frozen=True)
class WeatherHour:
    valid_at: datetime
    temperature: float
    weather_code: int
    is_day: bool
    precipitation_probability: int | None


@dataclass(frozen=True)
class WeatherCurrent:
    valid_at: datetime
    temperature: float
    weather_code: int
    is_day: bool
    apparent_temperature: float | None
    humidity: float | None
    precipitation: float | None
    interval_seconds: int
    wind_speed: float | None
    wind_direction: float | None


@dataclass(frozen=True)
class WeatherSnapshot:
    current: WeatherCurrent
    hourly: list[WeatherHour]
    fetched_at: datetime
    source_url: str


@dataclass(frozen=True)
class WeatherState:
    snapshot: WeatherSnapshot | None = None
    last_attempt_at: datetime | None = None
    last_error: str | None = None


@dataclass(frozen=True)
class BikeAvailability:
    bikes_available: int
    docks_available: int | None
    is_installed: bool
    is_renting: bool
    is_returning: bool
    reported_at: datetime


@dataclass(frozen=True)
class BikeStation:
    station_id: str
    name: str
    address: str | None
    coordinates: tuple[float, float]
    availability: BikeAvailability | None


@dataclass(frozen=True)
class BikeSnapshot:
    stations: list[BikeStation]
    published_at: datetime
    fetched_at: datetime
    source_url: str


@dataclass(frozen=True)
class BikeState:
    snapshot: BikeSnapshot | None = None
    last_attempt_at: datetime | None = None
    last_error: str | None = None


@dataclass(frozen=True)
class RoadWork:
    work_id: str
    coordinates: tuple[float, float]
    reference: str | None
    kind: str
    subtype: str | None
    importance: str | None
    description: str | None
    starts_on: date | None
    ends_on: date | None
    time_restriction: bool | None


@dataclass(frozen=True)
class WorksSnapshot:
    works: list[RoadWork]
    fetched_at: datetime
    source_url: str


@dataclass(frozen=True)
class WorksState:
    snapshot: WorksSnapshot | None = None
    last_attempt_at: datetime | None = None
    last_error: str | None = None


@dataclass(frozen=True)
class NoiseReading:
    decibels: float
    observed_at: datetime


@dataclass(frozen=True)
class NoiseStation:
    station_id: str
    address: str | None
    coordinates: tuple[float, float]
    reading: NoiseReading | None


@dataclass(frozen=True)
class NoiseSnapshot:
    stations: list[NoiseStation]
    fetched_at: datetime
    source_url: str


@dataclass(frozen=True)
class NoiseState:
    snapshot: NoiseSnapshot | None = None
    last_attempt_at: datetime | None = None
    last_error: str | None = None
