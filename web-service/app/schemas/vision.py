from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, field_validator

from app.db.demo import UNCLASSIFIED_AREA_ID

Category = Literal[
    "FIRE", "ELECTRICAL", "MECHANICAL", "ERGONOMIC", "STORAGE",
    "CHEMICAL", "PPE", "HOUSEKEEPING", "OTHER",
]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
Coordinate = Annotated[int, Field(strict=True, ge=0, le=1000)]


def validate_box(box: list[int]) -> list[int]:
    ymin, xmin, ymax, xmax = box
    if ymin >= ymax or xmin >= xmax:
        raise ValueError("Expected ymin < ymax and xmin < xmax")
    return box


BoundingBox = Annotated[
    list[Coordinate], Field(min_length=4, max_length=4), AfterValidator(validate_box)
]


class HazardDetails(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: ShortText
    category: Category
    observation: ShortText
    inference: ShortText
    box_2d: BoundingBox | None


class HazardSuggestion(HazardDetails):
    suggested_priority: Literal["high", "medium", "low", "unknown"]
    evidence_quality: Literal["clear", "partial", "ambiguous"]
    possible_consequences: list[ShortText] = Field(max_length=3)
    suggested_controls: list[ShortText] = Field(default_factory=list, max_length=4)


class VisionResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    image_quality: Literal["adequate", "insufficient"]
    work_area_id: Literal["receiving", "storage", "dispatch", "traffic", "unclassified"] = UNCLASSIFIED_AREA_ID
    summary: ShortText
    hazards: list[HazardSuggestion] = Field(max_length=6)
    additional_evidence_required: list[ShortText] = Field(max_length=4)
    limitations: list[ShortText] = Field(max_length=4)
    requires_human_review: bool = True

    @field_validator("requires_human_review")
    @classmethod
    def require_human_review(cls, value: bool) -> bool:
        if not value:
            raise ValueError("A specialist must review every inspection analysis")
        return value


class FindingReview(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["confirm", "dismiss"]
    details: HazardDetails


class FindingClose(BaseModel):
    model_config = ConfigDict(extra="forbid")

    evidence_photo_id: UUID
    evidence_approved: Literal[True]


class FindingResolutionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    evidence_photo_id: UUID


class FindingJiraRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    site: str
    issue_key: str | None
    done: bool


class AlertDeliveryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    channel: Literal["jira", "gmail"]
    state: Literal["PENDING", "SENDING", "SENT", "FAILED", "NEEDS_SETUP", "WAITING_CONTACTS", "UNCERTAIN", "SKIPPED"]


class FindingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    status: Literal["DRAFT", "OPEN", "DISMISSED", "CLOSED"]
    suggestion: HazardSuggestion
    review: HazardDetails | None
    resolution: FindingResolutionRead | None
    jira_issue: FindingJiraRead | None = None
    alert_deliveries: list[AlertDeliveryRead] = Field(default_factory=list)


class AnalysisRead(BaseModel):
    model: str
    area_id: str
    result: VisionResult
    findings: list[FindingRead]
