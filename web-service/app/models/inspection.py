from datetime import date, datetime
from uuid import UUID, uuid4

from sqlalchemy import JSON, Date, ForeignKey, String, Text, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.clock import utc_now
from app.db.session import Base


class WorkArea(Base):
    __tablename__ = "work_areas"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(100))


class Inspection(Base):
    __tablename__ = "inspections"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    area_id: Mapped[str] = mapped_column(ForeignKey("work_areas.id"), index=True)
    inspected_on: Mapped[date] = mapped_column(Date)
    description: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[str] = mapped_column(String(254))
    created_at: Mapped[datetime] = mapped_column(server_default=func.current_timestamp())


class Photo(Base):
    __tablename__ = "photos"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    inspection_id: Mapped[UUID] = mapped_column(ForeignKey("inspections.id"), index=True)
    width: Mapped[int]
    height: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(
        default=utc_now, server_default=func.current_timestamp()
    )


class VisionAnalysis(Base):
    __tablename__ = "vision_analyses"

    photo_id: Mapped[UUID] = mapped_column(ForeignKey("photos.id"), primary_key=True)
    model: Mapped[str] = mapped_column(String(100))
    result: Mapped[dict] = mapped_column(JSON)
    detected_at: Mapped[datetime | None] = mapped_column(default=utc_now)


class Finding(Base):
    __tablename__ = "findings"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    photo_id: Mapped[UUID] = mapped_column(ForeignKey("vision_analyses.photo_id"), index=True)
    suggestion: Mapped[dict] = mapped_column(JSON)
    review: Mapped[dict | None] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(24), default="DRAFT")
    reviewed_by: Mapped[str | None] = mapped_column(String(254))
    reviewed_at: Mapped[datetime | None]
    resolution: Mapped["FindingResolution | None"] = relationship()
    jira_issue: Mapped["FindingJiraIssue | None"] = relationship()
    alert_deliveries: Mapped[list["AlertDelivery"]] = relationship()


class FindingJiraIssue(Base):
    __tablename__ = "finding_jira_issues"

    finding_id: Mapped[UUID] = mapped_column(ForeignKey("findings.id"), primary_key=True)
    cloud_id: Mapped[UUID] = mapped_column(Uuid)
    project_key: Mapped[str] = mapped_column(String(40))
    site: Mapped[str] = mapped_column(String(100))
    issue_key: Mapped[str | None] = mapped_column(String(60))
    done: Mapped[bool] = mapped_column(default=False)


class FindingResolution(Base):
    __tablename__ = "finding_resolutions"

    finding_id: Mapped[UUID] = mapped_column(ForeignKey("findings.id"), primary_key=True)
    evidence_photo_id: Mapped[UUID] = mapped_column(ForeignKey("photos.id"))
    resolved_by: Mapped[str] = mapped_column(String(254))
    resolved_at: Mapped[datetime] = mapped_column(default=utc_now)
