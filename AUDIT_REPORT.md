# Trivaani Audit Report

Date: 2026-12-08. Audit type: read-only engineering and product review. Repository: `A:\Trivani`. Git head: `156b8a1`. Working tree at audit time: `AGENTS.md` modified, untracked skill directories, no app source changes from this audit.

Remediation note: this is a historical audit snapshot. Several findings have since been fixed. Current verification and service scope are recorded in `TRACKER.md` and `ARCHITECTURE.md`; test counts and service inventory in this report describe the audit-time state.

## 1. Executive summary

Trivaani is a strong hackathon prototype with a clear demo story: a trilingual citizen assistant that fills a government form by voice, reads documents, checks completeness, and blocks submission until the citizen confirms. The frontend builds cleanly, the backend exposes a coherent REST and WebSocket surface, the JSON service model is well structured, and the submit guardrail is implemented on the server.

The prototype is not safe or truthful enough for a public deployment, and several defects threaten the live demo itself. The most serious issues are:

1. The backend is fully unauthenticated and has a credentialed wildcard CORS policy.
2. Document verification can be satisfied by a blank or arbitrary file, and OCR failures silently fabricate identity data.
3. The normal submit path closes the modal, never shows the success screen or server error, and the printable voucher prints blank.
4. Manual typing sends a server request on every keystroke without local draft state, which is likely to drop or reorder characters under real network latency.
5. Consent is requested but the WebSocket and Gemini Live session start before the citizen accepts; text and voice are separate Gemini conversations; simulated fallback invents birth certificate data and still looks live.
6. Form values and tool arguments are not validated against the service schema, so invalid select, date, phone, and NIC values can satisfy completeness.
7. Audit records contain names, addresses, and dates of birth with weak redaction and are readable by any caller who knows a session id.
8. The "config-driven, no code changes" claim is false in the UI, and the repository contains five Sri Lankan services plus one illustrative config despite a rule that limits scope to one demo service and one illustrative config.
9. The 91.7% language accuracy and 100% guardrail adherence claims are produced by a regex script that never calls Gemini or the application.
10. Sessions are process-local and unbounded, tracking is lost on restart, and the health endpoint always reports HEALTHY.

These are not polish issues. They affect trust, privacy, cost control, demo reliability, and the accuracy of the submission write-up. The recommended sequence is in `IMPROVEMENT_PLAN.md`.

## 2. Scope and method

Reviewed:

- Backend application, routes, WebSocket bridge, session state, tools, guardrails, vision, audit, config loader, prompts, and tests.
- Frontend shell, components, state hook, audio capture and playback, styling, configuration, and build output.
- Service JSON definitions, environment templates, deployment files, evaluation artifacts, documentation, and tracker.
- Git history and tracked-file secret patterns.
- Live frontend and backend endpoints, including a CORS preflight from a hostile origin.

Not performed:

- No valid Gemini generation or Live audio session was exercised beyond the deployed health response.
- No MongoDB contents were inspected.
- No browser automation, screen reader, keyboard, or real mobile device testing was run.
- No load, fuzzing, or penetration test was run.
- Backend tests were not executed because pytest is not installed in the available Python 3.14 environment.

The audit is based on static code reading plus the live checks listed in section 3.

## 3. Verification log

| Check | Result | Evidence |
|---|---|---|
| Frontend production build | Pass | `npm run build` completed `tsc` and `vite build`; 2159 modules transformed; `dist/index.html` 9.33 kB, CSS 22.10 kB, app JS 97.51 kB, vendor JS 140.87 kB |
| Deployed frontend | Pass | `https://trivaani.pages.dev` returned HTTP 200 |
| Deployed backend health | Pass after cold start | `GET /api/health` returned `status: HEALTHY`, `live_model: gemini-2.5-flash-native-audio-latest`, `vision_model: gemini-3.5-flash-lite`; first attempt timed out, second succeeded after about 90 seconds |
| CORS preflight from hostile origin | Fail | `OPTIONS` with `Origin: https://evil.example` returned `access-control-allow-origin: https://evil.example` and `access-control-allow-credentials: true` |
| Track endpoint with unknown id | Expected | `GET /api/track/DOES-NOT-EXIST` returned `found: false` |
| Tracked secrets | Pass | No Gemini, GitHub, or MongoDB credential patterns found in tracked files; `.env` is ignored and untracked |
| Backend test suite | Not verified | `python -m pytest` failed with `No module named pytest`; Python 3.14.3; no virtual environment; requirements not installed |
| Test inventory | 21 tests present | 4 API, 5 config, 5 guardrail, 1 smoke, 6 tool tests |
| Documentation dash rule | Fail | `.env.example:4` contains a Unicode em dash |
| Build artifact state | Note | `frontend/dist/` exists and is ignored; no source files changed by the audit |

Important: because the test suite was not executed in this environment, the README claim of 21/21 passing is not independently confirmed here. The tests themselves are real and several are meaningful, but the claim should be re-run before submission.

## 4. Severity definitions

- Critical: enables unauthorized access, fabricated official data, or a broken core demo path.
- High: materially weakens security, privacy, correctness, accessibility, or the credibility of documented claims.
- Medium: significant quality, performance, maintainability, or operational risk.
- Low: minor correctness, hygiene, or presentation issue.

## 5. Risk summary

| Severity | Count |
|---|---:|
| Critical | 4 |
| High | 10 |
| Medium | 12 |
| Low | 5 |
| Total | 31 |

## 6. Critical findings

### C1. Public unauthenticated API and WebSocket with credentialed wildcard CORS

Evidence:

- `backend/main.py:30-42` sets `allow_origins` to localhost, the Pages URL, `FRONTEND_URL`, and `"*"`, with `allow_credentials=True`.
- Live preflight from `https://evil.example` echoed that origin and allowed credentials.
- `/api/session/{id}`, `/api/session/{id}/audit`, `/api/session/{id}/field`, `/api/session/{id}/confirm`, `/api/session/{id}/submit`, and `/api/track/{ref}` have no authentication or ownership check.
- `/ws/session` accepts any origin and any client-supplied `session_id`.
- There is no rate limiting, request size limit, session quota, or abuse control.

Impact:

- Any internet caller can create sessions and consume Gemini Live, Gemini Vision, and MongoDB quota.
- Anyone who obtains or guesses a session id can read the session, read its audit trail, and mutate or submit the application.
- If authentication is added later without removing the wildcard, credentialed cross-origin requests will be unsafe.
- The wildcard comment says to remove it in production, but the deployed behavior shows it is still active.

Recommendation:

- Remove `"*"` and the empty `FRONTEND_URL` entry.
- Require an explicit origin allowlist, including the exact Pages origin.
- Validate the WebSocket `Origin` header against the same allowlist.
- Add short-lived signed session tokens bound to the WebSocket and REST calls.
- Add per-IP and per-session rate limits for chat, audio, upload, and submit.
- Add a maximum session count and a TTL.

### C2. Document verification can be satisfied with fabricated or unreadable data

Evidence:

- `backend/main.py:203-245` reads the entire upload into memory and never checks size, MIME type, image decoding, or document type.
- `backend/session_state.py:61-71` records a document as uploaded before any quality or authenticity check.
- `backend/vision.py:69-73` catches every Vision exception and returns a synthetic extraction.
- `backend/vision.py:75-110` returns fixed data for `applicant_nic` and `birth_record_slip`, and empty values for other document types.
- `backend/main.py:230` defaults average confidence to `0.95` when no scores are returned.
- A blank file can therefore mark a mandatory document as uploaded, and the fixed NIC `199512345678` can be written into the form.
- OCR results overwrite manual values with no confidence threshold or user confirmation.

Impact:

- The submit guardrail can pass with no real evidence.
- Fabricated identity data can enter an official-looking application.
- The responsible AI claim that the system verifies documents is false.
- The demo can silently show a successful OCR result for an unreadable file.

Recommendation:

- Enforce a maximum upload size and allow only `image/jpeg`, `image/png`, and `image/webp`.
- Decode with Pillow to reject corrupt images and strip EXIF.
- Never mark a document uploaded unless extraction succeeds and at least one target field is present.
- Return an explicit error or a visible "needs review" state on Vision failure; do not fabricate data in production.
- Gate mock extraction behind an explicit demo flag and label it in the UI.
- Require a confidence threshold and citizen confirmation before applying OCR values.
- Add a document type and authenticity check before accepting a mandatory document.

### C3. Submission success, error handling, and printing are broken on the normal path

Evidence:

- `frontend/src/hooks/useSession.ts:342-353` closes the confirmation modal immediately after sending submit.
- `frontend/src/hooks/useSession.ts:182-183` handles `submit_result` by updating state only; it does not reopen the modal or show a success or error surface.
- The REST fallback in `submitApplication` expects `data.state`, but `POST /submit` returns only status, message, and submission id.
- A blocked submit (`status: BLOCKED`, HTTP 403) is ignored by the WebSocket handler and produces no visible message.
- `frontend/src/components/ConfirmModal.tsx:118` puts `display: none` inline on `.printable-receipt`.
- `frontend/src/index.css:702-718` print rules only set `visibility`; inline `display: none` still wins, so the voucher prints blank.
- `backend/tools.py:148-163` has no `state.submitted` check, so repeated submit calls generate new submission references.
- State is mutated before the `SUBMITTED` audit event is written; an audit failure can return 500 after the submission already happened.

Impact:

- The demo script says the success screen and tracking reference appear, but the modal closes and stays closed.
- A blocked submission looks like nothing happened.
- The print button produces a blank page.
- Duplicate submits create multiple references.
- Audit and application state can diverge.

Recommendation:

- Keep the modal open and render submitting, success, and error states.
- Reopen or navigate to a dedicated success view on `submit_result`, and display the server error on `BLOCKED`.
- Return the full state from the REST submit route.
- Replace inline `display: none` with a print-only class, or toggle a modal print mode that sets `display: block` plus `visibility: visible`.
- Add `state.submitted` idempotency and return the existing reference.
- Write the audit event before reporting success, or use an outbox/transaction pattern.

### C4. Consent is not enforced, text and voice are separate assistants, and simulated mode invents data

Evidence:

- `frontend/src/hooks/useSession.ts:86-91` auto-connects the WebSocket 800 ms after mount, before the consent modal is accepted.
- `frontend/src/App.tsx:384-390` only calls `connectWebSocket` on accept if not already connected.
- The backend starts the Live session and sends a greeting on connection (`backend/voice_bridge.py:24-53,70-84`).
- Text always uses `POST /chat` with a separate `generate_content` conversation (`backend/main.py:83-168`), while voice uses Live API, so the same form has two independent conversational contexts.
- If the API key is missing or Live fails, `backend/voice_bridge.py:42-53,202-227` runs a simulated mode that ignores audio.
- `backend/voice_bridge.py:288-343` is birth-certificate-specific, uses fixed names, dates, phones, and addresses, and replies mostly in English.
- The UI connection pill reflects WebSocket connectivity, not Gemini Live health.

Impact:

- Audio is not streamed before consent, but a Gemini session is created and a greeting is generated before consent.
- The assistant can contradict itself because voice and text do not share history.
- A Live failure silently changes behavior and data, while the UI still looks live.
- The simulated mode can fill the wrong service with fake values.

Recommendation:

- Do not connect until consent is accepted.
- Record consent acceptance as an audit event with timestamp and policy version.
- Route text through the same Live session, or explicitly present text as a separate chat mode.
- Reconnect and rebuild the Live configuration on language or service change.
- Disable fabricated fallback in production; show a clear degraded mode.
- Make simulated mode service-aware and label it visibly in the UI and logs.

## 7. High findings

### H1. Manual form editing sends a request per keystroke and has no local draft state

Evidence:

- `frontend/src/components/FormPanel.tsx:94-114` calls `onFieldChange` on every `onChange`.
- `frontend/src/hooks/useSession.ts:315-328` posts to `/field` for each keystroke.
- The input value is controlled by `sessionData`, which only changes after the server responds.
- There is no debounce, abort controller, request sequence number, optimistic update, or save-on-blur.
- Each request writes an audit event (`backend/main.py:181-183`).

Impact:

- Typing can drop, duplicate, or reorder characters under latency.
- Out-of-order responses can overwrite newer input.
- Each keystroke adds database work and audit noise.
- The UI feels slow on the deployed free-tier backend.

Recommendation:

- Keep a local draft state per field and update it immediately.
- Debounce saves by 300 to 500 ms or save on blur.
- Abort stale requests or tag them with a monotonically increasing version.
- Batch field updates or provide a single save action for manual edits.
- Do not audit every keystroke; audit the committed value.

### H2. Field values and tool arguments are not validated against the service schema

Evidence:

- `backend/session_state.py:73-102` only checks null or whitespace for required fields.
- `backend/tools.py:120-126` accepts any `field_id` and any value.
- `backend/tools.py:94-118` ignores the supplied `service_id` and returns the current config.
- Ask for an unknown field id and it is stored.
- Set a select field to an option that does not exist and it counts as filled.
- Set a date to `not-a-date` or a phone to `abc` and it counts as filled.
- OCR values overwrite manual values without per-field review.

Impact:

- The guardrail can approve a formally complete but semantically invalid application.
- The model can introduce fields that the UI does not show.
- Invalid select values can be invisible in the UI while state remains non-empty.
- The submitted record is not schema-valid.

Recommendation:

- Validate field ids against the service config.
- Enforce type constraints for text, date, select, phone, and NIC.
- Normalize values and reject unknown select options.
- Return structured validation errors to the model and UI.
- Validate tool arguments with Pydantic or JSON Schema before dispatch.
- Add a config validation test that every field id referenced by documents exists.
- Do not apply OCR values below a threshold without confirmation.

### H3. Audit data contains PII, redaction is weak, and the audit endpoint is public

Evidence:

- `backend/audit.py:55-94` logs the full `FIELD_SET` payload, which includes names, addresses, dates of birth, and other form values.
- `backend/guardrails.py:46-63` only redacts NICs and 10-digit `07` phone numbers.
- `GET /api/session/{id}/audit` has no authentication (`backend/main.py:247-250`).
- No `CONSENT` event exists.
- No immutable submission snapshot is stored; only the submission id is logged.
- There is no retention limit or deletion path.
- SQLite and MongoDB are alternated based on availability, so one session can have events in both stores.

Impact:

- PII is readable by anyone who knows a session id.
- Names and addresses remain in logs despite the privacy claim.
- There is no evidence that the citizen consented.
- Audit data can be incomplete or split across stores.
- Data cannot be reliably deleted or retained according to policy.

Recommendation:

- Store only field ids, hashes, and minimal metadata; keep raw values out of audit logs.
- If values are required for dispute handling, encrypt them separately and restrict access.
- Protect audit and track endpoints with authorization.
- Add `CONSENT_GRANTED`, `CONSENT_REVOKED`, and `SESSION_DELETED` events.
- Write one submission snapshot with a content hash.
- Add indexes on `session_id` and `timestamp`, a retention policy, and a deletion endpoint.
- Use one primary store; treat SQLite as an explicit local mode, not an invisible fallback.

### H4. The config-driven and scope claims are not true in the UI

Evidence:

- `frontend/src/components/ServicePortal.tsx:10-17` hardcodes service metadata for six ids.
- `frontend/src/components/ServicePortal.tsx:46-50` hardcodes category membership.
- `frontend/src/components/StatusAndFeeTools.tsx:12-18` hardcodes fee rates for five services.
- `frontend/src/i18n.ts` hardcodes service labels.
- The portal renders only ids present in `SERVICE_META`, so a new JSON service appears in the header selector but not in the portal grid.
- `README.md:30` and `docs/submission.md:42` claim 5 Sri Lankan services plus 1 illustrative config.
- `AGENTS.md:7` says scope is locked to the demo service and the illustrative second config.
- `services/` contains `birth_certificate`, `marriage_certificate`, `passport_application`, `driving_licence`, `grama_niladhari_certificate`, and `illustrative_other.json`.

Impact:

- The central extensibility claim fails on the most visible page.
- Fees and categories can drift from the JSON source of truth.
- The repository violates its own scope rule and risks scope creep before submission.
- Reviewers who test adding a JSON file will see an incomplete experience.

Recommendation:

- Move portal metadata, categories, icons, and fee display into the service JSON or a backend-provided presentation model.
- Generate the portal from `/api/services`.
- Remove fee constants from the frontend or fetch them from config.
- Either remove the extra services or formally amend the scope rule and README.
- Add a test that every service returned by the API appears in the portal data source.

### H5. The evaluation is not an evaluation of the product

Evidence:

- `eval/run_eval.py:9-98` is a rule-based regex matcher over `utterances.json`; it imports no Gemini client and calls no application endpoint.
- `eval/results.md` reports 91.7% overall and 100% guardrail adherence.
- `README.md:71-81` presents the result as a product benchmark and adds a guardrail row that the script does not compute.
- `docs/impact.md:21` claims 100% pre-submission verification.
- `docs/submission.md:42-55` repeats the accuracy and zero-code claims.

Impact:

- The headline accuracy number does not measure Gemini, the Live API, OCR, tool calling, or the end-to-end form flow.
- The 100% guardrail adherence number is unsupported.
- The submission risks being marked down for unverified claims, which also violates `AGENTS.md:12`.

Recommendation:

- Rename the artifact to "offline utterance parser benchmark" and state exactly what it measures.
- Add a real end-to-end eval that runs recorded audio and text through the deployed model, checks tool calls and final state, and records latency and cost.
- Remove or measure the guardrail adherence claim.
- Report confidence intervals and failure cases, not only aggregate accuracy.
- Keep the honest local benchmark as a fast regression check, not the headline metric.

### H6. Session state is process-local, unbounded, and operationally invisible

Evidence:

- `backend/main.py:44-45` uses a module-level `sessions` dictionary.
- `backend/main.py:47-54` creates sessions on demand and never removes them.
- There is no TTL, maximum count, or eviction.
- `backend/main.py:253-280` implements tracking by scanning that dictionary.
- `backend/main.py:56-63` returns `HEALTHY` unconditionally, even if Gemini or MongoDB are unavailable.
- `render.yaml` starts one process, but any scale-out or restart loses all sessions and tracking.
- Free-tier cold starts were observed at about 90 seconds.

Impact:

- Memory grows without bound.
- Tracking works only while the same process lives.
- Users see `HEALTHY` when dependencies are down.
- Multi-worker deployment would split sessions across processes.
- The demo can lose state after a restart.

Recommendation:

- Persist sessions and submissions in MongoDB or Redis with a TTL.
- Add a session cleanup task and a maximum concurrent session limit.
- Make tracking read from the persistent store.
- Make health depend on configured dependencies, or add separate liveness and readiness endpoints.
- Use Redis pub/sub or sticky sessions if scaling beyond one worker.
- Show a "cold start, please wait" state in the UI.

### H7. Language switching does not reach the Live prompt, and localization is partial

Evidence:

- `backend/voice_bridge.py:55-68` builds the Live system prompt once before the connection loop.
- `backend/voice_bridge.py:260-267` handles `switch_language` by changing state and replying, but does not rebuild the Live config or reconnect.
- `backend/main.py:47-54` ignores `language` when a session already exists on field, confirm, and submit routes.
- `frontend/index.html:2` is always `lang="en"` and is never updated.
- `frontend/src/components/ConfirmModal.tsx`, `StatusAndFeeTools.tsx`, `VoicePanel.tsx`, and `ActionLog.tsx` contain English-only visible strings.
- `backend/prompts.py:28-35` tells the model to speak primarily in the selected language, which can conflict with a later user switch unless the model overrides it.

Impact:

- A citizen can switch to Sinhala or Tamil while the Live voice model continues with the old language instruction.
- Some screens remain English, breaking the trilingual promise.
- Screen readers use the wrong language metadata.

Recommendation:

- Rebuild the Live session, or send an updated system instruction, when language changes.
- Pass language explicitly on every REST call and update state when it changes.
- Move all visible strings into the i18n dictionary.
- Set `document.documentElement.lang` on language change.
- Add a test that switches language and asserts the next model turn uses the new language.

### H8. Live API failures are swallowed, and the degraded UI looks healthy

Evidence:

- `backend/voice_bridge.py:202-227` catches connection errors, prints them, and breaks the loop.
- `backend/voice_bridge.py:47-53` falls back to simulated mode with a warning message only if the outer `run` catches an exception.
- Mid-session failures are not surfaced to the browser.
- `frontend/src/hooks/useSession.ts:103-106` sets `isConnected` from the WebSocket open event, not from Live health.
- There is no exponential backoff, circuit breaker, or session resumption.
- The greeting is best-effort and errors are printed.

Impact:

- The user can speak into a connection that no longer reaches Gemini.
- The UI implies voice is working when it is not.
- The fallback can silently change data and language.
- No metrics or alerts exist.

Recommendation:

- Send explicit `agent_state` events: connecting, live, degraded, reconnecting, failed.
- Surface the state in the microphone and connection pill.
- Add exponential backoff with jitter and a clear retry action.
- Do not silently fabricate data; require an explicit demo mode.
- Log structured error codes and latency to an observability service.

### H9. Upload and API resource limits are absent

Evidence:

- `backend/main.py:203-245` calls `await file.read()` with no size cap.
- No MIME or magic-byte validation exists.
- No request body limit is configured in FastAPI or Uvicorn.
- No rate limit exists on upload, chat, audio, or submit.
- Full-size image bytes are sent to Gemini Vision without downscaling; `Pillow` is not used in `backend/vision.py`.
- A user can open multiple WebSockets and stream audio concurrently.

Impact:

- A large upload can exhaust worker memory.
- A few clients can consume the Gemini quota.
- Vision cost and latency are higher than necessary.
- The free-tier backend is easy to knock over.

Recommendation:

- Enforce a 5 MB upload cap and a 1600 px maximum dimension.
- Decode, strip EXIF, and re-encode with Pillow before OCR.
- Add token-bucket rate limits per IP and session.
- Add a maximum concurrent WebSocket count.
- Configure request size limits at the reverse proxy and the app.
- Add usage metrics and a daily quota guard.

### H10. Accessibility and internationalization blockers remain

Evidence:

- `frontend/src/components/FormPanel.tsx:84-114` renders `<label>` without `htmlFor` and inputs without `id`, so labels are not programmatically associated.
- `frontend/src/components/ConfirmModal.tsx:33-34` and `ConsentModal.tsx:60-61` use `div.modal-overlay` and `div.modal-content` without `role="dialog"`, `aria-modal`, a label, or a focus trap.
- Focus is not moved into or restored from modals.
- `frontend/index.html:2` hardcodes `lang="en"`.
- No `aria-live` region announces new agent messages, tool updates, or submission results.
- `frontend/src/App.tsx:64` uses CSS `zoom` for font scaling, which is not a substitute for browser zoom and can cause layout and accessibility issues.
- Several English-only strings remain in modals and tools.
- Focus-visible styles, touch target sizes, and contrast need a full audit.

Impact:

- Screen reader users cannot reliably associate labels and values.
- Keyboard users can tab behind modals.
- Assistive technology reads Sinhala and Tamil text with English pronunciation.
- Critical status changes are silent.
- The portal does not meet WCAG 2.2 AA.

Recommendation:

- Add `id`/`htmlFor` to every field and error message.
- Implement a reusable accessible modal with `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, Escape handling, focus trap, and focus return.
- Add a polite live region for agent messages, tool actions, and submission status.
- Set the document language dynamically.
- Replace `zoom` scaling with root font-size scaling and test at 200% browser zoom.
- Localize all visible strings.
- Run axe and a keyboard/screen-reader pass before submission.

## 8. Medium findings

### M1. The JSON-LD block is invalid

Evidence: `frontend/index.html:60-81` is missing a comma between the last `Person` and the first `Question`, and the FAQ entries are embedded in `member` instead of a separate `FAQPage` object. This is a JSON syntax error.

Impact: search engines and validators reject the structured data; the SEO work does not take effect.

Recommendation: move FAQ entries into a separate `FAQPage` object, add commas, validate with the Rich Results Test, and add a CI HTML validation step.

### M2. Model identifiers are inconsistent across configuration files

Evidence:

- `.env.example:8-9` sets `LIVE_MODEL=gemini-2.5-flash-native-audio-latest` and `VISION_MODEL=gemini-3.5-flash`.
- `render.yaml:17-20` sets `LIVE_MODEL=gemini-2.5-flash-native-audio-latest` and `VISION_MODEL=gemini-3.5-flash-lite`.
- `backend/voice_bridge.py:21` defaults to `gemini-2.0-flash-exp`.
- `backend/main.py:61-62,100` uses defaults `gemini-2.0-flash-exp`, `gemini-2.0-flash`, and `gemini-3.5-flash`.
- `backend/vision.py:25` defaults to `gemini-2.0-flash`.

Impact: behavior depends on which file and environment win; the health endpoint can report a different model than the code uses by default; documentation cannot be trusted.

Recommendation: define one settings object with validated defaults, require the model names at startup, log the resolved values once, and use the same values in `.env.example`, `render.yaml`, README, and health.

### M3. Audit storage is split-brain and not operationally ready

Evidence: `backend/audit.py:37-50` runs `CREATE TABLE IF NOT EXISTS` for every write; `backend/audit.py:73-94` writes to Mongo if available and SQLite otherwise; `backend/audit.py:96-134` reads from only one store; there are no indexes, no retention, and no migration path.

Impact: events can be split across stores, queries can miss history, every write pays schema initialization cost, and the database grows without control.

Recommendation: initialize SQLite once at startup, add indexes on `(session_id, timestamp)`, choose a single primary store per environment, and add a migration and retention policy.

### M4. Form state is interpolated into the chat prompt without delimiting

Evidence: `backend/main.py:109-115` embeds `json.dumps(state.to_dict())` and the raw citizen message into a prompt, then asks the model to use tools. Field values are citizen-controlled. There are no safety settings, no input length limit, and no content filtering.

Impact: a crafted field value can attempt prompt injection, cause the model to call tools unexpectedly, or inflate token usage. The risk is limited by the server guardrail but not eliminated.

Recommendation: use structured content parts, delimit untrusted text, cap input length, add safety settings, and keep the submit guardrail independent of model behavior.

### M5. Performance and audio quality are not production-grade

Evidence:

- `frontend/src/audio/audioRecorder.ts:38-50` uses the deprecated `ScriptProcessorNode` on the main thread.
- Resampling averages samples without a proper low-pass filter.
- `frontend/src/audio/audioPlayer.ts:49-56` schedules chunks but has no barge-in or queue cap.
- Portal images are large: team images 832 KB, 671 KB, and 355 KB; hero 472 KB; banner 374 KB.
- There is no lazy loading or responsive image set.
- A 1.55 s splash delays the first meaningful paint.

Impact: audio glitches, echo, latency, wasted bandwidth, and slower LCP, especially on mobile networks.

Recommendation: move capture to `AudioWorklet`, use a proper resampler, add barge-in and a queue cap, compress images to WebP/AVIF with responsive sizes, lazy-load below-the-fold images, and shorten or skip the splash on repeat visits.

### M6. Client lifecycle and concurrency handling are fragile

Evidence: `frontend/src/hooks/useSession.ts:86-117` reconnects every 3 s with no backoff, `StrictMode` can double-invoke effects in development, there is no request abort or sequence guard on chat and field updates, and `actionLogs` grows without a cap.

Impact: duplicate connections and greetings, stale state overwrites, memory growth, and confusing logs.

Recommendation: guard connection creation with a ref, use exponential backoff with jitter, abort stale requests, cap the action log, and clean up timers and sockets on unmount.

### M7. Fees, labels, and defaults are unverified or wrong

Evidence:

- `frontend/src/components/StatusAndFeeTools.tsx:12-18` hardcodes five fee rates and excludes the illustrative service.
- `frontend/src/components/StatusAndFeeTools.tsx:138` uses `t(language, "navPortal")` as the service label, which renders "e-Services Home".
- `frontend/src/components/FormPanel.tsx:58` falls back to `LKR 100.00` when the config has no fee.
- `frontend/src/components/ServicePortal.tsx:11-16` hardcodes fees and processing times.
- No source is cited for the fees.

Impact: citizens can be shown incorrect statutory fees or processing times; the UI label is visibly wrong.

Recommendation: treat fees and times as config data with a source and an "illustrative" label; remove numeric defaults; fix the label key; add a test that every service has fee metadata.

### M8. Documentation, tracker, and demo script drift from the code

Evidence:

- `docs/demo-script.md:49` says the success screen displays the tracking reference; the modal closes and does not reopen.
- `docs/demo-script.md:52-53` says showing `services/illustrative_other.json` swaps the entire form without code changes; the portal and fee table are hardcoded.
- `docs/impact.md:40` claims a camera capture button; the code uses a file picker and a synthetic canvas sample.
- `docs/responsible-ai.md:27` says users can clear session data at any time; no delete endpoint exists.
- `docs/submission.md:42` calls the illustrative config a second-country service; it is a Sri Lankan community water service.
- `docs/impact.md:21` claims 100% pre-submission verification; the guardrail only checks presence.
- `TRACKER.md` still lists pre-freeze items as complete and has no entries after the feature freeze.

Impact: judges and reviewers will find claims that the code does not support; the submission loses credibility.

Recommendation: update the demo script to the actual success and error behavior, remove the camera and data-deletion claims or implement them, correct the illustrative service description, replace unsupported metrics, and add a final tracker entry dated 2026-12-08.

### M9. Tests do not cover the risky paths, and their environment is not isolated

Evidence:

- 21 tests exist, mostly API, config, guardrail, and tool unit tests.
- No tests cover Vision, chat, upload, CORS, WebSocket origin, duplicate submit, language switching, or the frontend.
- `backend/tests/test_api.py` imports `app` and the global `sessions`; it does not reset state between tests.
- `backend/main.py:12` loads `.env`, so tests can use a real MongoDB URI if one is present.
- `pytest` is not installed in the available Python environment, so the 21/21 claim is unverified here.
- There is no CI workflow, frontend test runner, or Playwright suite.

Impact: the highest-risk paths are untested; tests can pollute a real database or pass only in one environment.

Recommendation: add a `conftest.py` that forces SQLite, clears sessions, and blocks Mongo; mock Gemini for unit tests; add integration tests for upload and submit; add Playwright tests for the demo path; run pytest and the frontend build in CI.

### M10. Error handling and observability are incomplete

Evidence:

- `backend/main.py:159-167` returns a generic "Received: ..." reply on any chat failure.
- `backend/vision.py:69-73` hides Vision failures behind a synthetic success.
- `backend/voice_bridge.py:47-53,202-227` prints errors and continues or falls back.
- There are no structured logs, request ids, latency metrics, error rates, or external alerting.
- The health endpoint cannot detect dependency failure.

Impact: failures are hard to diagnose, and users receive misleading success responses.

Recommendation: add structured JSON logs with request and session ids, counters and histograms for Gemini and audit calls, a dependency-aware readiness check, and a visible error state in the UI.

### M11. Production frontend configuration is fragile

Evidence:

- `frontend/src/config.ts:9-12` falls back to `http://127.0.0.1:8000` when `VITE_API_URL` is unset.
- `frontend/vite.config.ts:31-36` defines `__API_BASE__` and `__WS_BASE__`, but the app reads `import.meta.env`, so the defines are unused.
- `render.yaml` configures backend variables only; there is no documented frontend build environment file.
- The deployed site currently works, but a rebuild without the Pages environment variable will silently point at localhost.

Impact: a production build can ship with a broken API URL; the dead defines confuse maintainers.

Recommendation: fail the production build when `VITE_API_URL` is missing, remove unused defines, document the Cloudflare Pages variables, and add a build-time assertion plus a smoke test against the deployed URL.

### M12. Privacy promises are not implemented

Evidence:

- `docs/responsible-ai.md` says no voiceprints are retained and users can clear session data.
- Audio is streamed to Gemini; images are sent to Gemini Vision; there is no deletion endpoint and no retention policy for audit records or session state.
- Consent is displayed but not recorded, and the WebSocket auto-connects before acceptance.

Impact: privacy claims are stronger than the implementation; a citizen cannot exercise the stated control.

Recommendation: implement `DELETE /api/session/{id}` with authorization, record consent and deletion events, document processing purposes and retention, and ensure the consent screen accurately describes what is sent to Gemini.

## 9. Low findings

### L1. Em dash violates the documentation rule

Evidence: `.env.example:4` contains a Unicode em dash; `AGENTS.md:13` prohibits em dashes in docs and UI.

Impact: direct rule violation; minor review friction.

Recommendation: replace it with a colon or hyphen and add a grep check to CI.

### L2. Repository hygiene is inconsistent

Evidence: `git status` shows untracked `.agents/`, `.claude/`, `agent/`, and `skills-lock.json`; there is no CI workflow and no lint configuration for the backend.

Impact: accidental commits, inconsistent tooling, and no automated quality gate.

Recommendation: decide whether skill assets belong in the repo, add `.gitignore` entries if not, add a CI workflow for build and tests, and add Ruff or Flake8 plus mypy.

### L3. No license file

Evidence: no `LICENSE` at the repository root.

Impact: unclear reuse terms for judges, partners, and future contributors.

Recommendation: add an explicit license or a clear "all rights reserved, prototype only" notice consistent with team intent.

### L4. Minor UI correctness issues

Evidence: the portal search only matches the service id, not localized titles or descriptions (`frontend/src/components/ServicePortal.tsx:104`); the tracker service label uses the wrong i18n key (`frontend/src/components/StatusAndFeeTools.tsx:138`); the illustrative service is missing from the fee table (`frontend/src/components/StatusAndFeeTools.tsx:12-18`).

Impact: small but visible quality issues during a demo.

Recommendation: search localized labels and ids, add the missing asset or remove the image slot, fix the label key, and either include or explicitly exclude the illustrative service from the fee table.

### L5. SEO metadata is over-stuffed and partly invalid

Evidence: `frontend/index.html` repeats long keyword lists in meta tags, and the JSON-LD is malformed (see M1).

Impact: search engines may ignore the metadata; it reads as spam.

Recommendation: use concise titles and descriptions, one valid JSON-LD graph, and standard Open Graph tags.

## 10. What works well

- The frontend production build is clean: TypeScript and Vite pass.
- The service JSON schema is clear, localized, and easy to extend on the backend.
- The submit guardrail correctly blocks unconfirmed and incomplete submissions, and a field edit resets confirmation.
- Guardrail tests cover the most important safety invariant.
- The audit logger has a MongoDB primary and SQLite fallback, and it redacts NIC and phone patterns.
- No real secrets are tracked in git; `.env` is ignored.
- The demo uses synthetic data and a synthetic sample document.
- The WebSocket bridge cleanly separates browser audio from Gemini Live and forwards tool results to the UI.
- The portal visual design is cohesive and close to the government service style it references.

## 11. Top 10 priority actions

| Rank | Action | Finding |
|---:|---|---|
| 1 | Remove wildcard CORS, validate WebSocket origins, add session tokens, rate limits, and quotas | C1 |
| 2 | Reject invalid uploads, stop fabricating OCR data, and require successful extraction before marking a document uploaded | C2 |
| 3 | Fix the submit success and error flow, make submission idempotent, and repair print CSS | C3 |
| 4 | Add local draft state plus debounced or save-on-blur field updates | H1 |
| 5 | Gate connection on consent, unify or clearly separate text and voice, and disable fabricated fallback in production | C4 |
| 6 | Validate field ids and values against the service schema and validate tool arguments | H2 |
| 7 | Minimize audit PII, protect audit and track endpoints, record consent, and store an immutable submission snapshot | H3 |
| 8 | Replace hardcoded portal and fee data with config-driven data, and resolve the scope conflict | H4 |
| 9 | Replace the regex benchmark with an honest end-to-end evaluation and correct all claims | H5 |
| 10 | Persist sessions and submissions, add TTL and cleanup, and make health checks dependency-aware | H6 |

Also urgent: rebuild the Live prompt on language change (H7), surface Live failures (H8), enforce upload and rate limits (H9), and fix form and modal accessibility (H10).

## 12. Audit limitations

- No live Gemini key was used for voice, chat, or OCR. Behavior under real model responses may differ.
- Backend tests were not run because pytest and the requirements are not installed in the available Python environment.
- No browser automation or accessibility tooling was run.
- No MongoDB data was inspected, so production audit contents and volume are unknown.
- The Cloudflare Pages build environment was not inspected; the deployed frontend loads today, but the API URL fallback risk remains.
- The CORS finding was verified against the deployed backend; other endpoints were reviewed statically.
- The working tree already contained a modified `AGENTS.md` and untracked skill directories before this audit; they are not part of the application code review.
