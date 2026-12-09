import os
import tempfile
from pathlib import Path

import pytest

TEST_DIR = Path(tempfile.mkdtemp(prefix="trivaani-tests-"))

os.environ["MONGODB_URI"] = ""
os.environ["DATABASE_PATH"] = str(TEST_DIR / "audit.db")
os.environ["SESSION_DB_PATH"] = str(TEST_DIR / "sessions.db")
os.environ["RATE_LIMIT_DISABLED"] = "true"
os.environ["DEMO_MODE"] = "true"
os.environ["GEMINI_API_KEY"] = ""
os.environ["FRONTEND_URL"] = "http://localhost:5173"
os.environ["TRUST_PROXY_HEADERS"] = "false"
os.environ["SESSION_TTL_SECONDS"] = "3600"


@pytest.fixture(autouse=True)
def clean_sessions():
    from backend.main import sessions

    sessions.clear()
    yield
    sessions.clear()


@pytest.fixture
def fill_required():
    def _fill(state):
        for field in state.config.fields:
            if not field.required:
                continue
            if field.type == "select" and field.options:
                value = field.options[0]
            elif field.type == "date":
                value = "1995-05-12"
            elif field.type == "tel":
                value = "0771234567"
            elif "nic" in field.id.lower():
                value = "199512345678"
            else:
                value = "Sample Value"
            state.set_field(field.id, value)

    return _fill
