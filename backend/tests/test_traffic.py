from copy import deepcopy
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from sqlalchemy.exc import OperationalError

from bilbao.adapters.source import BilbaoTrafficSource, parse_snapshot
from bilbao.adapters.web import create_app
from bilbao.application import UpdateTraffic
from bilbao.domain import SourceError
from bilbao.settings import Settings

URL = "https://example.test/traffic"


def source_for(payload):
    return BilbaoTrafficSource(URL, transport=httpx.MockTransport(lambda request: httpx.Response(200, json=payload)))


def test_parse_real_field_names_coordinates_and_local_time(payload, now):
    snapshot = parse_snapshot(payload, URL, now)
    section = snapshot.sections[0]
    assert section.section_id == "248"
    assert (section.occupancy, section.intensity, section.speed) == (6, 891, 31)
    assert section.observed_at == datetime(2026, 10, 7, 14, 35, tzinfo=timezone.utc)
    assert section.geometry["coordinates"][0][0] == [-2.94, 43.26]


@pytest.mark.parametrize("bad", ["not json", {"type": "FeatureCollection", "features": []}, {"type": "FeatureCollection", "features": [{"type": "Feature"}]}])
def test_invalid_response_rejected(bad, now):
    with pytest.raises(SourceError):
        parse_snapshot(bad, URL, now)


@pytest.mark.parametrize("mutation", ["axes", "projected", "nan", "open_ring", "duplicate", "crs", "invalid_date"])
def test_invalid_geodata_and_observation_rejected(payload, now, mutation):
    feature = payload["features"][0]
    if mutation == "axes":
        feature["geometry"]["coordinates"][0][0] = [43.26, -2.94]
    elif mutation == "projected":
        feature["geometry"]["coordinates"][0][0] = [500000, 4790000]
    elif mutation == "nan":
        feature["properties"]["Ocupacion"] = "NaN"
    elif mutation == "open_ring":
        feature["geometry"]["coordinates"][0][-1] = [-2.95, 43.27]
    elif mutation == "duplicate":
        payload["features"].append(deepcopy(feature))
    elif mutation == "crs":
        payload["crs"] = {"properties": {"name": "EPSG:25830"}}
    else:
        feature["properties"]["FechaHora"] = "unknown"
    with pytest.raises(SourceError):
        parse_snapshot(payload, URL, now)


def test_multipolygon_and_missing_measurements(payload, now):
    feature = payload["features"][0]
    feature["geometry"] = {"type": "MultiPolygon", "coordinates": [feature["geometry"]["coordinates"]]}
    feature["properties"].update(Ocupacion=None, Velocidad="", FechaHora=None)
    section = parse_snapshot(payload, URL, now).sections[0]
    assert section.occupancy is None and section.speed is None and section.observed_at is None


def test_failed_download_keeps_last_good_state_and_recovers(payload, repository):
    assert UpdateTraffic(source_for(payload), repository).execute()
    snapshot = repository.read().snapshot
    failed = BilbaoTrafficSource(URL, transport=httpx.MockTransport(lambda request: httpx.Response(503)))
    assert not UpdateTraffic(failed, repository).execute()
    assert repository.read().snapshot == snapshot
    assert repository.read().last_error
    assert UpdateTraffic(source_for(payload), repository).execute()
    assert repository.read().last_error is None


def test_invalid_download_keeps_last_good_state(payload, repository):
    assert UpdateTraffic(source_for(payload), repository).execute()
    snapshot = repository.read().snapshot
    assert not UpdateTraffic(source_for({"features": []}), repository).execute()
    assert repository.read().snapshot == snapshot


def test_connection_timeout_recorded(repository):
    def timeout(request):
        raise httpx.ReadTimeout("timed out", request=request)
    source = BilbaoTrafficSource(URL, transport=httpx.MockTransport(timeout))
    assert not UpdateTraffic(source, repository).execute()
    assert repository.read().last_error == "No se pudo descargar el tráfico de Bilbao."


def test_api_initial_state_and_health(repository):
    client = create_app(repository, Settings("unused")).test_client()
    response = client.get("/api/v1/traffic")
    assert response.status_code == 200
    assert response.json["features"] == []
    assert response.json["metadata"]["status"] == "empty"
    assert response.json["metadata"]["fetched_at"] is None
    assert client.get("/api/v1/health").json == {"status": "ok", "database": "ok"}


def test_api_preserves_observation_dates_and_marks_old_sections(payload, repository, now):
    payload["features"][0]["properties"]["FechaHora"] = now.isoformat()
    old = deepcopy(payload["features"][0])
    old["properties"]["CodigoSeccion"] = "old"
    old["properties"]["FechaHora"] = "2018-05-23 10:10:00.0"
    payload["features"].append(old)
    repository.replace(parse_snapshot(payload, URL, now))
    data = create_app(repository, Settings("unused")).test_client().get("/api/v1/traffic").json
    assert data["features"][0]["properties"]["stale"] is False
    assert data["features"][1]["properties"]["stale"] is True
    assert data["metadata"]["stale_sections"] == 1
    assert data["metadata"]["latest_observed_at"] == now.isoformat().replace("+00:00", "Z")
    assert data["metadata"]["fetched_at"] == now.isoformat().replace("+00:00", "Z")


def test_api_old_download_and_failed_update_are_degraded(payload, repository, now):
    repository.replace(parse_snapshot(payload, URL, now - timedelta(days=2)))
    client = create_app(repository, Settings("unused")).test_client()
    assert client.get("/api/v1/traffic").json["metadata"]["status"] == "degraded"
    repository.record_failure(now, "Falló la fuente")
    data = client.get("/api/v1/traffic").json
    assert data["metadata"]["last_error"] == "Falló la fuente"
    assert len(data["features"]) == 1


def test_database_unavailable_returns_503(repository):
    def fail():
        raise OperationalError("query", {}, Exception("unavailable"))
    repository.ping = fail
    repository.read = fail
    client = create_app(repository, Settings("unused")).test_client()
    assert client.get("/api/v1/health").status_code == 503
    assert client.get("/api/v1/traffic").status_code == 503
