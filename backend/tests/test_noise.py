import json
import os
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from bilbao.adapters.database import PostgresNoiseRepository, PostgresTrafficRepository
from bilbao.adapters.noise_source import BilbaoNoiseSource, parse_noise_snapshot
from bilbao.adapters.web import create_app
from bilbao.application import UpdateNoise
from bilbao.domain import NoiseState, SourceError
from bilbao.settings import Settings


MEASUREMENTS = "https://example.test/measurements"
LOCATIONS = "https://example.test/locations"


@pytest.fixture
def locations():
    return {"type": "FeatureCollection", "features": [
        {
            "type": "Feature", "geometry": {"type": "Point", "coordinates": [-2.935, 43.263]},
            "properties": {"name": station_id, "address": address},
        }
        for station_id, address in [("BI-RUI-001", "MARÍA MUÑOZ "), ("BI-RUI-002", "AREATZA"), ("BI-RUI-003", "")]
    ]}


def sample(station_id, decibels, date):
    return {"nombre_dispositivo": station_id, "decibelios": decibels, "fecha_medicion": date}


class MemoryNoiseRepository:
    def __init__(self):
        self.state = NoiseState()

    def read(self):
        return self.state

    def replace(self, snapshot):
        self.state = NoiseState(snapshot, snapshot.fetched_at)

    def record_failure(self, attempted_at, message):
        self.state = NoiseState(self.state.snapshot, attempted_at, message)


def test_keeps_latest_measurement_per_known_station(locations, now):
    snapshot = parse_noise_snapshot(locations, [
        sample("BI-RUI-001", "68.365", "2026-07-02 16:00:00.123"),
        sample("BI-RUI-001", "71.2", "2026-07-02 15:15:00.0"),
        sample("BI-RUI-002", 0, "2026-07-02T13:50:00Z"),
        sample("BI-RUI-002", None, "2026-07-02T14:05:00Z"),
        sample("UNLOCATED", "70.0", "2026-07-02 16:01:00.0"),
    ], MEASUREMENTS, now)

    first, second, third = snapshot.stations
    assert first.address == "MARÍA MUÑOZ"
    assert first.reading.decibels == 68.365
    assert first.reading.observed_at == datetime(2026, 7, 2, 14, 0, 0, 123000, tzinfo=timezone.utc)
    assert second.reading.decibels == 0
    assert third.address is None
    assert third.reading is None


@pytest.mark.parametrize("measurements", [
    [],
    [sample("UNLOCATED", "70.0", "2026-07-02 16:01:00.0")],
    [sample("BI-RUI-001", "NaN", "2026-07-02 16:00:00.0")],
    [sample("BI-RUI-001", "70.0", "")],
])
def test_rejects_missing_or_invalid_measurements(locations, now, measurements):
    with pytest.raises(SourceError):
        parse_noise_snapshot(locations, measurements, MEASUREMENTS, now)


def test_noise_endpoint_distinguishes_reading_age_and_keeps_data_on_download_failure(locations, repository, now):
    noise = MemoryNoiseRepository()
    client = create_app(repository, Settings("unused"), noise_repository=noise).test_client()
    empty = client.get("/api/v1/noise").json
    assert empty["metadata"]["status"] == "empty"
    assert empty["features"] == []

    readings = [
        sample("BI-RUI-001", "72.25", (now - timedelta(minutes=30)).isoformat()),
        sample("BI-RUI-002", "53.4", (now - timedelta(days=3)).isoformat()),
    ]

    def respond(request):
        if request.url.path == "/locations":
            return httpx.Response(
                200, content=json.dumps(locations, ensure_ascii=False).encode("latin-1"),
                headers={"Content-Type": "application/geo+json; charset=ISO-8859-1"},
            )
        return httpx.Response(200, json=readings)

    source = BilbaoNoiseSource(MEASUREMENTS, LOCATIONS, transport=httpx.MockTransport(respond))
    assert UpdateNoise(source, noise).execute()
    current = client.get("/api/v1/noise").json
    assert current["metadata"]["status"] == "ok"
    first, second, third = [item["properties"] for item in current["features"]]
    assert first["address"] == "MARÍA MUÑOZ"
    assert first["reading"]["decibels"] == 72.25
    assert first["reading"]["observed_at"] != current["metadata"]["fetched_at"]
    assert first["stale"] is False
    assert second["stale"] is True
    assert third["reading"] is None

    source.transport = httpx.MockTransport(
        lambda request: respond(request) if request.url.path == "/locations" else httpx.Response(503)
    )
    assert not UpdateNoise(source, noise).execute()
    failed = client.get("/api/v1/noise").json
    assert failed["metadata"]["status"] == "degraded"
    assert failed["metadata"]["last_error"]
    assert failed["metadata"]["fetched_at"] == current["metadata"]["fetched_at"]
    assert failed["features"] == current["features"]


@pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="Requiere PostgreSQL/PostGIS dedicado y migrado")
def test_postgres_round_trips_latest_noise_with_missing_readings(locations, now):
    sessions = PostgresTrafficRepository(os.environ["TEST_DATABASE_URL"]).sessions
    repository = PostgresNoiseRepository(sessions)
    snapshot = parse_noise_snapshot(locations, [
        sample("BI-RUI-001", "59.38", now.isoformat()),
    ], MEASUREMENTS, now)

    repository.replace(snapshot)
    repository.record_failure(now + timedelta(hours=1), "Fallo de prueba")
    assert PostgresNoiseRepository(sessions).read() == NoiseState(snapshot, now + timedelta(hours=1), "Fallo de prueba")
