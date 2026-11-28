from functools import lru_cache
from pathlib import Path
from typing import Literal
from uuid import UUID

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
    gemini_enterprise_project: str | None = None
    gemini_enterprise_location: Literal["global", "us", "eu"] = "global"
    gemini_enterprise_app: str | None = None
    gemini_enterprise_agent_id: str | None = None
    gemini_chat_vision_model: str = "gemini-3.5-flash"
    jira_site: str | None = None
    jira_cloud_id: UUID | None = None
    jira_project_key: str | None = None
    jira_issue_type_id: str | None = None
    jira_done_status_id: str | None = None
    jira_email: str | None = None
    jira_api_token: SecretStr | None = None
    jira_token_type: Literal["scoped", "unscoped"] = "scoped"
    alert_dispatch_enabled: bool = True
    gmail_sender: str | None = None
    gmail_app_password: SecretStr | None = None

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
