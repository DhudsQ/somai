from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import update

from app.core.security import CurrentAccount, require_app_request, start_account_session
from app.db.session import DatabaseSession
from app.models.account import DEMO_ACCOUNT_ID, DemoAccount
from app.schemas.account import PasswordUpdate, ProfileRead, ProfileUpdate

router = APIRouter(prefix="/auth", tags=["Authentication"])
password_hash = PasswordHash.recommended()


class LoginRequest(BaseModel):
    email: str = Field(min_length=1, max_length=254)
    password: SecretStr = Field(min_length=1, max_length=1024)


def verify_password(account: DemoAccount, password: SecretStr) -> bool:
    try:
        return password_hash.verify(password.get_secret_value(), account.password_hash)
    except UnknownHashError as error:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Cuenta demo no configurada."
        ) from error


def verify_current_password(account: DemoAccount, password: SecretStr | None) -> None:
    if password is None or not verify_password(account, password):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "La contraseña actual es incorrecta."
        )


def update_account(
    account: DemoAccount,
    session: DatabaseSession,
    **changes: str | int,
) -> DemoAccount:
    updated = session.scalar(
        update(DemoAccount)
        .where(DemoAccount.id == account.id, DemoAccount.session_version == account.session_version)
        .values(**changes)
        .returning(DemoAccount)
    )
    if updated is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "La cuenta cambió. Vuelve a iniciar sesión.")
    session.commit()
    return updated


@router.post("/login", dependencies=[Depends(require_app_request)])
def login(payload: LoginRequest, request: Request, session: DatabaseSession) -> ProfileRead:
    account = (
        session.get(DemoAccount, DEMO_ACCOUNT_ID)
        if request.app.state.settings.login_enabled
        else None
    )
    if account is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Cuenta demo no configurada.")

    if not verify_password(account, payload.password) or (
        payload.email.strip().casefold() != account.email.casefold()
    ):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Correo o contraseña incorrectos.")

    start_account_session(request, account)
    return ProfileRead.model_validate(account)


@router.get("/me")
def current_user(account: CurrentAccount) -> ProfileRead:
    return ProfileRead.model_validate(account)


@router.patch("/profile", dependencies=[Depends(require_app_request)])
def update_profile(
    payload: ProfileUpdate,
    request: Request,
    account: CurrentAccount,
    session: DatabaseSession,
) -> ProfileRead:
    session_version = account.session_version
    if payload.email.casefold() != account.email.casefold():
        verify_current_password(account, payload.current_password)
        session_version += 1

    updated = update_account(
        account,
        session,
        first_name=payload.first_name,
        last_name=payload.last_name,
        email=payload.email,
        session_version=session_version,
    )
    start_account_session(request, updated)
    return ProfileRead.model_validate(updated)


@router.put(
    "/password",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_app_request)],
)
def change_password(
    payload: PasswordUpdate,
    request: Request,
    account: CurrentAccount,
    session: DatabaseSession,
) -> Response:
    verify_current_password(account, payload.current_password)
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Elige una contraseña distinta de la actual."
        )
    updated = update_account(
        account,
        session,
        password_hash=password_hash.hash(payload.new_password.get_secret_value()),
        session_version=account.session_version + 1,
    )
    start_account_session(request, updated)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_app_request)],
)
def logout(request: Request) -> Response:
    request.session.clear()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
