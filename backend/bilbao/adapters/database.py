from dataclasses import asdict
from datetime import date, datetime

from geoalchemy2 import Geometry
from geoalchemy2.shape import from_shape, to_shape
from shapely.geometry import mapping, shape
from sqlalchemy import CheckConstraint, DateTime, Float, Integer, String, Text, create_engine, delete, select, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from bilbao.domain import (
    AirReading, AirSnapshot, AirState, AirStation, BikeAvailability, BikeSnapshot, BikeState, BikeStation,
    NoiseReading, NoiseSnapshot, NoiseState, NoiseStation,
    RoadWork, SourceError, TrafficSection, TrafficSnapshot, TrafficState, WeatherCurrent, WeatherHour, WeatherSnapshot, WeatherState,
    WorksSnapshot, WorksState,
)


class Base(DeclarativeBase):
    pass


class SectionRow(Base):
    __tablename__ = "traffic_sections"
    section_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    geometry = mapped_column(Geometry("GEOMETRY", srid=4326, spatial_index=True), nullable=False)
    occupancy: Mapped[float | None] = mapped_column(Float)
    intensity: Mapped[float | None] = mapped_column(Float)
    speed: Mapped[float | None] = mapped_column(Float)
    observed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class StateRow(Base):
    __tablename__ = "traffic_state"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    source_url: Mapped[str | None] = mapped_column(Text)
    last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(Text)


class AirStateRow(Base):
    __tablename__ = "air_quality_state"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    stations: Mapped[list[dict] | None] = mapped_column(JSONB)
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(Text)


class WeatherStateRow(Base):
    __tablename__ = "weather_state"
    __table_args__ = (CheckConstraint("id = 1", name="single_weather_state"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    forecast: Mapped[dict | None] = mapped_column(JSONB)
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    source_url: Mapped[str | None] = mapped_column(Text)
    last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(Text)


class BikeStateRow(Base):
    __tablename__ = "bike_state"
    __table_args__ = (CheckConstraint("id = 1", name="single_bike_state"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    stations: Mapped[list[dict] | None] = mapped_column(JSONB)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    source_url: Mapped[str | None] = mapped_column(Text)
    last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(Text)


class WorksStateRow(Base):
    __tablename__ = "works_state"
    __table_args__ = (CheckConstraint("id = 1", name="single_works_state"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    works: Mapped[list[dict] | None] = mapped_column(JSONB)
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    source_url: Mapped[str | None] = mapped_column(Text)
    last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(Text)


class NoiseStateRow(Base):
    __tablename__ = "noise_state"
    __table_args__ = (CheckConstraint("id = 1", name="single_noise_state"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    stations: Mapped[list[dict] | None] = mapped_column(JSONB)
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    source_url: Mapped[str | None] = mapped_column(Text)
    last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(Text)


class PostgresTrafficRepository:
    def __init__(self, database_url: str):
        self.engine = create_engine(database_url, pool_pre_ping=True, connect_args={"connect_timeout": 5})
        self.sessions = sessionmaker(self.engine)

    def ping(self):
        with self.engine.connect() as connection:
            connection.execute(text("SELECT 1"))

    def read(self) -> TrafficState:
        with self.sessions.begin() as session:
            # El escritor toma FOR UPDATE sobre esta fila. FOR SHARE garantiza
            # que metadatos y secciones pertenecen al mismo snapshot.
            state = session.scalar(select(StateRow).where(StateRow.id == 1).with_for_update(read=True))
            if state is None:
                return TrafficState()
            snapshot = None
            if state.fetched_at:
                rows = session.scalars(select(SectionRow).order_by(SectionRow.section_id)).all()
                sections = [TrafficSection(
                    row.section_id, mapping(to_shape(row.geometry)), row.occupancy,
                    row.intensity, row.speed, row.observed_at,
                ) for row in rows]
                snapshot = TrafficSnapshot(sections, state.fetched_at, state.source_url)
            return TrafficState(snapshot, state.last_attempt_at, state.last_error)

    def replace(self, snapshot: TrafficSnapshot):
        with self.sessions.begin() as session:
            state = session.scalar(select(StateRow).where(StateRow.id == 1).with_for_update())
            if state is None:
                raise RuntimeError("Falta ejecutar las migraciones")
            session.execute(delete(SectionRow))
            session.add_all([SectionRow(
                section_id=section.section_id, geometry=from_shape(shape(section.geometry), srid=4326),
                occupancy=section.occupancy, intensity=section.intensity,
                speed=section.speed, observed_at=section.observed_at,
            ) for section in snapshot.sections])
            state.fetched_at = snapshot.fetched_at
            state.source_url = snapshot.source_url
            state.last_attempt_at = snapshot.fetched_at
            state.last_error = None

    def record_failure(self, attempted_at: datetime, message: str):
        with self.sessions.begin() as session:
            state = session.scalar(select(StateRow).where(StateRow.id == 1).with_for_update())
            if state is None:
                raise RuntimeError("Falta ejecutar las migraciones")
            state.last_attempt_at = attempted_at
            state.last_error = message


class PostgresAirRepository:
    def __init__(self, sessions):
        self.sessions = sessions

    def read(self) -> AirState:
        with self.sessions() as session:
            row = session.get(AirStateRow, 1)
            if row is None:
                return AirState()
            snapshot = None
            if row.fetched_at is not None:
                stations = [AirStation(**{
                    **station,
                    "coordinates": tuple(station["coordinates"]),
                    "observed_at": datetime.fromisoformat(station["observed_at"]),
                    "readings": [AirReading(**reading) for reading in station["readings"]],
                }) for station in row.stations]
                snapshot = AirSnapshot(stations, row.fetched_at)
            return AirState(snapshot, row.last_attempt_at, row.last_error)

    def replace(self, snapshot: AirSnapshot):
        with self.sessions.begin() as session:
            row = session.get(AirStateRow, 1, with_for_update=True)
            if row is None:
                raise RuntimeError("Falta ejecutar las migraciones")
            row.stations = [
                {**asdict(station), "observed_at": station.observed_at.isoformat()}
                for station in snapshot.stations
            ]
            row.fetched_at = snapshot.fetched_at
            row.last_attempt_at = snapshot.fetched_at
            row.last_error = None

    def record_failure(self, attempted_at: datetime, message: str):
        with self.sessions.begin() as session:
            row = session.get(AirStateRow, 1, with_for_update=True)
            if row is None:
                raise RuntimeError("Falta ejecutar las migraciones")
            row.last_attempt_at = attempted_at
            row.last_error = message


class PostgresWeatherRepository:
    def __init__(self, sessions):
        self.sessions = sessions

    def read(self) -> WeatherState:
        with self.sessions() as session:
            row = session.get(WeatherStateRow, 1)
            if row is None:
                return WeatherState()
            snapshot = None
            if row.forecast is not None:
                current = row.forecast["current"]
                snapshot = WeatherSnapshot(
                    WeatherCurrent(**{**current, "valid_at": datetime.fromisoformat(current["valid_at"])}),
                    [WeatherHour(**{**hour, "valid_at": datetime.fromisoformat(hour["valid_at"])}) for hour in row.forecast["hourly"]],
                    row.fetched_at, row.source_url,
                )
            return WeatherState(snapshot, row.last_attempt_at, row.last_error)

    def replace(self, snapshot: WeatherSnapshot):
        forecast = {
            "current": {**asdict(snapshot.current), "valid_at": snapshot.current.valid_at.isoformat()},
            "hourly": [{**asdict(hour), "valid_at": hour.valid_at.isoformat()} for hour in snapshot.hourly],
        }
        with self.sessions.begin() as session:
            row = session.get(WeatherStateRow, 1, with_for_update=True)
            if row is None:
                raise RuntimeError("Falta ejecutar las migraciones")
            if row.forecast is not None and snapshot.current.valid_at < datetime.fromisoformat(row.forecast["current"]["valid_at"]):
                raise SourceError("La fuente devolvió una estimación meteorológica anterior a la guardada.")
            row.forecast = forecast
            row.fetched_at = snapshot.fetched_at
            row.source_url = snapshot.source_url
            row.last_attempt_at = snapshot.fetched_at
            row.last_error = None

    def record_failure(self, attempted_at: datetime, message: str):
        with self.sessions.begin() as session:
            row = session.get(WeatherStateRow, 1, with_for_update=True)
            if row is None:
                raise RuntimeError("Falta ejecutar las migraciones")
            row.last_attempt_at = attempted_at
            row.last_error = message


class PostgresBikeRepository:
    def __init__(self, sessions):
        self.sessions = sessions

    def read(self) -> BikeState:
        with self.sessions() as session:
            row = session.get(BikeStateRow, 1)
            if row is None:
                return BikeState()
            snapshot = None
            if row.stations is not None:
                stations = []
                for station in row.stations:
                    availability = station["availability"]
                    stations.append(BikeStation(**{
                        **station, "coordinates": tuple(station["coordinates"]),
                        "availability": BikeAvailability(**{
                            **availability, "reported_at": datetime.fromisoformat(availability["reported_at"]),
                        }) if availability is not None else None,
                    }))
                snapshot = BikeSnapshot(stations, row.published_at, row.fetched_at, row.source_url)
            return BikeState(snapshot, row.last_attempt_at, row.last_error)

    def replace(self, snapshot: BikeSnapshot):
        stations = []
        for station in snapshot.stations:
            encoded = asdict(station)
            if station.availability is not None:
                encoded["availability"]["reported_at"] = station.availability.reported_at.isoformat()
            stations.append(encoded)
        with self.sessions.begin() as session:
            row = session.get(BikeStateRow, 1, with_for_update=True)
            if row is None:
                raise RuntimeError("Falta ejecutar las migraciones")
            if row.published_at is not None and snapshot.published_at < row.published_at:
                raise SourceError("Bilbaobizi devolvió un estado anterior al guardado.")
            row.stations = stations
            row.published_at = snapshot.published_at
            row.fetched_at = snapshot.fetched_at
            row.source_url = snapshot.source_url
            row.last_attempt_at = snapshot.fetched_at
            row.last_error = None

    def record_failure(self, attempted_at: datetime, message: str):
        with self.sessions.begin() as session:
            row = session.get(BikeStateRow, 1, with_for_update=True)
            if row is None:
                raise RuntimeError("Falta ejecutar las migraciones")
            row.last_attempt_at = attempted_at
            row.last_error = message


class PostgresWorksRepository:
    def __init__(self, sessions):
        self.sessions = sessions

    def read(self) -> WorksState:
        with self.sessions() as session:
            row = session.get(WorksStateRow, 1)
            if row is None:
                return WorksState()
            snapshot = None
            if row.works is not None:
                works = [RoadWork(**{
                    **work, "coordinates": tuple(work["coordinates"]),
                    "starts_on": date.fromisoformat(work["starts_on"]) if work["starts_on"] else None,
                    "ends_on": date.fromisoformat(work["ends_on"]) if work["ends_on"] else None,
                }) for work in row.works]
                snapshot = WorksSnapshot(works, row.fetched_at, row.source_url)
            return WorksState(snapshot, row.last_attempt_at, row.last_error)

    def replace(self, snapshot: WorksSnapshot):
        works = [{
            **asdict(work), "starts_on": work.starts_on.isoformat() if work.starts_on else None,
            "ends_on": work.ends_on.isoformat() if work.ends_on else None,
        } for work in snapshot.works]
        with self.sessions.begin() as session:
            row = session.get(WorksStateRow, 1, with_for_update=True)
            if row is None:
                raise RuntimeError("Falta ejecutar las migraciones")
            row.works = works
            row.fetched_at = snapshot.fetched_at
            row.source_url = snapshot.source_url
            row.last_attempt_at = snapshot.fetched_at
            row.last_error = None

    def record_failure(self, attempted_at: datetime, message: str):
        with self.sessions.begin() as session:
            row = session.get(WorksStateRow, 1, with_for_update=True)
            if row is None:
                raise RuntimeError("Falta ejecutar las migraciones")
            row.last_attempt_at = attempted_at
            row.last_error = message


class PostgresNoiseRepository:
    def __init__(self, sessions):
        self.sessions = sessions

    def read(self) -> NoiseState:
        with self.sessions() as session:
            row = session.get(NoiseStateRow, 1)
            if row is None:
                return NoiseState()
            snapshot = None
            if row.stations is not None:
                stations = []
                for station in row.stations:
                    reading = station["reading"]
                    stations.append(NoiseStation(
                        station["station_id"], station["address"], tuple(station["coordinates"]),
                        NoiseReading(reading["decibels"], datetime.fromisoformat(reading["observed_at"])) if reading else None,
                    ))
                snapshot = NoiseSnapshot(stations, row.fetched_at, row.source_url)
            return NoiseState(snapshot, row.last_attempt_at, row.last_error)

    def replace(self, snapshot: NoiseSnapshot):
        stations = []
        for station in snapshot.stations:
            encoded = asdict(station)
            if station.reading is not None:
                encoded["reading"]["observed_at"] = station.reading.observed_at.isoformat()
            stations.append(encoded)
        with self.sessions.begin() as session:
            row = session.get(NoiseStateRow, 1, with_for_update=True)
            if row is None:
                raise RuntimeError("Falta ejecutar las migraciones")
            row.stations = stations
            row.fetched_at = snapshot.fetched_at
            row.source_url = snapshot.source_url
            row.last_attempt_at = snapshot.fetched_at
            row.last_error = None

    def record_failure(self, attempted_at: datetime, message: str):
        with self.sessions.begin() as session:
            row = session.get(NoiseStateRow, 1, with_for_update=True)
            if row is None:
                raise RuntimeError("Falta ejecutar las migraciones")
            row.last_attempt_at = attempted_at
            row.last_error = message
