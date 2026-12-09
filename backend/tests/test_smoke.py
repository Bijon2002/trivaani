from starlette.testclient import TestClient
from backend.main import app, sessions


def create_demo_session(client: TestClient, language: str = "si"):
    response = client.post(
        "/api/session",
        json={
            "consent": True,
            "service_id": "birth_certificate",
            "language": language,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_walking_skeleton_smoke_flow(monkeypatch):
    """
    Demo path: consent, session token, simulated voice replies, blocked submit,
    explicit confirmation, and successful submission.
    """
    monkeypatch.setenv("GEMINI_API_KEY", "fake_test_key")
    client = TestClient(app)
    session = create_demo_session(client, language="si")
    sid = session["session_id"]
    token = session["session_token"]

    with client.websocket_connect(
        f"/ws/session?session_id={sid}&token={token}&service_id=birth_certificate&language=si"
    ) as websocket:
        init_data = websocket.receive_json()
        assert init_data["type"] == "session_init"
        assert init_data["service_id"] == "birth_certificate"
        assert init_data["language"] == "si"
        assert init_data["state"]["consent_granted"] is True
        assert len(init_data["state"]["missing"]["missing_fields"]) > 0

        state_message = websocket.receive_json()
        assert state_message["type"] == "agent_state"
        assert state_message["state"] == "simulated"

        greeting = websocket.receive_json()
        assert greeting["type"] == "transcript"
        assert greeting["speaker"] == "agent"

        websocket.send_json({"type": "text", "text": "මගේ නම කසුන් පෙරේරා."})
        reply1 = websocket.receive_json()
        assert reply1["type"] == "transcript"
        assert reply1["speaker"] == "agent"
        assert reply1["updated_field"] == "child_full_name"
        assert reply1["state"]["form_data"]["child_full_name"]["value"] == "කසුන් පෙරේරා"

        websocket.send_json(
            {"type": "text", "text": "Birth date is 1995-05-12, district Colombo."}
        )
        reply2 = websocket.receive_json()
        assert reply2["type"] == "transcript"
        assert reply2["updated_field"] == "date_of_birth"
        assert reply2["state"]["form_data"]["date_of_birth"]["value"] == "1995-05-12"
        assert reply2["state"]["form_data"]["birth_district"]["value"] == "Colombo"

        websocket.send_json(
            {"type": "text", "text": "Mother is Sunethra Silva, reason is passport application."}
        )
        reply3 = websocket.receive_json()
        assert reply3["type"] == "confirmation_requested"
        assert reply3["state"]["form_data"]["mother_full_name"]["value"] == "Sunethra Silva"

        websocket.send_json({"type": "submit"})
        blocked = websocket.receive_json()
        assert blocked["type"] == "submit_result"
        assert blocked["result"]["status"] == "BLOCKED"
        assert "confirmation is required" in blocked["result"]["error"]

        sessions[sid].record_document(
            "applicant_nic", {"applicant_nic": "199512345678"}
        )

        websocket.send_json({"type": "confirm"})
        confirmed = websocket.receive_json()
        assert confirmed["type"] == "confirmed"
        assert confirmed["state"]["confirmed"] is True

        websocket.send_json({"type": "submit"})
        submitted = websocket.receive_json()
        assert submitted["type"] == "submit_result"
        assert submitted["result"]["status"] == "SUCCESS"
        assert submitted["result"]["submission_id"].startswith("TRIV-")
        assert submitted["result"]["tracking_token"]

        tracked = client.get(
            f"/api/track/{submitted['result']['submission_id']}",
            headers={"X-Tracking-Token": submitted["result"]["tracking_token"]},
        )
        assert tracked.status_code == 200
        assert tracked.json()["submitted"] is True
