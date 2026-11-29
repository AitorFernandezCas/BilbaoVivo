import os
from datetime import timedelta
from zoneinfo import ZoneInfo

import httpx
import pytest

from bilbao.adapters.database import PostgresTrafficRepository, PostgresWorksRepository
from bilbao.adapters.web import create_app
from bilbao.adapters.works_source import BilbaoWorksSource, parse_works_snapshot
from bilbao.application import UpdateWorks
from bilbao.domain import SourceError, WorksState
from bilbao.settings import Settings


SOURCE = "https://example.test/works?formato=geojson"


@pytest.fixture
def works_payload(now):
    today = now.astimezone(ZoneInfo("Europe/Madrid")).date()

    def item(work_id, **properties):
        return {
            "type": "Feature", "geometry": {"type": "Point", "coordinates": [-2.935, 43.263]},
            "properties": {
                "id": work_id, "tipo": "Obra", "subtipo": "Reurbanizaci&#243;n", "expediente": "2026-001",
                "ImportanciaActuacion": "Media", "descripcion": "RENOVACI&#211;N DE LA V&#205;A",
                "fechainicio": str(today - timedelta(days=5)) + " 00:00:00.0", "fechacierre": str(today) + " 00:00:00.0",
                "activo": "true", "cancelado": "0", "restriccionhoraria": "1", **properties,
            },
        }

    return {"type": "FeatureCollection", "features": [
        item("1"), item("2", tipo="Mantenimiento", fechainicio=str(today + timedelta(days=1)), fechacierre=str(today + timedelta(days=5))),
        item("3", fechacierre=str(today - timedelta(days=1))), item("4", tipo="Evento"),
        item("5", cancelado="1"), item("6", activo="false"), item("7", fechainicio="", fechacierre=None, descripcion=""),
    ]}


class MemoryWorksRepository:
    def __init__(self):
        self.state = WorksState()

    def read(self):
        return self.state

    def replace(self, snapshot):
        self.state = WorksState(snapshot, snapshot.fetched_at)

    def record_failure(self, attempted_at, message):
        self.state = WorksState(self.state.snapshot, attempted_at, message)


def test_parses_active_works_and_maintenance_with_local_dates_and_decoded_text(works_payload, now):
    snapshot = parse_works_snapshot(works_payload, SOURCE, now)
    assert [work.work_id for work in snapshot.works] == ["1", "2", "3", "7"]
    first = snapshot.works[0]
    assert first.description == "RENOVACIÓN DE LA VÍA"
    assert first.subtype == "Reurbanización"
    assert first.ends_on == now.astimezone(ZoneInfo("Europe/Madrid")).date()
    assert first.time_restriction is True
    assert snapshot.works[-1].description is None
    assert snapshot.works[-1].starts_on is None


@pytest.mark.parametrize("invalid", ["duplicate", "geometry", "dates"])
def test_rejects_invalid_works_payload(works_payload, now, invalid):
    features = works_payload["features"]
    if invalid == "duplicate":
        features.append(features[0])
    elif invalid == "geometry":
        features[0]["geometry"]["coordinates"] = [43.263, -2.935]
    else:
        features[0]["properties"]["fechainicio"] = "2026-02-30"
    with pytest.raises(SourceError):
        parse_works_snapshot(works_payload, SOURCE, now)


def test_works_endpoint_filters_expired_records_and_keeps_snapshot_on_failure(works_payload, repository):
    works = MemoryWorksRepository()
    client = create_app(repository, Settings("unused"), works_repository=works).test_client()
    assert client.get("/api/v1/works").json["metadata"]["status"] == "empty"

    source = BilbaoWorksSource(SOURCE, transport=httpx.MockTransport(lambda _: httpx.Response(200, json=works_payload)))
    assert UpdateWorks(source, works).execute()
    first = client.get("/api/v1/works").json
    assert [(feature["id"], feature["properties"]["phase"]) for feature in first["features"]] == [
        ("1", "in_period"), ("2", "scheduled"), ("7", "undated"),
    ]

    source.transport = httpx.MockTransport(lambda _: httpx.Response(503))
    assert not UpdateWorks(source, works).execute()
    latest = client.get("/api/v1/works").json
    assert latest["features"] == first["features"]
    assert latest["metadata"]["status"] == "degraded"
    assert latest["metadata"]["fetched_at"] == first["metadata"]["fetched_at"]


@pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="Requiere PostgreSQL/PostGIS dedicado y migrado")
def test_postgres_round_trips_works_and_accepts_valid_empty_snapshot(works_payload, now):
    sessions = PostgresTrafficRepository(os.environ["TEST_DATABASE_URL"]).sessions
    repository = PostgresWorksRepository(sessions)
    snapshot = parse_works_snapshot(works_payload, SOURCE, now)
    repository.replace(snapshot)
    assert PostgresWorksRepository(sessions).read().snapshot == snapshot

    empty = parse_works_snapshot({"type": "FeatureCollection", "features": []}, SOURCE, now + timedelta(seconds=1))
    repository.replace(empty)
    assert PostgresWorksRepository(sessions).read().snapshot == empty
