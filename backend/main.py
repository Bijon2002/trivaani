from __future__ import annotations

import asyncio
import json
import os
import time
from contextlib import asynccontextmanager
from typing import Any, Dict, Optional

from dotenv import load_dotenv
from fastapi import (
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Request,
    UploadFile,
    WebSocket,
)
from fastapi.middleware.cors import CORSMiddleware
from google.genai import types

load_dotenv()

from backend.audit import audit_logger
from backend.config_loader import list_available_services, load_service_config
from backend.guardrails import GuardrailBlockedException
from backend.prompts import get_system_prompt_for_session
from backend.security import (
    ALLOWED_LANGUAGES,
    enforce_rate_limit,
    get_allowed_origins,
    get_consent_policy_version,
    get_max_sessions,
    get_max_upload_bytes,
    get_max_upload_dimension,
    get_max_uploads_per_session,
    get_max_text_length,
    get_ocr_min_confidence,
    hash_token,
    is_origin_allowed,
    new_session_id,
    new_session_token,
    rate_limiter,
    rate_limits_enabled,
    validate_session_id,
    verify_token,
)
from backend.session_state import SessionState
from backend.session_store import session_store
from backend.tools import TOOL_DECLARATIONS, execute_tool
from backend.vision import extract_document_fields, get_gemini_client, normalize_document
from backend.voice_bridge import VoiceBridgeSession


async def _cleanup_expired_sessions() -> None:
    for sid, state in list(sessions.items()):
        if state.is_expired():
            sessions.pop(sid, None)
            try:
                await session_store.delete(sid)
            except Exception:
                pass
    try:
        await session_store.purge_expired()
        await audit_logger.purge_expired()
    except Exception:
        pass


@asynccontextmanager
async def lifespan(app: FastAPI):
    await _cleanup_expired_sessions()

    async def cleanup_loop() -> None:
        while True:
            await asyncio.sleep(3600)
            await _cleanup_expired_sessions()

    task = asyncio.create_task(cleanup_loop())
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(
    title="Trivaani API",
    description="Citizen Voice Assistant for Public Services - DevFest Sri Lanka 2026",
    version="1.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-Session-Token", "X-Tracking-Token"],
    max_age=600,
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "microphone=(self)")
    return response


sessions: Dict[str, SessionState] = {}
_last_purge = 0.0


def _require_session_token(request: Request) -> str:
    token = request.headers.get("X-Session-Token", "")
    if not token:
        raise HTTPException(status_code=401, detail="Session token required.")
    return token


async def _load_authenticated_state(
    request: Request, session_id: str, token_required: bool = True
) -> SessionState:
    if not validate_session_id(session_id):
        raise HTTPException(status_code=404, detail="Session not found.")
    state = sessions.get(session_id)
    if state is None:
        stored = await session_store.load(session_id)
        if stored is None:
            raise HTTPException(status_code=404, detail="Session not found.")
        try:
            state = SessionState.from_storage_dict(stored)
        except Exception:
            raise HTTPException(status_code=404, detail="Session not found.")
        if state.is_expired():
            sessions.pop(session_id, None)
            await session_store.delete(session_id)
            raise HTTPException(status_code=404, detail="Session expired.")
        sessions[session_id] = state
    if token_required:
        token = _require_session_token(request)
        if not verify_token(token, state.session_token_hash):
            raise HTTPException(status_code=401, detail="Invalid session token.")
    return state


async def _save_state(state: SessionState) -> None:
    try:
        await session_store.save(state)
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Unable to persist the session. Please try again.",
        )


@app.get("/api/health")
async def health_check():
    key = os.getenv("GEMINI_API_KEY", "")
    gemini_configured = bool(
        key and not key.startswith("your_") and key != "fake_test_key"
    )
    storage = await session_store.health()
    healthy = gemini_configured and storage.get("ready", False)
    return {
        "status": "HEALTHY" if healthy else "DEGRADED",
        "service": "Trivaani API",
        "live_model": os.getenv("LIVE_MODEL", "gemini-2.5-flash-native-audio-latest"),
        "vision_model": os.getenv("VISION_MODEL", "gemini-3.5-flash"),
        "dependencies": {
            "gemini_configured": gemini_configured,
            "storage_backend": storage.get("backend", "unknown"),
            "storage_ready": bool(storage.get("ready", False)),
        },
    }


@app.get("/api/services")
async def get_services():
    return {"services": list_available_services()}


@app.get("/api/services/{service_id}")
async def get_service(service_id: str):
    try:
        config = load_service_config(service_id)
        return config.model_dump()
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Service not found.")


@app.post("/api/session")
async def create_session(request: Request, payload: Dict[str, Any]):
    enforce_rate_limit(request, "session-create", 10, 60)
    global _last_purge
    now = time.time()
    if now - _last_purge > 300:
        _last_purge = now
        await _cleanup_expired_sessions()

    if payload.get("consent") is not True:
        raise HTTPException(
            status_code=400, detail="Explicit citizen consent is required."
        )
    service_id = str(payload.get("service_id", "birth_certificate"))
    language = str(payload.get("language", "en"))
    if language not in ALLOWED_LANGUAGES:
        raise HTTPException(status_code=400, detail="Unsupported language.")
    try:
        load_service_config(service_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Service not found.")

    if len(sessions) >= get_max_sessions():
        raise HTTPException(
            status_code=429,
            detail="The service is at capacity. Please try again shortly.",
        )

    session_id = new_session_id()
    session_token = new_session_token()
    state = SessionState(
        session_id=session_id,
        service_id=service_id,
        language=language,
        session_token_hash=hash_token(session_token),
        consent_granted=True,
    )
    state.consent_policy_version = get_consent_policy_version()
    state.consent_at = now
    sessions[session_id] = state
    try:
        await _save_state(state)
        await audit_logger.log_event(
            session_id,
            "CONSENT_GRANTED",
            "citizen",
            {
                "policy_version": state.consent_policy_version,
                "service_id": service_id,
                "language": language,
            },
        )
    except HTTPException:
        sessions.pop(session_id, None)
        raise
    except Exception:
        sessions.pop(session_id, None)
        raise HTTPException(
            status_code=503, detail="Unable to start a session. Please try again."
        )
    return {
        "session_id": session_id,
        "session_token": session_token,
        "state": state.to_dict(),
    }


@app.get("/api/session/{session_id}")
async def get_session(session_id: str, request: Request):
    enforce_rate_limit(request, "session-read", 120, 60)
    state = await _load_authenticated_state(request, session_id)
    return state.to_dict()


@app.post("/api/session/{session_id}/chat")
async def chat_with_agent(session_id: str, payload: Dict[str, Any], request: Request):
    enforce_rate_limit(request, "chat", 30, 60)
    state = await _load_authenticated_state(request, session_id)
    text = str(payload.get("text") or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="text required")
    if len(text) > get_max_text_length():
        raise HTTPException(status_code=413, detail="text is too long")
    requested_service = payload.get("service_id")
    if requested_service and requested_service != state.service_id:
        raise HTTPException(status_code=400, detail="Service does not match session.")
    requested_language = payload.get("language")
    if requested_language and requested_language != state.language:
        if requested_language not in ALLOWED_LANGUAGES:
            raise HTTPException(status_code=400, detail="Unsupported language.")
        state.set_language(requested_language)

    client = get_gemini_client()
    if not client:
        raise HTTPException(
            status_code=503,
            detail="The Gemini text assistant is not configured on this server.",
        )

    executed_tools = []
    try:
        model = os.getenv("VISION_MODEL", "gemini-3.5-flash")
        sys_prompt = get_system_prompt_for_session(
            state.config.title.get(state.language), state.language
        )
        current_snapshot = json.dumps(state.to_dict(), ensure_ascii=False)
        prompt = (
            f"Current form state JSON:\n{current_snapshot}\n\n"
            f"Citizen message: {text}\n\n"
            "Use the provided tools to update fields, check requirements, or request confirmation. "
            "Reply concisely in the citizen's language."
        )
        contents: list[Any] = [prompt]
        tools_config = [{"function_declarations": TOOL_DECLARATIONS}]
        reply_text = ""
        for _ in range(4):
            response = await client.aio.models.generate_content(
                model=model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=sys_prompt,
                    tools=tools_config,
                ),
            )
            if response.function_calls:
                contents.append(response.candidates[0].content)
                fn_responses = []
                for fc in response.function_calls:
                    tool_result = await execute_tool(fc.name, fc.args or {}, state)
                    executed_tools.append(
                        {
                            "tool": fc.name,
                            "args": fc.args or {},
                            "result": tool_result,
                        }
                    )
                    fn_responses.append(
                        types.Part.from_function_response(
                            name=fc.name, response=tool_result
                        )
                    )
                contents.append(types.Content(role="user", parts=fn_responses))
            else:
                reply_text = (response.text or "").strip()
                break
        if not reply_text:
            reply_text = "I have updated your application details."
        await _save_state(state)
        return {
            "status": "SUCCESS",
            "reply": reply_text,
            "executed_tools": executed_tools,
            "state": state.to_dict(),
        }
    except HTTPException:
        raise
    except Exception as exc:
        await audit_logger.log_event(
            state.session_id,
            "CHAT_ERROR",
            "server",
            {"error_type": type(exc).__name__},
        )
        raise HTTPException(
            status_code=502,
            detail="The Gemini assistant is temporarily unavailable. Please retry.",
        )


@app.post("/api/session/{session_id}/language")
async def set_session_language(
    session_id: str, payload: Dict[str, Any], request: Request
):
    enforce_rate_limit(request, "language", 20, 60)
    state = await _load_authenticated_state(request, session_id)
    language = str(payload.get("language", ""))
    if language not in ALLOWED_LANGUAGES:
        raise HTTPException(status_code=400, detail="Unsupported language.")
    state.set_language(language)
    await audit_logger.log_event(
        session_id, "LANGUAGE_CHANGED", "citizen", {"language": language}
    )
    await _save_state(state)
    return {"status": "SUCCESS", "language": language, "state": state.to_dict()}


@app.post("/api/session/{session_id}/field")
async def update_field(session_id: str, payload: Dict[str, Any], request: Request):
    enforce_rate_limit(request, "field", 180, 60)
    state = await _load_authenticated_state(request, session_id)
    field_id = payload.get("field_id")
    value = payload.get("value")
    source = payload.get("source", "manual")
    if not isinstance(field_id, str) or not field_id:
        raise HTTPException(status_code=400, detail="field_id required")
    try:
        result = state.set_field(field_id=field_id, value=value, source=source)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    await audit_logger.log_event(
        session_id,
        "FIELD_SET",
        "citizen",
        {
            "field_id": result["field_id"],
            "source": result["source"],
            "confidence": result["confidence"],
        },
    )
    await _save_state(state)
    return {"status": "SUCCESS", "state": state.to_dict()}


@app.post("/api/session/{session_id}/confirm")
async def confirm_application(session_id: str, request: Request):
    enforce_rate_limit(request, "confirm", 10, 60)
    state = await _load_authenticated_state(request, session_id)
    try:
        state.user_confirm()
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    await audit_logger.log_event(session_id, "CONFIRMED", "citizen", {})
    await _save_state(state)
    return {"status": "SUCCESS", "confirmed": True, "state": state.to_dict()}


@app.post("/api/session/{session_id}/submit")
async def submit_application_endpoint(session_id: str, request: Request):
    enforce_rate_limit(request, "submit", 5, 60)
    state = await _load_authenticated_state(request, session_id)
    try:
        result = await execute_tool("submit_application", {}, state)
    except GuardrailBlockedException as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    if result.get("status") == "BLOCKED":
        raise HTTPException(status_code=403, detail=result.get("error"))
    if result.get("status") == "ERROR":
        raise HTTPException(
            status_code=503, detail=result.get("message", "Submission failed.")
        )
    return {
        "status": "SUCCESS",
        "result": result,
        "submission_id": result.get("submission_id"),
        "tracking_token": result.get("tracking_token"),
        "state": state.to_dict(),
    }


@app.post("/api/session/{session_id}/document")
async def upload_document(
    session_id: str,
    request: Request,
    doc_type: str = Form(...),
    file: UploadFile = File(...),
    apply: bool = Form(True),
):
    enforce_rate_limit(request, "document", 12, 60)
    state = await _load_authenticated_state(request, session_id)
    if state.submitted:
        raise HTTPException(status_code=409, detail="Application already submitted.")
    if (
        doc_type not in state.uploaded_documents
        and len(state.uploaded_documents) >= get_max_uploads_per_session()
    ):
        raise HTTPException(status_code=429, detail="Upload limit reached.")

    max_bytes = get_max_upload_bytes()
    content = await file.read(max_bytes + 1)
    if len(content) > max_bytes:
        raise HTTPException(status_code=413, detail="Uploaded file is too large.")
    try:
        normalized_bytes, mime_type = normalize_document(
            content,
            file.content_type,
            max_bytes=max_bytes,
            max_dimension=get_max_upload_dimension(),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    target_fields = []
    doc_config = None
    for doc in state.config.required_documents:
        if doc.doc_type == doc_type:
            doc_config = doc
            target_fields = doc.extractable_fields
            break
    if doc_config is None:
        raise HTTPException(status_code=404, detail="Unknown document type.")

    extraction = await extract_document_fields(
        image_bytes=normalized_bytes,
        doc_type=doc_type,
        target_fields=target_fields,
        mime_type=mime_type,
    )
    if extraction.get("status") != "SUCCESS":
        if "not configured" in str(extraction.get("error", "")).lower():
            raise HTTPException(
                status_code=503,
                detail="OCR is not configured on this server.",
            )
        raise HTTPException(
            status_code=422,
            detail="OCR could not read this document. Please upload a clearer image.",
        )

    extracted = extraction.get("extracted_fields", {})
    confidences = extraction.get("confidence_scores", {})
    target_set = set(target_fields)
    config_field_ids = {field.id for field in state.config.fields}
    min_confidence = get_ocr_min_confidence()
    accepted: Dict[str, Any] = {}
    accepted_confidences = []
    recognized = False
    for key, value in extracted.items():
        if key not in target_set or value is None or str(value).strip() == "":
            continue
        recognized = True
        try:
            confidence = float(confidences.get(key, 0.0))
        except (TypeError, ValueError):
            confidence = 0.0
        if confidence < min_confidence:
            continue
        if key in config_field_ids:
            accepted[key] = value
            accepted_confidences.append(confidence)

    if not recognized:
        raise HTTPException(
            status_code=422,
            detail="No readable document details were found. Please try again.",
        )

    avg_conf = (
        sum(accepted_confidences) / len(accepted_confidences)
        if accepted_confidences
        else 0.0
    )
    if not apply:
        if not accepted:
            raise HTTPException(
                status_code=422,
                detail="No fields passed the confidence threshold. Please upload a clearer image.",
            )
        state.pending_documents[doc_type] = {
            "doc_type": doc_type,
            "extracted_fields": accepted,
            "confidence": avg_conf,
            "notes": str(extraction.get("notes", "")),
            "created_at": time.time(),
        }
        await audit_logger.log_event(
            session_id,
            "DOCUMENT_PREVIEWED",
            "citizen",
            {
                "doc_type": doc_type,
                "confidence": avg_conf,
                "extracted_field_ids": sorted(accepted.keys()),
                "demo": bool(extraction.get("demo", False)),
            },
        )
        await _save_state(state)
        return {
            "status": "PREVIEW",
            "doc_type": doc_type,
            "extracted_fields": accepted,
            "confidence": avg_conf,
            "state": state.to_dict(),
        }

    try:
        state.record_document(
            doc_type=doc_type,
            extracted_fields=accepted,
            confidence=avg_conf,
            notes=str(extraction.get("notes", "")),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    state.pending_documents.pop(doc_type, None)
    await audit_logger.log_event(
        session_id,
        "DOCUMENT_SCANNED",
        "citizen",
        {
            "doc_type": doc_type,
            "confidence": avg_conf,
            "extracted_field_ids": sorted(accepted.keys()),
            "demo": bool(extraction.get("demo", False)),
        },
    )
    await _save_state(state)
    return {
        "status": "SUCCESS",
        "doc_type": doc_type,
        "extracted_fields": accepted,
        "confidence": avg_conf,
        "state": state.to_dict(),
    }


@app.post("/api/session/{session_id}/document/apply")
async def apply_document_preview(
    session_id: str, payload: Dict[str, Any], request: Request
):
    enforce_rate_limit(request, "document", 12, 60)
    state = await _load_authenticated_state(request, session_id)
    if state.submitted:
        raise HTTPException(status_code=409, detail="Application already submitted.")

    doc_type = str(payload.get("doc_type") or "")
    pending = state.pending_documents.get(doc_type)
    if not pending:
        raise HTTPException(status_code=404, detail="No pending extraction for this document.")

    extracted = dict(pending.get("extracted_fields") or {})
    selected = payload.get("field_ids")
    if selected is not None:
        if not isinstance(selected, list) or not selected:
            raise HTTPException(status_code=400, detail="Select at least one field.")
        invalid = [field_id for field_id in selected if field_id not in extracted]
        if invalid:
            raise HTTPException(status_code=400, detail="Unknown field selection.")
        extracted = {key: value for key, value in extracted.items() if key in selected}

    try:
        result = state.record_document(
            doc_type=doc_type,
            extracted_fields=extracted,
            confidence=float(pending.get("confidence", 0.0)),
            notes=str(pending.get("notes", "")),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    state.pending_documents.pop(doc_type, None)
    await audit_logger.log_event(
        session_id,
        "DOCUMENT_APPLIED",
        "citizen",
        {
            "doc_type": doc_type,
            "extracted_field_ids": sorted(extracted.keys()),
        },
    )
    await _save_state(state)
    return {"status": "SUCCESS", **result, "state": state.to_dict()}


@app.post("/api/session/{session_id}/document/discard")
async def discard_document_preview(
    session_id: str, payload: Dict[str, Any], request: Request
):
    enforce_rate_limit(request, "document", 12, 60)
    state = await _load_authenticated_state(request, session_id)
    if state.submitted:
        raise HTTPException(status_code=409, detail="Application already submitted.")

    doc_type = str(payload.get("doc_type") or "")
    if doc_type not in state.pending_documents:
        raise HTTPException(status_code=404, detail="No pending extraction for this document.")
    state.pending_documents.pop(doc_type, None)
    await audit_logger.log_event(
        session_id,
        "DOCUMENT_DISCARDED",
        "citizen",
        {"doc_type": doc_type},
    )
    await _save_state(state)
    return {"status": "DISCARDED", "doc_type": doc_type, "state": state.to_dict()}


@app.get("/api/session/{session_id}/audit")
async def get_audit_trail(session_id: str, request: Request):
    enforce_rate_limit(request, "audit", 30, 60)
    await _load_authenticated_state(request, session_id)
    events = await audit_logger.get_session_events(session_id)
    return {"session_id": session_id, "events": events}


def _tracking_response(
    state_or_data: Any, reference_id: str, session_title: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    if isinstance(state_or_data, SessionState):
        submitted = state_or_data.submitted
        confirmed = state_or_data.confirmed
        submission_id = state_or_data.submission_id
        service_id = state_or_data.service_id
        filled = len(state_or_data.form_data)
        total = len(state_or_data.config.fields)
        title = state_or_data.config.title.model_dump()
    else:
        submitted = bool(state_or_data.get("submitted", False))
        confirmed = bool(state_or_data.get("confirmed", False))
        submission_id = state_or_data.get("submission_id")
        service_id = state_or_data.get("service_id", "")
        filled = len(state_or_data.get("form_data") or {})
        try:
            config = load_service_config(service_id)
            total = len(config.fields)
            title = config.title.model_dump()
        except Exception:
            total = 0
            title = session_title or {"en": service_id, "si": service_id, "ta": service_id}
    return {
        "found": True,
        "reference_id": submission_id or reference_id,
        "service_id": service_id,
        "service_title": title,
        "submitted": submitted,
        "confirmed": confirmed,
        "status": "SUBMITTED" if submitted else ("CONFIRMED" if confirmed else "IN_PROGRESS"),
        "filled_fields": filled,
        "total_fields": total,
    }


@app.get("/api/track/{reference_id}")
async def track_application(
    reference_id: str,
    request: Request,
    x_tracking_token: Optional[str] = Header(None, alias="X-Tracking-Token"),
    token: Optional[str] = None,
):
    enforce_rate_limit(request, "track", 30, 60)
    ref = reference_id.strip()
    tracking_token = x_tracking_token or token or ""
    session_token = request.headers.get("X-Session-Token", "")
    if not ref or not (tracking_token or session_token):
        raise HTTPException(status_code=404, detail="Application not found.")

    for state in sessions.values():
        reference_matches = state.submission_id == ref
        session_matches = state.session_id == ref
        if not (reference_matches or session_matches):
            continue
        if verify_token(tracking_token, state.tracking_token_hash) or verify_token(
            session_token, state.session_token_hash
        ):
            return _tracking_response(state, ref)

    stored = await session_store.find_by_reference(ref)
    if stored is not None:
        if verify_token(tracking_token, stored.get("tracking_token_hash")) or verify_token(
            session_token, stored.get("session_token_hash")
        ):
            return _tracking_response(stored, ref)
    raise HTTPException(status_code=404, detail="Application not found.")


@app.websocket("/ws/session")
async def websocket_session_endpoint(
    websocket: WebSocket,
    session_id: Optional[str] = None,
    service_id: Optional[str] = None,
    language: Optional[str] = None,
    token: Optional[str] = None,
):
    origin = websocket.headers.get("origin")
    if not is_origin_allowed(origin):
        await websocket.close(code=1008)
        return
    if not validate_session_id(session_id):
        await websocket.close(code=1008)
        return
    client_ip = websocket.client.host if websocket.client else "unknown"
    if rate_limits_enabled() and not rate_limiter.allow(f"ws:{client_ip}", 30, 60):
        await websocket.close(code=1008)
        return

    state = sessions.get(session_id)
    if state is None:
        stored = await session_store.load(session_id)
        if stored is None:
            await websocket.close(code=1008)
            return
        try:
            state = SessionState.from_storage_dict(stored)
        except Exception:
            await websocket.close(code=1008)
            return
        if state.is_expired():
            await session_store.delete(session_id)
            await websocket.close(code=1008)
            return
        sessions[session_id] = state
    if state.submitted or not verify_token(token, state.session_token_hash):
        await websocket.close(code=1008)
        return
    if service_id and service_id != state.service_id:
        await websocket.close(code=1008)
        return
    if language:
        if language != state.language:
            await websocket.close(code=1008)
            return
    if not state.consent_granted:
        await websocket.close(code=1008)
        return

    state.updated_at = time.time()
    try:
        await session_store.save(state)
    except Exception:
        await websocket.close(code=1011)
        return

    await websocket.accept()
    bridge = VoiceBridgeSession(websocket=websocket, session_state=state)
    await bridge.run()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.main:app", host="0.0.0.0", port=8000, reload=True)
