from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.engine import Engine

from app.core.config import Settings
from app.models.account import DEMO_ACCOUNT_ID, DemoAccount
from app.models.inspection import WorkArea

DEMO_COMPANY = "Demo Logistics SAC"
DEMO_SITE = "Almacén Central"
DEMO_REGION = "Lima"
DEMO_ACTIVITY = "Almacenamiento y logística"
UNCLASSIFIED_AREA_ID = "unclassified"


def seed_demo_account(engine: Engine, settings: Settings) -> None:
    if not settings.login_enabled or not settings.demo_email or not settings.demo_password_hash:
        return

    with engine.begin() as connection:
        connection.execute(
            insert(DemoAccount)
            .values(
                id=DEMO_ACCOUNT_ID,
                owner_key=settings.demo_email,
                email=settings.demo_email,
                password_hash=settings.demo_password_hash.get_secret_value(),
            )
            .on_conflict_do_nothing(index_elements=[DemoAccount.id])
        )


def seed_demo_areas(engine: Engine) -> None:
    areas = [
        {"id": "receiving", "name": "Recepción"},
        {"id": "storage", "name": "Almacenamiento"},
        {"id": "dispatch", "name": "Despacho"},
        {"id": "traffic", "name": "Zonas de tránsito"},
        {"id": UNCLASSIFIED_AREA_ID, "name": "Área no identificada"},
    ]
    with engine.begin() as connection:
        connection.execute(insert(WorkArea).values(areas).on_conflict_do_nothing())
