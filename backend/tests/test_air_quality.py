import os
from datetime import timedelta

import httpx
import pytest

from bilbao.adapters.air_source import EuskadiAirSource, parse_air_snapshot
from bilbao.adapters.database import PostgresAirRepository, PostgresTrafficRepository
from bilbao.adapters.web import create_app
from bilbao.application import UpdateAirQuality
from bilbao.domain import AirReading, AirState, SourceError
from bilbao.settings import Settings


def station_feature(station_id, name, municipality="020"):
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [-2.935, 43.267]},
        "properties": {
            "id": station_id, "name": name, "address": "Alameda Mazarredo",
            "location": {"countyId": "48", "municipalityId": municipality},
        },
    }


def reading(name, value, quality=None):
    return {"name": name, "value": value, "unit": "µg/m3", "airquality": quality}


def observation(station_id, quality, *measurements):
    return {"id": station_id, "airQualityStation": quality, "measurements": list(measurements)}


@pytest.fixture
def air_payloads(now):
    stations = {"type": "FeatureCollection", "features": [
        station_feature("60", "MAZARREDO"), station_feature("62", "EUROPA"),
        station_feature("87", "BANDERAS (meteo)"), station_feature("94", "BASAURI", "015"),
    ]}
    hours = [
        {"date": (now - timedelta(hours=2)).isoformat(), "station": [
            observation("60", None, reading("PM10", 0)),
            observation("87", "Sin datos", reading("Tº", 15)),
        ]},
        {"date": (now - timedelta(hours=3)).isoformat(), "station": [
            observation("60", "Muy buena", reading("PM10", 0, "Muy buena"), reading("NO2", 0, "Sin datos")),
            observation("94", "Buena", reading("PM10", 24, "Buena")),
        ]},
        {"date": (now - timedelta(hours=8)).isoformat(), "station": [
            observation("60", "Buena", reading("PM10", 30, "Buena")),
            observation("62", "Buena", reading("O3", 98, "Buena")),
        ]},
    ]
    return stations, hours


class MemoryAirRepository:
    def __init__(self):
        self.state = AirState()

    def read(self):
        return self.state

    def replace(self, snapshot):
        self.state = AirState(snapshot, snapshot.fetched_at)

    def record_failure(self, attempted_at, message):
        self.state = AirState(self.state.snapshot, attempted_at, message)


def test_uses_latest_classified_hour_per_station(air_payloads, now):
    snapshot = parse_air_snapshot(*air_payloads, now)
    europa, mazarredo = snapshot.stations
    assert [station.station_id for station in snapshot.stations] == ["62", "60"]
    assert europa.observed_at == now - timedelta(hours=8)
    assert mazarredo.quality == "Muy buena"
    assert mazarredo.readings == [AirReading("PM10", 0, "µg/m3")]
    assert mazarredo.observed_at == now - timedelta(hours=3)


def test_rejects_a_download_without_valid_observations(air_payloads, now):
    stations, hours = air_payloads
    with pytest.raises(SourceError):
        parse_air_snapshot(stations, hours[:1], now)


def test_failed_air_download_preserves_api_snapshot(air_payloads, now, repository):
    stations, hours = air_payloads
    air_repository = MemoryAirRepository()
    client = create_app(repository, Settings("unused"), air_repository).test_client()
    assert client.get("/api/v1/air-quality").json["metadata"]["status"] == "empty"

    def handler(request):
        if request.url.path == "/air-quality/stations/counties/48/municipalities/020":
            return httpx.Response(200, json=stations)
        assert request.url.path.startswith("/air-quality/measurements/hourly/counties/48/municipalities/020/from/")
        return httpx.Response(200, json=hours)

    source = EuskadiAirSource("https://example.test/air-quality", transport=httpx.MockTransport(handler))
    assert UpdateAirQuality(source, air_repository).execute()
    before = client.get("/api/v1/air-quality").json
    assert before["metadata"]["status"] == "ok"
    assert before["metadata"]["stale_stations"] == 1
    assert before["features"][1]["properties"]["observed_at"].endswith("Z")

    source.transport = httpx.MockTransport(lambda _: httpx.Response(503))
    assert not UpdateAirQuality(source, air_repository).execute()
    after = client.get("/api/v1/air-quality").json
    assert after["metadata"]["status"] == "degraded"
    assert after["metadata"]["fetched_at"] == before["metadata"]["fetched_at"]
    assert after["features"] == before["features"]
    assert client.get("/api/v1/traffic").json["metadata"]["status"] == "empty"


@pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="Requiere PostgreSQL/PostGIS dedicado y migrado")
def test_air_snapshot_persists_across_repository_instances(air_payloads, now):
    sessions = PostgresTrafficRepository(os.environ["TEST_DATABASE_URL"]).sessions
    repository = PostgresAirRepository(sessions)
    snapshot = parse_air_snapshot(*air_payloads, now)
    repository.replace(snapshot)
    repository.record_failure(now + timedelta(minutes=5), "Error de prueba")

    reloaded = PostgresAirRepository(sessions).read()
    assert reloaded.snapshot == snapshot
    assert reloaded.last_error == "Error de prueba"
    assert reloaded.last_attempt_at == now + timedelta(minutes=5)
