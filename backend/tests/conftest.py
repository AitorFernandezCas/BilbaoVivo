from copy import deepcopy
from datetime import datetime, timezone
import pytest
from bilbao.domain import TrafficState


@pytest.fixture
def payload():
    return {"type": "FeatureCollection", "features": [{
        "type": "Feature",
        "properties": {"CodigoSeccion": "248", "Ocupacion": "6", "Intensidad": "891", "Velocidad": "31", "FechaHora": "2026-10-07 16:35:00.0"},
        "geometry": {"type": "Polygon", "coordinates": [[[-2.94, 43.26], [-2.93, 43.26], [-2.93, 43.27], [-2.94, 43.26]]]},
    }]}


class MemoryRepository:
    def __init__(self):
        self.state = TrafficState()

    def read(self):
        return deepcopy(self.state)

    def replace(self, snapshot):
        self.state = TrafficState(deepcopy(snapshot), snapshot.fetched_at)

    def record_failure(self, attempted_at, message):
        self.state = TrafficState(self.state.snapshot, attempted_at, message)

    def ping(self):
        pass


@pytest.fixture
def repository():
    return MemoryRepository()


@pytest.fixture
def now():
    return datetime.now(timezone.utc)
