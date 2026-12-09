from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import time
from typing import Dict, List, Optional

from fastapi import HTTPException, Request, WebSocket

DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://trivaani.pages.dev",
]

SESSION_ID_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
ALLOWED_SOURCES = {"voice", "vision", "manual"}
ALLOWED_LANGUAGES = {"en", "si", "ta"}
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}


def env_int(name: str, default: int, minimum: int = 1, maximum: int = 10_000_000) -> int:
    try:
        value = int(os.getenv(name, str(default)))
    except (TypeError, ValueError):
        return default
    return max(minimum, min(maximum, value))


def env_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def get_allowed_origins() -> List[str]:
    origins: List[str] = []
    for origin in DEFAULT_ORIGINS:
        origins.append(origin)
    configured = os.getenv("FRONTEND_URL", "")
    for origin in configured.split(","):
        normalized = origin.strip().rstrip("/")
        if normalized and normalized not in origins:
            origins.append(normalized)
    return origins


def normalize_origin(origin: Optional[str]) -> Optional[str]:
    if not origin:
        return None
    return origin.strip().rstrip("/")


def is_origin_allowed(origin: Optional[str]) -> bool:
    normalized = normalize_origin(origin)
    if normalized is None:
        return True
    allowed = {normalize_origin(item) for item in get_allowed_origins()}
    return normalized in allowed


def validate_session_id(session_id: Optional[str]) -> bool:
    return bool(session_id and SESSION_ID_RE.fullmatch(session_id))


def new_session_id() -> str:
    return f"triv-{secrets.token_hex(8)}"


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def new_tracking_token() -> str:
    return secrets.token_urlsafe(24)


def new_submission_id() -> str:
    return f"TRIV-{secrets.token_hex(4).upper()}"


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def verify_token(token: Optional[str], expected_hash: Optional[str]) -> bool:
    if not token or not expected_hash:
        return False
    return hmac.compare_digest(hash_token(token), expected_hash)


def get_client_ip(request: Request) -> str:
    if env_bool("TRUST_PROXY_HEADERS", False):
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def get_websocket_ip(websocket: WebSocket) -> str:
    if websocket.client and websocket.client.host:
        return websocket.client.host
    return "unknown"


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._events: Dict[str, List[float]] = {}

    def allow(self, key: str, limit: int, window_seconds: int) -> bool:
        now = time.monotonic()
        events = [stamp for stamp in self._events.get(key, []) if now - stamp < window_seconds]
        allowed = len(events) < limit
        if allowed:
            events.append(now)
        self._events[key] = events
        if len(self._events) > 5000:
            self._prune(now, window_seconds)
        return allowed

    def _prune(self, now: float, window_seconds: int) -> None:
        stale = []
        for key, events in self._events.items():
            if not events or now - events[-1] > window_seconds:
                stale.append(key)
        for key in stale:
            self._events.pop(key, None)


rate_limiter = SlidingWindowLimiter()


def rate_limits_enabled() -> bool:
    return not env_bool("RATE_LIMIT_DISABLED", False)


def enforce_rate_limit(request: Request, scope: str, limit: int, window_seconds: int) -> None:
    if not rate_limits_enabled():
        return
    key = f"{scope}:{get_client_ip(request)}"
    if not rate_limiter.allow(key, limit, window_seconds):
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please wait and try again.",
            headers={"Retry-After": str(window_seconds)},
        )


def get_frontend_origin_header() -> str:
    origins = get_allowed_origins()
    return origins[0] if origins else ""


def get_session_ttl_seconds() -> int:
    return env_int("SESSION_TTL_SECONDS", 86_400, minimum=300, maximum=604_800)


def get_max_sessions() -> int:
    return env_int("MAX_SESSIONS", 200, minimum=1, maximum=10_000)


def get_max_upload_bytes() -> int:
    return env_int("MAX_UPLOAD_BYTES", 5 * 1024 * 1024, minimum=1024, maximum=20 * 1024 * 1024)


def get_max_upload_dimension() -> int:
    return env_int("MAX_IMAGE_DIMENSION", 1600, minimum=256, maximum=4096)


def get_max_uploads_per_session() -> int:
    return env_int("MAX_UPLOADS_PER_SESSION", 10, minimum=1, maximum=100)


def get_max_text_length() -> int:
    return env_int("MAX_TEXT_LENGTH", 2000, minimum=100, maximum=10_000)


def get_ocr_min_confidence() -> float:
    raw = os.getenv("OCR_MIN_CONFIDENCE", "0.60")
    try:
        value = float(raw)
    except ValueError:
        return 0.60
    return max(0.0, min(1.0, value))


def is_demo_mode() -> bool:
    return env_bool("DEMO_MODE", False)


def get_consent_policy_version() -> str:
    return os.getenv("CONSENT_POLICY_VERSION", "2026-12-08")
