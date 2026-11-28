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
    "No encontramos el contacto.": "We couldn't find the contact.",
    "Selecciona un área válida.": "Select a valid work area.",
    "La foto supera los 10 MB.": "The photo exceeds 10 MB.",
    "La resolución de la foto es demasiado alta.": "The photo resolution is too high.",
    "Selecciona una foto JPEG, PNG o HEIC válida.": "Select a valid JPEG, PNG, or HEIC photo.",
    "No encontramos la foto.": "We couldn't find the photo.",
    "El archivo de la foto ya no está disponible.": "The photo file is no longer available.",
    "Escribe un mensaje.": "Enter a message.",
    "Sube la foto desde Inspecciones.": "Upload the photo from Inspections.",
    "La conversación venció. Inicia un nuevo chat.": "This conversation expired. Start a new chat.",
    "El agente de Gemini Enterprise no está configurado.": "The Gemini Enterprise agent is not configured.",
    "Falta autorizar Google Cloud en el servidor de SOMAI.": "Authorize Google Cloud on the SOMAI server.",
    "Google Cloud denegó el acceso al agente.": "Google Cloud denied access to the agent.",
    "Google Cloud no encontró el agente o su aplicación.": "Google Cloud couldn't find the agent or its app.",
    "Gemini alcanzó su límite de consultas. Intenta en un momento.": "Gemini reached its request limit. Try again shortly.",
    "Gemini omitió la consulta. Prueba con una pregunta de inspección.": "Gemini skipped the request. Try an inspection question.",
    "Gemini no pudo completar la consulta. Intenta de nuevo.": "Gemini couldn't complete the request. Try again.",
    "Gemini no pudo analizar la foto. Intenta de nuevo.": "Gemini couldn't analyze the photo. Try again.",
    "El agente no devolvió un JSON de inspección válido. Intenta de nuevo.": (
        "The agent didn't return valid inspection JSON. Try again."
    ),
    "El JSON del agente no coincide con las marcas de la foto. Intenta de nuevo.": (
        "The agent JSON did not match the photo annotations. Try again."
    ),
    "Ocurrió un error inesperado en SOMAI.": "An unexpected error occurred in SOMAI.",
    "Confirma el hallazgo antes de enviarlo a Jira.": "Confirm the finding before sending it to Jira.",
    "Cierra el hallazgo con evidencia y vincula su ticket de Jira.": "Close the finding with evidence and link its Jira ticket.",
    "Falta configurar la escritura de Jira en el servidor.": "Set up Jira write access on the server.",
    "El ticket pertenece a otro proyecto de Jira.": "This ticket belongs to a different Jira project.",
    "No encontramos ese ticket en el proyecto Jira.": "We couldn't find that ticket in the Jira project.",
    "Jira no respondió. Intenta de nuevo.": "Jira did not respond. Try again.",
    "Jira devolvió una respuesta inesperada.": "Jira returned an unexpected response.",
    "Jira denegó el acceso. Revisa el token y los permisos del proyecto.": "Jira denied access. Check the token and project permissions.",
    "Jira rechazó la operación. Revisa el proyecto y el flujo de trabajo.": "Jira rejected the operation. Check the project and workflow.",
    "Jira alcanzó su límite de consultas. Intenta en un momento.": "Jira reached its request limit. Try again shortly.",
    "Jira aún no confirmó la creación del ticket. Vuelve a verificar.": "Jira has not confirmed ticket creation yet. Check again.",
    "El flujo de Jira no ofrece una transición a Finalizado.": "The Jira workflow does not offer a transition to Done.",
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
