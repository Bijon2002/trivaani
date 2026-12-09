# Trivaani Architecture (As Built)

Status: audit snapshot, 2026-12-08, with verified remediation updates noted below. This document describes the code that is actually in the repository, not the intended architecture in the pitch deck. Where the two diverge, the divergence is called out.

## 1. Purpose and scope

Trivaani is a prototype voice and document assistant for Sri Lankan government service applications. The primary demo is a birth certificate copy request. The UI supports English, Sinhala, and Tamil. The backend streams microphone audio to Gemini Live API, executes form-filling tools through Gemini function calling, extracts document fields with Gemini Vision, and blocks submission unless the server-side session state has `confirmed == True`.

Scope note: `AGENTS.md:7` says the scope is locked to the demo service plus the illustrative second config. As of 2026-12-08, `services/` contains only the birth certificate demo and the illustrative config; the other four sample configs were moved to `examples/` and are not loaded at runtime.

## 2. System context

```text
Citizen browser
  React 18 + TypeScript + Vite 5 single-page app
  - portal, 4-step workspace, tracker, about
  - microphone capture and PCM playback
  - form, document upload, confirmation modal
        |
        | HTTPS REST (JSON, multipart) and WSS (JSON + base64 PCM)
        v
FastAPI backend on Render
  - sessions cache in process memory backed by MongoDB or SQLite session store
  - REST chat with Gemini generate_content
  - WebSocket voice bridge to Gemini Live API
  - tool dispatch, guardrails, audit logger
        |
        +--> Gemini Live API (v1alpha, native audio)
        +--> Gemini generate_content (chat and Vision OCR)
        +--> MongoDB Atlas audit_events (primary)
        +--> SQLite audit_events (fallback and tests)
```

External hosting:

- Frontend: Cloudflare Pages at `https://trivaani.pages.dev`.
- Backend: Render web service at `https://trivaani-backend.onrender.com`.
- Database: MongoDB Atlas when `MONGODB_URI` is valid, otherwise SQLite.
- AI: Gemini Live API for voice, Gemini generate_content for text chat and Vision OCR.

## 3. Repository map

```text
AGENTS.md                 project rules and workflow
README.md                 public project description and claimed metrics
TRACKER.md                competition task tracker and changelog
.env.example              environment template
render.yaml               Render backend deployment
Procfile                  alternate Render/Heroku start command
requirements.txt          pinned Python dependencies
pytest.ini                pytest configuration
services/                 service definitions (JSON)
backend/
  main.py                 FastAPI app, REST routes, WebSocket route
  voice_bridge.py         Gemini Live session and simulated fallback
  session_state.py        in-memory session and form state
  tools.py                Gemini tool declarations and dispatch
  guardrails.py           submit guardrail and PII redaction
  vision.py               Gemini Vision OCR and mock extraction
  prompts.py              system prompts
  config_loader.py        JSON service config loader and Pydantic models
  audit.py                Mongo/SQLite audit logger
  db.py                   MongoDB client manager
  tests/                  21 backend tests
frontend/
  index.html              SPA shell, SEO metadata, JSON-LD
  src/App.tsx             application shell and view state
  src/hooks/useSession.ts session state, WebSocket, REST, audio control
  src/audio/              PCM capture and playback
  src/components/         UI components
  src/i18n.ts             UI strings for en, si, ta
  src/config.ts           API and WebSocket URL resolution
  src/index.css           global styles
docs/                     impact, responsible AI, submission, demo script, proof
eval/                     rule-based utterance benchmark
samples/                  synthetic sample document
```

## 4. Frontend architecture

### 4.1 Application shell

`frontend/src/main.tsx` mounts `<App />` inside React `StrictMode`.

`frontend/src/App.tsx` owns presentation state:

- `activeView`: `portal`, `workspace`, `tracker`, or `about`.
- `activeStep`: `1` details, `2` documents, `3` review, `4` voucher, or `log`.
- `fontScale`: 0.9 to 1.25, applied with a CSS `zoom` style on the root `<div>`.
- `simpleMode`: class toggle for larger microphone and inputs.

Session and network state live in `frontend/src/hooks/useSession.ts`:

- `sessionId`: generated in the browser as `triv-` plus 7 base36 characters.
- `serviceId`, `language`, `serviceConfig`, `availableServices`.
- `sessionData`: mirror of the backend `SessionState.to_dict()` payload.
- `conversation`, `actionLogs`, `activeFieldId`.
- `isRecording`, `isConnected`.
- `showConfirmModal`, `showConsentModal`, `simpleMode`.
- WebSocket reference, audio recorder reference, audio player reference.

### 4.2 View flow

```text
First load
  -> splash overlay (about 1.55 s)
  -> consent modal (showConsentModal starts true)
  -> useSession effect fetches /api/services and /api/services/{id}
  -> useSession effect auto-connects the WebSocket after 800 ms
  -> session_init event updates sessionData

Portal
  -> ServicePortal cards (hardcoded list of six services)
  -> select service -> switchService -> new session id -> workspace step 1

Workspace
  step 1: voice panel + FormPanel + "Next: Scan Documents"
  step 2: DocumentScanner + back / "Next: Review & Confirm"
  step 3: FormPanel + confirm modal trigger
  step 4: FormPanel + confirm modal trigger (not a separate voucher view)
  log:   ActionLog tab

Tracker
  -> StatusAndFeeTools -> GET /api/track/{reference}

About
  -> AboutUs with team cards
```

### 4.3 Component responsibilities

| Component | Responsibility |
|---|---|
| `Header.tsx` | language buttons, service selector, simple mode, font scale, connection pill, top navigation |
| `ServicePortal.tsx` | hero, search, category filter, hardcoded service cards, quick links, notice |
| `FormPanel.tsx` | renders service fields from JSON config, source badges, field highlight, review button |
| `VoicePanel.tsx` | microphone button, transcript bubbles, browser speech synthesis read-aloud, quick prompts, text fallback input |
| `DocumentScanner.tsx` | document list, file picker, demo synthetic NIC generation, OCR result panel |
| `ConfirmModal.tsx` | review table, confirm and submit actions, success screen, hidden printable receipt |
| `ConsentModal.tsx` | trilingual consent notice; accept closes the modal and connects if needed |
| `ActionLog.tsx` | client-side tool action list |
| `StatusAndFeeTools.tsx` | status tracker and hardcoded fee calculator |
| `SriLankaSplash.tsx` | timed splash overlay |
| `AboutUs.tsx` | mission and team cards |

### 4.4 Audio pipeline

Capture (`frontend/src/audio/audioRecorder.ts`):

1. `getUserMedia` requests mono audio, ideally 16 kHz, with echo cancellation, noise suppression, and auto gain.
2. `AudioContext` runs at the browser's native rate.
3. A `ScriptProcessorNode` with 4096 samples invokes `onaudioprocess`.
4. Samples are naively resampled to 16 kHz by averaging source samples.
5. Samples are converted to signed 16-bit PCM.
6. PCM is base64 encoded and sent as `{"type":"audio","data":"..."}` over the WebSocket.

Playback (`frontend/src/audio/audioPlayer.ts`):

1. Creates a 24 kHz `AudioContext` on first chunk.
2. Decodes base64 to `Int16Array`, converts to `Float32Array`.
3. Creates an `AudioBuffer` per chunk.
4. Schedules playback sequentially using `nextPlayTime`.

Known limitations: `ScriptProcessorNode` is deprecated and runs on the main thread. There is no acoustic echo cancellation between playback and capture, no barge-in/interrupt handling, and no audio queue cap.

### 4.5 State synchronization

The browser treats the server `SessionState` as the source of truth:

- `session_init`, `transcript`, `tool_executed`, `confirmation_requested`, `confirmed`, `submit_result`, and `language_switched` messages call `setSessionData`.
- Manual form edits call `POST /api/session/{id}/field` on every `onChange` event and then replace `sessionData` with the response.
- Text messages always call `POST /api/session/{id}/chat`, even when the voice WebSocket is open.
- Voice audio always goes through the WebSocket Live bridge.
- Confirmation and submission use the WebSocket when it is open, otherwise REST.
- Document upload uses `POST /api/session/{id}/document`.

This creates two independent Gemini conversations for the same form: the Live voice session and the REST text-chat session. They share form state but not conversational context. See `AUDIT_REPORT.md` finding C4.

### 4.6 Internationalization

`frontend/src/i18n.ts` contains a flat `UI_TEXT` dictionary for `en`, `si`, and `ta`, plus `t(language, key)`. Service labels come from the JSON config through the API.

Localization is incomplete. Several visible strings are hardcoded in English:

- `ConfirmModal.tsx`: title, review text, buttons, success text.
- `ConsentModal.tsx`: brand line.
- `StatusAndFeeTools.tsx`: status values, field labels, progress text.
- `VoicePanel.tsx`: speaker labels.
- `ActionLog.tsx`: session and args labels.
- `Header.tsx`: `gov.lk Prototype` badge.
- `DocumentScanner.tsx`: synthetic sample text.

The document language is always `<html lang="en">` in `frontend/index.html`, and it is never updated when the user changes language.

## 5. Backend architecture

### 5.1 FastAPI application

`backend/main.py` creates the app, loads `.env`, configures CORS, and declares an in-memory `sessions: Dict[str, SessionState]`.

Route inventory:

| Method | Path | Purpose | Authentication |
|---|---|---|---|
| GET | `/api/health` | liveness and model names | none |
| GET | `/api/services` | list JSON service configs | none |
| GET | `/api/services/{service_id}` | full service config | none |
| GET | `/api/session/{session_id}` | full session state | none |
| POST | `/api/session/{session_id}/chat` | Gemini text chat with tools | none |
| POST | `/api/session/{session_id}/field` | manual field update | none |
| POST | `/api/session/{session_id}/confirm` | set `confirmed = true` | none |
| POST | `/api/session/{session_id}/submit` | submit through guardrail | none |
| POST | `/api/session/{session_id}/document` | multipart image upload and OCR | none |
| GET | `/api/session/{session_id}/audit` | audit events for a session | none |
| GET | `/api/track/{reference_id}` | look up a session or submission reference | none |
| WS | `/ws/session` | voice bridge, audio, text commands | none |

`get_or_create_session` creates a `SessionState` on first use and returns the existing object afterward. If a session already exists, the supplied `service_id` and `language` are ignored on the field, confirm, and submit routes. The chat route updates language only.

### 5.2 SessionState

`backend/session_state.py` defines:

- `FieldValue`: value, source (`voice`, `vision`, `manual`), confidence, updated timestamp.
- `DocumentInfo`: doc type, uploaded flag, extracted fields, confidence, timestamp.
- `SessionState`: config, form data, uploaded documents, confirmation and submission flags, timestamps.

Important behavior:

- `set_field` accepts any field id and any value. It does not validate against the service config.
- `set_field` resets `confirmed` and `confirmation_requested` when a field changes after confirmation.
- `record_document` stores the document and applies every extracted field through `set_field`.
- `record_document` does not check extraction status, confidence, or whether any fields were extracted.
- `get_missing` only checks for required fields whose value is null or whitespace, and mandatory document types that are absent. It does not validate select options, date formats, phone formats, or NIC formats.
- `request_confirmation` records the summary and returns missing information.
- `user_confirm` sets `confirmed = true` without checking that confirmation was requested or that the form is complete.
- `to_dict` includes form data, uploaded document keys, confirmation flags, submission flags, and missing information.

### 5.3 Tool contract

`backend/tools.py` declares six Gemini functions:

| Tool | Behavior |
|---|---|
| `get_service_requirements` | returns fields and required documents from the session config; ignores the supplied `service_id` and always uses the current config |
| `set_form_field` | calls `state.set_field` and writes a `FIELD_SET` audit event |
| `read_document` | returns a capture trigger to the UI; it does not itself open a camera or request a document |
| `check_missing` | returns `state.get_missing()` and writes `MISSING_CHECKED` |
| `request_confirmation` | calls `state.request_confirmation` and writes `CONFIRM_REQUESTED` |
| `submit_application` | calls `check_submit_guardrail`; on success sets `submitted`, creates a `TRIV-XXXXXXXX` id, writes `SUBMITTED` |

Tool dispatch is a plain `if/elif` chain. There is no JSON-schema validation of arguments at dispatch time beyond what the model provider enforces.

### 5.4 Submit guardrail

`backend/guardrails.py` enforces:

1. `state.confirmed == True`.
2. Every required field has a non-empty value.
3. Every mandatory document type has been recorded.

If either check fails, `GuardrailBlockedException` is raised. The tool catches it and returns `{"status":"BLOCKED","error":...}`. The REST endpoint converts this to HTTP 403. The WebSocket returns `submit_result` with the blocked result.

The guardrail does not verify:

- That confirmation was requested or reviewed.
- That the confirmation summary matches the current values.
- That the session belongs to the caller.
- That the application was not already submitted.
- That field values match the field type or select options.
- That uploaded documents are authentic or even readable.
- That the audit event was persisted before the submission is reported as successful.

### 5.5 Gemini Live voice bridge

`backend/voice_bridge.py` implements `VoiceBridgeSession`.

Live path:

1. Send `session_init` to the browser.
2. Create a `genai.Client` with `api_version="v1alpha"`.
3. Build `LiveConnectConfig` once per connection attempt with `response_modalities=["AUDIO"]`, the current system prompt, and the tool declarations.
4. Open a Live session.
5. On first connect, send a greeting prompt.
6. Run two tasks concurrently:
   - `gemini_to_browser`: forward audio chunks and text transcripts; execute tool calls; send `tool_executed` events; send tool responses back to Gemini.
   - `browser_to_gemini`: forward audio, text, language switch, confirm, and submit messages.
7. Wait for the first task to finish, cancel the other, then wait for one browser message before reconnecting.

Fallback path:

- If `GEMINI_API_KEY` is missing or a test key, `_run_simulated_mode` is used.
- The simulated mode sends a localized welcome and then applies keyword rules to text messages.
- It is birth-certificate-specific, uses fixed demo values for dates, phones, addresses, and names, and replies mostly in English.
- Audio messages are acknowledged but ignored.

Failure behavior:

- Exceptions inside the connection loop are printed and swallowed.
- If a Live session ends, the user is not told unless the outer `run` method receives an exception.
- The UI connection pill stays green as long as the WebSocket is open, even if Gemini Live is not active.
- There is no exponential backoff or automatic reconnection without a new browser message.

### 5.6 REST text chat

`POST /api/session/{id}/chat`:

1. Reads text, language, and service id.
2. Gets or creates the session; updates language if needed.
3. Builds a system prompt and a prompt containing the current session JSON and the citizen message.
4. Calls `client.aio.models.generate_content` with `VISION_MODEL`.
5. Loops up to four times, executing function calls and appending function responses.
6. Returns a reply, executed tools, and the current state.
7. On any exception, returns a generic success response with a deterministic fallback sentence.

This endpoint does not use the Live session. It uses the same tool declarations and state, so text and voice can both mutate the form.

### 5.7 Gemini Vision

`backend/vision.py`:

1. Returns a mock extraction when no valid API key is present.
2. Sends the image bytes and a JSON-schema prompt to `VISION_MODEL`.
3. Parses JSON from the response.
4. On any exception, returns the same mock extraction with a note.
5. Mock extraction supports only `applicant_nic` and `birth_record_slip`; other document types return empty fields with high confidence.

The upload route computes average confidence from the returned scores and defaults to `0.95` when no scores are present. It records the document as uploaded regardless of extraction quality.

### 5.8 Service configuration

`backend/config_loader.py` defines Pydantic models:

- `LocalizedString` requires `en`, `si`, and `ta`.
- `RequiredDocument` includes doc type, mandatory flag, localized title and description, and extractable field ids.
- `FormField` includes id, type, required flag, localized label, hint, and optional options.
- `ServiceConfig` includes service id, illustrative flag, localized metadata, fee, processing time, office, supported languages, documents, and fields.

`load_service_config` first looks for `{service_id}.json`, then scans all JSON files for a matching `service_id`. Malformed files are silently skipped in the scan path. `list_available_services` also silently skips files that fail to parse.

### 5.9 Audit and persistence

`backend/audit.py` writes audit events to MongoDB when available, otherwise SQLite.

Event shape:

```json
{
  "timestamp": 0.0,
  "session_id": "triv-xxxxxxx",
  "event_type": "FIELD_SET",
  "actor": "agent",
  "payload": {}
}
```

SQLite schema:

```sql
CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp REAL NOT NULL,
  session_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL,
  payload TEXT NOT NULL
);
```

Before writing, the logger serializes the payload, applies regex redaction for 12-digit NICs, old 9-character NICs, and 10-digit `07` phone numbers, then parses the redacted string back to JSON.

There is no application, submission, or document table. Submission references and application state exist only in the process memory `sessions` dictionary. Tracking scans that dictionary linearly.

## 6. End-to-end flows

### 6.1 Voice form filling

```text
Citizen speaks
  -> browser AudioRecorder -> base64 PCM over WS
  -> VoiceBridgeSession.browser_to_gemini -> Gemini Live realtime input
  -> Gemini Live tool call set_form_field
  -> execute_tool -> SessionState.set_field -> audit FIELD_SET
  -> WS tool_executed with new state
  -> browser updates form and highlights field
  -> Gemini Live audio reply -> browser AudioPlayer
```

### 6.2 Text form filling

```text
Citizen types
  -> browser POST /api/session/{id}/chat
  -> Gemini generate_content with tools
  -> execute_tool -> SessionState mutation -> audit
  -> HTTP response with reply, tools, state
  -> browser appends transcript, action log, and updates form
```

This path is separate from the Live voice session and does not share its conversation history.

### 6.3 Document upload

```text
Citizen selects a file
  -> POST /api/session/{id}/document (multipart)
  -> backend reads entire file into memory
  -> Gemini Vision generate_content with image bytes
  -> extracted_fields and confidence_scores
  -> SessionState.record_document -> set_field for each extracted field
  -> audit DOCUMENT_SCANNED
  -> HTTP response with extraction and state
```

No file size limit, MIME validation, image decode validation, malware scan, or document-type authenticity check exists.

### 6.4 Review and submit

```text
Citizen or model calls request_confirmation
  -> SessionState.request_confirmation -> CONFIRM_REQUESTED audit
  -> WS tool_executed or confirmation_requested -> modal opens

Citizen clicks Confirm
  -> WS confirm or POST /confirm
  -> SessionState.user_confirm -> CONFIRMED audit
  -> state.confirmed = true

Citizen clicks Submit
  -> WS submit or POST /submit
  -> execute_tool submit_application
  -> check_submit_guardrail
  -> submission id TRIV-XXXXXXXX -> SUBMITTED audit
  -> submit_result with state (WS) or result only (REST)
```

The frontend closes the modal immediately after sending the submit action and does not reopen it on `submit_result`. The success screen and print button are therefore not reached on the normal path. See `AUDIT_REPORT.md` finding H2.

### 6.5 Tracking

`GET /api/track/{reference_id}` scans all in-memory sessions and matches either `submission_id` or `session_id`. It returns service metadata, submission and confirmation flags, and field counts. It does not read from MongoDB or SQLite, so tracking is lost when the backend restarts.

## 7. Trust boundaries and security posture

```text
Untrusted: browser input, microphone audio, uploaded files, text chat, WebSocket messages
Trusted: server-side SessionState and guardrail, Gemini tool responses only after dispatch validation
External: Gemini API, MongoDB Atlas
```

As built, the backend does not authenticate callers, does not validate WebSocket origins, allows any HTTP origin with credentials through CORS, has no rate limits, and has no upload limits. The only meaningful server-side safety control is the confirmed-state check in `check_submit_guardrail`. Session state and audit data are readable by anyone who knows or guesses a session id.

## 8. Deployment and configuration

Frontend build:

- `npm run build` runs `tsc` and `vite build`.
- Vite emits `dist/` with `index.html`, CSS, and two JS chunks (`vendor` for React, app chunk for the rest).
- `VITE_API_URL` and `VITE_WS_URL` are read at build time by `src/config.ts`.
- If they are not set, production falls back to `http://127.0.0.1:8000`, which breaks the deployed UI.
- `vite.config.ts` also defines unused `__API_BASE__` and `__WS_BASE__` constants.

Backend configuration:

- `.env` is loaded at import time.
- `LIVE_MODEL` selects the Live model.
- `VISION_MODEL` is used for both REST chat and Vision OCR.
- `MONGODB_URI`, `MONGODB_DB`, and `DATABASE_PATH` control audit storage.
- `FRONTEND_URL` is added to CORS, but `*` is also present.

Model identifiers now use `gemini-2.5-flash-native-audio-latest` for Live and `gemini-3.5-flash` for vision/chat in code, `.env.example`, and `render.yaml`.

## 9. As-built divergences from intended design

| Intended claim | As-built reality |
|---|---|
| Adding a service needs no code change | Backend, portal cards, and fee calculator are config-driven; some static category/search labels and i18n service labels remain in frontend code |
| Camera capture for documents | The UI uses a file picker and a synthetic canvas sample; there is no camera capture |
| Full trilingual UI | Portal, header, and stepper are localized; confirm modal, tracker, action log, and several labels are English-only |
| Live voice and text are one assistant | Voice uses Live API; text uses a separate REST chat model with separate context |
| Printable voucher | The receipt is hidden on screen and shown by print CSS; it is a submission summary, not an official government voucher |
| Status tracking | Tracking uses persisted session records with tracking-token checks; a client must keep its token to query after reload |
| Scope locked to demo plus illustrative | Active services are limited to the birth certificate demo plus the illustrative config; four other configs live under `examples/` |
| Earlier claim: 21/21 tests and 91.7% model accuracy | 28/28 backend tests pass; the 91.7% figure is a rule-based scripted parser match rate, not Gemini model accuracy |

## 10. Key file references

- Frontend shell: `frontend/src/App.tsx:17`
- Session hook: `frontend/src/hooks/useSession.ts:54`
- Manual field update: `frontend/src/hooks/useSession.ts:315`
- Submit handler: `frontend/src/hooks/useSession.ts:342`
- Form input: `frontend/src/components/FormPanel.tsx:94`
- Confirmation modal: `frontend/src/components/ConfirmModal.tsx:15`
- Print CSS: `frontend/src/index.css:701`
- Backend routes: `backend/main.py:56`
- CORS: `backend/main.py:30`
- WebSocket route: `backend/main.py:282`
- Session state: `backend/session_state.py:20`
- Tools: `backend/tools.py:7`
- Guardrail: `backend/guardrails.py:12`
- Live bridge: `backend/voice_bridge.py:16`
- REST chat: `backend/main.py:83`
- Vision: `backend/vision.py:14`
- Audit: `backend/audit.py:16`
- Config loader: `backend/config_loader.py:48`
