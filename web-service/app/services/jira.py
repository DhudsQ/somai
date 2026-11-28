import re
from dataclasses import dataclass
from uuid import UUID

import httpx
from sqlalchemy import delete, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.inspection import Finding, FindingJiraIssue
from app.schemas.vision import HazardDetails, HazardSuggestion


class JiraError(Exception):
    def __init__(self, message: str, status: int = 502, *, rejected: bool = False) -> None:
        super().__init__(message)
        self.status = status
        self.rejected = rejected


@dataclass(frozen=True)
class JiraCompletion:
    status: str
    already_done: bool
    issue_id: int | None


class JiraClient:
    def __init__(self, settings: Settings) -> None:
        site = (settings.jira_site or "").lower()
        project = settings.jira_project_key or ""
        issue_type = settings.jira_issue_type_id or ""
        if not (
            re.fullmatch(r"[a-z0-9][a-z0-9-]*\.atlassian\.net", site)
            and re.fullmatch(r"[A-Z][A-Z0-9_]{0,39}", project)
            and issue_type.isascii() and issue_type.isdecimal()
            and settings.jira_cloud_id and settings.jira_email and settings.jira_api_token
        ):
            raise JiraError("Falta configurar la escritura de Jira en el servidor.", 503)
        self.site = site
        self.project = project
        self.cloud_id = settings.jira_cloud_id
        self.issue_type = issue_type
        self.done_status_id = settings.jira_done_status_id
        base_url = (
            f"https://{site}/rest/api/3/"
            if settings.jira_token_type == "unscoped"
            else f"https://api.atlassian.com/ex/jira/{self.cloud_id}/rest/api/3/"
        )
        self.client = httpx.Client(
            base_url=base_url,
            auth=(settings.jira_email, settings.jira_api_token.get_secret_value()),
            headers={"Accept": "application/json"},
            timeout=httpx.Timeout(15, connect=5),
        )

    def _request(self, method: str, path: str, **kwargs) -> dict:
        try:
            response = self.client.request(method, path, **kwargs)
        except httpx.RequestError as error:
            raise JiraError("Jira no respondió. Intenta de nuevo.") from error
        if response.status_code in (401, 403):
            raise JiraError("Jira denegó el acceso. Revisa el token y los permisos del proyecto.", 503, rejected=True)
        if response.status_code in (400, 404, 422):
            raise JiraError("Jira rechazó la operación. Revisa el proyecto y el flujo de trabajo.", 422, rejected=True)
        if response.status_code == 429:
            raise JiraError("Jira alcanzó su límite de consultas. Intenta en un momento.", 503, rejected=True)
        if not response.is_success:
            raise JiraError("Jira no respondió. Intenta de nuevo.")
        if response.status_code == 204:
            return {}
        try:
            payload = response.json()
        except ValueError as error:
            raise JiraError("Jira devolvió una respuesta inesperada.") from error
        if not isinstance(payload, dict):
            raise JiraError("Jira devolvió una respuesta inesperada.")
        return payload

    def _issue_key(self, issue: dict) -> str:
        key = issue.get("key", "")
        if not isinstance(key, str) or not re.fullmatch(rf"{re.escape(self.project)}-[0-9]+", key):
            raise JiraError("Jira devolvió una respuesta inesperada.")
        return key

    def activity_snapshot(self, question: str) -> dict:
        snapshot: dict = {"project": self.project}
        keys = list(dict.fromkeys(re.findall(rf"\b{re.escape(self.project)}-[0-9]+\b", question.upper())))[:10]
        if keys:
            snapshot["requested_keys"] = keys
        snapshot["pending"] = self.activities(resolved=False, keys=keys)
        snapshot["resolved"] = self.activities(resolved=True, keys=keys)
        return snapshot

    def activities(
        self, *, resolved: bool, keys: list[str] | None = None, reconcile_ids: list[int] | None = None,
    ) -> dict:
        scope = f'project = "{self.project}"'
        if keys:
            validated = [self._issue_key({"key": key}) for key in keys]
            scope += f" AND key in ({', '.join(validated)})"
        operator = "=" if resolved else "!="
        query = {
            "jql": f"{scope} AND statusCategory {operator} Done ORDER BY updated DESC",
            "fields": ["summary", "status", "updated"],
            "maxResults": 25,
        }
        if reconcile_ids:
            query["reconcileIssues"] = reconcile_ids
        result = self._request("POST", "search/jql", json=query)
        items = []
        for issue in result.get("issues", []):
            fields = issue.get("fields", {})
            items.append({
                "key": self._issue_key(issue),
                "summary": fields.get("summary"),
                "status": fields.get("status", {}).get("name"),
                "updated": fields.get("updated"),
            })
        return {"issues": items, "partial": bool(result.get("nextPageToken")) or result.get("isLast") is False}

    def create(self, finding_id: UUID, details: HazardDetails) -> str:
        paragraphs = (
            f"Observación: {details.observation}",
            f"Interpretación: {details.inference}",
            f"Categoría: {details.category}",
            f"Hallazgo SOMAI: {finding_id}",
        )
        issue = self._request("POST", "issue", json={"fields": {
            "project": {"key": self.project},
            "issuetype": {"id": self.issue_type},
            "summary": details.title[:255],
            "labels": [f"somai-{finding_id.hex}"],
            "description": {
                "type": "doc", "version": 1, "content": [
                    {"type": "paragraph", "content": [{"type": "text", "text": line}]}
                    for line in paragraphs
                ],
            },
        }})
        return self._issue_key(issue)

    def find_created(self, finding_id: UUID) -> str:
        data = self._request("POST", "search/jql", json={
            "jql": f'project = "{self.project}" AND labels = "somai-{finding_id.hex}"',
            "fields": ["key"],
            "maxResults": 2,
        })
        issues = data.get("issues", [])
        if len(issues) != 1:
            raise JiraError("Jira aún no confirmó la creación del ticket. Vuelve a verificar.", 409)
        return self._issue_key(issues[0])

    def complete(self, key: str) -> JiraCompletion:
        key = self._issue_key({"key": key})
        results = self._request("POST", "search/jql", json={
            "jql": f'key = "{key}"',
            "fields": ["status"],
            "maxResults": 1,
        }).get("issues", [])
        if not results:
            raise JiraError("No encontramos ese ticket en el proyecto Jira.", 404)
        issue = results[0]
        raw_id = str(issue.get("id", ""))
        issue_id = int(raw_id) if raw_id.isascii() and raw_id.isdecimal() else None
        status = issue.get("fields", {}).get("status", {})
        if status.get("statusCategory", {}).get("key") == "done":
            return JiraCompletion(status.get("name") or "Finalizado", already_done=True, issue_id=issue_id)
        data = self._request("GET", f"issue/{key}/transitions")
        for transition in data.get("transitions", []):
            target = transition.get("to", {})
            if (
                transition.get("isAvailable", True)
                and target.get("statusCategory", {}).get("key") == "done"
                and (not self.done_status_id or target.get("id") == self.done_status_id)
                and transition.get("id")
            ):
                self._request("POST", f"issue/{key}/transitions", json={"transition": {"id": transition["id"]}})
                return JiraCompletion(target.get("name") or "Finalizado", already_done=False, issue_id=issue_id)
        raise JiraError("El flujo de Jira no ofrece una transición a Finalizado.", 409)


def create_linked_issue(session: Session, settings: Settings, finding: Finding) -> FindingJiraIssue:
    link = finding.jira_issue
    if link and link.issue_key:
        return link
    details = HazardDetails.model_validate(finding.review) if finding.review else HazardSuggestion.model_validate(finding.suggestion)
    finding_id = finding.id
    jira = JiraClient(settings)
    with jira.client:
        # A retry after an uncertain result only searches by label, so it cannot
        # open a second Jira ticket for the same SOMAI finding.
        claimed = session.scalar(
            insert(FindingJiraIssue).values(
                finding_id=finding_id, cloud_id=jira.cloud_id,
                project_key=jira.project, site=jira.site, done=False,
            ).on_conflict_do_nothing().returning(FindingJiraIssue.finding_id)
        )
        session.commit()
        if not claimed:
            reservation = session.get(FindingJiraIssue, finding_id, populate_existing=True)
            if not reservation or reservation.cloud_id != jira.cloud_id or reservation.project_key != jira.project:
                raise JiraError("El ticket pertenece a otro proyecto de Jira.", 409)
            if reservation.issue_key:
                return reservation
            session.commit()
        try:
            key = jira.create(finding_id, details) if claimed else jira.find_created(finding_id)
        except JiraError as error:
            if claimed and error.rejected:
                session.execute(delete(FindingJiraIssue).where(
                    FindingJiraIssue.finding_id == finding_id, FindingJiraIssue.issue_key.is_(None),
                ))
                session.commit()
            raise
        session.execute(update(FindingJiraIssue).where(
            FindingJiraIssue.finding_id == finding_id
        ).values(issue_key=key))
        session.commit()
    session.expire(finding, ["jira_issue"])
    assert finding.jira_issue is not None
    return finding.jira_issue
