from dataclasses import asdict
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from flask import Flask, jsonify
from sqlalchemy.exc import SQLAlchemyError

from bilbao.application import GetTraffic
from bilbao.domain import BILBAO_WEATHER_COORDINATES, WeatherCurrent, WeatherHour
from bilbao.settings import Settings
from .database import (
    PostgresAirRepository, PostgresBikeRepository, PostgresNoiseRepository,
    PostgresTrafficRepository, PostgresWeatherRepository, PostgresWorksRepository,
)

CATALOG_URL = "https://www.bilbao.eus/opendata/es/catalogo/dato-estado-trafico"
AIR_CATALOG_URL = "https://opendata.euskadi.eus/api-air-quality/?api=air-quality"
AIR_ATTRIBUTION = "Gobierno Vasco · Open Data Euskadi"
WEATHER_CATALOG_URL = "https://open-meteo.com/en/docs"
BIKE_CATALOG_URL = "https://www.bilbao.eus/apps/bilbaobizi/preguntas_frecuentes_es.htm"
WORKS_CATALOG_URL = "https://www.bilbao.eus/opendata/es/catalogo/dato-obras-trafico"
NOISE_CATALOG_URL = "https://www.bilbao.eus/opendata/es/catalogo/dato-sonometros-mediciones"


def iso(value):
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z") if value else None


def weather_period(period: WeatherCurrent | WeatherHour):
    return {**asdict(period), "valid_at": iso(period.valid_at)}


def create_app(
    repository=None, settings=None, air_repository=None, weather_repository=None,
    bike_repository=None, works_repository=None, noise_repository=None,
):
    settings = settings or Settings.from_env()
    if repository is None:
        repository = PostgresTrafficRepository(settings.database_url)
    if isinstance(repository, PostgresTrafficRepository):
        if air_repository is None:
            air_repository = PostgresAirRepository(repository.sessions)
        if weather_repository is None:
            weather_repository = PostgresWeatherRepository(repository.sessions)
        if bike_repository is None:
            bike_repository = PostgresBikeRepository(repository.sessions)
        if works_repository is None:
            works_repository = PostgresWorksRepository(repository.sessions)
        if noise_repository is None:
            noise_repository = PostgresNoiseRepository(repository.sessions)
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

    @app.get("/api/v1/air-quality")
    def air_quality():
        if air_repository is None:
            return jsonify(error="El repositorio de calidad del aire no está disponible."), 503
        try:
            state = air_repository.read()
        except SQLAlchemyError:
            app.logger.exception("No se pudo consultar la calidad del aire")
            return jsonify(error="La base de datos no está disponible."), 503
        now = datetime.now(timezone.utc)
        snapshot = state.snapshot
        stations = snapshot.stations if snapshot else []
        features = [{
            "type": "Feature",
            "id": station.station_id,
            "geometry": {"type": "Point", "coordinates": station.coordinates},
            "properties": {
                "station_id": station.station_id,
                "name": station.name,
                "address": station.address,
                "quality": station.quality,
                "observed_at": iso(station.observed_at),
                "stale": (now - station.observed_at).total_seconds() > settings.air_stale_after,
                "readings": [asdict(reading) for reading in station.readings],
            },
        } for station in stations]
        stale_stations = sum(feature["properties"]["stale"] for feature in features)
        return jsonify({
            "type": "FeatureCollection",
            "features": features,
            "metadata": {
                "status": "empty" if snapshot is None else "degraded" if state.last_error or stale_stations == len(stations) else "ok",
                "fetched_at": iso(snapshot.fetched_at) if snapshot else None,
                "last_attempt_at": iso(state.last_attempt_at),
                "last_error": state.last_error,
                "source_url": settings.air_source_url,
                "catalog_url": AIR_CATALOG_URL,
                "attribution": AIR_ATTRIBUTION,
                "update_interval_seconds": settings.air_update_interval,
                "stale_after_seconds": settings.air_stale_after,
                "stale_stations": stale_stations,
            },
        })

    @app.get("/api/v1/weather")
    def weather():
        if weather_repository is None:
            return jsonify(error="El repositorio de meteorología no está disponible."), 503
        try:
            state = weather_repository.read()
        except SQLAlchemyError:
            app.logger.exception("No se pudo consultar la meteorología")
            return jsonify(error="La base de datos no está disponible."), 503

        now = datetime.now(timezone.utc)
        snapshot = state.snapshot
        stale = snapshot is not None and (now - snapshot.current.valid_at).total_seconds() > settings.weather_stale_after
        return jsonify({
            "location": {"name": "Bilbao centro", "coordinates": BILBAO_WEATHER_COORDINATES},
            "current": weather_period(snapshot.current) if snapshot else None,
            "hourly": [weather_period(hour) for hour in snapshot.hourly if hour.valid_at > now] if snapshot else [],
            "metadata": {
                "status": "empty" if snapshot is None else "degraded" if state.last_error or stale else "ok",
                "stale": stale,
                "fetched_at": iso(snapshot.fetched_at) if snapshot else None,
                "last_attempt_at": iso(state.last_attempt_at), "last_error": state.last_error,
                "source_url": snapshot.source_url if snapshot else settings.weather_source_url,
                "catalog_url": WEATHER_CATALOG_URL, "attribution": "Open-Meteo · CC BY 4.0",
                "update_interval_seconds": settings.weather_update_interval,
                "stale_after_seconds": settings.weather_stale_after,
            },
        })

    @app.get("/api/v1/bilbaobizi")
    def bilbaobizi():
        if bike_repository is None:
            return jsonify(error="El repositorio de Bilbaobizi no está disponible."), 503
        try:
            state = bike_repository.read()
        except SQLAlchemyError:
            app.logger.exception("No se pudo consultar Bilbaobizi")
            return jsonify(error="La base de datos no está disponible."), 503

        now = datetime.now(timezone.utc)
        snapshot = state.snapshot
        feed_stale = snapshot is not None and (now - snapshot.published_at).total_seconds() > settings.bike_stale_after
        features = []
        for station in snapshot.stations if snapshot else []:
            status = station.availability
            stale = status is not None and (feed_stale or (now - status.reported_at).total_seconds() > settings.bike_stale_after)
            features.append({
                "type": "Feature", "id": station.station_id,
                "geometry": {"type": "Point", "coordinates": station.coordinates},
                "properties": {
                    "station_id": station.station_id, "name": station.name, "address": station.address, "stale": stale,
                    "availability": {**asdict(status), "reported_at": iso(status.reported_at)} if status is not None else None,
                },
            })
        has_current_status = any(feature["properties"]["availability"] is not None and not feature["properties"]["stale"] for feature in features)
        return jsonify({
            "type": "FeatureCollection", "features": features,
            "metadata": {
                "status": "empty" if snapshot is None else "degraded" if state.last_error or not has_current_status else "ok",
                "stale_stations": sum(feature["properties"]["stale"] for feature in features),
                "published_at": iso(snapshot.published_at) if snapshot else None,
                "fetched_at": iso(snapshot.fetched_at) if snapshot else None,
                "last_attempt_at": iso(state.last_attempt_at), "last_error": state.last_error,
                "source_url": snapshot.source_url if snapshot else settings.bike_source_url,
                "catalog_url": BIKE_CATALOG_URL, "attribution": "Bilbaobizi · GBFS",
                "update_interval_seconds": settings.bike_update_interval,
                "stale_after_seconds": settings.bike_stale_after,
            },
        })

    @app.get("/api/v1/works")
    def works():
        if works_repository is None:
            return jsonify(error="El repositorio de obras no está disponible."), 503
        try:
            state = works_repository.read()
        except SQLAlchemyError:
            app.logger.exception("No se pudieron consultar las obras")
            return jsonify(error="La base de datos no está disponible."), 503

        now = datetime.now(timezone.utc)
        today = now.astimezone(ZoneInfo("Europe/Madrid")).date()
        snapshot = state.snapshot
        stale = snapshot is not None and (now - snapshot.fetched_at).total_seconds() > settings.works_stale_after
        features = []
        for work in snapshot.works if snapshot else []:
            if work.ends_on and work.ends_on < today:
                continue
            properties = asdict(work)
            properties.pop("coordinates")
            properties["starts_on"] = work.starts_on.isoformat() if work.starts_on else None
            properties["ends_on"] = work.ends_on.isoformat() if work.ends_on else None
            properties["phase"] = (
                "scheduled" if work.starts_on and work.starts_on > today
                else "in_period" if work.starts_on and work.ends_on
                else "undated"
            )
            features.append({
                "type": "Feature", "id": work.work_id,
                "geometry": {"type": "Point", "coordinates": work.coordinates}, "properties": properties,
            })
        return jsonify({
            "type": "FeatureCollection", "features": features,
            "metadata": {
                "status": "empty" if snapshot is None else "degraded" if state.last_error or stale else "ok",
                "stale": stale, "fetched_at": iso(snapshot.fetched_at) if snapshot else None,
                "last_attempt_at": iso(state.last_attempt_at), "last_error": state.last_error,
                "source_url": snapshot.source_url if snapshot else settings.works_source_url,
                "catalog_url": WORKS_CATALOG_URL, "attribution": "Ayuntamiento de Bilbao · CC BY 3.0 España",
                "update_interval_seconds": settings.works_update_interval,
                "stale_after_seconds": settings.works_stale_after,
            },
        })

    @app.get("/api/v1/noise")
    def noise():
        if noise_repository is None:
            return jsonify(error="El repositorio de ruido no está disponible."), 503
        try:
            state = noise_repository.read()
        except SQLAlchemyError:
            app.logger.exception("No se pudo consultar el ruido urbano")
            return jsonify(error="La base de datos no está disponible."), 503

        now = datetime.now(timezone.utc)
        snapshot = state.snapshot
        features = []
        for station in snapshot.stations if snapshot else []:
            reading = station.reading
            stale = reading is not None and (now - reading.observed_at).total_seconds() > settings.noise_stale_after
            features.append({
                "type": "Feature", "id": station.station_id,
                "geometry": {"type": "Point", "coordinates": station.coordinates},
                "properties": {
                    "station_id": station.station_id, "address": station.address, "stale": stale,
                    "reading": {"decibels": reading.decibels, "observed_at": iso(reading.observed_at)} if reading is not None else None,
                },
            })
        has_recent_readings = any(item["properties"]["reading"] and not item["properties"]["stale"] for item in features)
        return jsonify({
            "type": "FeatureCollection", "features": features,
            "metadata": {
                "status": "empty" if snapshot is None else "degraded" if state.last_error or not has_recent_readings else "ok",
                "fetched_at": iso(snapshot.fetched_at) if snapshot else None,
                "last_attempt_at": iso(state.last_attempt_at), "last_error": state.last_error,
                "source_url": snapshot.source_url if snapshot else settings.noise_source_url,
                "catalog_url": NOISE_CATALOG_URL, "attribution": "Ayuntamiento de Bilbao · CC BY 3.0 España",
                "update_interval_seconds": settings.noise_update_interval,
                "stale_after_seconds": settings.noise_stale_after,
            },
        })

    return app
