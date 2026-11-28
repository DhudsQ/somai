from fastapi import Request

# Preserve the API's existing Spanish details for clients without a preference.
ENGLISH_DETAILS = {
    "Solicitud no autorizada.": "Request not authorized.",
    "Inicia sesión para continuar.": "Sign in to continue.",
    "Cuenta demo no configurada.": "The demo account is not configured.",
    "Correo o contraseña incorrectos.": "Incorrect email or password.",
    "La contraseña actual es incorrecta.": "The current password is incorrect.",
    "Elige una contraseña distinta de la actual.": "Choose a different password.",
    "La cuenta cambió. Vuelve a iniciar sesión.": "The account changed. Sign in again.",
    "No encontramos el hallazgo.": "We couldn't find the finding.",
    "El hallazgo ya fue revisado.": "The finding has already been reviewed.",
    "Solo se puede cerrar un hallazgo abierto.": "Only open findings can be closed.",
    "Selecciona una foto posterior de esta misma inspección.": (
        "Select a later photo from the same inspection."
    ),
    "Las dos fotos deben estar disponibles para cerrar.": "Both photos must be available to close.",
    "El hallazgo ya fue cerrado.": "The finding has already been closed.",
    "No encontramos la inspección.": "We couldn't find the inspection.",
    "Selecciona un área válida.": "Select a valid work area.",
    "La foto supera los 10 MB.": "The photo exceeds 10 MB.",
    "La resolución de la foto es demasiado alta.": "The photo resolution is too high.",
    "Selecciona una foto JPEG, PNG o HEIC válida.": "Select a valid JPEG, PNG, or HEIC photo.",
    "No encontramos la foto.": "We couldn't find the photo.",
    "El archivo de la foto ya no está disponible.": "The photo file is no longer available.",
    "Ocurrió un error inesperado en SOMAI.": "An unexpected error occurred in SOMAI.",
}

ENGLISH_VISION_ERRORS = {
    "gemini_not_configured": "The Gemini integration is not configured.",
    "gemini_timeout": "Gemini took too long. You can try again.",
    "gemini_connection_error": "We couldn't reach Gemini. You can try again.",
    "gemini_free_tier_unavailable": (
        "This Gemini project has no free-tier access. Enable billing in Google AI Studio "
        "or use a key from a project with access. Then retry with the saved photo."
    ),
    "gemini_access_denied": "Gemini denied access. Check the project permissions and the key.",
    "gemini_rate_limit": "Gemini's rate limit was reached. Try again later.",
    "gemini_api_error": "Gemini couldn't process the photo.",
    "gemini_invalid_response": "We couldn't validate the analysis returned by Gemini.",
}


def localize_detail(request: Request, detail: str, *, vision_reason: str | None = None) -> str:
    language = request.headers.get("Accept-Language", "").split(",", 1)[0].split(";", 1)[0]
    if language.strip().lower().split("-", 1)[0] != "en":
        return detail
    if vision_reason is not None:
        return ENGLISH_VISION_ERRORS.get(vision_reason, detail)
    return ENGLISH_DETAILS.get(detail, detail)
