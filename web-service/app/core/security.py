from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, status


def require_app_request(x_safechamba_request: Annotated[str | None, Header()] = None) -> None:
    # The same-origin client sends this header; cross-site forms cannot set it.
    if x_safechamba_request != "1":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solicitud no autorizada.")


def get_current_user(request: Request) -> str:
    email = request.session.get("email")
    settings = request.app.state.settings
    if not settings.login_enabled or not email or email != settings.demo_email:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Inicia sesión para continuar.")
    return email


CurrentUser = Annotated[str, Depends(get_current_user)]
