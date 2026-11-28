import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from secrets import token_urlsafe

from fastapi import FastAPI, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.middleware.sessions import SessionMiddleware

from app.api.v1.routers import auth, chat, contacts, dashboard, findings, health, inspections, photos
from app.core.config import API_PREFIX, REPO_DIR, Settings, get_settings
from app.core.error_logging import record_error
from app.core.error_messages import localize_detail
from app.db.demo import seed_demo_account, seed_demo_areas
from app.db.schema import initialize_schema
from app.db.session import create_database_engine
from app.services.gemini.vision import VisionError
from app.services.notifications import watch_alerts


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        engine = create_database_engine(settings)
        stop = asyncio.Event()
        alert_worker = None
        try:
            initialize_schema(engine)
            seed_demo_areas(engine)
            seed_demo_account(engine, settings)
            settings.image_dir.mkdir(parents=True, exist_ok=True)
            application.state.engine = engine
            if settings.alert_dispatch_enabled:
                alert_worker = asyncio.create_task(watch_alerts(engine, settings, stop))
            yield
        finally:
            if alert_worker:
                stop.set()
                await alert_worker
            engine.dispose()

    application = FastAPI(title="SOMAI API", lifespan=lifespan)
    application.state.settings = settings

    @application.exception_handler(VisionError)
    def handle_vision_error(request: Request, error: VisionError) -> JSONResponse:
        message = str(error)
        record_error(
            request,
            error,
            error.status_code,
            error.reason,
            message=message,
            provider_status=error.provider_status,
        )
        detail = localize_detail(request, message, vision_reason=error.reason)
        return JSONResponse(
            status_code=error.status_code,
            content={"detail": detail},
            headers={"Vary": "Accept-Language"},
        )

    @application.exception_handler(HTTPException)
    async def handle_http_error(request: Request, error: HTTPException) -> Response:
        if error.status_code >= 500:
            await run_in_threadpool(
                record_error, request, error, error.status_code, "http_server_error"
            )
        if isinstance(error.detail, str):
            error = HTTPException(
                error.status_code, localize_detail(request, error.detail), headers=error.headers
            )
        response = await http_exception_handler(request, error)
        response.headers.add_vary_header("Accept-Language")
        return response

    @application.exception_handler(RequestValidationError)
    async def handle_invalid_request(request: Request, error: RequestValidationError) -> JSONResponse:
        # Validation errors must not echo submitted passwords or other raw values.
        details = [
            {key: issue[key] for key in ("type", "loc", "msg")}
            for issue in error.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": details})

    @application.exception_handler(Exception)
    def handle_unexpected_error(request: Request, error: Exception) -> JSONResponse:
        record_error(request, error, 500, "unexpected_error")
        detail = localize_detail(request, "Ocurrió un error inesperado en SOMAI.")
        return JSONResponse(
            status_code=500, content={"detail": detail}, headers={"Vary": "Accept-Language"}
        )

    application.add_middleware(
        SessionMiddleware,
        secret_key=(
            settings.session_secret.get_secret_value()
            if settings.login_enabled
            else token_urlsafe(32)
        ),
        session_cookie="safechamba_session",
        max_age=8 * 60 * 60,
        same_site="lax",
        https_only=settings.session_https_only,
    )

    for module in (health, auth, dashboard, inspections, photos, findings, contacts, chat):
        application.include_router(module.router, prefix=API_PREFIX)

    frontend = REPO_DIR / "web-app" / "dist"
    if (frontend / "index.html").is_file():
        application.mount("/", StaticFiles(directory=frontend, html=True), name="web-app")

    return application


app = create_app()
