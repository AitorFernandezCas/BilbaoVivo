from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

import httpx
from pydantic import BaseModel, Field, FiniteFloat

from bilbao.domain import BILBAO_WEATHER_COORDINATES, SourceError, WeatherCurrent, WeatherHour, WeatherSnapshot

Temperature = Annotated[FiniteFloat, Field(strict=True)]
NonNegative = Annotated[FiniteFloat, Field(ge=0, strict=True)]
Percentage = Annotated[int, Field(ge=0, le=100, strict=True)]
WeatherCode = Annotated[int, Field(ge=0, strict=True)]
UnixTime = Annotated[int, Field(strict=True)]

CURRENT_UNITS = {
    "time": "unixtime", "interval": "seconds", "temperature_2m": "°C", "apparent_temperature": "°C",
    "relative_humidity_2m": "%", "precipitation": "mm", "wind_speed_10m": "km/h", "wind_direction_10m": "°",
}
HOURLY_UNITS = {"time": "unixtime", "temperature_2m": "°C", "precipitation_probability": "%"}


class CurrentConditions(BaseModel):
    time: UnixTime
    interval: int = Field(gt=0, strict=True)
    temperature_2m: Temperature
    weather_code: WeatherCode
    is_day: Literal[0, 1]
    apparent_temperature: Temperature | None
    relative_humidity_2m: Percentage | None
    precipitation: NonNegative | None
    wind_speed_10m: NonNegative | None
    wind_direction_10m: NonNegative | None = Field(le=360)


class HourlyConditions(BaseModel):
    time: list[UnixTime]
    temperature_2m: list[Temperature | None]
    weather_code: list[WeatherCode | None]
    is_day: list[Literal[0, 1] | None]
    precipitation_probability: list[Percentage | None]


class ModelForecast(BaseModel):
    current: CurrentConditions
    current_units: dict[str, str]
    hourly: HourlyConditions
    hourly_units: dict[str, str]


def parse_weather_snapshot(payload, source_url: str, fetched_at: datetime) -> WeatherSnapshot:
    try:
        forecast = ModelForecast.model_validate(payload)
        for actual, expected in ((forecast.current_units, CURRENT_UNITS), (forecast.hourly_units, HOURLY_UNITS)):
            if any(actual.get(variable) != unit for variable, unit in expected.items()):
                raise ValueError("Unidades meteorológicas inesperadas")

        values = forecast.current
        valid_at = datetime.fromtimestamp(values.time, timezone.utc)
        if not fetched_at - timedelta(days=1) <= valid_at <= fetched_at + timedelta(minutes=15):
            raise ValueError("Hora de validez fuera de rango")
        current = WeatherCurrent(
            valid_at=valid_at, temperature=values.temperature_2m, weather_code=values.weather_code, is_day=bool(values.is_day),
            apparent_temperature=values.apparent_temperature, humidity=values.relative_humidity_2m,
            precipitation=values.precipitation, interval_seconds=values.interval,
            wind_speed=values.wind_speed_10m, wind_direction=values.wind_direction_10m,
        )

        hourly = forecast.hourly
        if any(later - earlier != 3600 for earlier, later in zip(hourly.time, hourly.time[1:])):
            raise ValueError("La previsión no sigue la cadencia horaria")
        upcoming = []
        for timestamp, temperature, code, daylight, precipitation in zip(
            hourly.time, hourly.temperature_2m, hourly.weather_code, hourly.is_day, hourly.precipitation_probability, strict=True,
        ):
            period = datetime.fromtimestamp(timestamp, timezone.utc)
            if fetched_at < period and temperature is not None and code is not None and daylight is not None:
                upcoming.append(WeatherHour(period, temperature, code, bool(daylight), precipitation))
        if not upcoming:
            raise ValueError("Previsión horaria sin datos futuros")
        return WeatherSnapshot(current, upcoming[:6], fetched_at, source_url)
    except (ValueError, TypeError, OverflowError, OSError) as error:
        raise SourceError("La fuente devolvió datos meteorológicos no válidos para Bilbao.") from error


class OpenMeteoSource:
    def __init__(self, url: str, timeout: float = 30, transport=None):
        self.url = url
        self.timeout = timeout
        self.transport = transport

    def fetch(self) -> WeatherSnapshot:
        longitude, latitude = BILBAO_WEATHER_COORDINATES
        params = {
            "latitude": latitude, "longitude": longitude, "timeformat": "unixtime", "timezone": "GMT",
            "temperature_unit": "celsius", "wind_speed_unit": "kmh", "precipitation_unit": "mm",
            "current": "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,is_day",
            "hourly": "temperature_2m,weather_code,precipitation_probability,is_day", "forecast_hours": 7,
        }
        try:
            with httpx.Client(timeout=self.timeout, follow_redirects=True, transport=self.transport) as client:
                response = client.get(self.url, params=params).raise_for_status()
                payload = response.json()
        except (httpx.HTTPError, ValueError) as error:
            raise SourceError("No se pudo descargar la meteorología de Bilbao.") from error
        return parse_weather_snapshot(payload, self.url, datetime.now(timezone.utc))
