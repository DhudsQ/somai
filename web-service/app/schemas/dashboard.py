from datetime import date
from typing import Literal

from pydantic import BaseModel

from app.schemas.inspection import PhotoRead

AlertPeriod = Literal["week", "month", "year"]


class AlertBucket(BaseModel):
    date: date
    alerts: int = 0
    resolved: int = 0
    average_resolution_seconds: int | None = None


class AlertSummary(BaseModel):
    start: date
    end: date
    alerts: int
    resolved: int
    average_resolution_seconds: int | None
    buckets: list[AlertBucket]


class RecentPhoto(PhotoRead):
    area_name: str


class JiraActivityRead(BaseModel):
    key: str
    summary: str | None
    status: str | None


class JiraResolvedRead(BaseModel):
    site: str
    project: str
    issues: list[JiraActivityRead]
    partial: bool
