import os
from dataclasses import replace
from datetime import timedelta

import httpx
import pytest

from bilbao.adapters.bike_source import BilbaobiziSource, parse_bike_snapshot
from bilbao.adapters.database import PostgresBikeRepository, PostgresTrafficRepository
from bilbao.adapters.web import create_app
from bilbao.application import UpdateBilbaobizi
from bilbao.domain import BikeState, SourceError
from bilbao.settings import Settings


SOURCE = "https://example.test/gbfs/v3.0"


@pytest.fixture
def bike_payloads(now):
    def station(identifier, name):
        return {
            "station_id": identifier, "name": [{"text": "Nombre alternativo", "language": "eu"}, {"text": name, "language": "es"}],
            "lat": 43.263, "lon": -2.935, "address": "Bilbao",
        }

    def feed(stations):
        return {"version": "3.0", "last_updated": now.isoformat(), "data": {"stations": stations}}

    available = {
        "station_id": "1", "num_vehicles_available": 7, "num_docks_available": 3, "is_installed": True,
        "is_renting": False, "is_returning": True, "last_reported": now.isoformat(),
    }
    old = {
        **available, "station_id": "2", "num_vehicles_available": 0, "num_docks_available": None,
        "last_reported": (now - timedelta(minutes=10)).isoformat(),
    }
    return feed([station("3", "Zabala"), station("2", "Indautxu"), station("1", "Aragón")]), feed([old, available])


class MemoryBikeRepository:
    def __init__(self):
        self.state = BikeState()

    def read(self):
        return self.state

    def replace(self, snapshot):
        self.state = BikeState(snapshot, snapshot.fetched_at)

    def record_failure(self, attempted_at, message):
        self.state = BikeState(self.state.snapshot, attempted_at, message)


def test_joins_location_and_status_without_inventing_missing_counts(bike_payloads, now):
    snapshot = parse_bike_snapshot(*bike_payloads, SOURCE, now)
    assert [station.name for station in snapshot.stations] == ["Aragón", "Indautxu", "Zabala"]
    aragon, indautxu, zabala = snapshot.stations
    assert aragon.coordinates == (-2.935, 43.263)
    assert aragon.availability.bikes_available == 7
    assert aragon.availability.is_renting is False
    assert aragon.availability.is_returning is True
    assert indautxu.availability.bikes_available == 0
    assert indautxu.availability.docks_available is None
    assert zabala.availability is None


@pytest.mark.parametrize("invalid", ["duplicate", "unmatched", "negative", "future"])
def test_rejects_invalid_gbfs_status(bike_payloads, now, invalid):
    information, status = bike_payloads
    rows = status["data"]["stations"]
    if invalid == "duplicate":
        rows.append(rows[0])
    elif invalid == "unmatched":
        for station in rows:
            station["station_id"] = "missing-" + station["station_id"]
    elif invalid == "negative":
        rows[0]["num_vehicles_available"] = -1
    else:
        status["last_updated"] = (now + timedelta(hours=1)).isoformat()
    with pytest.raises(SourceError):
        parse_bike_snapshot(information, status, SOURCE, now)


def test_failed_station_status_download_preserves_previous_snapshot(bike_payloads, repository):
    information, status = bike_payloads
    bikes = MemoryBikeRepository()
    client = create_app(repository, Settings("unused"), bike_repository=bikes).test_client()
    assert client.get("/api/v1/bilbaobizi").json["metadata"]["status"] == "empty"

    def respond(request):
        if request.url.path == "/gbfs/v3.0/station_information":
            return httpx.Response(200, json=information)
        assert request.url.path == "/gbfs/v3.0/station_status"
        return httpx.Response(200, json=status)

    source = BilbaobiziSource(SOURCE, transport=httpx.MockTransport(respond))
    assert UpdateBilbaobizi(source, bikes).execute()
    original = client.get("/api/v1/bilbaobizi").json
    assert original["metadata"]["status"] == "ok"
    assert original["metadata"]["stale_stations"] == 1
    assert original["features"][2]["properties"]["availability"] is None

    source.transport = httpx.MockTransport(lambda request: respond(request) if request.url.path.endswith("station_information") else httpx.Response(503))
    assert not UpdateBilbaobizi(source, bikes).execute()
    degraded = client.get("/api/v1/bilbaobizi").json
    assert degraded["metadata"]["status"] == "degraded"
    assert degraded["metadata"]["fetched_at"] == original["metadata"]["fetched_at"]
    assert degraded["features"] == original["features"]


def test_marks_all_statuses_stale_if_publication_is_old(bike_payloads, now, repository):
    bikes = MemoryBikeRepository()
    snapshot = parse_bike_snapshot(*bike_payloads, SOURCE, now)
    bikes.replace(replace(snapshot, published_at=now - timedelta(minutes=10)))
    client = create_app(repository, Settings("unused"), bike_repository=bikes).test_client()
    data = client.get("/api/v1/bilbaobizi").json
    assert data["metadata"]["status"] == "degraded"
    assert data["metadata"]["stale_stations"] == 2


@pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="Requiere PostgreSQL/PostGIS dedicado y migrado")
def test_database_retains_bike_snapshot_if_provider_regresses(bike_payloads, now):
    sessions = PostgresTrafficRepository(os.environ["TEST_DATABASE_URL"]).sessions
    bikes = PostgresBikeRepository(sessions)
    snapshot = parse_bike_snapshot(*bike_payloads, SOURCE, now)
    bikes.replace(snapshot)
    with pytest.raises(SourceError):
        bikes.replace(replace(snapshot, published_at=now - timedelta(minutes=10)))
    bikes.record_failure(now + timedelta(seconds=60), "Error de prueba")
    reloaded = PostgresBikeRepository(sessions).read()
    assert reloaded.snapshot == snapshot
    assert reloaded.last_error == "Error de prueba"
