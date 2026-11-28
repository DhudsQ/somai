from datetime import UTC, date, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_serializer


class InspectionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    area_id: str = Field(min_length=1, max_length=40)
    inspected_on: date | None = None
    description: str | None = Field(default=None, max_length=1000)


class InspectionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    area_id: str
    inspected_on: date
    description: str | None


class PhotoRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    width: int
    height: int
    created_at: datetime

    @field_serializer("created_at")
    def serialize_created_at(self, value: datetime) -> str:
        return value.replace(tzinfo=UTC).isoformat(timespec="microseconds")


class InspectionDetail(InspectionRead):
    photos: list[PhotoRead]


class AreaRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str


class InspectionCatalog(BaseModel):
    company: str
    site: str
    region: str
    activity: str
    areas: list[AreaRead]
