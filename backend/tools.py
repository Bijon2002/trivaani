from __future__ import annotations

import hashlib
import json
import time
from typing import Any, Dict

from backend.audit import audit_logger
from backend.guardrails import GuardrailBlockedException, check_submit_guardrail
from backend.security import hash_token, new_submission_id, new_tracking_token
from backend.session_state import SessionState
from backend.session_store import session_store
from backend.validation import validate_tool_arguments

TOOL_DECLARATIONS = [
    {
        "name": "get_service_requirements",
        "description": "Returns the required form fields, localized labels, and mandatory supporting documents for a government service.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "service_id": {
                    "type": "STRING",
                    "description": "The unique identifier of the service (e.g. 'birth_certificate').",
                }
            },
            "required": ["service_id"],
        },
    },
    {
        "name": "set_form_field",
        "description": "Sets or updates a specific field on the citizen's form. Highlights the field in the user interface.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "field_id": {
                    "type": "STRING",
                    "description": "Identifier of the field (e.g. 'child_full_name', 'date_of_birth', 'birth_district', 'applicant_nic').",
                },
                "value": {
                    "type": "STRING",
                    "description": "The value provided by the citizen.",
                },
                "source": {
                    "type": "STRING",
                    "description": "Source of information: 'voice', 'vision', or 'manual'. Defaults to 'voice'.",
                },
            },
            "required": ["field_id", "value"],
        },
    },
    {
        "name": "read_document",
        "description": "Prompts the user interface to capture or upload a photo of a supporting document (such as NIC) for OCR extraction.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "doc_type": {
                    "type": "STRING",
                    "description": "The type of document to capture (e.g. 'applicant_nic' or 'birth_record_slip').",
                }
            },
            "required": ["doc_type"],
        },
    },
    {
        "name": "check_missing",
        "description": "Checks the current form state for any unfilled required fields or missing mandatory documents.",
        "parameters": {"type": "OBJECT", "properties": {}},
    },
    {
        "name": "request_confirmation",
        "description": "Opens the review and confirmation modal in the citizen's UI with a summary of all entered details.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "summary": {
                    "type": "STRING",
                    "description": "A clear spoken summary of key details for the citizen to review.",
                }
            },
            "required": ["summary"],
        },
    },
    {
        "name": "submit_application",
        "description": "Submits the finalized application. BLOCKED by server guardrails if the citizen has not consented and confirmed.",
        "parameters": {"type": "OBJECT", "properties": {}},
    },
]


async def _persist(state: SessionState) -> bool:
    try:
        await session_store.save(state)
        return True
    except Exception as exc:
        print(f"Session persistence error: {exc}")
        return False


def _snapshot_hash(snapshot: Dict[str, Any]) -> str:
    canonical = json.dumps(
        snapshot, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _rollback_submission(state: SessionState) -> None:
    state.submitted = False
    state.submission_id = None
    state.submitted_at = None
    state.tracking_token_hash = None
    state.submission_snapshot = None
    state.submission_snapshot_hash = None
    state.updated_at = time.time()


async def execute_tool(name: str, args: Dict[str, Any], state: SessionState) -> Dict[str, Any]:
    try:
        cleaned_args = validate_tool_arguments(name, args or {}, state.config)
    except ValueError as exc:
        await audit_logger.log_event(
            state.session_id, "TOOL_REJECTED", "server", {"tool": name, "error": str(exc)}
        )
        return {"status": "ERROR", "message": str(exc)}

    if name == "get_service_requirements":
        await audit_logger.log_event(
            state.session_id,
            "GET_SERVICE_REQUIREMENTS",
            "agent",
            {"service_id": state.service_id},
        )
        return {
            "service_id": state.config.service_id,
            "title": state.config.title.get(state.language),
            "department": state.config.department.get(state.language),
            "fields": [
                {
                    "id": field.id,
                    "label": field.label.get(state.language),
                    "required": field.required,
                    "type": field.type,
                    "options": field.options,
                }
                for field in state.config.fields
            ],
            "required_documents": [
                {
                    "doc_type": doc.doc_type,
                    "title": doc.title.get(state.language),
                    "mandatory": doc.mandatory,
                }
                for doc in state.config.required_documents
            ],
        }

    if name == "set_form_field":
        try:
            result = state.set_field(
                field_id=cleaned_args["field_id"],
                value=cleaned_args["value"],
                source=cleaned_args["source"],
            )
        except ValueError as exc:
            await audit_logger.log_event(
                state.session_id,
                "FIELD_REJECTED",
                "agent",
                {"field_id": cleaned_args.get("field_id"), "error": str(exc)},
            )
            return {"status": "ERROR", "message": str(exc)}
        await audit_logger.log_event(
            state.session_id,
            "FIELD_SET",
            "agent",
            {
                "field_id": result["field_id"],
                "source": result["source"],
                "confidence": result["confidence"],
            },
        )
        if not await _persist(state):
            return {"status": "ERROR", "message": "Unable to save the updated application."}
        return {"status": "SUCCESS", "updated_field": result}

    if name == "read_document":
        doc_type = cleaned_args["doc_type"]
        await audit_logger.log_event(
            state.session_id, "DOC_READ_TRIGGERED", "agent", {"doc_type": doc_type}
        )
        return {
            "status": "CAPTURE_TRIGGERED",
            "doc_type": doc_type,
            "message": f"Camera prompt displayed in UI for document type: {doc_type}",
        }

    if name == "check_missing":
        missing = state.get_missing()
        await audit_logger.log_event(
            state.session_id,
            "MISSING_CHECKED",
            "agent",
            {
                "is_complete": missing["is_complete"],
                "missing_fields": [item["id"] for item in missing["missing_fields"]],
                "missing_documents": [
                    item["doc_type"] for item in missing["missing_documents"]
                ],
            },
        )
        return missing

    if name == "request_confirmation":
        try:
            result = state.request_confirmation(summary=cleaned_args["summary"])
        except ValueError as exc:
            return {"status": "ERROR", "message": str(exc)}
        await audit_logger.log_event(
            state.session_id,
            "CONFIRM_REQUESTED",
            "agent",
            {
                "is_complete": result["is_complete"],
                "missing_fields": [item["id"] for item in result["missing_fields"]],
                "missing_documents": [
                    item["doc_type"] for item in result["missing_documents"]
                ],
                "summary_length": len(cleaned_args["summary"]),
            },
        )
        if not await _persist(state):
            return {"status": "ERROR", "message": "Unable to save the confirmation request."}
        return result

    if name == "submit_application":
        if state.submitted and state.submission_id:
            await audit_logger.log_event(
                state.session_id,
                "SUBMIT_REPLAY",
                "server",
                {"submission_id": state.submission_id},
            )
            return {
                "status": "SUCCESS",
                "message": "Application was already submitted.",
                "submission_id": state.submission_id,
                "idempotent": True,
            }

        try:
            check_submit_guardrail(state)
        except GuardrailBlockedException as exc:
            await audit_logger.log_event(
                state.session_id,
                "GUARDRAIL_BLOCKED",
                "server",
                {"error": str(exc)},
            )
            return {"status": "BLOCKED", "error": str(exc)}

        submission_ref = new_submission_id()
        tracking_token = new_tracking_token()
        submitted_at = time.time()
        snapshot = {
            "service_id": state.service_id,
            "form_data": {key: value.value for key, value in state.form_data.items()},
            "uploaded_documents": sorted(state.uploaded_documents.keys()),
            "confirmed_at": state.confirmed_at,
            "submitted_at": submitted_at,
        }
        snapshot_hash = _snapshot_hash(snapshot)

        state.submitted = True
        state.submission_id = submission_ref
        state.submitted_at = submitted_at
        state.tracking_token_hash = hash_token(tracking_token)
        state.submission_snapshot = snapshot
        state.submission_snapshot_hash = snapshot_hash
        state.updated_at = submitted_at

        if not await _persist(state):
            _rollback_submission(state)
            await _persist(state)
            return {"status": "ERROR", "message": "Unable to persist the application."}

        try:
            await audit_logger.log_event(
                state.session_id,
                "SUBMISSION_SNAPSHOT",
                "server",
                {
                    "submission_id": submission_ref,
                    "snapshot_hash": snapshot_hash,
                    "field_count": len(snapshot["form_data"]),
                    "document_count": len(snapshot["uploaded_documents"]),
                },
            )
            await audit_logger.log_event(
                state.session_id,
                "SUBMITTED",
                "server",
                {
                    "submission_id": submission_ref,
                    "service_id": state.service_id,
                    "snapshot_hash": snapshot_hash,
                },
            )
        except Exception as exc:
            print(f"Submission audit error: {exc}")
            _rollback_submission(state)
            await _persist(state)
            return {"status": "ERROR", "message": "Unable to audit the application."}

        return {
            "status": "SUCCESS",
            "message": "Application successfully submitted.",
            "submission_id": submission_ref,
            "tracking_token": tracking_token,
            "snapshot_hash": snapshot_hash,
        }

    return {"status": "ERROR", "message": f"Unknown tool: {name}"}
