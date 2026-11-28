import json
import logging
from datetime import UTC, datetime
from pathlib import Path
from traceback import extract_tb
from uuid import uuid4

from fastapi import Request
from fastapi.routing import APIRoute

from app.core.config import API_PREFIX

logger = logging.getLogger(__name__)


def record_error(
    request: Request,
    error: Exception,
    status_code: int,
    reason: str,
    *,
    message: str | None = None,
    provider_status: int | None = None,
) -> None:
    timestamp = datetime.now(UTC)
    route = request.scope.get("route")
    entry: dict[str, object] = {
        "timestamp": timestamp.isoformat(),
        "method": request.method,
        "route": f"{API_PREFIX}{route.path_format}" if isinstance(route, APIRoute) else None,
        "status_code": status_code,
        "reason": reason,
        "exception_type": type(error).__name__,
    }
    if message is not None:
        entry["message"] = message
    if provider_status is not None:
        entry["provider_status"] = provider_status
    if error.__cause__ is not None:
        entry["cause_type"] = type(error.__cause__).__name__
    if message is None:
        # Preserve code locations without recording exception text or local values.
        entry["traceback"] = [
            {"file": Path(frame.filename).name, "line": frame.lineno, "function": frame.name}
            for frame in extract_tb(error.__traceback__)
        ]

    daily_dir = request.app.state.settings.log_dir / timestamp.date().isoformat()
    filename = f"{timestamp:%H%M%S.%fZ}-{uuid4().hex}"
    temporary = daily_dir / f"{filename}.tmp"
    try:
        daily_dir.mkdir(parents=True, exist_ok=True)
        try:
            temporary.write_text(
                json.dumps(entry, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
            )
            temporary.replace(daily_dir / f"{filename}.json")
        finally:
            temporary.unlink(missing_ok=True)
    except OSError as write_error:
        logger.error("Could not write error log for %s: %s", reason, type(write_error).__name__)
