from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.sqlite import insert

from app.core.clock import utc_now
from app.core.security import CurrentUser, require_app_request
from app.db.session import DatabaseSession
from app.models.alerts import AlertDelivery, Contact
from app.models.inspection import Finding, Inspection, Photo

router = APIRouter(prefix="/contacts", tags=["Contacts"])
EMAIL_PATTERN = r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$"


class ContactCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    email: str = Field(max_length=254, pattern=EMAIL_PATTERN)


class ContactRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    email: str


@router.get("")
def list_contacts(session: DatabaseSession, user: CurrentUser) -> list[ContactRead]:
    records = session.scalars(select(Contact).where(Contact.owner == user).order_by(Contact.email))
    return [ContactRead.model_validate(record) for record in records]


@router.post("", status_code=201, dependencies=[Depends(require_app_request)])
def add_contact(payload: ContactCreate, session: DatabaseSession, user: CurrentUser) -> ContactRead:
    email = payload.email.lower()
    contact = session.scalar(
        insert(Contact).values(owner=user, email=email).on_conflict_do_nothing().returning(Contact)
    )
    if contact is None:
        contact = session.scalar(select(Contact).where(Contact.owner == user, Contact.email == email))
    assert contact is not None
    owned_findings = (
        select(Finding.id).join(Photo, Finding.photo_id == Photo.id)
        .join(Inspection, Photo.inspection_id == Inspection.id).where(Inspection.created_by == user)
    )
    session.execute(update(AlertDelivery).where(
        AlertDelivery.finding_id.in_(owned_findings), AlertDelivery.channel == "gmail",
        AlertDelivery.state == "WAITING_CONTACTS",
    ).values(state="PENDING", available_at=utc_now()))
    session.commit()
    return ContactRead.model_validate(contact)


@router.delete("/{contact_id}", status_code=204, dependencies=[Depends(require_app_request)])
def remove_contact(contact_id: UUID, session: DatabaseSession, user: CurrentUser) -> None:
    removed = session.scalar(
        delete(Contact).where(Contact.id == contact_id, Contact.owner == user).returning(Contact.id)
    )
    if removed is None:
        raise HTTPException(404, "No encontramos el contacto.")
    session.commit()
