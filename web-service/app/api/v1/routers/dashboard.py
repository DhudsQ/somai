from datetime import UTC, date, datetime, time, timedelta

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import DateTime, func, select, type_coerce

from app.core.clock import LIMA
from app.core.security import CurrentUser
from app.db.session import DatabaseSession
from app.models.inspection import (
    Finding,
    FindingResolution,
    Inspection,
    Photo,
    VisionAnalysis,
    WorkArea,
)
from app.schemas.dashboard import AlertBucket, AlertPeriod, AlertSummary, JiraResolvedRead, RecentPhoto
from app.services.jira import JiraClient, JiraError

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


def period_dates(period: AlertPeriod, today: date) -> list[date]:
    if period == "year":
        return [date(today.year, month, 1) for month in range(1, 13)] + [date(today.year + 1, 1, 1)]
    if period == "week":
        start = today - timedelta(days=today.weekday())
        return [start + timedelta(days=offset) for offset in range(8)]

    start = today.replace(day=1)
    next_month = (start + timedelta(days=32)).replace(day=1)
    return [start + timedelta(days=offset) for offset in range((next_month - start).days + 1)]


def utc_boundary(day: date) -> str:
    # Match legacy timestamps, which were stored without fractional seconds.
    return datetime.combine(day, time.min, LIMA).astimezone(UTC).strftime("%Y-%m-%d %H:%M:%S")


@router.get("/alerts")
def alert_summary(
    session: DatabaseSession, user: CurrentUser, period: AlertPeriod = "week"
) -> AlertSummary:
    dates = period_dates(period, datetime.now(LIMA).date())
    start, end = dates[0], dates[-1]
    buckets = {day: AlertBucket(date=day) for day in dates[:-1]}
    resolution_totals = dict.fromkeys(buckets, 0.0)

    # Older analyses only have the date their source photo was uploaded.
    detected_at = func.coalesce(VisionAnalysis.detected_at, Photo.created_at)
    rows = session.execute(
        select(type_coerce(detected_at, DateTime), FindingResolution.resolved_at)
        .select_from(Finding)
        .join(VisionAnalysis, VisionAnalysis.photo_id == Finding.photo_id)
        .join(Photo, Photo.id == Finding.photo_id)
        .join(Inspection, Inspection.id == Photo.inspection_id)
        .outerjoin(FindingResolution, FindingResolution.finding_id == Finding.id)
        .where(
            Inspection.created_by == user,
            detected_at >= utc_boundary(start),
            detected_at < utc_boundary(end),
        )
    )
    for detected, resolved in rows:
        day = detected.replace(tzinfo=UTC).astimezone(LIMA).date()
        if period == "year":
            day = day.replace(day=1)
        bucket = buckets[day]
        bucket.alerts += 1
        if resolved is not None:
            bucket.resolved += 1
            resolution_totals[day] += (resolved - detected).total_seconds()

    for day, bucket in buckets.items():
        if bucket.resolved:
            bucket.average_resolution_seconds = round(resolution_totals[day] / bucket.resolved)
    resolved_count = sum(bucket.resolved for bucket in buckets.values())
    return AlertSummary(
        start=start,
        end=end - timedelta(days=1),
        alerts=sum(bucket.alerts for bucket in buckets.values()),
        resolved=resolved_count,
        average_resolution_seconds=(
            round(sum(resolution_totals.values()) / resolved_count) if resolved_count else None
        ),
        buckets=list(buckets.values()),
    )


@router.get("/jira/resolved")
def resolved_tickets(request: Request, _: CurrentUser, session: DatabaseSession) -> JiraResolvedRead:
    session.rollback()
    try:
        jira = JiraClient(request.app.state.settings)
        with jira.client:
            activities = jira.activities(
                resolved=True, reconcile_ids=request.session.get("recently_completed_jira_ids"),
            )
    except JiraError as error:
        raise HTTPException(error.status, str(error)) from error
    return JiraResolvedRead(
        site=jira.site, project=jira.project, issues=activities["issues"], partial=activities["partial"],
    )


@router.get("/photos")
def recent_photos(session: DatabaseSession, user: CurrentUser) -> list[RecentPhoto]:
    rows = session.execute(
        select(Photo, WorkArea.name)
        .join(Inspection, Inspection.id == Photo.inspection_id)
        .join(WorkArea, WorkArea.id == Inspection.area_id)
        .where(Inspection.created_by == user)
        .order_by(Photo.created_at.desc(), Photo.id)
        .limit(8)
    )
    return [
        RecentPhoto(
            id=photo.id,
            width=photo.width,
            height=photo.height,
            created_at=photo.created_at,
            area_name=area_name,
        )
        for photo, area_name in rows
    ]
