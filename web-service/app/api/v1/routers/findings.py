from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update

from app.core.security import CurrentUser, require_app_request
from app.db.session import DatabaseSession
from app.models.inspection import Finding, Inspection, Photo
from app.schemas.vision import FindingRead, FindingReview

router = APIRouter(prefix="/findings", tags=["Findings"])


@router.patch("/{finding_id}", dependencies=[Depends(require_app_request)])
def review_finding(
    finding_id: UUID, payload: FindingReview, session: DatabaseSession, user: CurrentUser
) -> FindingRead:
    owned_finding = (
        select(Finding.id)
        .join(Photo, Photo.id == Finding.photo_id)
        .join(Inspection, Inspection.id == Photo.inspection_id)
        .where(Finding.id == finding_id, Inspection.created_by == user)
    )
    finding = session.scalar(
        update(Finding)
        .where(Finding.id.in_(owned_finding), Finding.status == "DRAFT")
        .values(
            status="OPEN" if payload.decision == "confirm" else "DISMISSED",
            review=payload.details.model_dump(mode="json"),
            reviewed_by=user,
            reviewed_at=datetime.now(UTC).replace(tzinfo=None),
        )
        .returning(Finding)
    )
    if finding is None:
        if session.scalar(owned_finding) is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No encontramos el hallazgo.")
        raise HTTPException(status.HTTP_409_CONFLICT, "El hallazgo ya fue revisado.")
    session.commit()
    return FindingRead.model_validate(finding)
