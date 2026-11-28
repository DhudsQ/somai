from sqlalchemy import inspect
from sqlalchemy.engine import Engine

from app.db.session import Base
from app.models.inspection import VisionAnalysis


def initialize_schema(engine: Engine) -> None:
    with engine.begin() as connection:
        # Serialize startup schema changes across processes sharing this database.
        connection.exec_driver_sql("BEGIN IMMEDIATE")
        Base.metadata.create_all(connection)
        columns = inspect(connection).get_columns(VisionAnalysis.__tablename__)
        if "detected_at" not in {column["name"] for column in columns}:
            connection.exec_driver_sql("ALTER TABLE vision_analyses ADD COLUMN detected_at DATETIME")
