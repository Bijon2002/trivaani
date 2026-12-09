import io
import json

import pytest
from httpx import AsyncClient, ASGITransport
from PIL import Image

from backend.main import app

BASE = "http://test"
ALLOWED_ORIGIN = "http://localhost:5173"


def sample_field_value(field):
    if field.get("type") == "select" and field.get("options"):
        return field["options"][0]
    if field.get("type") == "date":
        return "1995-05-12"
    if field.get("type") == "tel":
        return "0771234567"
    if "nic" in field["id"].lower():
        return "199512345678"
    return "Sample Value"


def make_png_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (400, 250), color=(230, 235, 240)).save(buffer, format="PNG")
    return buffer.getvalue()


async def create_session(ac: AsyncClient, language: str = "en"):
    response = await ac.post(
        "/api/session",
        json={
            "consent": True,
            "service_id": "birth_certificate",
            "language": language,
        },
    )
    assert response.status_code == 200
    data = response.json()
    return data, {"X-Session-Token": data["session_token"]}


async def fill_required_fields(ac: AsyncClient, sid: str, headers):
    config = (await ac.get("/api/services/birth_certificate")).json()
    for field in config["fields"]:
        if not field.get("required"):
            continue
        response = await ac.post(
            f"/api/session/{sid}/field",
            headers=headers,
            json={
                "field_id": field["id"],
                "value": sample_field_value(field),
                "source": "manual",
            },
        )
        assert response.status_code == 200, response.text


@pytest.mark.asyncio
async def test_health_check_endpoint():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url=BASE) as ac:
        response = await ac.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "DEGRADED"
    assert data["dependencies"]["storage_backend"] == "sqlite"
    assert data["dependencies"]["storage_ready"] is True


@pytest.mark.asyncio
async def test_get_services_endpoint_is_scope_locked():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url=BASE) as ac:
        response = await ac.get("/api/services")
    assert response.status_code == 200
    services = response.json()["services"]
    ids = [s["service_id"] for s in services]
    assert ids == ["birth_certificate", "illustrative_water_connection"]


@pytest.mark.asyncio
async def test_get_service_detail():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url=BASE) as ac:
        response = await ac.get("/api/services/birth_certificate")
    assert response.status_code == 200
    assert response.json()["service_id"] == "birth_certificate"


@pytest.mark.asyncio
async def test_session_requires_consent():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url=BASE) as ac:
        response = await ac.post(
            "/api/session",
            json={
                "consent": False,
                "service_id": "birth_certificate",
                "language": "en",
            },
        )
        assert response.status_code == 400

        response = await ac.post(
            "/api/session",
            json={"service_id": "birth_certificate", "language": "en"},
        )
        assert response.status_code == 400


@pytest.mark.asyncio
async def test_protected_routes_require_session_token():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url=BASE) as ac:
        data, headers = await create_session(ac)
        sid = data["session_id"]

        response = await ac.post(
            f"/api/session/{sid}/field",
            json={"field_id": "child_full_name", "value": "Anura Kumara"},
        )
        assert response.status_code == 401

        response = await ac.get(f"/api/session/{sid}", headers=headers)
        assert response.status_code == 200
        assert response.json()["session_id"] == sid


@pytest.mark.asyncio
async def test_field_validation_rejects_invalid_values():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url=BASE) as ac:
        data, headers = await create_session(ac)
        sid = data["session_id"]

        response = await ac.post(
            f"/api/session/{sid}/field",
            headers=headers,
            json={
                "field_id": "date_of_birth",
                "value": "not-a-date",
                "source": "manual",
            },
        )
        assert response.status_code == 422
        assert "YYYY-MM-DD" in response.json()["detail"]

        response = await ac.post(
            f"/api/session/{sid}/field",
            headers=headers,
            json={
                "field_id": "birth_district",
                "value": "Not A Real District",
                "source": "manual",
            },
        )
        assert response.status_code == 422


@pytest.mark.asyncio
async def test_document_preview_apply_and_discard():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url=BASE) as ac:
        data, headers = await create_session(ac)
        sid = data["session_id"]

        preview = await ac.post(
            f"/api/session/{sid}/document",
            headers=headers,
            data={"doc_type": "applicant_nic", "apply": "false"},
            files={"file": ("nic.png", make_png_bytes(), "image/png")},
        )
        assert preview.status_code == 200, preview.text
        preview_body = preview.json()
        assert preview_body["status"] == "PREVIEW"
        assert preview_body["extracted_fields"]["applicant_nic"] == "199512345678"
        assert "applicant_nic" not in preview_body["state"]["form_data"]
        assert "applicant_nic" not in preview_body["state"]["uploaded_documents"]

        applied = await ac.post(
            f"/api/session/{sid}/document/apply",
            headers=headers,
            json={"doc_type": "applicant_nic", "field_ids": ["applicant_nic"]},
        )
        assert applied.status_code == 200, applied.text
        applied_body = applied.json()
        assert applied_body["state"]["form_data"]["applicant_nic"]["value"] == "199512345678"
        assert "applicant_nic" in applied_body["state"]["uploaded_documents"]

        fresh_data, fresh_headers = await create_session(ac)
        fresh_sid = fresh_data["session_id"]
        second_preview = await ac.post(
            f"/api/session/{fresh_sid}/document",
            headers=fresh_headers,
            data={"doc_type": "applicant_nic", "apply": "false"},
            files={"file": ("nic.png", make_png_bytes(), "image/png")},
        )
        assert second_preview.status_code == 200, second_preview.text

        discarded = await ac.post(
            f"/api/session/{fresh_sid}/document/discard",
            headers=fresh_headers,
            json={"doc_type": "applicant_nic"},
        )
        assert discarded.status_code == 200, discarded.text
        assert "applicant_nic" not in discarded.json()["state"]["uploaded_documents"]
        assert "applicant_nic" not in discarded.json()["state"]["form_data"]


@pytest.mark.asyncio
async def test_submit_confirm_track_and_audit_flow():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url=BASE) as ac:
        data, headers = await create_session(ac)
        sid = data["session_id"]

        await fill_required_fields(ac, sid, headers)

        upload = await ac.post(
            f"/api/session/{sid}/document",
            headers=headers,
            data={"doc_type": "applicant_nic"},
            files={"file": ("nic.png", make_png_bytes(), "image/png")},
        )
        assert upload.status_code == 200, upload.text
        assert upload.json()["extracted_fields"]["applicant_nic"] == "199512345678"

        blocked = await ac.post(f"/api/session/{sid}/submit", headers=headers)
        assert blocked.status_code == 403
        assert "confirmation is required" in blocked.json()["detail"]

        confirm = await ac.post(f"/api/session/{sid}/confirm", headers=headers)
        assert confirm.status_code == 200
        assert confirm.json()["state"]["confirmed"] is True

        audit = await ac.get(f"/api/session/{sid}/audit", headers=headers)
        assert audit.status_code == 200
        events = audit.json()["events"]
        assert len(events) >= 3
        serialized = json.dumps(events)
        assert "199512345678" not in serialized
        assert "Sample Value" not in serialized
        assert "Anura" not in serialized

        submitted = await ac.post(f"/api/session/{sid}/submit", headers=headers)
        assert submitted.status_code == 200, submitted.text
        body = submitted.json()
        assert body["submission_id"].startswith("TRIV-")
        assert body["tracking_token"]
        tracking_token = body["tracking_token"]

        no_token = await ac.get(f"/api/track/{body['submission_id']}")
        assert no_token.status_code == 404

        wrong_token = await ac.get(
            f"/api/track/{body['submission_id']}",
            headers={"X-Tracking-Token": "wrong-token"},
        )
        assert wrong_token.status_code == 404

        tracked = await ac.get(
            f"/api/track/{body['submission_id']}",
            headers={"X-Tracking-Token": tracking_token},
        )
        assert tracked.status_code == 200
        assert tracked.json()["found"] is True
        assert tracked.json()["submitted"] is True
        assert tracked.json()["status"] == "SUBMITTED"

        replay = await ac.post(f"/api/session/{sid}/submit", headers=headers)
        assert replay.status_code == 200
        assert replay.json()["result"]["idempotent"] is True


@pytest.mark.asyncio
async def test_submitted_session_is_immutable():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url=BASE) as ac:
        data, headers = await create_session(ac)
        sid = data["session_id"]
        await fill_required_fields(ac, sid, headers)
        await ac.post(
            f"/api/session/{sid}/document",
            headers=headers,
            data={"doc_type": "applicant_nic"},
            files={"file": ("nic.png", make_png_bytes(), "image/png")},
        )
        await ac.post(f"/api/session/{sid}/confirm", headers=headers)
        submitted = await ac.post(f"/api/session/{sid}/submit", headers=headers)
        assert submitted.status_code == 200

        updated = await ac.post(
            f"/api/session/{sid}/field",
            headers=headers,
            json={
                "field_id": "child_full_name",
                "value": "Changed Name",
                "source": "manual",
            },
        )
        assert updated.status_code == 422


@pytest.mark.asyncio
async def test_cors_allows_only_known_origins():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url=BASE) as ac:
        evil = await ac.options(
            "/api/services",
            headers={
                "Origin": "https://evil.example",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert evil.headers.get("access-control-allow-origin") != "https://evil.example"

        allowed = await ac.options(
            "/api/services",
            headers={
                "Origin": ALLOWED_ORIGIN,
                "Access-Control-Request-Method": "GET",
            },
        )
        assert allowed.headers.get("access-control-allow-origin") == ALLOWED_ORIGIN
