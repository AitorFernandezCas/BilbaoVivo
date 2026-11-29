import os
from dataclasses import dataclass

SOURCE_URL = "https://www.bilbao.eus/aytoonline/srvDatasetTrafico?formato=geojson"
AIR_SOURCE_URL = "https://api.euskadi.eus/air-quality"
WEATHER_SOURCE_URL = "https://api.open-meteo.com/v1/forecast"
BIKE_SOURCE_URL = "https://bilbao.publicbikesystem.net/customer/gbfs/v3.0"
WORKS_SOURCE_URL = "https://www.bilbao.eus/aytoonline/srvDatasetObra?formato=geojson"
NOISE_SOURCE_URL = "https://www.bilbao.eus/aytoonline/jsp/opendata/movilidad/od_sonometro_mediciones.jsp?idioma=c&formato=json"
NOISE_LOCATIONS_URL = "https://www.bilbao.eus/aytoonline/jsp/opendata/movilidad/od_sonometro_ubicacion.jsp?idioma=c&formato=geojson"


@dataclass(frozen=True)
class Settings:
    database_url: str
    source_url: str = SOURCE_URL
    update_interval: int = 86400
    stale_after: int = 86400
    http_timeout: float = 30
    air_source_url: str = AIR_SOURCE_URL
    air_update_interval: int = 3600
    air_stale_after: int = 21600
    weather_source_url: str = WEATHER_SOURCE_URL
    weather_update_interval: int = 900
    weather_stale_after: int = 3600
    bike_source_url: str = BIKE_SOURCE_URL
    bike_update_interval: int = 60
    bike_stale_after: int = 300
    works_source_url: str = WORKS_SOURCE_URL
    works_update_interval: int = 86400
    works_stale_after: int = 172800
    noise_source_url: str = NOISE_SOURCE_URL
    noise_locations_url: str = NOISE_LOCATIONS_URL
    noise_update_interval: int = 86400
    noise_stale_after: int = 172800

    @classmethod
    def from_env(cls):
        settings = cls(
            database_url=os.environ.get("DATABASE_URL", "postgresql+psycopg://bilbao:bilbao_local@localhost:55432/bilbao"),
            source_url=os.environ.get("TRAFFIC_SOURCE_URL", SOURCE_URL),
            update_interval=int(os.environ.get("TRAFFIC_UPDATE_INTERVAL_SECONDS", "86400")),
            stale_after=int(os.environ.get("TRAFFIC_STALE_AFTER_SECONDS", "86400")),
            http_timeout=float(os.environ.get("HTTP_TIMEOUT_SECONDS", "30")),
            air_source_url=os.environ.get("AIR_QUALITY_SOURCE_URL", AIR_SOURCE_URL),
            air_update_interval=int(os.environ.get("AIR_QUALITY_UPDATE_INTERVAL_SECONDS", "3600")),
            air_stale_after=int(os.environ.get("AIR_QUALITY_STALE_AFTER_SECONDS", "21600")),
            weather_source_url=os.environ.get("WEATHER_SOURCE_URL", WEATHER_SOURCE_URL),
            weather_update_interval=int(os.environ.get("WEATHER_UPDATE_INTERVAL_SECONDS", "900")),
            weather_stale_after=int(os.environ.get("WEATHER_STALE_AFTER_SECONDS", "3600")),
            bike_source_url=os.environ.get("BILBAOBIZI_SOURCE_URL", BIKE_SOURCE_URL),
            bike_update_interval=int(os.environ.get("BILBAOBIZI_UPDATE_INTERVAL_SECONDS", "60")),
            bike_stale_after=int(os.environ.get("BILBAOBIZI_STALE_AFTER_SECONDS", "300")),
            works_source_url=os.environ.get("WORKS_SOURCE_URL", WORKS_SOURCE_URL),
            works_update_interval=int(os.environ.get("WORKS_UPDATE_INTERVAL_SECONDS", "86400")),
            works_stale_after=int(os.environ.get("WORKS_STALE_AFTER_SECONDS", "172800")),
            noise_source_url=os.environ.get("NOISE_SOURCE_URL", NOISE_SOURCE_URL),
            noise_locations_url=os.environ.get("NOISE_LOCATIONS_URL", NOISE_LOCATIONS_URL),
            noise_update_interval=int(os.environ.get("NOISE_UPDATE_INTERVAL_SECONDS", "86400")),
            noise_stale_after=int(os.environ.get("NOISE_STALE_AFTER_SECONDS", "172800")),
        )
        if min(
            settings.update_interval, settings.stale_after, settings.http_timeout,
            settings.air_update_interval, settings.air_stale_after,
            settings.weather_update_interval, settings.weather_stale_after,
            settings.bike_update_interval, settings.bike_stale_after,
            settings.works_update_interval, settings.works_stale_after,
            settings.noise_update_interval, settings.noise_stale_after,
        ) <= 0:
            raise ValueError("Los intervalos y el timeout deben ser positivos.")
        return settings
