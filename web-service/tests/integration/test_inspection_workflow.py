import json
from contextlib import ExitStack
from datetime import date, datetime
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from uuid import UUID

from fastapi.testclient import TestClient
from google.genai.errors import ClientError
from PIL import Image
from pwdlib import PasswordHash
from pydantic import SecretStr
from sqlalchemy import update

from app.core.config import Settings
from app.main import create_app
from app.models.inspection import Photo, VisionAnalysis
from app.schemas.vision import VisionResult

APP_HEADER = {"X-Safechamba-Request": "1"}
TEST_EMAIL = "soma@example.test"
TEST_PASSWORD = "test-only-password"


class InspectionWorkflowTests(TestCase):
    def setUp(self) -> None:
        self.resources = self.enterContext(ExitStack())
        self.directory = Path(self.resources.enter_context(TemporaryDirectory()))
        self.settings = Settings(
            _env_file=None,
            database_path=self.directory / "db.sqlite3",
            image_dir=self.directory / "images",
            log_dir=self.directory / "log",
            demo_email=TEST_EMAIL,
            demo_password_hash=PasswordHash.recommended().hash(TEST_PASSWORD),
            session_secret="x" * 32,
            gemini_model="test-only-model",
            gemini_api_key=None,
        )
        self.client = self.resources.enter_context(TestClient(create_app(self.settings)))

    def login(self, client: TestClient) -> None:
        response = client.post(
            "/api/auth/login",
            json={"email": TEST_EMAIL, "password": TEST_PASSWORD},
            headers=APP_HEADER,
        )
        self.assertEqual(response.status_code, 200, response.text)

    def create_inspection(self) -> str:
        response = self.client.post(
            "/api/inspections", json={"area_id": "receiving"}, headers=APP_HEADER
        )
        self.assertEqual(response.status_code, 201, response.text)
        self.assertIsNone(response.json()["description"])
        return response.json()["id"]

    def test_profile_credentials_persist_and_keep_inspections(self) -> None:
        profile_path = "/api/auth/profile"
        password_path = "/api/auth/password"
        updated_email = "helena@example.test"
        updated_password = "a-new-demo-password"
        profile = {
            "first_name": "Helena",
            "last_name": "Ramos",
            "email": updated_email,
        }

        self.assertEqual(self.client.patch(profile_path, json=profile, headers=APP_HEADER).status_code, 401)
        self.login(self.client)
        inspection_id = self.create_inspection()
        self.assertEqual(self.client.patch(profile_path, json=profile).status_code, 403)
        self.assertEqual(self.client.patch(profile_path, json=profile, headers=APP_HEADER).status_code, 422)

        with TestClient(create_app(self.settings)) as other:
            self.login(other)
            changed = self.client.patch(
                profile_path, json={**profile, "current_password": TEST_PASSWORD}, headers=APP_HEADER
            )
            self.assertEqual(changed.status_code, 200, changed.text)
            self.assertEqual(changed.json(), profile)
            self.assertEqual(other.get("/api/auth/me").status_code, 401)

        self.assertEqual(self.client.get("/api/auth/me").json(), profile)
        self.assertEqual(self.client.get(f"/api/inspections/{inspection_id}").status_code, 200)

        localized = self.client.put(
            password_path,
            json={"current_password": "incorrect-password", "new_password": updated_password},
            headers={**APP_HEADER, "Accept-Language": "en-US"},
        )
        self.assertEqual(localized.status_code, 422)
        self.assertEqual(localized.json()["detail"], "The current password is incorrect.")

        for current, new in (
            ("incorrect-password", updated_password),
            (TEST_PASSWORD, TEST_PASSWORD),
        ):
            response = self.client.put(
                password_path, json={"current_password": current, "new_password": new}, headers=APP_HEADER
            )
            self.assertEqual(response.status_code, 422, response.text)
        short_password = self.client.put(
            password_path,
            json={"current_password": TEST_PASSWORD, "new_password": "hidden123"},
            headers=APP_HEADER,
        )
        self.assertEqual(short_password.status_code, 422)
        self.assertNotIn("hidden123", short_password.text)

        with TestClient(create_app(self.settings)) as other:
            logged_in = other.post(
                "/api/auth/login", json={"email": updated_email, "password": TEST_PASSWORD}, headers=APP_HEADER
            )
            self.assertEqual(logged_in.status_code, 200, logged_in.text)
            changed = self.client.put(
                password_path,
                json={"current_password": TEST_PASSWORD, "new_password": updated_password},
                headers=APP_HEADER,
            )
            self.assertEqual(changed.status_code, 204, changed.text)
            self.assertEqual(other.get("/api/auth/me").status_code, 401)

        self.assertEqual(self.client.get("/api/auth/me").json(), profile)
        with TestClient(create_app(self.settings)) as restarted:
            for email, password in ((TEST_EMAIL, updated_password), (updated_email, TEST_PASSWORD)):
                response = restarted.post(
                    "/api/auth/login", json={"email": email, "password": password}, headers=APP_HEADER
                )
                self.assertEqual(response.status_code, 401)
            response = restarted.post(
                "/api/auth/login",
                json={"email": updated_email, "password": updated_password},
                headers=APP_HEADER,
            )
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json(), profile)
            self.assertEqual(restarted.get(f"/api/inspections/{inspection_id}").status_code, 200)

    def upload_photo(self, inspection_id: str) -> str:
        buffer = BytesIO()
        image = Image.new("RGB", (10, 20))
        exif = image.getexif()
        exif[274] = 6
        image.save(buffer, format="JPEG", exif=exif)
        response = self.client.post(
            f"/api/inspections/{inspection_id}/photos",
            files={"photo": ("evidence.jpg", buffer.getvalue(), "image/jpeg")},
            headers=APP_HEADER,
        )
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual((response.json()["width"], response.json()["height"]), (20, 10))
        return response.json()["id"]

    def test_inspection_persists_and_photo_is_private(self) -> None:
        self.assertEqual(self.client.get("/api/inspections").status_code, 401)
        self.login(self.client)
        self.assertEqual(self.client.post("/api/inspections", json={"area_id": "receiving"}).status_code, 403)
        invalid = self.client.post("/api/inspections", json={"area_id": "unknown"}, headers=APP_HEADER)
        self.assertEqual(invalid.status_code, 422)
        inspection_id = self.create_inspection()
        photo_id = self.upload_photo(inspection_id)
        invalid_photo = self.client.post(
            f"/api/inspections/{inspection_id}/photos",
            files={"photo": ("fake.jpg", b"not an image", "image/jpeg")},
            headers=APP_HEADER,
        )
        self.assertEqual(invalid_photo.status_code, 415)

        # A second application instance simulates restart and a new device session.
        with TestClient(create_app(self.settings)) as second_client:
            self.assertEqual(second_client.get(f"/api/photos/{photo_id}").status_code, 401)
            self.login(second_client)
            detail = second_client.get(f"/api/inspections/{inspection_id}")
            self.assertEqual(detail.status_code, 200)
            self.assertEqual(detail.json()["photos"][0]["id"], photo_id)
            photo = second_client.get(f"/api/photos/{photo_id}")
            self.assertEqual(photo.status_code, 200)
            with Image.open(BytesIO(photo.content)) as normalized:
                self.assertEqual(normalized.size, (20, 10))
                self.assertFalse(normalized.getexif())

        self.assertFalse(self.settings.log_dir.exists())

    def test_gemini_access_denial_keeps_photo_available(self) -> None:
        self.settings.gemini_api_key = SecretStr("test-only-key")
        self.login(self.client)
        photo_id = self.upload_photo(self.create_inspection())
        path = f"/api/photos/{photo_id}"

        for provider_message, expected_detail in (
            (
                "The Gemini API free tier is not available for this project.",
                "no tiene acceso al nivel gratuito",
            ),
            ("Permission denied for this API key.", "Revisa la clave y los permisos"),
        ):
            with self.subTest(provider_message=provider_message):
                provider_error = ClientError(
                    403, {"error": {"status": "PERMISSION_DENIED", "message": provider_message}}
                )
                with patch("app.services.gemini.vision.genai.Client") as client:
                    models = client.return_value.__enter__.return_value.models
                    models.generate_content.side_effect = provider_error
                    response = self.client.post(f"{path}/analyze", headers=APP_HEADER)

                self.assertEqual(response.status_code, 503, response.text)
                self.assertIn(expected_detail, response.json()["detail"])
                self.assertNotIn(provider_message, response.json()["detail"])

        self.assertEqual(self.client.get(path).status_code, 200)
        analysis = self.client.get(f"{path}/analysis")
        self.assertEqual(analysis.status_code, 200)
        self.assertIsNone(analysis.json())

        entries = []
        for file in self.settings.log_dir.glob("*/*.json"):
            entry = json.loads(file.read_text(encoding="utf-8"))
            timestamp = datetime.fromisoformat(entry["timestamp"])
            self.assertEqual(file.parent.name, timestamp.date().isoformat())
            self.assertEqual(timestamp.utcoffset().total_seconds(), 0)
            self.assertEqual(entry["route"], "/api/photos/{photo_id}/analyze")
            self.assertEqual(entry["method"], "POST")
            self.assertEqual(entry["status_code"], 503)
            self.assertEqual(entry["provider_status"], 403)
            self.assertEqual(entry["cause_type"], "ClientError")
            entries.append(entry["reason"])
        self.assertCountEqual(entries, ["gemini_free_tier_unavailable", "gemini_access_denied"])

    def test_unexpected_error_logs_code_location_without_sensitive_text(self) -> None:
        with TestClient(create_app(self.settings), raise_server_exceptions=False) as client:
            self.login(client)
            with patch(
                "app.api.v1.routers.inspections.select",
                side_effect=RuntimeError("private exception text"),
            ):
                response = client.get("/api/inspections/catalog")

        self.assertEqual(response.status_code, 500)
        self.assertNotIn("private exception text", response.text)
        file, = self.settings.log_dir.glob("*/*.json")
        content = file.read_text(encoding="utf-8")
        self.assertNotIn("private exception text", content)
        entry = json.loads(content)
        self.assertEqual(entry["reason"], "unexpected_error")
        self.assertEqual(entry["exception_type"], "RuntimeError")
        self.assertEqual(entry["route"], "/api/inspections/catalog")
        self.assertTrue(
            any(frame["function"] == "read_catalog" for frame in entry["traceback"])
        )

    def test_analysis_retry_and_human_review(self) -> None:
        self.login(self.client)
        photo_id = self.upload_photo(self.create_inspection())
        path = f"/api/photos/{photo_id}/analyze"
        self.assertEqual(self.client.post(path, headers=APP_HEADER).status_code, 503)

        result = VisionResult.model_validate({
            "image_quality": "adequate",
            "summary": "Test fixture",
            "hazards": [{
                "title": "Possible obstruction",
                "category": "FIRE",
                "observation": "Boxes in front of a door",
                "inference": "Access may be obstructed",
                "box_2d": [200, 100, 700, 900],
                "suggested_priority": "high",
                "evidence_quality": "clear",
                "possible_consequences": [],
            }],
            "additional_evidence_required": [],
            "limitations": [],
        })
        # Only the provider boundary is mocked. The API and database are real.
        with patch("app.services.gemini.vision.analyze_photo", return_value=result) as provider:
            response = self.client.post(path, headers=APP_HEADER)
            self.assertEqual(response.status_code, 200, response.text)
            finding = response.json()["findings"][0]
            self.assertEqual(finding["status"], "DRAFT")
            self.assertEqual(self.client.post(path, headers=APP_HEADER).json(), response.json())
            provider.assert_called_once()

        review_path = f"/api/findings/{finding['id']}"
        details = result.hazards[0].model_dump(
            include={"title", "category", "observation", "inference", "box_2d"}
        )
        bad_details = {**details, "box_2d": [700, 100, 200, 900]}
        invalid = self.client.patch(
            review_path, json={"decision": "confirm", "details": bad_details}, headers=APP_HEADER
        )
        self.assertEqual(invalid.status_code, 422)
        details["title"] = "Reviewed by the specialist"
        review = self.client.patch(
            review_path, json={"decision": "confirm", "details": details}, headers=APP_HEADER
        )
        self.assertEqual(review.status_code, 200, review.text)
        self.assertEqual(review.json()["status"], "OPEN")
        self.assertEqual(review.json()["review"]["title"], details["title"])
        self.assertEqual(review.json()["suggestion"]["title"], result.hazards[0].title)
        stale = self.client.patch(
            review_path, json={"decision": "dismiss", "details": details}, headers=APP_HEADER
        )
        self.assertEqual(stale.status_code, 409)

    def test_dashboard_counts_detections_and_measures_approved_closure(self) -> None:
        self.assertEqual(self.client.get("/api/dashboard/alerts").status_code, 401)
        self.assertEqual(self.client.get("/api/dashboard/photos").status_code, 401)
        self.login(self.client)
        inspection_id = self.create_inspection()
        original = self.upload_photo(inspection_id)
        evidence = self.upload_photo(inspection_id)
        older_photo = self.upload_photo(self.create_inspection())
        hazard = {
            "title": "Obstruction",
            "category": "FIRE",
            "observation": "Boxes near a door",
            "inference": "Passage may be blocked",
            "box_2d": None,
        }
        result = VisionResult.model_validate({
            "image_quality": "adequate",
            "summary": "Test fixture",
            "hazards": [{
                **hazard,
                "suggested_priority": "high",
                "evidence_quality": "clear",
                "possible_consequences": [],
            }],
            "additional_evidence_required": [],
            "limitations": [],
        })
        with patch("app.services.gemini.vision.analyze_photo", return_value=result):
            draft = self.client.post(f"/api/photos/{original}/analyze", headers=APP_HEADER)
            legacy = self.client.post(f"/api/photos/{older_photo}/analyze", headers=APP_HEADER)
        self.assertEqual(draft.status_code, 200, draft.text)
        self.assertEqual(legacy.status_code, 200, legacy.text)
        with self.client.app.state.engine.begin() as connection:
            connection.execute(
                update(VisionAnalysis)
                .where(VisionAnalysis.photo_id == UUID(original))
                .values(detected_at=datetime(2026, 11, 23, 5))
            )
            connection.execute(
                update(VisionAnalysis).where(VisionAnalysis.photo_id == UUID(older_photo))
                .values(detected_at=None)
            )
            connection.execute(
                update(Photo).where(Photo.id == UUID(older_photo))
                .values(created_at=datetime(2026, 11, 23, 4, 59, 59))
            )
        close = f"/api/findings/{draft.json()['findings'][0]['id']}"
        approved = {"evidence_photo_id": evidence, "evidence_approved": True}
        self.assertEqual(
            self.client.post(f"{close}/close", json=approved, headers=APP_HEADER).status_code, 409
        )
        review = self.client.patch(
            close, json={"decision": "confirm", "details": hazard}, headers=APP_HEADER
        )
        self.assertEqual(review.status_code, 200, review.text)
        for invalid in (
            {**approved, "evidence_photo_id": original},
            {**approved, "evidence_photo_id": older_photo},
            {**approved, "evidence_approved": False},
        ):
            response = self.client.post(f"{close}/close", json=invalid, headers=APP_HEADER)
            self.assertEqual(response.status_code, 422, response.text)

        with patch("app.api.v1.routers.findings.utc_now", return_value=datetime(2026, 11, 24, 7)):
            resolved = self.client.post(f"{close}/close", json=approved, headers=APP_HEADER)
        self.assertEqual(resolved.status_code, 200, resolved.text)
        self.assertEqual(resolved.json()["status"], "CLOSED")
        self.assertEqual(resolved.json()["resolution"]["evidence_photo_id"], evidence)
        retry = self.client.post(f"{close}/close", json=approved, headers=APP_HEADER)
        self.assertEqual(retry.json(), resolved.json())
        reloaded = self.client.get(f"/api/photos/{original}/analysis")
        self.assertEqual(reloaded.json()["findings"][0], resolved.json())

        with patch("app.api.v1.routers.dashboard.datetime", wraps=datetime) as clock:
            clock.now.return_value = datetime(2026, 11, 28, 12)
            for period, alerts, bucket_count, first_detection_date in (
                ("week", 1, 7, date(2026, 11, 23)),
                ("month", 2, 30, date(2026, 11, 23)),
                ("year", 2, 12, date(2026, 11, 1)),
            ):
                with self.subTest(period=period):
                    response = self.client.get(f"/api/dashboard/alerts?period={period}")
                    self.assertEqual(response.status_code, 200, response.text)
                    summary = response.json()
                    self.assertEqual(summary["alerts"], alerts)
                    self.assertEqual(summary["resolved"], 1)
                    self.assertEqual(summary["average_resolution_seconds"], 26 * 60 * 60)
                    self.assertEqual(len(summary["buckets"]), bucket_count)
                    closed_bucket, = [bucket for bucket in summary["buckets"] if bucket["resolved"]]
                    self.assertEqual(closed_bucket["date"], first_detection_date.isoformat())
        recent = self.client.get("/api/dashboard/photos")
        self.assertEqual(recent.status_code, 200, recent.text)
        self.assertEqual(
            {photo["id"] for photo in recent.json()}, {original, evidence, older_photo}
        )

    def test_existing_database_gains_detection_timestamp_on_startup(self) -> None:
        with self.client.app.state.engine.begin() as connection:
            connection.exec_driver_sql("ALTER TABLE vision_analyses DROP COLUMN detected_at")
        with TestClient(create_app(self.settings)) as client:
            self.login(client)
            result = client.get("/api/dashboard/alerts")
            self.assertEqual(result.status_code, 200, result.text)
            self.assertEqual(result.json()["alerts"], 0)
