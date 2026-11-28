from datetime import UTC, datetime, timedelta, timezone

LIMA = timezone(timedelta(hours=-5))


def utc_now() -> datetime:
    """Return UTC in the naive format used by SQLite timestamps."""
    return datetime.now(UTC).replace(tzinfo=None)
