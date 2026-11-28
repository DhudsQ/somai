from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base

DEMO_ACCOUNT_ID = 1


class DemoAccount(Base):
    __tablename__ = "demo_accounts"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_key: Mapped[str] = mapped_column(String(254))
    email: Mapped[str] = mapped_column(String(254))
    first_name: Mapped[str] = mapped_column(String(80), default="")
    last_name: Mapped[str] = mapped_column(String(80), default="")
    password_hash: Mapped[str] = mapped_column(String(512))
    session_version: Mapped[int] = mapped_column(default=0)
