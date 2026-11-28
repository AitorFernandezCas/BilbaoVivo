import os
from dataclasses import dataclass

SOURCE_URL = "https://www.bilbao.eus/aytoonline/srvDatasetTrafico?formato=geojson"


@dataclass(frozen=True)
class Settings:
    database_url: str
    source_url: str = SOURCE_URL
    update_interval: int = 86400
    stale_after: int = 86400
    http_timeout: float = 30

    @classmethod
    def from_env(cls):
        settings = cls(
            database_url=os.environ.get("DATABASE_URL", "postgresql+psycopg://bilbao:bilbao_local@localhost:55432/bilbao"),
            source_url=os.environ.get("TRAFFIC_SOURCE_URL", SOURCE_URL),
            update_interval=int(os.environ.get("TRAFFIC_UPDATE_INTERVAL_SECONDS", "86400")),
            stale_after=int(os.environ.get("TRAFFIC_STALE_AFTER_SECONDS", "86400")),
            http_timeout=float(os.environ.get("HTTP_TIMEOUT_SECONDS", "30")),
        )
        if min(settings.update_interval, settings.stale_after, settings.http_timeout) <= 0:
            raise ValueError("Los intervalos y el timeout deben ser positivos.")
        return settings
