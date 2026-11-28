from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError
from pydantic import BaseModel, Field, SecretStr

from app.core.security import CurrentUser, require_app_request

router = APIRouter(prefix="/auth", tags=["Authentication"])
password_hash = PasswordHash.recommended()


class LoginRequest(BaseModel):
    email: str = Field(min_length=1, max_length=254)
    password: SecretStr = Field(min_length=1, max_length=1024)


class DemoUser(BaseModel):
    email: str


@router.post("/login", dependencies=[Depends(require_app_request)])
def login(payload: LoginRequest, request: Request) -> DemoUser:
    settings = request.app.state.settings
    if not settings.login_enabled:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Cuenta demo no configurada.")

    try:
        valid_password = password_hash.verify(
            payload.password.get_secret_value(),
            settings.demo_password_hash.get_secret_value(),
        )
    except UnknownHashError as error:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Cuenta demo no configurada."
        ) from error

    if not valid_password or payload.email.strip().casefold() != settings.demo_email.casefold():
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Correo o contraseña incorrectos.")

    request.session.clear()
    request.session["email"] = settings.demo_email
    return DemoUser(email=settings.demo_email)


@router.get("/me")
def current_user(user: CurrentUser) -> DemoUser:
    return DemoUser(email=user)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_app_request)],
)
def logout(request: Request) -> Response:
    request.session.clear()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
