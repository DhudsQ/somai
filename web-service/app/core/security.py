from secrets import token_urlsafe
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, status

from app.db.session import DatabaseSession
from app.models.account import DEMO_ACCOUNT_ID, DemoAccount


def require_app_request(x_safechamba_request: Annotated[str | None, Header()] = None) -> None:
    # The same-origin client sends this header; cross-site forms cannot set it.
    if x_safechamba_request != "1":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solicitud no autorizada.")


def get_current_account(request: Request, session: DatabaseSession) -> DemoAccount:
    if request.app.state.settings.login_enabled and request.session:
        account = session.get(DemoAccount, DEMO_ACCOUNT_ID)
        if account and (
            request.session.get("account_version") == account.session_version
            or (
                account.session_version == 0
                and request.session.get("email") == account.owner_key
            )
        ):
            return account
    raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Inicia sesión para continuar.")


CurrentAccount = Annotated[DemoAccount, Depends(get_current_account)]


def get_current_user(account: CurrentAccount) -> str:
    # Inspections retain their original ownership when the login email changes.
    return account.owner_key


def start_account_session(request: Request, account: DemoAccount) -> None:
    request.session.clear()
    request.session["account_version"] = account.session_version
    request.session["chat_scope"] = token_urlsafe(16)


CurrentUser = Annotated[str, Depends(get_current_user)]
