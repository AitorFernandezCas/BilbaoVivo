import logging
from collections.abc import Callable
from datetime import datetime, timezone
from .domain import SourceError, TrafficState
from .ports import (
    AirRepository, AirSource, BikeRepository, BikeSource, NoiseRepository, NoiseSource,
    TrafficRepository, TrafficSource, WeatherRepository, WeatherSource, WorksRepository, WorksSource,
)

logger = logging.getLogger(__name__)


def _refresh[Snapshot](
    fetch: Callable[[], Snapshot], replace: Callable[[Snapshot], None],
    record_failure: Callable[[datetime, str], None], feed_name: str,
) -> Snapshot | None:
    attempted_at = datetime.now(timezone.utc)
    try:
        snapshot = fetch()
        replace(snapshot)
    except Exception as error:
        # El mensaje público no contiene URLs, credenciales ni trazas.
        message = str(error) if isinstance(error, SourceError) else "No se pudo guardar la actualización."
        logger.exception("Falló la actualización de %s", feed_name)
        record_failure(attempted_at, message)
        return None
    return snapshot


class UpdateTraffic:
    def __init__(self, source: TrafficSource, repository: TrafficRepository):
        self.source = source
        self.repository = repository

    def execute(self) -> bool:
        snapshot = _refresh(self.source.fetch, self.repository.replace, self.repository.record_failure, "tráfico")
        if snapshot is None:
            return False
        logger.info("Tráfico actualizado: %s secciones", len(snapshot.sections))
        return True


class GetTraffic:
    def __init__(self, repository: TrafficRepository):
        self.repository = repository

    def execute(self) -> TrafficState:
        return self.repository.read()


class UpdateAirQuality:
    def __init__(self, source: AirSource, repository: AirRepository):
        self.source = source
        self.repository = repository

    def execute(self) -> bool:
        snapshot = _refresh(self.source.fetch, self.repository.replace, self.repository.record_failure, "calidad del aire")
        if snapshot is None:
            return False
        logger.info("Calidad del aire actualizada: %s estaciones", len(snapshot.stations))
        return True


class UpdateWeather:
    def __init__(self, source: WeatherSource, repository: WeatherRepository):
        self.source = source
        self.repository = repository

    def execute(self) -> bool:
        snapshot = _refresh(self.source.fetch, self.repository.replace, self.repository.record_failure, "meteorología")
        if snapshot is None:
            return False
        logger.info("Meteorología actualizada: estimación válida a las %s", snapshot.current.valid_at)
        return True


class UpdateBilbaobizi:
    def __init__(self, source: BikeSource, repository: BikeRepository):
        self.source = source
        self.repository = repository

    def execute(self) -> bool:
        snapshot = _refresh(self.source.fetch, self.repository.replace, self.repository.record_failure, "Bilbaobizi")
        if snapshot is None:
            return False
        logger.info("Bilbaobizi actualizado: %s estaciones", len(snapshot.stations))
        return True


class UpdateWorks:
    def __init__(self, source: WorksSource, repository: WorksRepository):
        self.source = source
        self.repository = repository

    def execute(self) -> bool:
        snapshot = _refresh(self.source.fetch, self.repository.replace, self.repository.record_failure, "obras")
        if snapshot is None:
            return False
        logger.info("Obras actualizadas: %s actuaciones de obra o mantenimiento", len(snapshot.works))
        return True


class UpdateNoise:
    def __init__(self, source: NoiseSource, repository: NoiseRepository):
        self.source = source
        self.repository = repository

    def execute(self) -> bool:
        snapshot = _refresh(self.source.fetch, self.repository.replace, self.repository.record_failure, "ruido urbano")
        if snapshot is None:
            return False
        logger.info("Ruido urbano actualizado: %s sonómetros", len(snapshot.stations))
        return True
