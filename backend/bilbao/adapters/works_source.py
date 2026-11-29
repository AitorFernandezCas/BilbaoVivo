from datetime import date, datetime, timezone
from html import unescape
from typing import Literal

import httpx
from pydantic import BaseModel, Field

from bilbao.domain import RoadWork, SourceError, WorksSnapshot
from .source import validate_coordinates


class WorkProperties(BaseModel):
    id: str
    reference: str | None = Field(default=None, alias="expediente")
    kind: str = Field(alias="tipo")
    subtype: str | None = Field(default=None, alias="subtipo")
    importance: str | None = Field(default=None, alias="ImportanciaActuacion")
    description: str | None = Field(default=None, alias="descripcion")
    start: str | None = Field(default=None, alias="fechainicio")
    end: str | None = Field(default=None, alias="fechacierre")
    time_restriction: bool | None = Field(default=None, alias="restriccionhoraria")
    active: bool = Field(alias="activo")
    cancelled: bool = Field(alias="cancelado")


class WorkPoint(BaseModel):
    type: Literal["Point"]
    coordinates: list


class WorkFeature(BaseModel):
    type: Literal["Feature"]
    geometry: WorkPoint
    properties: WorkProperties


class WorksFeed(BaseModel):
    type: Literal["FeatureCollection"]
    features: list[WorkFeature]


def plain_text(value: str | None) -> str | None:
    return (unescape(value).strip() or None) if value else None


def work_date(value: str | None) -> date | None:
    return datetime.fromisoformat(value.strip()).date() if value and value.strip() else None


def parse_works_snapshot(payload, source_url: str, fetched_at: datetime) -> WorksSnapshot:
    try:
        collection = WorksFeed.model_validate(payload)
        identifiers = set()
        works = []
        for feature in collection.features:
            properties = feature.properties
            work_id = properties.id.strip()
            kind = plain_text(properties.kind)
            if not work_id or work_id in identifiers or not kind:
                raise ValueError("Actuación sin identificador válido o duplicada")
            identifiers.add(work_id)
            if kind.casefold() not in {"obra", "mantenimiento"} or not properties.active or properties.cancelled:
                continue

            validate_coordinates(feature.geometry.coordinates, 0)
            longitude, latitude = feature.geometry.coordinates[:2]
            starts_on, ends_on = work_date(properties.start), work_date(properties.end)
            if starts_on and ends_on and ends_on < starts_on:
                raise ValueError("El fin de la actuación precede a su inicio")
            works.append(RoadWork(
                work_id=work_id, coordinates=(longitude, latitude), reference=plain_text(properties.reference),
                kind=kind, subtype=plain_text(properties.subtype), importance=plain_text(properties.importance),
                description=plain_text(properties.description), starts_on=starts_on, ends_on=ends_on,
                time_restriction=properties.time_restriction,
            ))
        return WorksSnapshot(works, fetched_at, source_url)
    except (ValueError, TypeError) as error:
        raise SourceError("La fuente devolvió datos de obras no válidos para Bilbao.") from error


class BilbaoWorksSource:
    def __init__(self, url: str, timeout: float = 30, transport=None):
        self.url = url
        self.timeout = timeout
        self.transport = transport

    def fetch(self) -> WorksSnapshot:
        try:
            with httpx.Client(timeout=self.timeout, follow_redirects=True, transport=self.transport) as client:
                response = client.get(self.url, headers={"Accept": "application/geo+json, application/json", "User-Agent": "BilbaoDigitalTwin/0.1"})
                response.raise_for_status()
                payload = response.json()
        except (httpx.HTTPError, ValueError) as error:
            raise SourceError("No se pudieron descargar las obras de Bilbao.") from error
        return parse_works_snapshot(payload, self.url, datetime.now(timezone.utc))
