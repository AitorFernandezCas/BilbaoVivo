from dataclasses import dataclass
from datetime import datetime
from typing import Any


@dataclass(frozen=True)
class TrafficSection:
    section_id: str
    geometry: dict[str, Any]
    occupancy: float | None
    intensity: float | None
    speed: float | None
    observed_at: datetime | None


@dataclass(frozen=True)
class TrafficSnapshot:
    sections: list[TrafficSection]
    fetched_at: datetime
    source_url: str


@dataclass(frozen=True)
class TrafficState:
    snapshot: TrafficSnapshot | None = None
    last_attempt_at: datetime | None = None
    last_error: str | None = None


class SourceError(Exception):
    """La fuente no ofrece una respuesta utilizable."""
