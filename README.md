# SOMAI

De la evidencia a la prevención. Copiloto web de inspecciones SST para almacenes.

## Estado del MVP

El MVP permite acceder con una cuenta SOMAI de demostración, guardar una inspección seleccionando su área, subir evidencias JPEG, PNG o HEIC, y revisar borradores generados mediante Structured Outputs. Los recuadros se muestran sobre el mismo JPEG orientado que recibe Gemini. Confirmar o descartar un hallazgo no altera la sugerencia original.

Inicio muestra las detecciones de Gemini de la semana (lunes a domingo), el mes o el año en horario de Lima, más las fotos recientes subidas desde Inspecciones. Los tiempos se calculan desde la detección hasta el cierre; para análisis anteriores a esta función se utiliza la fecha de carga de la foto original. El cierre requiere que el especialista apruebe una foto posterior de la misma inspección al compararla con la original.

La integración de visión usa Gemini Developer API. Requiere credenciales y un modelo habilitado; las pruebas locales no validan el acceso a un proveedor real. Aún faltan las cámaras y la captura automática, las consultas MTPE mediante Function Calling, RAG con el manual IPERC y las acciones correctivas.

Reglas del MVP acordadas:

- Para guardar una inspección basta con seleccionar el área. La descripción es opcional y, si no se indica fecha, el backend usa la fecha de Lima.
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

Completa `DEMO_EMAIL`, `DEMO_PASSWORD_HASH` y `SESSION_SECRET` en `web-service/.env` con el correo demo y los dos valores generados. Para probar visión, configura también `GEMINI_API_KEY` y `GEMINI_MODEL` con un modelo que admita imágenes y Structured Outputs. No compartas ni hagas commit de `.env`.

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

## Verificación

```powershell
# From web-service
.\.venv\Scripts\python.exe -m unittest discover -s tests/integration -v

# From web-app
npm.cmd run build
```

Las pruebas de integración usan SQLite temporal y sustituyen la llamada a Gemini cuando comprueban la persistencia y revisión de un análisis. Para verificar el proveedor, inicia el servicio con las credenciales válidas, sube una fotografía autorizada y ejecuta **Analizar con Gemini**.

## Registro de errores

Los fallos de la API y de Gemini se guardan en `log/AAAA-MM-DD/`, un archivo `.json` por error, con fecha y hora en UTC. `reason` identifica el motivo y `provider_status` muestra el código de Gemini cuando está disponible. Los errores internos incluyen las ubicaciones del código donde ocurrieron. La carpeta se crea al registrar el primer fallo y está excluida de Git; los archivos no incluyen claves, sesiones ni fotos.

## Referencias técnicas

- [FastAPI: modular applications](https://fastapi.tiangolo.com/tutorial/bigger-applications/)
- [SQLAlchemy: session basics](https://docs.sqlalchemy.org/en/20/orm/session_basics.html)
- [Gemini: image understanding](https://ai.google.dev/gemini-api/docs/image-understanding) y [Structured Outputs](https://ai.google.dev/gemini-api/docs/structured-output)
- [React: using TypeScript](https://react.dev/learn/typescript), [Vite](https://vite.dev/guide/) y [Tailwind CSS con Vite](https://tailwindcss.com/docs/installation/using-vite)
