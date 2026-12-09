from __future__ import annotations

import time
import uuid
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

from backend.config_loader import ServiceConfig, load_service_config
from backend.security import ALLOWED_LANGUAGES, get_session_ttl_seconds
from backend.validation import validate_field_value


class FieldValue(BaseModel):
    value: Any
    source: str = "voice"
    confidence: float = 1.0
    updated_at: float = Field(default_factory=time.time)


class DocumentInfo(BaseModel):
    doc_type: str
    uploaded: bool = True
    verified: bool = True
    extracted_fields: Dict[str, Any] = Field(default_factory=dict)
    confidence: float = 1.0
    notes: str = ""
    uploaded_at: float = Field(default_factory=time.time)


class SessionState:
    def __init__(
        self,
        session_id: Optional[str] = None,
        service_id: str = "birth_certificate",
        language: str = "en",
        session_token_hash: Optional[str] = None,
        consent_granted: bool = False,
    ) -> None:
        self.session_id: str = session_id or str(uuid.uuid4())
        self.service_id: str = service_id
        self.language: str = language if language in ALLOWED_LANGUAGES else "en"
        self.config: ServiceConfig = load_service_config(service_id)
        self.form_data: Dict[str, FieldValue] = {}
        self.uploaded_documents: Dict[str, DocumentInfo] = {}
        self.pending_documents: Dict[str, Dict[str, Any]] = {}
        self.confirmation_requested: bool = False
        self.confirmation_summary: Optional[str] = None
        self.confirmed: bool = False
        self.submitted: bool = False
        self.submission_id: Optional[str] = None
        self.created_at: float = time.time()
        self.updated_at: float = time.time()
        self.confirmed_at: Optional[float] = None
        self.submitted_at: Optional[float] = None
        self.session_token_hash: Optional[str] = session_token_hash
        self.tracking_token_hash: Optional[str] = None
        self.consent_granted: bool = consent_granted
        self.consent_at: Optional[float] = time.time() if consent_granted else None
        self.consent_policy_version: Optional[str] = None
        self.submission_snapshot: Optional[Dict[str, Any]] = None
        self.submission_snapshot_hash: Optional[str] = None

    def _touch(self) -> None:
        self.updated_at = time.time()

    def _reset_confirmation(self) -> None:
        self.confirmed = False
        self.confirmed_at = None
        self.confirmation_requested = False
        self.confirmation_summary = None

    def set_language(self, language: str) -> bool:
        if language not in ALLOWED_LANGUAGES:
            return False
        self.language = language
        self._touch()
        return True

    def set_field(
        self,
        field_id: str,
        value: Any,
        source: str = "voice",
        confidence: float = 1.0,
    ) -> Dict[str, Any]:
        if self.submitted:
            raise ValueError("Application already submitted and is immutable.")
        cleaned_id, cleaned_value = validate_field_value(
            self.config, field_id, value, source
        )
        self._reset_confirmation()
        clamped_confidence = max(0.0, min(1.0, float(confidence)))
        self.form_data[cleaned_id] = FieldValue(
            value=cleaned_value,
            source=source,
            confidence=clamped_confidence,
            updated_at=time.time(),
        )
        self._touch()
        return {
            "field_id": cleaned_id,
            "value": cleaned_value,
            "source": source,
            "confidence": clamped_confidence,
        }

    def record_document(
        self,
        doc_type: str,
        extracted_fields: Dict[str, Any],
        confidence: float = 1.0,
        notes: str = "",
    ) -> Dict[str, Any]:
        if self.submitted:
            raise ValueError("Application already submitted and is immutable.")
        allowed_docs = {doc.doc_type for doc in self.config.required_documents}
        if doc_type not in allowed_docs:
            raise ValueError("Unknown document type for this service.")
        if not isinstance(extracted_fields, dict):
            extracted_fields = {}

        accepted: Dict[str, Any] = {}
        for field_id, value in extracted_fields.items():
            try:
                cleaned_id, cleaned_value = validate_field_value(
                    self.config, field_id, value, "vision"
                )
                accepted[cleaned_id] = cleaned_value
            except ValueError:
                continue

        clamped_confidence = max(0.0, min(1.0, float(confidence)))
        self.uploaded_documents[doc_type] = DocumentInfo(
            doc_type=doc_type,
            uploaded=True,
            verified=True,
            extracted_fields=accepted,
            confidence=clamped_confidence,
            notes=notes[:500],
            uploaded_at=time.time(),
        )
        for field_id, value in accepted.items():
            self.form_data[field_id] = FieldValue(
                value=value,
                source="vision",
                confidence=clamped_confidence,
                updated_at=time.time(),
            )
        self._reset_confirmation()
        self._touch()
        return {
            "doc_type": doc_type,
            "extracted_fields": accepted,
            "confidence": clamped_confidence,
        }

    def get_missing(self) -> Dict[str, Any]:
        missing_fields = []
        for field in self.config.fields:
            if field.required:
                current_entry = self.form_data.get(field.id)
                if (
                    not current_entry
                    or current_entry.value is None
                    or str(current_entry.value).strip() == ""
                ):
                    missing_fields.append(
                        {
                            "id": field.id,
                            "label": field.label.get(self.language),
                            "hint": field.hint.get(self.language) if field.hint else None,
                        }
                    )

        missing_docs = []
        for doc in self.config.required_documents:
            if doc.mandatory:
                record = self.uploaded_documents.get(doc.doc_type)
                if record is None or not record.uploaded:
                    missing_docs.append(
                        {
                            "doc_type": doc.doc_type,
                            "title": doc.title.get(self.language),
                            "description": doc.description.get(self.language),
                        }
                    )

        is_complete = len(missing_fields) == 0 and len(missing_docs) == 0
        return {
            "is_complete": is_complete,
            "missing_fields": missing_fields,
            "missing_documents": missing_docs,
            "filled_fields_count": len(self.form_data),
            "total_required_fields": len([f for f in self.config.fields if f.required]),
        }

    def request_confirmation(self, summary: Optional[str] = None) -> Dict[str, Any]:
        if self.submitted:
            raise ValueError("Application already submitted.")
        missing = self.get_missing()
        self.confirmation_requested = True
        self.confirmation_summary = summary
        self._touch()
        return {
            "confirmation_requested": True,
            "summary": summary,
            "is_complete": missing["is_complete"],
            "missing_fields": missing["missing_fields"],
            "missing_documents": missing["missing_documents"],
            "current_data": {k: v.value for k, v in self.form_data.items()},
        }

    def user_confirm(self) -> Dict[str, Any]:
        if self.submitted:
            raise ValueError("Application already submitted.")
        self.confirmed = True
        self.confirmed_at = time.time()
        self.confirmation_requested = False
        self._touch()
        return {
            "session_id": self.session_id,
            "confirmed": True,
            "timestamp": self.updated_at,
        }

    def is_expired(self, ttl_seconds: Optional[int] = None) -> bool:
        ttl = ttl_seconds if ttl_seconds is not None else get_session_ttl_seconds()
        return time.time() - self.updated_at > ttl

    def to_dict(self) -> Dict[str, Any]:
        return {
            "session_id": self.session_id,
            "service_id": self.service_id,
            "language": self.language,
            "form_data": {
                k: {
                    "value": v.value,
                    "source": v.source,
                    "confidence": v.confidence,
                }
                for k, v in self.form_data.items()
            },
            "uploaded_documents": list(self.uploaded_documents.keys()),
            "confirmation_requested": self.confirmation_requested,
            "confirmation_summary": self.confirmation_summary,
            "confirmed": self.confirmed,
            "submitted": self.submitted,
            "submission_id": self.submission_id,
            "missing": self.get_missing(),
            "consent_granted": self.consent_granted,
            "submission_snapshot_hash": self.submission_snapshot_hash,
        }

    def to_storage_dict(self) -> Dict[str, Any]:
        return {
            "session_id": self.session_id,
            "service_id": self.service_id,
            "language": self.language,
            "form_data": {
                key: value.model_dump() for key, value in self.form_data.items()
            },
            "uploaded_documents": {
                key: value.model_dump()
                for key, value in self.uploaded_documents.items()
            },
            "pending_documents": self.pending_documents,
            "confirmation_requested": self.confirmation_requested,
            "confirmation_summary": self.confirmation_summary,
            "confirmed": self.confirmed,
            "submitted": self.submitted,
            "submission_id": self.submission_id,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "confirmed_at": self.confirmed_at,
            "submitted_at": self.submitted_at,
            "session_token_hash": self.session_token_hash,
            "tracking_token_hash": self.tracking_token_hash,
            "consent_granted": self.consent_granted,
            "consent_at": self.consent_at,
            "consent_policy_version": self.consent_policy_version,
            "submission_snapshot": self.submission_snapshot,
            "submission_snapshot_hash": self.submission_snapshot_hash,
        }

    @classmethod
    def from_storage_dict(cls, data: Dict[str, Any]) -> "SessionState":
        state = cls(
            session_id=data.get("session_id"),
            service_id=data.get("service_id", "birth_certificate"),
            language=data.get("language", "en"),
            session_token_hash=data.get("session_token_hash"),
            consent_granted=bool(data.get("consent_granted", False)),
        )
        state.form_data = {}
        for key, value in (data.get("form_data") or {}).items():
            if isinstance(value, dict):
                state.form_data[key] = FieldValue(**value)
        state.uploaded_documents = {}
        for key, value in (data.get("uploaded_documents") or {}).items():
            if isinstance(value, dict):
                state.uploaded_documents[key] = DocumentInfo(**value)
        state.pending_documents = {
            key: value
            for key, value in (data.get("pending_documents") or {}).items()
            if isinstance(value, dict)
        }
        state.confirmation_requested = bool(data.get("confirmation_requested", False))
        state.confirmation_summary = data.get("confirmation_summary")
        state.confirmed = bool(data.get("confirmed", False))
        state.submitted = bool(data.get("submitted", False))
        state.submission_id = data.get("submission_id")
        state.created_at = float(data.get("created_at") or time.time())
        state.updated_at = float(data.get("updated_at") or time.time())
        state.confirmed_at = data.get("confirmed_at")
        state.submitted_at = data.get("submitted_at")
        state.session_token_hash = data.get("session_token_hash")
        state.tracking_token_hash = data.get("tracking_token_hash")
        state.consent_granted = bool(data.get("consent_granted", False))
        state.consent_at = data.get("consent_at")
        state.consent_policy_version = data.get("consent_policy_version")
        state.submission_snapshot = data.get("submission_snapshot")
        state.submission_snapshot_hash = data.get("submission_snapshot_hash")
        return state
