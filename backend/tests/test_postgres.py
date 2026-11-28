"""Solo se ejecuta contra una BD dedicada, creada por el desarrollador."""
import os
from dataclasses import replace
from datetime import timedelta

import pytest
from sqlalchemy.exc import IntegrityError
from bilbao.adapters.database import PostgresTrafficRepository
from bilbao.adapters.source import parse_snapshot


@pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="Requiere PostgreSQL/PostGIS dedicado y migrado")
def test_postgres_persistence_replacement_and_transaction_rollback(payload, now):
    url = os.environ["TEST_DATABASE_URL"]
    repository = PostgresTrafficRepository(url)
    snapshot = parse_snapshot(payload, "https://example.test/traffic", now)
    repository.replace(snapshot)
    # Nueva instancia del repositorio simula reiniciar la API.
    reloaded = PostgresTrafficRepository(url).read()
    assert reloaded.snapshot.sections[0].section_id == "248"
    assert reloaded.snapshot.sections[0].geometry["type"] == "Polygon"
    assert reloaded.snapshot.fetched_at == now
    assert reloaded.snapshot.sections[0].observed_at == snapshot.sections[0].observed_at
    with pytest.raises(IntegrityError):
        repository.replace(replace(snapshot, sections=snapshot.sections * 2))
    assert len(repository.read().snapshot.sections) == 1
    assert repository.read().snapshot.fetched_at == now
    payload["features"][0]["properties"]["CodigoSeccion"] = "replacement"
    repository.replace(parse_snapshot(payload, "https://example.test/traffic", now + timedelta(seconds=1)))
    assert [s.section_id for s in repository.read().snapshot.sections] == ["replacement"]
    repository.record_failure(now, "Error de prueba")
    assert repository.read().last_error == "Error de prueba"
    assert repository.read().snapshot.sections[0].section_id == "replacement"
