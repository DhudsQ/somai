from datetime import datetime, timedelta, timezone
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from sqlalchemy import select

from app.core.security import CurrentUser, require_app_request
from app.db.demo import DEMO_ACTIVITY, DEMO_COMPANY, DEMO_REGION, DEMO_SITE
from app.db.session import DatabaseSession
from app.models.inspection import Inspection, Photo, WorkArea
from app.schemas.inspection import (
    AreaRead,
    InspectionCatalog,
    InspectionCreate,
    InspectionDetail,
    InspectionRead,
    PhotoRead,
)
from app.services.image_processing.normalize import (
    MAX_UPLOAD_BYTES,
    ImageTooLarge,
    UnsupportedImage,
    normalize_photo,
)

router = APIRouter(prefix="/inspections", tags=["Inspections"])
LIMA = timezone(timedelta(hours=-5))


def get_inspection(session: DatabaseSession, inspection_id: UUID, user: str) -> Inspection:
    inspection = session.scalar(
        select(Inspection).where(Inspection.id == inspection_id, Inspection.created_by == user)
    )
    if inspection is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No encontramos la inspección.")
    return inspection


@router.get("/catalog")
def read_catalog(session: DatabaseSession, _: CurrentUser) -> InspectionCatalog:
    areas = session.scalars(select(WorkArea).order_by(WorkArea.name)).all()
    return InspectionCatalog(
        company=DEMO_COMPANY,
        site=DEMO_SITE,
        region=DEMO_REGION,
        activity=DEMO_ACTIVITY,
        areas=[AreaRead.model_validate(area) for area in areas],
    )


@router.post(
    "", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_app_request)]
)
def create_inspection(
    payload: InspectionCreate, session: DatabaseSession, user: CurrentUser
) -> InspectionRead:
    if session.get(WorkArea, payload.area_id) is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Selecciona un área válida.")

    inspection = Inspection(
        area_id=payload.area_id,
        inspected_on=payload.inspected_on or datetime.now(LIMA).date(),
        description=payload.description or None,
        created_by=user,
    )
    session.add(inspection)
    session.commit()
    return InspectionRead.model_validate(inspection)


@router.get("")
def list_inspections(session: DatabaseSession, user: CurrentUser) -> list[InspectionRead]:
    inspections = session.scalars(
        select(Inspection)
        .where(Inspection.created_by == user)
        .order_by(Inspection.created_at.desc(), Inspection.id)
        .limit(50)
    ).all()
    return [InspectionRead.model_validate(item) for item in inspections]


@router.get("/{inspection_id}")
def read_inspection(
    inspection_id: UUID, session: DatabaseSession, user: CurrentUser
) -> InspectionDetail:
    inspection = get_inspection(session, inspection_id, user)
    photos = session.scalars(
        select(Photo).where(Photo.inspection_id == inspection_id).order_by(Photo.created_at, Photo.id)
    ).all()
    return InspectionDetail(
        **InspectionRead.model_validate(inspection).model_dump(),
        photos=[PhotoRead.model_validate(photo) for photo in photos],
    )


@router.post(
    "/{inspection_id}/photos",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_app_request)],
)
def upload_photo(
    inspection_id: UUID,
    photo: Annotated[UploadFile, File()],
    request: Request,
    session: DatabaseSession,
    user: CurrentUser,
) -> PhotoRead:
    get_inspection(session, inspection_id, user)
    uploaded = photo.file.read(MAX_UPLOAD_BYTES + 1)
    if len(uploaded) > MAX_UPLOAD_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "La foto supera los 10 MB.")

    try:
        image = normalize_photo(uploaded)
    except ImageTooLarge as error:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "La resolución de la foto es demasiado alta."
        ) from error
    except UnsupportedImage as error:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Selecciona una foto JPEG, PNG o HEIC válida."
        ) from error

    record = Photo(id=uuid4(), inspection_id=inspection_id, width=image.width, height=image.height)
    image_path = request.app.state.settings.image_dir / f"{record.id}.jpg"
    with image_path.open("xb") as output:
        try:
            output.write(image.content)
        except OSError:
            output.close()
            image_path.unlink(missing_ok=True)
            raise
    try:
        session.add(record)
        session.commit()
    except Exception:
        image_path.unlink(missing_ok=True)
        raise
    return PhotoRead.model_validate(record)
