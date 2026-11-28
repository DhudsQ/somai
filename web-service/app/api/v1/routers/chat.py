import re
from secrets import token_urlsafe
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from itsdangerous import BadData, URLSafeTimedSerializer
from pydantic import BaseModel
from sqlalchemy import select, update

from app.core.config import Settings
from app.core.security import CurrentAccount, require_app_request
from app.db.session import DatabaseSession
from app.models.inspection import Finding, FindingJiraIssue, Inspection, Photo
from app.services.gemini import enterprise
from app.services.jira import JiraClient, JiraError

router = APIRouter(prefix="/chat", tags=["Chat"])
CONVERSATION_MAX_AGE = 8 * 60 * 60
POLITE_PREFIX = r"(?:(?:por favor|please)\s*[,]?\s+)?(?:(?:puedes?|podrías?|quiero que|can you|could you)\s+)?"
TICKET = r"(?:(?:el|la|the)\s+)?(?:(?:ticket|tarea|actividad|incidencia|issue)\s+)?(?P<key>[A-Z][A-Z0-9_]{0,39}-[0-9]+)"
MARK = r"(?:marca(?:r|s)?|pon(?:er|gas)?|deja(?:r|s)?|cambia(?:r|s)?|mark|set)"
DONE = r"(?:completad[oa]|finalizad[oa]|resuelt[oa]|hech[oa]|cerrad[oa]|done|complete(?:d)?|resolved|closed)"
COMPLETE = r"(?:completa(?:r|s)?|finaliza(?:r|s)?|resuelve|cierra|complete|finish|close)"
COMPLETION_COMMANDS = (
    re.compile(rf"{POLITE_PREFIX}{MARK}\s+{TICKET}\s+(?:(?:como|a|as|to)\s+)?{DONE}", re.IGNORECASE),
    re.compile(rf"{POLITE_PREFIX}{MARK}\s+(?:(?:como|as)\s+)?{DONE}\s+{TICKET}", re.IGNORECASE),
    re.compile(rf"{POLITE_PREFIX}{COMPLETE}\s+{TICKET}", re.IGNORECASE),
)


def completion_key(message: str) -> str | None:
    sentence = message.strip(" \t\r\n¿?¡!.")
    sentence = re.sub(r"[,\s]+(?:por favor|please)$", "", sentence, flags=re.IGNORECASE)
    for command in COMPLETION_COMMANDS:
        match = command.fullmatch(sentence)
        if match:
            return match["key"].upper()
    return None


class JiraChatIssue(BaseModel):
    key: str
    url: str


class ChatResponse(BaseModel):
    reply: str
    conversation_token: str
    jira_issue: JiraChatIssue | None = None


@router.post("/messages", dependencies=[Depends(require_app_request)])
def post_message(
    request: Request,
    account: CurrentAccount,
    db: DatabaseSession,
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

    english = request.headers.get("Accept-Language", "").strip().lower().startswith("en")
    owner = account.owner_key
    db.rollback()
    key = completion_key(message)
    if key:
        try:
            jira = JiraClient(settings)
            with jira.client:
                if key.rsplit("-", 1)[0] != jira.project:
                    raise JiraError("El ticket pertenece a otro proyecto de Jira.", 422)
                outcome = jira.complete(key)
        except JiraError as error:
            raise HTTPException(error.status, str(error)) from error

        owned = (
            select(Finding.id).join(Photo, Photo.id == Finding.photo_id)
            .join(Inspection, Inspection.id == Photo.inspection_id)
            .where(Inspection.created_by == owner)
        )
        db.execute(update(FindingJiraIssue).where(
            FindingJiraIssue.finding_id.in_(owned),
            FindingJiraIssue.cloud_id == jira.cloud_id,
            FindingJiraIssue.project_key == jira.project,
            FindingJiraIssue.issue_key == key,
        ).values(done=True))
        db.commit()
        if outcome.issue_id is not None:
            recent = request.session.get("recently_completed_jira_ids", [])
            request.session["recently_completed_jira_ids"] = [
                outcome.issue_id, *(issue_id for issue_id in recent if issue_id != outcome.issue_id),
            ][:10]
        if english:
            verb = "was already" if outcome.already_done else "is now"
            reply = f"{key} {verb} in “{outcome.status}” in Jira."
        else:
            verb = "ya estaba" if outcome.already_done else "quedó"
            reply = f"{key} {verb} en «{outcome.status}» en Jira."
        return ChatResponse(
            reply=reply, conversation_token=signer.dumps(session),
            jira_issue=JiraChatIssue(key=key, url=f"https://{jira.site}/browse/{key}"),
        )

    try:
        result = enterprise.ask_agent(
            settings, message, session, english=english
        )
    except enterprise.AgentError as error:
        raise HTTPException(error.status_code, str(error)) from error
    return ChatResponse(reply=result.text, conversation_token=signer.dumps(result.session))
