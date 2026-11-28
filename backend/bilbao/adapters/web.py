from datetime import datetime, timezone

from flask import Flask, jsonify
from sqlalchemy.exc import SQLAlchemyError

from bilbao.application import GetTraffic
from bilbao.settings import Settings
from .database import PostgresTrafficRepository

CATALOG_URL = "https://www.bilbao.eus/opendata/es/catalogo/dato-estado-trafico"


def iso(value):
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z") if value else None


def create_app(repository=None, settings=None):
    settings = settings or Settings.from_env()
    repository = repository or PostgresTrafficRepository(settings.database_url)
    app = Flask(__name__)

    @app.get("/api/v1/health")
    def health():
        try:
            repository.ping()
            return jsonify(status="ok", database="ok")
        except SQLAlchemyError:
            return jsonify(status="unavailable", database="unavailable"), 503

    @app.get("/api/v1/traffic")
    def traffic():
        try:
            state = GetTraffic(repository).execute()
        except SQLAlchemyError:
            app.logger.exception("No se pudo consultar el tráfico")
            return jsonify(error="La base de datos no está disponible."), 503
        now = datetime.now(timezone.utc)
        snapshot = state.snapshot
        sections = snapshot.sections if snapshot else []
        features = []
        for section in sections:
            stale = section.observed_at is None or (now - section.observed_at).total_seconds() > settings.stale_after
            features.append({
                "type": "Feature", "id": section.section_id, "geometry": section.geometry,
                "properties": {
                    "section_id": section.section_id, "occupancy": section.occupancy,
                    "intensity": section.intensity, "speed": section.speed,
                    "observed_at": iso(section.observed_at), "stale": stale,
                },
            })
        dates = [s.observed_at for s in sections if s.observed_at]
        stale_download = snapshot is None or (now - snapshot.fetched_at).total_seconds() > settings.stale_after
        return jsonify({
            "type": "FeatureCollection", "features": features,
            "metadata": {
                "status": "empty" if snapshot is None else "degraded" if state.last_error or stale_download else "ok",
                "fetched_at": iso(snapshot.fetched_at) if snapshot else None,
                "latest_observed_at": iso(max(dates)) if dates else None,
                "last_attempt_at": iso(state.last_attempt_at), "last_error": state.last_error,
                "source_url": snapshot.source_url if snapshot else settings.source_url,
                "catalog_url": CATALOG_URL, "attribution": "Ayuntamiento de Bilbao · CC BY 3.0 España",
                "update_interval_seconds": settings.update_interval,
                "stale_after_seconds": settings.stale_after,
                "total_sections": len(sections),
                "stale_sections": sum(f["properties"]["stale"] for f in features),
            },
        })

    return app
