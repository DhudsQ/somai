# SOMAI

![Python](https://img.shields.io/badge/Python-3.13-3776AB)
![FastAPI](https://img.shields.io/badge/FastAPI-009688)
![SQLite](https://img.shields.io/badge/SQLite-003B57)
![Google Gemini](https://img.shields.io/badge/Gemini-4285F4)
![React](https://img.shields.io/badge/React-61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6)
![Vite](https://img.shields.io/badge/Vite-646CFF)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4)

SOMAI helps warehouse safety teams review photos for visible hazards. Upload a JPEG, PNG, or HEIC image to get preliminary findings. A specialist confirms or dismisses each suggestion and can close a finding after approving a follow-up photo from the same inspection. The dashboard tracks detections and closure times. Camera capture is outside the first release.

## Run locally on Windows

Use Python 3.13 and Node.js 20.19+ (20.x) or 22.12+.

From `web-service`, install dependencies and prepare the demo login:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
.\.venv\Scripts\python.exe -c "from getpass import getpass; from pwdlib import PasswordHash; print(PasswordHash.recommended().hash(getpass('Demo password: ')))"
.\.venv\Scripts\python.exe -c "from secrets import token_urlsafe; print(token_urlsafe(32))"
```

In `web-service/.env`, set `DEMO_EMAIL`, `DEMO_PASSWORD_HASH`, and `SESSION_SECRET`. The email and password hash seed the account on first startup; update an existing account in **Profile**. Keep `.env` out of Git. See [`.env.example`](web-service/.env.example) for all settings.

- **Gemini Developer API:** Leave `GEMINI_ENTERPRISE_AGENT_ID` blank and set `GEMINI_API_KEY` and `GEMINI_MODEL` to use a project and model with image and structured-output access.
- **Gemini Enterprise:** Configure `GEMINI_ENTERPRISE_*` and `GEMINI_CHAT_VISION_MODEL`, then run `gcloud auth application-default login` with an account authorized for Vertex AI, Discovery Engine, and the agent.
- **Optional integrations:** Configure `JIRA_*` for Jira and `GMAIL_SENDER` and `GMAIL_APP_PASSWORD` for email. High-priority findings can automatically create tickets and send emails to **Contacts**. Set `ALERT_DISPATCH_ENABLED=false` to disable automatic delivery during local testing.

Run the backend and frontend in separate terminals:

```powershell
# From web-service
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

```powershell
# From web-app
npm.cmd ci
npm.cmd run dev
```

Open [SOMAI](http://localhost:5173) or the [API docs](http://localhost:8000/docs).

## First release checklist

1. From `web-service`, run `.\.venv\Scripts\python.exe -m unittest discover -s tests/integration -v`. From `web-app`, run `npm.cmd run build`.
2. Restart FastAPI after the build. It serves the built web app and API together at `http://localhost:8000`. For an HTTPS deployment, set `SESSION_HTTPS_ONLY=true`.
3. Check [`/api/health`](http://localhost:8000/api/health), sign in, and verify upload, live Gemini analysis, and human review with an authorized test photo. Integration tests mock external providers, so verify Jira and email separately if enabled for the release.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the development and release workflow. SOMAI is licensed under the [MIT License](LICENSE).
