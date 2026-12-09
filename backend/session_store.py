from __future__ import annotations

import asyncio
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

import aiosqlite

from backend.security import get_session_ttl_seconds

DEFAULT_SESSION_DB_PATH = Path(__file__).resolve().parent / "sessions.db"


class SessionStore:
    def __init__(self, db_path: Optional[Path] = None) -> None:
        configured = os.getenv("SESSION_DB_PATH") or os.getenv("DATABASE_PATH")
        self.db_path = db_path or Path(configured or str(DEFAULT_SESSION_DB_PATH))
        self._sqlite_ready = False
        self._sqlite_lock = asyncio.Lock()
        self._mongo_indexed = False

    def _get_collection(self):
        try:
            from backend.db import get_mongo_db

            db = get_mongo_db()
            if db is not None:
                return db["sessions"]
        except Exception:
            pass
        return None

    async def _ensure_mongo_index(self, collection: Any) -> None:
        if self._mongo_indexed:
            return
        try:
            await collection.create_index("expires_at", expireAfterSeconds=0)
            await collection.create_index("submission_id", sparse=True)
            self._mongo_indexed = True
        except Exception:
            self._mongo_indexed = False

    async def _sqlite_init(self) -> None:
        if self._sqlite_ready:
            return
        async with self._sqlite_lock:
            if self._sqlite_ready:
                return
            self.db_path.parent.mkdir(parents=True, exist_ok=True)
            async with aiosqlite.connect(self.db_path) as db:
                await db.execute(
                    """
                    CREATE TABLE IF NOT EXISTS sessions (
                        session_id TEXT PRIMARY KEY,
                        updated_at REAL NOT NULL,
                        expires_at REAL NOT NULL,
                        submission_id TEXT,
                        tracking_token_hash TEXT,
                        data TEXT NOT NULL
                    )
                    """
                )
                await db.execute(
                    "CREATE INDEX IF NOT EXISTS idx_sessions_submission ON sessions(submission_id)"
                )
                await db.execute(
                    "CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at)"
                )
                await db.commit()
            self._sqlite_ready = True

    async def save(self, state: Any) -> None:
        now = time.time()
        expires_at_ts = now + get_session_ttl_seconds()
        data = state.to_storage_dict()
        collection = self._get_collection()
        if collection is not None:
            try:
                await self._ensure_mongo_index(collection)
                await collection.update_one(
                    {"_id": state.session_id},
                    {
                        "$set": {
                            "session_id": state.session_id,
                            "updated_at": now,
                            "expires_at": datetime.fromtimestamp(expires_at_ts, tz=timezone.utc),
                            "submission_id": state.submission_id,
                            "tracking_token_hash": state.tracking_token_hash,
                            "data": data,
                        }
                    },
                    upsert=True,
                )
                return
            except Exception as exc:
                print(f"MongoDB session save error (falling back to SQLite): {exc}")
                try:
                    from backend.db import mark_mongo_unavailable

                    mark_mongo_unavailable()
                except Exception:
                    pass

        await self._sqlite_init()
        payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute(
                """
                INSERT INTO sessions (session_id, updated_at, expires_at, submission_id, tracking_token_hash, data)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(session_id) DO UPDATE SET
                    updated_at=excluded.updated_at,
                    expires_at=excluded.expires_at,
                    submission_id=excluded.submission_id,
                    tracking_token_hash=excluded.tracking_token_hash,
                    data=excluded.data
                """,
                (
                    state.session_id,
                    now,
                    expires_at_ts,
                    state.submission_id,
                    state.tracking_token_hash,
                    payload,
                ),
            )
            await db.commit()

    async def load(self, session_id: str) -> Optional[Dict[str, Any]]:
        collection = self._get_collection()
        if collection is not None:
            try:
                doc = await collection.find_one({"_id": session_id})
                if doc is not None:
                    data = doc.get("data")
                    if isinstance(data, dict):
                        return data
            except Exception as exc:
                print(f"MongoDB session load error (falling back): {exc}")
                try:
                    from backend.db import mark_mongo_unavailable

                    mark_mongo_unavailable()
                except Exception:
                    pass

        await self._sqlite_init()
        async with aiosqlite.connect(self.db_path) as db:
            cursor = await db.execute(
                "SELECT data, expires_at FROM sessions WHERE session_id = ?",
                (session_id,),
            )
            row = await cursor.fetchone()
            if row is None:
                return None
            data_json, expires_at = row
            if float(expires_at) < time.time():
                await db.execute("DELETE FROM sessions WHERE session_id = ?", (session_id,))
                await db.commit()
                return None
            try:
                data = json.loads(data_json)
            except json.JSONDecodeError:
                return None
            return data if isinstance(data, dict) else None

    async def find_by_reference(self, reference_id: str) -> Optional[Dict[str, Any]]:
        collection = self._get_collection()
        if collection is not None:
            try:
                doc = await collection.find_one({"submission_id": reference_id})
                if doc is not None and isinstance(doc.get("data"), dict):
                    return doc["data"]
            except Exception as exc:
                print(f"MongoDB session lookup error (falling back): {exc}")
                try:
                    from backend.db import mark_mongo_unavailable

                    mark_mongo_unavailable()
                except Exception:
                    pass

        await self._sqlite_init()
        async with aiosqlite.connect(self.db_path) as db:
            cursor = await db.execute(
                "SELECT data, expires_at FROM sessions WHERE submission_id = ? LIMIT 1",
                (reference_id,),
            )
            row = await cursor.fetchone()
            if row is None:
                return None
            data_json, expires_at = row
            if float(expires_at) < time.time():
                return None
            try:
                data = json.loads(data_json)
            except json.JSONDecodeError:
                return None
            return data if isinstance(data, dict) else None

    async def delete(self, session_id: str) -> None:
        collection = self._get_collection()
        if collection is not None:
            try:
                await collection.delete_one({"_id": session_id})
            except Exception:
                pass
        await self._sqlite_init()
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute("DELETE FROM sessions WHERE session_id = ?", (session_id,))
            await db.commit()

    async def purge_expired(self) -> int:
        now = time.time()
        removed = 0
        collection = self._get_collection()
        if collection is not None:
            try:
                result = await collection.delete_many(
                    {"expires_at": {"$lt": datetime.fromtimestamp(now, tz=timezone.utc)}}
                )
                removed += int(getattr(result, "deleted_count", 0) or 0)
            except Exception:
                pass
        await self._sqlite_init()
        async with aiosqlite.connect(self.db_path) as db:
            cursor = await db.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
            removed += int(cursor.rowcount or 0)
            await db.commit()
        return removed

    async def health(self) -> Dict[str, Any]:
        collection = self._get_collection()
        if collection is not None:
            return {"backend": "mongodb", "ready": True}
        try:
            await self._sqlite_init()
            return {"backend": "sqlite", "ready": True}
        except Exception as exc:
            return {"backend": "unavailable", "ready": False, "error": str(exc)}


session_store = SessionStore()
