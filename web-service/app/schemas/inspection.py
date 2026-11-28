from datetime import date
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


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
