from __future__ import annotations

import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import aiosqlite

from backend.guardrails import redact_sensitive_text

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "audit.db"

SENSITIVE_KEYS = {
    "value",
    "values",
    "form_data",
    "current_data",
    "extracted_fields",
    "submission_snapshot",
    "confirmation_summary",
    "summary",
    "applicant_nic",
    "nic",
    "phone",
    "address",
    "email",
    "date_of_birth",
    "full_name",
    "filename",
}
SENSITIVE_FRAGMENTS = ("nic", "phone", "address", "birth", "email")


def _sanitize_value(value: Any) -> Any:
    if isinstance(value, dict):
        return sanitize_payload(value)
    if isinstance(value, list):
        return [_sanitize_value(item) for item in value[:20]]
    if isinstance(value, str):
        return redact_sensitive_text(value)
    return value


def sanitize_payload(payload: Dict[str, Any]) -> Dict[str, Any]:
    if not isinstance(payload, dict):
        return {"redacted": True}
    cleaned: Dict[str, Any] = {}
    for key, value in payload.items():
        key_text = str(key)
        key_lower = key_text.lower()
        if key_lower in SENSITIVE_KEYS or any(
            fragment in key_lower for fragment in SENSITIVE_FRAGMENTS
        ):
            if isinstance(value, (dict, list)):
                cleaned[key_text] = {
                    "redacted": True,
                    "item_count": len(value),
                }
            else:
                cleaned[key_text] = "[redacted]"
            continue
        cleaned[key_text] = _sanitize_value(value)
    return cleaned


class AuditLogger:
    def __init__(self, db_path: Optional[Path] = None):
        self.db_path = db_path or Path(os.getenv("DATABASE_PATH", str(DEFAULT_DB_PATH)))
        self._sqlite_ready = False
        self._mongo_indexed = False

    def _get_collection(self):
        try:
            from backend.db import get_mongo_db

            db = get_mongo_db()
            if db is not None:
                return db["audit_events"]
        except Exception:
            pass
        return None

    async def _ensure_mongo_index(self, collection: Any) -> None:
        if self._mongo_indexed:
            return
        try:
            await collection.create_index([("session_id", 1), ("timestamp", 1)])
            await collection.create_index("expires_at", expireAfterSeconds=0)
            self._mongo_indexed = True
        except Exception:
            self._mongo_indexed = False

    async def _sqlite_init(self) -> None:
        if self._sqlite_ready:
            return
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute(
                """
                CREATE TABLE IF NOT EXISTS audit_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp REAL NOT NULL,
                    session_id TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    actor TEXT NOT NULL,
                    payload TEXT NOT NULL
                )
                """
            )
            await db.execute(
                "CREATE INDEX IF NOT EXISTS idx_audit_session ON audit_events(session_id, id)"
            )
            await db.commit()
        self._sqlite_ready = True

    async def log_event(
        self,
        session_id: str,
        event_type: str,
        actor: str,
        payload: Dict[str, Any],
    ) -> str:
        cleaned_payload = sanitize_payload(payload or {})
        payload_str = json.dumps(
            cleaned_payload, ensure_ascii=False, separators=(",", ":"), default=str
        )
        redacted_payload = redact_sensitive_text(payload_str)
        now = time.time()
        retention_days = max(1, int(os.getenv("AUDIT_RETENTION_DAYS", "30")))
        expires_at = datetime.fromtimestamp(
            now + retention_days * 86_400, tz=timezone.utc
        )
        doc = {
            "timestamp": now,
            "expires_at": expires_at,
            "session_id": session_id,
            "event_type": event_type,
            "actor": actor,
            "payload": json.loads(redacted_payload),
        }

        collection = self._get_collection()
        if collection is not None:
            try:
                await self._ensure_mongo_index(collection)
                result = await collection.insert_one(doc)
                return str(result.inserted_id)
            except Exception as exc:
                print(f"MongoDB log_event error (falling back to SQLite): {exc}")
                try:
                    from backend.db import mark_mongo_unavailable

                    mark_mongo_unavailable()
                except Exception:
                    pass

        await self._sqlite_init()
        async with aiosqlite.connect(self.db_path) as db:
            cursor = await db.execute(
                "INSERT INTO audit_events (timestamp, session_id, event_type, actor, payload) VALUES (?, ?, ?, ?, ?)",
                (now, session_id, event_type, actor, redacted_payload),
            )
            await db.commit()
            return str(cursor.lastrowid or 0)

    async def get_session_events(self, session_id: str) -> List[Dict[str, Any]]:
        collection = self._get_collection()
        if collection is not None:
            try:
                cursor = collection.find({"session_id": session_id}).sort("timestamp", 1)
                events = []
                async for doc in cursor:
                    doc["id"] = str(doc.pop("_id"))
                    doc.pop("expires_at", None)
                    events.append(doc)
                return events
            except Exception as exc:
                print(f"MongoDB get_session_events error (falling back): {exc}")
                try:
                    from backend.db import mark_mongo_unavailable

                    mark_mongo_unavailable()
                except Exception:
                    pass

        await self._sqlite_init()
        async with aiosqlite.connect(self.db_path) as db:
            db.row_factory = aiosqlite.Row
            cursor = await db.execute(
                "SELECT id, timestamp, session_id, event_type, actor, payload "
                "FROM audit_events WHERE session_id = ? ORDER BY id ASC",
                (session_id,),
            )
            rows = await cursor.fetchall()
            return [
                {
                    "id": row["id"],
                    "timestamp": row["timestamp"],
                    "session_id": row["session_id"],
                    "event_type": row["event_type"],
                    "actor": row["actor"],
                    "payload": json.loads(row["payload"]),
                }
                for row in rows
            ]

    async def purge_expired(self) -> int:
        retention_days = max(1, int(os.getenv("AUDIT_RETENTION_DAYS", "30")))
        cutoff = time.time() - retention_days * 86_400
        removed = 0
        collection = self._get_collection()
        if collection is not None:
            try:
                result = await collection.delete_many({"timestamp": {"$lt": cutoff}})
                removed += int(getattr(result, "deleted_count", 0) or 0)
            except Exception:
                pass
        await self._sqlite_init()
        async with aiosqlite.connect(self.db_path) as db:
            cursor = await db.execute(
                "DELETE FROM audit_events WHERE timestamp < ?", (cutoff,)
            )
            removed += int(cursor.rowcount or 0)
            await db.commit()
        return removed


audit_logger = AuditLogger()
