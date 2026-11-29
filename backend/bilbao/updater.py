import logging
import signal
from datetime import datetime, timezone

from apscheduler.schedulers.blocking import BlockingScheduler

from bilbao.application import UpdateAirQuality, UpdateBilbaobizi, UpdateNoise, UpdateTraffic, UpdateWeather, UpdateWorks
from bilbao.settings import Settings
from bilbao.adapters.air_source import EuskadiAirSource
from bilbao.adapters.bike_source import BilbaobiziSource
from bilbao.adapters.database import (
    PostgresAirRepository, PostgresBikeRepository, PostgresNoiseRepository,
    PostgresTrafficRepository, PostgresWeatherRepository, PostgresWorksRepository,
)
from bilbao.adapters.noise_source import BilbaoNoiseSource
from bilbao.adapters.source import BilbaoTrafficSource
from bilbao.adapters.weather_source import OpenMeteoSource
from bilbao.adapters.works_source import BilbaoWorksSource


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    settings = Settings.from_env()
    traffic_repository = PostgresTrafficRepository(settings.database_url)
    traffic = UpdateTraffic(BilbaoTrafficSource(settings.source_url, settings.http_timeout), traffic_repository)
    air_quality = UpdateAirQuality(
        EuskadiAirSource(settings.air_source_url, settings.http_timeout),
        PostgresAirRepository(traffic_repository.sessions),
    )
    weather = UpdateWeather(
        OpenMeteoSource(settings.weather_source_url, settings.http_timeout),
        PostgresWeatherRepository(traffic_repository.sessions),
    )
    bikes = UpdateBilbaobizi(
        BilbaobiziSource(settings.bike_source_url, settings.http_timeout),
        PostgresBikeRepository(traffic_repository.sessions),
    )
    works = UpdateWorks(
        BilbaoWorksSource(settings.works_source_url, settings.http_timeout),
        PostgresWorksRepository(traffic_repository.sessions),
    )
    noise = UpdateNoise(
        BilbaoNoiseSource(settings.noise_source_url, settings.noise_locations_url, settings.http_timeout),
        PostgresNoiseRepository(traffic_repository.sessions),
    )
    scheduler = BlockingScheduler(timezone="UTC")

    def stop(signum, frame):
        if scheduler.running:
            scheduler.shutdown(wait=True)
        else:
            raise SystemExit(0)

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)

    # Un fallo de conexión o de BD no impide los intentos siguientes.
    def safe_update(job_id, update):
        try:
            update.execute()
        except Exception:
            logging.exception("No se pudo registrar el resultado de la actualización de %s", job_id)

    for job_id, update, interval in (
        ("traffic", traffic, settings.update_interval),
        ("air_quality", air_quality, settings.air_update_interval),
        ("weather", weather, settings.weather_update_interval),
        ("bilbaobizi", bikes, settings.bike_update_interval),
        ("works", works, settings.works_update_interval),
        ("noise", noise, settings.noise_update_interval),
    ):
        scheduler.add_job(
            safe_update, "interval", args=(job_id, update), seconds=interval,
            id=job_id, max_instances=1, coalesce=True, next_run_time=datetime.now(timezone.utc),
        )
    scheduler.start()


if __name__ == "__main__":
    main()
