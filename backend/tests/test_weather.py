import os
from dataclasses import replace
from datetime import timedelta

import httpx
import pytest

from bilbao.adapters.database import PostgresTrafficRepository, PostgresWeatherRepository
from bilbao.adapters.web import create_app
from bilbao.adapters.weather_source import OpenMeteoSource, parse_weather_snapshot
from bilbao.application import UpdateWeather
from bilbao.domain import BILBAO_WEATHER_COORDINATES, SourceError, WeatherState
from bilbao.settings import Settings


@pytest.fixture
def weather_payload(now):
    hour = now.replace(minute=0, second=0, microsecond=0)
    return {
        "current_units": {
            "time": "unixtime", "interval": "seconds", "temperature_2m": "°C", "apparent_temperature": "°C",
            "relative_humidity_2m": "%", "precipitation": "mm", "wind_speed_10m": "km/h", "wind_direction_10m": "°",
        },
        "current": {
            "time": int(now.timestamp()) - 60, "interval": 900, "temperature_2m": 11.5,
            "weather_code": 61, "is_day": 1, "apparent_temperature": 10, "relative_humidity_2m": 84,
            "precipitation": 0, "wind_speed_10m": 6.3, "wind_direction_10m": None,
        },
        "hourly_units": {"time": "unixtime", "temperature_2m": "°C", "precipitation_probability": "%"},
        "hourly": {
            "time": [int((hour + timedelta(hours=offset)).timestamp()) for offset in range(7)],
            "temperature_2m": [11, 12, 12.3, 12.5, 13, 13.5, 13.8],
            "weather_code": [61, 2, 2, 3, 3, 3, 3], "is_day": [1] * 7,
            "precipitation_probability": [75, 30, None, 0, 0, 0, 3],
        },
    }


class MemoryWeatherRepository:
    def __init__(self):
        self.state = WeatherState()

    def read(self):
        return self.state

    def replace(self, snapshot):
        self.state = WeatherState(snapshot, snapshot.fetched_at)

    def record_failure(self, attempted_at, message):
        self.state = WeatherState(self.state.snapshot, attempted_at, message)


def test_weather_keeps_future_hours_units_and_missing_values(weather_payload, now):
    snapshot = parse_weather_snapshot(weather_payload, "https://example.test/forecast", now)
    assert snapshot.current.temperature == 11.5
    assert snapshot.current.precipitation == 0
    assert snapshot.current.wind_direction is None
    assert snapshot.current.interval_seconds == 900
    assert snapshot.current.valid_at.timestamp() == weather_payload["current"]["time"]
    assert len(snapshot.hourly) == 6
    assert snapshot.hourly[0].valid_at > now
    assert snapshot.hourly[1].precipitation_probability is None


@pytest.mark.parametrize("invalid", ["unit", "series", "empty"])
def test_invalid_weather_is_rejected(weather_payload, now, invalid):
    if invalid == "unit":
        weather_payload["current_units"]["temperature_2m"] = "°F"
    elif invalid == "series":
        weather_payload["hourly"]["weather_code"].pop()
    else:
        weather_payload["hourly"]["temperature_2m"] = [None] * 7
    with pytest.raises(SourceError):
        parse_weather_snapshot(weather_payload, "https://example.test/forecast", now)


def test_weather_download_failure_preserves_latest_snapshot(weather_payload, repository):
    weather = MemoryWeatherRepository()
    client = create_app(repository, Settings("unused"), weather_repository=weather).test_client()
    before = client.get("/api/v1/weather").json
    assert before["metadata"]["status"] == "empty"
    assert before["current"] is None

    def reply(request):
        assert request.url.path == "/forecast"
        assert float(request.url.params["longitude"]) == BILBAO_WEATHER_COORDINATES[0]
        assert float(request.url.params["latitude"]) == BILBAO_WEATHER_COORDINATES[1]
        assert request.url.params["timeformat"] == "unixtime"
        return httpx.Response(200, json=weather_payload)

    source = OpenMeteoSource("https://example.test/forecast", transport=httpx.MockTransport(reply))
    assert UpdateWeather(source, weather).execute()
    before = client.get("/api/v1/weather").json
    assert before["metadata"]["status"] == "ok"
    assert before["current"]["valid_at"].endswith("Z")

    source.transport = httpx.MockTransport(lambda _: httpx.Response(503))
    assert not UpdateWeather(source, weather).execute()
    after = client.get("/api/v1/weather").json
    assert after["metadata"]["status"] == "degraded"
    assert after["current"] == before["current"]
    assert after["metadata"]["fetched_at"] == before["metadata"]["fetched_at"]
    assert client.get("/api/v1/traffic").json["metadata"]["status"] == "empty"


def test_weather_api_marks_old_conditions_and_omits_elapsed_forecasts(weather_payload, now, repository):
    weather = MemoryWeatherRepository()
    snapshot = parse_weather_snapshot(weather_payload, "https://example.test/forecast", now)
    expired = replace(snapshot.hourly[0], valid_at=now - timedelta(minutes=15))
    weather.replace(replace(snapshot, current=replace(snapshot.current, valid_at=now - timedelta(hours=2)), hourly=[expired, *snapshot.hourly]))
    client = create_app(repository, Settings("unused"), weather_repository=weather).test_client()
    data = client.get("/api/v1/weather").json
    assert data["metadata"]["stale"]
    assert data["metadata"]["status"] == "degraded"
    assert len(data["hourly"]) == 6


@pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="Requiere PostgreSQL/PostGIS dedicado y migrado")
def test_postgres_weather_preserves_valid_forecast_on_replacement_failure(weather_payload, now):
    sessions = PostgresTrafficRepository(os.environ["TEST_DATABASE_URL"]).sessions
    weather = PostgresWeatherRepository(sessions)
    snapshot = parse_weather_snapshot(weather_payload, "https://example.test/forecast", now)
    weather.replace(snapshot)
    with pytest.raises(SourceError):
        weather.replace(replace(snapshot, current=replace(snapshot.current, valid_at=now - timedelta(hours=3))))
    weather.record_failure(now + timedelta(minutes=15), "Error de prueba")

    state = PostgresWeatherRepository(sessions).read()
    assert state.snapshot == snapshot
    assert state.last_error == "Error de prueba"
