from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import FileResponse
from sqlalchemy import select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import selectinload

from app.core.security import CurrentUser, require_app_request
from app.db.demo import DEMO_ACTIVITY, DEMO_REGION, UNCLASSIFIED_AREA_ID
from app.db.session import DatabaseSession
from app.models.inspection import Finding, Inspection, Photo, VisionAnalysis, WorkArea
from app.schemas.vision import AnalysisRead, FindingRead, VisionResult
from app.services.gemini import enterprise, vision
from app.services.notifications import enqueue_alert

router = APIRouter(prefix="/photos", tags=["Photos"])


def get_photo_context(
    session: DatabaseSession, photo_id: UUID, user: str
) -> tuple[Inspection, WorkArea]:
    row = session.execute(
        select(Inspection, WorkArea)
        .join(Photo, Photo.inspection_id == Inspection.id)
        .join(WorkArea)
        .where(Photo.id == photo_id, Inspection.created_by == user)
    ).one_or_none()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No encontramos la foto.")
    inspection, area = row
    return inspection, area


def image_file(request: Request, photo_id: UUID) -> Path:
    path = request.app.state.settings.image_dir / f"{photo_id}.jpg"
    if not path.is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "El archivo de la foto ya no está disponible.")
    return path


def read_stored_analysis(
    session: DatabaseSession, analysis: VisionAnalysis, area_id: str
) -> AnalysisRead:
    findings = session.scalars(
        select(Finding)
        .options(selectinload(Finding.resolution), selectinload(Finding.jira_issue), selectinload(Finding.alert_deliveries))
        .where(Finding.photo_id == analysis.photo_id)
        .order_by(Finding.id)
    ).all()
    return AnalysisRead(
        model=analysis.model,
        area_id=area_id,
        result=VisionResult.model_validate(analysis.result),
        findings=[FindingRead.model_validate(finding) for finding in findings],
    )


@router.get("/{photo_id}")
def read_photo(
    photo_id: UUID, request: Request, session: DatabaseSession, user: CurrentUser
) -> FileResponse:
    get_photo_context(session, photo_id, user)
    return FileResponse(
        image_file(request, photo_id),
        media_type="image/jpeg",
        headers={"Cache-Control": "private, no-store"},
    )


@router.get("/{photo_id}/analysis")
def read_analysis(
    photo_id: UUID, session: DatabaseSession, user: CurrentUser
) -> AnalysisRead | None:
    inspection, _ = get_photo_context(session, photo_id, user)
    analysis = session.get(VisionAnalysis, photo_id)
    return read_stored_analysis(session, analysis, inspection.area_id) if analysis else None


@router.post("/{photo_id}/analyze", dependencies=[Depends(require_app_request)])
def analyze_photo(
    photo_id: UUID, request: Request, session: DatabaseSession, user: CurrentUser
) -> AnalysisRead:
    inspection, area = get_photo_context(session, photo_id, user)
    analysis = session.get(VisionAnalysis, photo_id)
    if analysis is not None:
        return read_stored_analysis(session, analysis, inspection.area_id)

    inspection_id = inspection.id
    context = f"Region: {DEMO_REGION}\nActivity: {DEMO_ACTIVITY}"
    if area.id != UNCLASSIFIED_AREA_ID:
        context += f"\nPreviously registered area: {area.name}"
    # Release the read transaction before waiting on the external provider.
    session.rollback()
    settings = request.app.state.settings
    image = image_file(request, photo_id).read_bytes()
    if settings.gemini_enterprise_agent_id:
        try:
            result = enterprise.analyze_inspection(settings, image, context)
        except enterprise.AgentError as error:
            raise HTTPException(error.status_code, str(error)) from error
        model = f"SAFECHAMBA / {settings.gemini_enterprise_agent_id}"
    else:
        result = vision.analyze_photo(settings, image, context)
        model = settings.gemini_model
    if result.image_quality == "adequate" and not result.hazards:
        result.summary = "No se detectaron riesgos visibles."

    # Claim the result and create its drafts atomically, even after concurrent retries.
    claimed_photo = session.scalar(
        insert(VisionAnalysis)
        .values(photo_id=photo_id, model=model, result=result.model_dump(mode="json"))
        .on_conflict_do_nothing(index_elements=[VisionAnalysis.photo_id])
        .returning(VisionAnalysis.photo_id)
    )
    if claimed_photo is not None:
        if result.work_area_id != UNCLASSIFIED_AREA_ID:
            session.execute(update(Inspection).where(
                Inspection.id == inspection_id, Inspection.area_id == UNCLASSIFIED_AREA_ID,
            ).values(area_id=result.work_area_id))
        for hazard in result.hazards:
            finding = Finding(photo_id=photo_id, suggestion=hazard.model_dump(mode="json"))
            if settings.alert_dispatch_enabled:
                enqueue_alert(finding, result, hazard)
            session.add(finding)
    session.commit()
    analysis = session.get_one(VisionAnalysis, photo_id)
    current_area_id = session.get_one(Inspection, inspection_id, populate_existing=True).area_id
    return read_stored_analysis(session, analysis, current_area_id)
