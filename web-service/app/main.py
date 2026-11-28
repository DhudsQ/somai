from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from secrets import token_urlsafe

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware

from app.api.v1.routers import auth, findings, health, inspections, photos
from app.core.config import REPO_DIR, Settings, get_settings
from app.db.demo import seed_demo_areas
from app.db.session import Base, create_database_engine


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        engine = create_database_engine(settings)
        try:
            Base.metadata.create_all(engine)
            seed_demo_areas(engine)
            settings.image_dir.mkdir(parents=True, exist_ok=True)
            application.state.engine = engine
            yield
        finally:
            engine.dispose()

    application = FastAPI(title="SAFECHAMBA API", lifespan=lifespan)
    application.state.settings = settings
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

    for module in (health, auth, inspections, photos, findings):
        application.include_router(module.router, prefix="/api")

    frontend = REPO_DIR / "web-app" / "dist"
    if (frontend / "index.html").is_file():
        application.mount("/", StaticFiles(directory=frontend, html=True), name="web-app")

    return application


app = create_app()
