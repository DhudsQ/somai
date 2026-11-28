from secrets import token_urlsafe
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from itsdangerous import BadData, URLSafeTimedSerializer
from pydantic import BaseModel

from app.core.config import Settings
from app.core.security import CurrentAccount, require_app_request
from app.services.gemini import enterprise

router = APIRouter(prefix="/chat", tags=["Chat"])
CONVERSATION_MAX_AGE = 8 * 60 * 60


class ChatResponse(BaseModel):
    reply: str
    conversation_token: str


@router.post("/messages", dependencies=[Depends(require_app_request)])
def post_message(
    request: Request,
    account: CurrentAccount,
    message: Annotated[str, Form(max_length=2500)] = "",
    photo: Annotated[UploadFile | None, File()] = None,
    conversation_token: Annotated[str | None, Form(max_length=1024)] = None,
) -> ChatResponse:
    message = message.strip()
    if photo is not None:
        raise HTTPException(422, "Sube la foto desde Inspecciones.")
    if not message:
        raise HTTPException(422, "Escribe un mensaje.")

    settings: Settings = request.app.state.settings
    # Existing login cookies receive a chat scope on their first visit.
    scope = request.session.setdefault("chat_scope", token_urlsafe(16))
    assert settings.session_secret is not None  # Required by CurrentAccount.
    agent_scope = (
        f"{settings.gemini_enterprise_project}:{settings.gemini_enterprise_location}:"
        f"{settings.gemini_enterprise_app}:{settings.gemini_enterprise_agent_id}"
    )
    signer = URLSafeTimedSerializer(
        settings.session_secret.get_secret_value(),
        salt=f"somai-agent-chat:{account.id}:{account.session_version}:{scope}:{agent_scope}",
    )
    session = None
    if conversation_token:
        try:
            session = signer.loads(conversation_token, max_age=CONVERSATION_MAX_AGE)
        except BadData as error:
            raise HTTPException(400, "La conversación venció. Inicia un nuevo chat.") from error

    language = request.headers.get("Accept-Language", "").strip().lower()
    try:
        result = enterprise.ask_agent(
            settings, message, session, english=language.startswith("en")
        )
    except enterprise.AgentError as error:
        raise HTTPException(error.status_code, str(error)) from error
    return ChatResponse(reply=result.text, conversation_token=signer.dumps(result.session))
