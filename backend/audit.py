"""
Audit logger: writes to MongoDB Atlas when available, falls back to SQLite.
This keeps tests working without a live MongoDB connection.
"""
import aiosqlite
import json
import os
import time
from pathlib import Path
from typing import Dict, Any, List, Optional
from backend.guardrails import redact_sensitive_text

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "audit.db"


class AuditLogger:
    def __init__(self, db_path: Optional[Path] = None):
        self.db_path = db_path or Path(os.getenv("DATABASE_PATH", str(DEFAULT_DB_PATH)))

    # ------------------------------------------------------------------
    # MongoDB helpers
    # ------------------------------------------------------------------
    def _get_collection(self):
        """Return MongoDB audit_events collection or None."""
        try:
            from backend.db import get_mongo_db
            db = get_mongo_db()
            if db is not None:
                return db["audit_events"]
        except Exception:
            pass
        return None

    # ------------------------------------------------------------------
    # SQLite helpers (fallback / tests)
    # ------------------------------------------------------------------
    async def _sqlite_init(self) -> None:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute("""
                CREATE TABLE IF NOT EXISTS audit_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp REAL NOT NULL,
                    session_id TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    actor TEXT NOT NULL,
                    payload TEXT NOT NULL
                )
            """)
            await db.commit()

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------
    async def log_event(
        self,
        session_id: str,
        event_type: str,
        actor: str,
        payload: Dict[str, Any],
    ) -> str:
        payload_str = json.dumps(payload, ensure_ascii=False)
        redacted_payload = redact_sensitive_text(payload_str)
        now = time.time()
        doc = {
            "timestamp": now,
            "session_id": session_id,
            "event_type": event_type,
            "actor": actor,
            "payload": json.loads(redacted_payload),
        }

        col = self._get_collection()
        if col is not None:
            try:
                result = await col.insert_one(doc)
                return str(result.inserted_id)
            except Exception as e:
                print(f"MongoDB log_event error (falling back to SQLite): {e}")
                try:
                    from backend.db import mark_mongo_unavailable
                    mark_mongo_unavailable()
                except Exception:
                    pass

        # SQLite fallback
        await self._sqlite_init()
        async with aiosqlite.connect(self.db_path) as db:
            cursor = await db.execute(
                "INSERT INTO audit_events (timestamp, session_id, event_type, actor, payload) VALUES (?, ?, ?, ?, ?)",
                (now, session_id, event_type, actor, redacted_payload),
            )
            await db.commit()
            return str(cursor.lastrowid or 0)

    async def get_session_events(self, session_id: str) -> List[Dict[str, Any]]:
        col = self._get_collection()
        if col is not None:
            try:
                cursor = col.find({"session_id": session_id}).sort("timestamp", 1)
                events = []
                async for doc in cursor:
                    doc["id"] = str(doc.pop("_id"))
                    events.append(doc)
                return events
            except Exception as e:
                print(f"MongoDB get_session_events error (falling back): {e}")
                try:
                    from backend.db import mark_mongo_unavailable
                    mark_mongo_unavailable()
                except Exception:
                    pass

        # SQLite fallback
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


audit_logger = AuditLogger()
