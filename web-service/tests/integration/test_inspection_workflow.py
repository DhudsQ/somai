import json
from contextlib import ExitStack
from datetime import datetime
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient
from google.genai.errors import ClientError
from PIL import Image
from pwdlib import PasswordHash
from pydantic import SecretStr

from app.core.config import Settings
from app.main import create_app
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
