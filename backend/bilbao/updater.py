import logging
import signal
from apscheduler.schedulers.blocking import BlockingScheduler

from bilbao.application import UpdateTraffic
from bilbao.settings import Settings
from bilbao.adapters.database import PostgresTrafficRepository
from bilbao.adapters.source import BilbaoTrafficSource


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    settings = Settings.from_env()
    update = UpdateTraffic(BilbaoTrafficSource(settings.source_url, settings.http_timeout), PostgresTrafficRepository(settings.database_url))
    scheduler = BlockingScheduler(timezone="UTC")
    scheduler.add_job(update.execute, "interval", seconds=settings.update_interval, id="traffic", max_instances=1, coalesce=True)

    def stop(signum, frame):
        if scheduler.running:
            scheduler.shutdown(wait=True)
        else:
            raise SystemExit(0)

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    # Un fallo de conexión o de BD no impide los intentos siguientes.
    def safe_update():
        try:
            update.execute()
        except Exception:
            logging.exception("No se pudo registrar el resultado de la actualización")

    scheduler.modify_job("traffic", func=safe_update)
    safe_update()
    scheduler.start()


if __name__ == "__main__":
    main()
