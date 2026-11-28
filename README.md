# SOMAI

De la evidencia a la prevención. Copiloto web de inspecciones SST para almacenes.

## Estado del MVP

El MVP permite acceder con una cuenta SOMAI de demostración y empezar una inspección con una foto JPEG, PNG o HEIC. Gemini identifica el área de trabajo y los riesgos visibles. El historial se abre junto al título de Inspecciones. Los recuadros permanecen alineados con el JPEG orientado que recibe Gemini y muestran el hallazgo en un tooltip al pasar el cursor, enfocarlos o tocarlos. El sombreado identifica el nivel de peligro. Confirmar o descartar un hallazgo conserva la sugerencia original.

Inicio muestra los tickets resueltos del proyecto Jira configurado, las detecciones de Gemini de la semana (lunes a domingo), el mes o el año en horario de Lima y las fotos recientes de Inspecciones. Los tiempos de la tabla de detecciones se calculan desde la detección hasta el cierre en SOMAI. Para análisis antiguos se usa la fecha de carga de la foto original. El cierre de un hallazgo requiere que el especialista apruebe una foto posterior de la misma inspección.

En Inspecciones, la foto se analiza al subirla. El backend envía la imagen a un modelo de Vertex AI con Structured Outputs; luego pasa ese análisis estructurado al agente de Gemini Enterprise por StreamAssist para que devuelva el JSON de inspección. StreamAssist entrega texto, así que el backend comprueba que el texto sea JSON válido y lo valida con Pydantic antes de guardarlo y dibujar los recuadros. El agente recibe el análisis estructurado, no los bytes de la foto. El JSON validado se puede consultar en **Ver JSON del análisis**. Las instalaciones sin el agente configurado pueden usar Gemini Developer API. Aún faltan las cámaras y la captura automática, las consultas MTPE mediante Function Calling, RAG con el manual IPERC y las acciones correctivas.

Reglas del MVP acordadas:

- El flujo de Inspecciones requiere una foto. El backend usa la fecha de Lima y registra el área cuando la foto permite identificarla.
- Un hallazgo admite una acción correctiva activa a la vez.
- Con evidencia posterior insuficiente, el hallazgo sigue abierto hasta que el especialista apruebe nueva evidencia comparable.

## Ejecutar en Windows

Usar Python 3.13 y Node.js compatible con Vite 8 (ver `web-app/package.json`).

Desde `web-service`, ejecutar en PowerShell:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -c "from getpass import getpass; from pwdlib import PasswordHash; print(PasswordHash.recommended().hash(getpass('Demo password: ')))"
.\.venv\Scripts\python.exe -c "from secrets import token_urlsafe; print(token_urlsafe(32))"
```

Completa `DEMO_EMAIL`, `DEMO_PASSWORD_HASH` y `SESSION_SECRET` en `web-service/.env` con el correo demo y los dos valores generados. Para usar Gemini Developer API sin el agente, configura `GEMINI_API_KEY` y `GEMINI_MODEL` con un modelo que admita imágenes y Structured Outputs. No compartas ni hagas commit de `.env`.

El correo y el hash del `.env` se usan para crear la cuenta en el primer inicio. Después, los cambios de nombre, correo y contraseña se hacen desde **Perfil** y se guardan en SQLite. Los cambios de correo o contraseña cierran las demás sesiones de la cuenta. El idioma y el tema se conservan en cada navegador.

Inicia la API y la web en terminales separadas:

```powershell
# From web-service
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

```powershell
# From web-app
npm.cmd ci
npm.cmd run dev
```

La web de desarrollo se abre en `http://localhost:5173`; Vite redirige `/api` a FastAPI. La API publica OpenAPI en `http://localhost:8000/docs` y guarda SQLite y los JPEG privados bajo `storage/`.

Para servir web y API juntas, ejecuta `npm.cmd run build` en `web-app` y reinicia FastAPI. Abre `http://localhost:8000`. Para pruebas remotas, utiliza una URL HTTPS que apunte a esa instancia y configura `SESSION_HTTPS_ONLY=true`. Usa únicamente una cuenta demo y fotografías autorizadas.

## Chat

Abre **Chat** para consultar actividades pendientes o resueltas en Jira y hacer preguntas de seguimiento. Escribe, por ejemplo, **Marca KAN-123 como completado** para aplicar la transición disponible al ticket indicado. La confirmación incluye su estado y enlace. El cierre de un hallazgo en SOMAI sigue el flujo de aprobación de evidencia.

Si se configura Jira en el backend, la aplicación consulta el proyecto configurado y proporciona al agente las claves, títulos y estados actuales. Las variables `GEMINI_ENTERPRISE_*` de `web-service/.env.example` apuntan al agente SAFECHAMBA. El backend se autentica con las credenciales predeterminadas de Google Cloud (ADC).

Para desarrollo local, ejecuta `gcloud auth application-default login` con la cuenta autorizada en Gemini Enterprise. La cuenta necesita acceso al agente, a Discovery Engine y a Vertex AI. `GEMINI_CHAT_VISION_MODEL` selecciona el modelo de Vertex AI que observa las fotos. El chat y la etapa de generación del JSON de inspección invocan al agente mediante [StreamAssist](https://docs.cloud.google.com/gemini/enterprise/docs/invoke-agent-streamassist); la llamada de StreamAssist no aplica por sí misma un esquema JSON estricto.

## Jira desde Inspecciones

Un análisis nuevo con prioridad alta, evidencia clara, imagen adecuada y un recuadro válido envía el hallazgo automáticamente a Jira y Gmail. SOMAI vincula el hallazgo a una tarea pendiente en `KAN` y muestra el estado de cada envío. Puedes enviar otros hallazgos a Jira con **Crear ticket en Jira** después de confirmarlos. Tras cerrar un hallazgo con una foto posterior aprobada, **Marcar realizado en Jira** mueve su ticket a **Finalizado**.

SOMAI realiza los cambios directamente con la API de Jira Cloud. Configura las variables `JIRA_*` de `web-service/.env.example` con el correo de Atlassian y el token. Usa `JIRA_TOKEN_TYPE=scoped` para un token con alcances o `JIRA_TOKEN_TYPE=unscoped` para un token sin alcances. La cuenta necesita permisos para crear y mover tickets en `KAN`. [Tokens de API de Atlassian](https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account).

## Contactos y Gmail

Agrega los destinatarios desde **Contactos**. Configura `GMAIL_SENDER` y `GMAIL_APP_PASSWORD` en `web-service/.env` y reinicia el backend. El envío usa Gmail SMTP con STARTTLS en el puerto 587. La contraseña de aplicación se genera en la cuenta remitente con la verificación en dos pasos activa. [Contraseñas de aplicación de Google](https://support.google.com/accounts/answer/185833).

Los envíos se guardan en SQLite y se procesan en segundo plano. Para una instancia de prueba, puedes configurar `ALERT_DISPATCH_ENABLED=false` para analizar las fotos sin crear tickets ni enviar correos.

## Verificación

```powershell
# From web-service
.\.venv\Scripts\python.exe -m unittest discover -s tests/integration -v

# From web-app
npm.cmd run build
```

Las pruebas de integración usan SQLite temporal y simulan las llamadas externas. Para verificar el agente, inicia el servicio con las credenciales válidas y sube una fotografía autorizada en **Inspecciones**.

## Registro de errores

Los fallos de la API y de Gemini se guardan en `log/AAAA-MM-DD/`, un archivo `.json` por error, con fecha y hora en UTC. `reason` identifica el motivo y `provider_status` muestra el código de Gemini cuando está disponible. Los errores internos incluyen las ubicaciones del código donde ocurrieron. La carpeta se crea al registrar el primer fallo y está excluida de Git; los archivos no incluyen claves, sesiones ni fotos.

## Referencias técnicas

- [FastAPI: modular applications](https://fastapi.tiangolo.com/tutorial/bigger-applications/)
- [SQLAlchemy: session basics](https://docs.sqlalchemy.org/en/20/orm/session_basics.html)
- [Gemini: image understanding](https://ai.google.dev/gemini-api/docs/image-understanding) y [Structured Outputs](https://ai.google.dev/gemini-api/docs/structured-output)
- [React: using TypeScript](https://react.dev/learn/typescript), [Vite](https://vite.dev/guide/) y [Tailwind CSS con Vite](https://tailwindcss.com/docs/installation/using-vite)
