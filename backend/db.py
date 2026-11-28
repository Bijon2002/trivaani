"""
MongoDB connection manager for Trivaani.
Uses motor (async driver). Falls back gracefully if URI is not set.
"""
import os
from typing import Optional

_client = None
_db = None

def get_mongo_client():
    """Return cached motor AsyncIOMotorClient, or None if not configured."""
    global _client
    uri = os.getenv("MONGODB_URI", "")
    if not uri or uri.startswith("mongodb+srv://<"):
        return None
    if _client is None:
        try:
            from motor.motor_asyncio import AsyncIOMotorClient
            _client = AsyncIOMotorClient(uri, serverSelectionTimeoutMS=5000)
        except Exception as e:
            print(f"MongoDB connect error: {e}")
            return None
    return _client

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
