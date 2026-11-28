import logging
from datetime import datetime, timezone
from .domain import SourceError, TrafficState
from .ports import TrafficRepository, TrafficSource

logger = logging.getLogger(__name__)


class UpdateTraffic:
    def __init__(self, source: TrafficSource, repository: TrafficRepository):
        self.source = source
        self.repository = repository

    def execute(self) -> bool:
        attempted_at = datetime.now(timezone.utc)
        try:
            snapshot = self.source.fetch()
            self.repository.replace(snapshot)
        except Exception as error:
            # El mensaje público no contiene URLs, credenciales ni trazas.
            message = str(error) if isinstance(error, SourceError) else "No se pudo guardar la actualización."
            logger.exception("Falló la actualización del tráfico")
            self.repository.record_failure(attempted_at, message)
            return False
        logger.info("Tráfico actualizado: %s secciones", len(snapshot.sections))
        return True


class GetTraffic:
    def __init__(self, repository: TrafficRepository):
        self.repository = repository

    def execute(self) -> TrafficState:
        return self.repository.read()
