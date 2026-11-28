from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.engine import Engine

from app.models.inspection import WorkArea

DEMO_COMPANY = "Demo Logistics SAC"
DEMO_SITE = "Almacén Central"
DEMO_REGION = "Lima"
DEMO_ACTIVITY = "Almacenamiento y logística"


def seed_demo_areas(engine: Engine) -> None:
    areas = [
        {"id": "receiving", "name": "Recepción"},
        {"id": "storage", "name": "Almacenamiento"},
        {"id": "dispatch", "name": "Despacho"},
        {"id": "traffic", "name": "Zonas de tránsito"},
    ]
    with engine.begin() as connection:
        connection.execute(insert(WorkArea).values(areas).on_conflict_do_nothing())
