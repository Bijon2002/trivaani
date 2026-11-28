"""
MongoDB connection manager for Trivaani.
Uses motor (async driver). Falls back gracefully if URI is not set.
"""
import os
import time
from typing import Optional

_client = None
_db = None
_mongo_failed_until: float = 0.0

def get_mongo_client():
    """Return cached motor AsyncIOMotorClient, or None if not configured or temporarily unreachable."""
    global _client, _mongo_failed_until
    if time.time() < _mongo_failed_until:
        return None
    uri = os.getenv("MONGODB_URI", "")
    if not uri or uri.startswith("mongodb+srv://<"):
        return None
    if _client is None:
        try:
            from motor.motor_asyncio import AsyncIOMotorClient
            _client = AsyncIOMotorClient(uri, serverSelectionTimeoutMS=1500, connectTimeoutMS=1500)
        except Exception as e:
            print(f"MongoDB connect error: {e}")
            _mongo_failed_until = time.time() + 60.0
            return None
    return _client

def mark_mongo_unavailable():
    """Back off MongoDB attempts for 60s after a connection/TLS failure so requests stay instant."""
    global _mongo_failed_until
    _mongo_failed_until = time.time() + 60.0

def get_mongo_db():
    """Return the trivaani database handle, or None."""
    global _db
    client = get_mongo_client()
    if client is None:
        return None
    if _db is None:
        db_name = os.getenv("MONGODB_DB", "trivaani")
        _db = client[db_name]
    return _db
