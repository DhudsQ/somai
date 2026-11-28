from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_DIR = Path(__file__).resolve().parents[2]
REPO_DIR = SERVICE_DIR.parent
API_PREFIX = "/api"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=SERVICE_DIR / ".env",
        env_ignore_empty=True,
        extra="ignore",
    )

    database_path: Path = REPO_DIR / "storage" / "safechamba.sqlite3"
    image_dir: Path = REPO_DIR / "storage" / "images"
    log_dir: Path = REPO_DIR / "log"
    demo_email: str | None = None
    demo_password_hash: SecretStr | None = None
    session_secret: SecretStr | None = None
    session_https_only: bool = False
    gemini_model: str | None = None
    gemini_api_key: SecretStr | None = None

    @property
    def login_enabled(self) -> bool:
        return bool(
            self.demo_email
            and self.demo_password_hash
            and self.session_secret
            and len(self.session_secret.get_secret_value()) >= 32
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
