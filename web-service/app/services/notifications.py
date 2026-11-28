import asyncio
import logging
import smtplib
import ssl
from datetime import timedelta
from email.message import EmailMessage
from uuid import UUID

from sqlalchemy import Engine, select, update
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.clock import utc_now
from app.core.config import Settings
from app.models.alerts import AlertDelivery, Contact
from app.models.inspection import Finding, Inspection, Photo, WorkArea
from app.schemas.vision import HazardSuggestion, VisionResult
from app.services.jira import JiraError, create_linked_issue

logger = logging.getLogger(__name__)
READY_STATES = ("PENDING", "NEEDS_SETUP", "WAITING_CONTACTS")


def enqueue_alert(finding: Finding, result: VisionResult, hazard: HazardSuggestion) -> None:
    if (
        result.image_quality == "adequate" and hazard.suggested_priority == "high"
        and hazard.evidence_quality == "clear" and hazard.box_2d is not None
    ):
        finding.alert_deliveries = [
            AlertDelivery(channel="jira"),
            AlertDelivery(channel="gmail"),
        ]


def send_gmail(settings: Settings, delivery: AlertDelivery, subject: str, body: str) -> str:
    if not settings.gmail_sender or not settings.gmail_app_password:
        return "NEEDS_SETUP"
    message = EmailMessage()
    message["From"] = settings.gmail_sender
    message["To"] = delivery.recipient
    message["Subject"] = subject
    message["Message-ID"] = f"<{delivery.id}@somai.local>"
    message.set_content(body)
    submitting = False
    accepted = False
    try:
        with smtplib.SMTP("smtp.gmail.com", 587, timeout=12) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(settings.gmail_sender, settings.gmail_app_password.get_secret_value().replace(" ", ""))
            submitting = True
            smtp.send_message(message)
            accepted = True
    except smtplib.SMTPAuthenticationError:
        return "NEEDS_SETUP"
    except (smtplib.SMTPSenderRefused, smtplib.SMTPRecipientsRefused, smtplib.SMTPDataError):
        return "PENDING"
    except OSError:
        if not accepted:
            # After DATA, a lost connection can mean Gmail accepted the message.
            return "UNCERTAIN" if submitting else "PENDING"
    return "SENT"


def _deliver(session: Session, settings: Settings, delivery: AlertDelivery) -> str | None:
    finding, inspection, area = session.execute(
        select(Finding, Inspection, WorkArea)
        .join(Photo, Photo.id == Finding.photo_id)
        .join(Inspection, Inspection.id == Photo.inspection_id)
        .join(WorkArea, WorkArea.id == Inspection.area_id)
        .where(Finding.id == delivery.finding_id)
    ).one()
    if finding.status == "DISMISSED":
        return "SKIPPED"
    if delivery.channel == "jira":
        try:
            create_linked_issue(session, settings, finding)
        except JiraError as error:
            if error.status == 503 and "límite" not in str(error):
                return "NEEDS_SETUP"
            raise
        return "SENT"

    contacts = select(Contact.email).where(Contact.owner == inspection.created_by)
    if not delivery.recipient:
        recipients = session.scalars(contacts).all()
        if not recipients:
            return "WAITING_CONTACTS"
        session.add_all(
            AlertDelivery(finding_id=finding.id, channel="gmail", recipient=email)
            for email in recipients
        )
        session.delete(delivery)
        session.commit()
        return None
    if not session.scalar(contacts.where(Contact.email == delivery.recipient)):
        return "SKIPPED"

    details = finding.review or finding.suggestion
    linked = finding.jira_issue
    body = (
        f"Alerta de prioridad alta en {area.name} ({inspection.inspected_on.isoformat()}).\n\n"
        f"Hallazgo: {details['title']}\n"
        f"Observación visible: {details['observation']}\n"
        f"Interpretación preliminar: {details['inference']}\n"
    )
    if linked and linked.issue_key:
        body += f"\nJira: https://{linked.site}/browse/{linked.issue_key}\n"
    body += "\nRevisa el hallazgo y la evidencia en SOMAI."
    subject = f"SOMAI · Alerta alta · {details['title']}"
    session.commit()  # Do not hold a SQLite transaction while Gmail responds.
    return send_gmail(settings, delivery, subject, body)


def _dispatch_one(engine: Engine, settings: Settings, delivery_id: UUID) -> None:
    with Session(engine, expire_on_commit=False) as session:
        now = utc_now()
        delivery = session.scalar(update(AlertDelivery).where(
            AlertDelivery.id == delivery_id, AlertDelivery.state.in_(READY_STATES),
            AlertDelivery.available_at <= now,
        ).values(state="SENDING", attempts=AlertDelivery.attempts + 1,
                 available_at=now + timedelta(minutes=5)).returning(AlertDelivery))
        session.commit()
        if delivery is None:
            return
        try:
            state = _deliver(session, settings, delivery)
        except Exception as error:
            logger.warning("Alert delivery %s: %s", delivery.channel, type(error).__name__)
            session.rollback()
            state = "PENDING" if delivery.channel == "jira" else "UNCERTAIN"
        if state is None:
            return
        if state == "PENDING" and delivery.attempts >= 5:
            state = "FAILED"
        delivery.state = state
        delay = min(30 * 2 ** (delivery.attempts - 1), 240)
        if state in {"NEEDS_SETUP", "WAITING_CONTACTS"}:
            delivery.attempts = 0
            delay = 120 if state == "NEEDS_SETUP" else 45
        delivery.available_at = utc_now() + timedelta(seconds=delay)
        session.commit()


def dispatch_ready(engine: Engine, settings: Settings) -> None:
    with Session(engine) as session:
        now = utc_now()
        for state, channels in (("UNCERTAIN", AlertDelivery.recipient != ""), ("PENDING", AlertDelivery.recipient == "")):
            session.execute(update(AlertDelivery).where(
                AlertDelivery.state == "SENDING", AlertDelivery.available_at <= now, channels,
            ).values(state=state))
        ids = session.scalars(select(AlertDelivery.id).where(
            AlertDelivery.state.in_(READY_STATES), AlertDelivery.available_at <= now,
        ).order_by(AlertDelivery.channel.desc(), AlertDelivery.available_at).limit(12)).all()
        session.commit()
    for delivery_id in ids:
        _dispatch_one(engine, settings, delivery_id)


async def watch_alerts(engine: Engine, settings: Settings, stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            await run_in_threadpool(dispatch_ready, engine, settings)
        except Exception as error:
            logger.error("Alert dispatcher: %s", type(error).__name__)
        try:
            await asyncio.wait_for(stop.wait(), timeout=4)
        except TimeoutError:
            continue
