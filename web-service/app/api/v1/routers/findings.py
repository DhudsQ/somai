from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select, update

from app.core.clock import utc_now
from app.core.security import CurrentUser, require_app_request
from app.db.session import DatabaseSession
from app.models.inspection import Finding, FindingResolution, Inspection, Photo
from app.schemas.vision import FindingClose, FindingRead, FindingReview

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
            reviewed_at=utc_now(),
        )
        .returning(Finding)
    )
    if finding is None:
        if session.scalar(owned_finding) is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No encontramos el hallazgo.")
        raise HTTPException(status.HTTP_409_CONFLICT, "El hallazgo ya fue revisado.")
    session.commit()
    return FindingRead.model_validate(finding)


@router.post("/{finding_id}/close", dependencies=[Depends(require_app_request)])
def close_finding(
    finding_id: UUID,
    payload: FindingClose,
    request: Request,
    session: DatabaseSession,
    user: CurrentUser,
) -> FindingRead:
    row = session.execute(
        select(Finding, Photo)
        .join(Photo, Photo.id == Finding.photo_id)
        .join(Inspection, Inspection.id == Photo.inspection_id)
        .where(Finding.id == finding_id, Inspection.created_by == user)
    ).one_or_none()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No encontramos el hallazgo.")
    finding, original = row

    if finding.status == "CLOSED" and finding.resolution:
        if finding.resolution.evidence_photo_id == payload.evidence_photo_id:
            return FindingRead.model_validate(finding)
    if finding.status != "OPEN":
        raise HTTPException(status.HTTP_409_CONFLICT, "Solo se puede cerrar un hallazgo abierto.")

    evidence = session.get(Photo, payload.evidence_photo_id)
    if (
        evidence is None
        or evidence.inspection_id != original.inspection_id
        or evidence.created_at <= original.created_at
    ):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Selecciona una foto posterior de esta misma inspección.",
        )

    image_dir = request.app.state.settings.image_dir
    if not all((image_dir / f"{photo.id}.jpg").is_file() for photo in (original, evidence)):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Las dos fotos deben estar disponibles para cerrar."
        )

    closed_id = session.scalar(
        update(Finding)
        .where(Finding.id == finding_id, Finding.status == "OPEN")
        .values(status="CLOSED")
        .returning(Finding.id)
    )
    if closed_id is None:
        session.refresh(finding)
        if finding.resolution and finding.resolution.evidence_photo_id == evidence.id:
            return FindingRead.model_validate(finding)
        raise HTTPException(status.HTTP_409_CONFLICT, "El hallazgo ya fue cerrado.")

    finding.resolution = FindingResolution(
        evidence_photo_id=evidence.id, resolved_by=user, resolved_at=utc_now()
    )
    session.commit()
    return FindingRead.model_validate(finding)
