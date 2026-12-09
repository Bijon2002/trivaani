# Trivaani Improvement Plan

Date: 2026-12-08. Submission target: 2026-12-10. Feature freeze under `AGENTS.md:14` has passed, so this plan treats every item as a bug fix, safety fix, polish, or documentation correction. Do not add new product features before submission.

Status note: this is a historical planning document. Completed items and remaining work are tracked in `TRACKER.md`; current architecture notes are in `ARCHITECTURE.md`.

## 1. Context and constraints

- The demo path must work reliably: consent, voice or text input, form fill, document upload, missing check, review, confirm, submit, success, tracking, print.
- Gemini remains the only AI provider.
- All sample data must stay synthetic.
- Secrets stay in `.env`; never commit them.
- `submit_application` must continue to fail unless `state.confirmed == True`.
- No em dashes in docs or UI text.
- Scope resolved: four additional Sri Lankan service configs were moved to `examples/`; `services/` now contains the demo service and the illustrative config.

## 2. Priorities

1. Protect the demo from visible failure.
2. Stop fabricated data and misleading claims.
3. Close the worst security and privacy holes.
4. Make the form usable for a real person typing on a slow connection.
5. Make the submission honest, testable, and reproducible.

Do not spend time on new service configs, new visual features, or large framework changes before 2026-12-10.

## 3. Phase 0: demo-critical fixes before submission

### P0.1 Remove wildcard CORS and add minimal abuse controls

Problem: C1. The backend echoes any origin with credentials and accepts unauthenticated calls.

Changes:

- In `backend/main.py`, remove `"*"` and the empty `FRONTEND_URL` fallback from `allow_origins`.
- Keep only localhost, `https://trivaani.pages.dev`, and the exact contents of `FRONTEND_URL` after validation.
- Restrict `allow_methods` and `allow_headers` to what the app uses.
- In `/ws/session`, reject connections whose `Origin` is not in the allowlist.
- Add a small in-process rate limiter for chat, field, upload, confirm, and submit. If adding a dependency is risky, enforce a per-IP token bucket in middleware for the demo.
- Add a maximum number of concurrent sessions and a maximum upload size.
- If time allows, add a signed session token returned by a new lightweight session bootstrap and required on REST and WebSocket calls.

Acceptance criteria:

- A preflight from `https://evil.example` does not return that origin in `access-control-allow-origin`.
- A WebSocket handshake from a disallowed origin is rejected.
- The deployed Pages origin still works.
- A burst of requests receives 429 after the configured limit.
- Existing guardrail and API tests still pass.

Effort: 2 to 3 hours.

### P0.2 Stop fabricated OCR and reject invalid documents

Problem: C2. Blank or arbitrary files count as uploaded, and failed OCR returns synthetic identity data.

Changes:

- In `backend/main.py`, cap uploads at 5 MB before reading or immediately after reading with a streaming limit.
- Allow only `image/jpeg`, `image/png`, and `image/webp`. Verify magic bytes with Pillow, not only the client MIME type.
- Reject empty files and undecodable images with HTTP 400.
- In `backend/vision.py`, remove the automatic mock fallback from the production path. Return a structured error, or return a visible `needs_review` result with no extracted values.
- Keep mock extraction only behind an explicit `DEMO_MOCK_OCR=true` flag and label it in the response and UI.
- In `backend/session_state.py`, mark a document uploaded only after extraction succeeds and at least one target field is present.
- Remove the `0.95` default confidence. Return 0 or null when no score exists.
- Apply OCR values only above a configurable threshold, and never overwrite a non-empty manual value without confirmation.

Acceptance criteria:

- Uploading an empty file returns 400 and does not satisfy a mandatory document.
- Uploading a text file named `.jpg` returns 400.
- A Vision failure returns an error or `needs_review`, not Kasun Perera or `199512345678`.
- A mandatory document appears missing until a valid extraction succeeds.
- Unit tests cover empty, oversize, wrong MIME, corrupt image, successful extraction, and failed extraction.

Effort: 3 to 4 hours.

### P0.3 Repair the submit, success, error, print, and idempotency flow

Problem: C3. The modal closes before the result, errors are invisible, and print is blank.

Changes:

- Add explicit modal states: `editing`, `submitting`, `success`, `error`.
- Do not close the modal when submit is sent. Show a spinner and disable the button.
- On `submit_result`, set `success` when the result is `SUCCESS`, and `error` with the server message when it is `BLOCKED`.
- On REST submit, return the full state and result, not only status and id.
- Navigate to the success view or reopen the modal on success. Ensure the tracking reference is visible.
- Replace the inline `display: none` on `.printable-receipt` with a class that is hidden on screen and shown in print. Add `display: block` in the print rule.
- In `backend/tools.py`, check `state.submitted` before creating a new reference and return the existing reference.
- Write the `SUBMITTED` audit event before reporting success. If the audit write fails, return an error and do not mark submitted, or use an outbox.
- Add a test for double submit and a test for blocked submit after incomplete fields.

Acceptance criteria:

- Submitting a complete confirmed form shows the success screen with a reference.
- Submitting an incomplete or unconfirmed form shows a readable error in the modal.
- Clicking Print opens a print preview containing the receipt text, not a blank page.
- Double clicking submit returns the same reference.
- The REST path and WebSocket path behave the same.

Effort: 2 to 3 hours plus test time.

### P0.4 Fix manual typing with local draft state and debounced saves

Problem: H1. Every keystroke calls the server and the input is controlled by the server response.

Changes:

- Add a local `drafts` map in `FormPanel` or `useSession` keyed by field id.
- Initialize drafts from `sessionData` when a field receives focus or when state changes from voice or OCR.
- Update the input from local state immediately on change.
- Debounce the save by 400 ms, or save on blur, and cancel the timer on unmount.
- Use an `AbortController` and a request sequence number so an older response cannot overwrite a newer draft.
- Apply the server response only if it matches the latest sequence for that field.
- Audit the committed value, not every intermediate character.

Acceptance criteria:

- Typing a 20-character name under 500 ms simulated latency preserves the exact text.
- Pausing for 500 ms sends one field update, not one per character.
- A late response for an old value does not overwrite the current text.
- Voice and OCR updates still replace the draft when they arrive.
- A field edit still resets confirmation.

Effort: 2 to 3 hours.

### P0.5 Gate connection on consent and stop presenting fake fallback as live

Problem: C4. The WebSocket and Live greeting start before consent; simulated mode fakes data.

Changes:

- Change the mount effect in `useSession` so it fetches services and config but does not connect.
- Connect only from the consent accept handler, or from the first explicit microphone or text action after consent.
- Record `CONSENT_GRANTED` with a timestamp and policy version.
- If consent is declined, keep the portal usable but disable voice and form submission.
- Disable the fabricated simulated mode in production. If a fallback is required for the demo, restrict it to an explicit `DEMO_MODE` and show a persistent "Demo fallback, not live Gemini" banner.
- Make the fallback service-aware or remove it.
- Unify text and voice if feasible: send typed text through the same Live WebSocket as text turns. If that is too risky before submission, label text as "Text chat" and voice as "Voice" and make the state-sharing limitation explicit in the demo.
- Make the connection pill reflect agent state: live, degraded, reconnecting, or offline.

Acceptance criteria:

- No WebSocket or Gemini call occurs until consent is accepted.
- Declining consent does not start the microphone or create a session.
- A Live failure shows a visible degraded state and does not inject fake fields.
- The demo script describes the actual behavior.

Effort: 3 to 4 hours.

### P0.6 Validate fields and tool arguments against the service schema

Problem: H2. Any field id and any value can pass completeness.

Changes:

- Add a `validate_field` function in `backend/session_state.py` or a new `validation.py`.
- Reject unknown field ids.
- Enforce `text`, `date`, `select`, `tel`, and NIC formats.
- Reject select values that are not in `field.options`.
- Normalize whitespace and date formats before storing.
- In `backend/tools.py`, parse arguments with a small Pydantic model or explicit checks before calling `set_field`.
- Return structured errors to the model and UI.
- In `backend/tools.py`, use the requested `service_id` only to confirm it matches the active service, or remove the unused argument from the contract.
- Add config validation that document extractable field ids exist in the form.

Acceptance criteria:

- `set_form_field` with `field_id=does_not_exist` returns an error and does not change state.
- A select value outside the options is rejected.
- An invalid date is rejected.
- A blank value can clear a field, but a required field then appears missing.
- Tool argument validation tests cover unknown fields, invalid options, invalid dates, and valid values.

Effort: 3 to 4 hours.

### P0.7 Reduce audit PII and protect audit and track endpoints

Problem: H3. Names, addresses, and dates of birth are stored and readable without authorization.

Changes:

- Log field ids and hashes, not raw values, for `FIELD_SET`.
- Keep the full value only in the encrypted application record if one is required.
- Never log raw uploaded images or OCR text.
- Add a `CONSENT_GRANTED` event and a `SUBMISSION_SNAPSHOT` event with a hash of the submitted state.
- Protect `/api/session/{id}/audit` and `/api/track/{ref}` with the session token or a separate tracking secret.
- Add indexes on `session_id` and `timestamp`.
- Initialize SQLite once at startup, not per write.
- Document retention and add a delete endpoint if time permits.

Acceptance criteria:

- Audit output contains no full name, address, date of birth, NIC, or phone number.
- An unauthenticated audit request is rejected.
- Tracking still works with a valid reference and token.
- A submission snapshot hash is present for a successful submit.
- SQLite schema initialization runs once.

Effort: 2 to 3 hours for the minimal version; 1 day for full hardening.

### P0.8 Correct the public claims and documentation

Problem: H4, H5, M8. Several claims do not match the implementation.

Changes:

- Rename `eval/results.md` to make clear it is an offline rule-based parser benchmark, or add a clear banner at the top.
- Remove "100% guardrail adherence" and "100% pre-submission verification" unless measured.
- Update README to distinguish backend config-driven services from the hardcoded portal presentation.
- Remove or correct the camera capture claim.
- Remove or implement the "clear session data" claim.
- Correct the illustrative service description. It is a Sri Lankan community water connection, not a second country.
- Update the demo script to match the new submit and success behavior.
- Fix the JSON-LD syntax and validate it.
- Replace the em dash in `.env.example:4`.
- Update `TRACKER.md` with a dated entry and the judging criterion.
- Decide the scope conflict: either remove the extra services or amend the scope rule and all docs. Recommended for submission: keep the demo and illustrative configs, move the four extra services to an `examples/` folder or remove them, and state the scope clearly.

Acceptance criteria:

- No claim in README or docs contradicts the code.
- The demo script passes in a dry run.
- The JSON-LD validates.
- No em dashes remain in docs or UI.
- The scope statement is consistent across `AGENTS.md`, README, and `docs/submission.md`.

Effort: 2 to 3 hours.

### P0.9 Quick accessibility fixes

Problem: H10. Labels are not associated, modals lack roles and focus management, and language metadata is static.

Changes:

- Add `id` to every input and `htmlFor` to every label.
- Add `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, Escape handling, focus trap, and focus return to both modals.
- Add an `aria-live="polite"` region for agent messages, tool results, and submission status.
- Update `document.documentElement.lang` when language changes.
- Add visible focus styles.
- Localize the confirm modal and tracker strings if time allows.
- Replace CSS `zoom` font scaling with root font-size scaling.

Acceptance criteria:

- Tab order stays inside an open modal and returns to the trigger on close.
- Labels are announced with their inputs by a screen reader.
- The document language changes with the UI language.
- Submission success and errors are announced.
- Keyboard-only completion of the demo path is possible.

Effort: 2 to 3 hours.

## 4. Phase 1: submission-day verification

Run this checklist on 2026-12-09 and again on 2026-12-10 before the demo.

### Build and tests

```bash
python -m pytest -q
cd frontend
npm run build
```

If pytest is still unavailable, create a clean virtual environment and install `requirements.txt`; do not claim tests pass without running them.

### Backend checks

- Health returns the resolved model names.
- CORS rejects a hostile origin.
- WebSocket rejects a hostile origin.
- Empty upload is rejected.
- Wrong MIME upload is rejected.
- Oversize upload is rejected.
- Valid synthetic NIC image extracts fields and does not fabricate data.
- Unconfirmed submit returns 403.
- Incomplete confirmed submit returns 403.
- Complete confirmed submit returns a reference.
- Second submit returns the same reference.
- Audit endpoint requires authorization.
- Track endpoint works for the current process and returns a clear message after restart if not persisted.

### Frontend checks

- Consent is required before connection.
- Declining consent does not open a socket.
- Voice connects, greets, and fills a field.
- Text fills a field and the form updates.
- Manual typing at normal speed preserves every character.
- Language switch changes the visible UI and the next agent reply.
- Document upload shows a clear success or failure.
- Review modal shows all values.
- Confirm enables submit.
- Submit shows success and reference.
- Print preview contains the voucher.
- A blocked submit shows an error.
- Tracker finds the reference in the current process.
- Mobile width and 200 percent browser zoom remain usable.
- Keyboard-only path works.

### Demo readiness

- Use a backup recorded video in case Live or network fails.
- Keep a synthetic sample image ready.
- Disable any real personal data.
- Confirm `.env` is not committed.
- Verify the deployed frontend points to the deployed backend.
- Capture proof screenshots for `docs/proof/`.
- Tag the submission commit.

## 5. Phase 2: post-submission hardening

These items are too large or risky for the current freeze. Do them after submission.

### Security and privacy

- Add real authentication and signed session tokens.
- Store sessions and submissions in MongoDB or Redis with TTL.
- Add per-IP and per-session quotas with a shared store.
- Add a content security policy, security headers, and dependency scanning.
- Add a data retention policy, deletion endpoint, and consent audit.
- Add encryption for any stored form values.
- Add an audit hash chain for tamper evidence.
- Add a privacy impact assessment for audio and document processing.

### Correctness and data integrity

- Replace free-form `set_form_field` with typed tool schemas per field.
- Add cross-field validation and duplicate application detection.
- Add document type classification and authenticity checks.
- Add confidence thresholds with a citizen review step for OCR.
- Persist the exact submitted snapshot and allow a tracking lookup after restart.
- Add idempotency keys for submit.

### Architecture

- Use Redis or a database for sessions and pub/sub.
- Separate the Live voice bridge and REST chat into explicit modes or unify them through Live text turns.
- Add exponential backoff, circuit breakers, and reconnect with session resumption.
- Add a dependency-aware readiness endpoint.
- Add structured logging, tracing, and metrics.
- Add a queue for audit writes and OCR processing if latency grows.

### Frontend quality

- Move portal metadata, categories, icons, and fees fully into config.
- Replace `ScriptProcessorNode` with `AudioWorklet`.
- Add proper resampling, barge-in, and playback queue limits.
- Optimize images to WebP or AVIF with responsive sizes and lazy loading.
- Add a component library or design tokens for consistent focus and contrast.
- Add Vitest and Playwright.
- Add a language switcher that updates every string and the document language.
- Add reduced-motion support and remove the blocking splash on repeat visits.

### Operations

- Add CI for backend tests, frontend build, lint, typecheck, and Playwright.
- Add a staging environment and smoke tests.
- Add uptime and error alerts.
- Add a rollback procedure and release checklist.
- Add a LICENSE and repository hygiene policy.

## 6. Test plan

### Backend unit tests

Add or extend tests for:

- Guardrail: unconfirmed, incomplete fields, missing documents, confirmed and complete, edit after confirm.
- Validation: unknown field, invalid select, invalid date, invalid phone, invalid NIC, blank clear.
- Upload: empty, oversize, wrong MIME, corrupt image, valid image, Vision failure, low confidence.
- Submit: duplicate submit, audit failure, REST and WebSocket parity.
- Audit: redaction, no raw PII, consent event, submission snapshot, SQLite fallback, Mongo fallback.
- Config: duplicate field ids, invalid document references, localized labels present.
- Chat: tool call loop, tool error, model error, fallback does not claim success.
- WebSocket: disallowed origin, session token, language switch, confirm, submit.

### Backend integration tests

- Create session, fill all fields, upload document, request confirmation, confirm, submit, track.
- Restart the process and verify tracking behavior is explicit.
- Two sessions do not share state.
- Two workers do not claim shared state if not supported.

### Frontend tests

Add Vitest for:

- Debounced field save and stale response handling.
- Consent gate.
- Modal state machine.
- Language switch updates strings and `lang`.
- Error rendering for blocked submit.

Add Playwright for:

- First load, consent, portal, service selection.
- Text-only fill, review, confirm, submit, success, print preview.
- Upload valid and invalid files.
- Blocked submit shows an error.
- Language switch across the demo path.
- Keyboard-only path.
- Mobile viewport and 200 percent zoom.

### Manual accessibility checks

- Keyboard tab and shift-tab through every view.
- Screen reader announces labels, errors, live updates, and modal titles.
- Focus is trapped in modals and restored on close.
- Color contrast meets WCAG 2.2 AA.
- Touch targets are at least 44 by 44 pixels.
- Content remains usable at 200 percent zoom.

## 7. Suggested sequencing and effort

| Order | Work item | Effort | Owner suggestion |
|---:|---|---|---|
| 1 | CORS, origin check, rate limits | 2 to 3 h | Backend |
| 2 | Upload and OCR integrity | 3 to 4 h | Backend and Vision |
| 3 | Submit, success, error, print, idempotency | 2 to 3 h | Frontend and Backend |
| 4 | Typing draft and debounce | 2 to 3 h | Frontend |
| 5 | Consent gate and fallback labeling | 3 to 4 h | Frontend and Backend |
| 6 | Field and tool validation | 3 to 4 h | Backend |
| 7 | Audit PII and endpoint protection | 2 to 3 h | Backend |
| 8 | Claims, docs, tracker, JSON-LD, scope decision | 2 to 3 h | Lead and Docs |
| 9 | Accessibility quick wins | 2 to 3 h | Frontend |
| 10 | Full verification and demo rehearsal | 4 to 6 h | Whole team |

Total: about 25 to 36 engineering hours. Parallelize by area. If time is short, do items 1 to 5, item 8, and the demo rehearsal first. Items 6, 7, and 9 are still important, but the demo path and truthful claims come first.

## 8. Scope decision

The current repository conflicts with `AGENTS.md:7`. Choose one path before submission:

Scope decision: Option A was chosen. The four additional service configs now live in `examples/` and are not loaded at runtime.

Option A, recommended for rule compliance:

- Keep `birth_certificate` and `illustrative_other`.
- Move the other four service JSON files to `examples/` or remove them.
- Update README and docs to say the prototype focuses on the demo service and one illustrative config.

Option B, recommended only if the team agrees to change the rule:

- Keep all five Sri Lankan services plus the illustrative config.
- Amend `AGENTS.md`, README, and submission docs to state that scope explicitly.
- Make the portal and fee data config-driven so the claim is true.

Do not keep five services while claiming a two-service scope.

## 9. Rollback and risk control

- Make each fix behind a small commit with a clear message.
- Do not bundle unrelated changes.
- Keep a known-good deployment and a recorded demo video.
- If a Live or OCR change is risky, keep the previous behavior behind a demo flag and show the honest degraded state.
- Do not add a new dependency unless it is already in `requirements.txt` or the frontend lockfile.
- If a fix cannot be verified, revert it rather than shipping an untested change.
- Re-run the full checklist after every merge.

## 10. Definition of done

The submission is ready when:

- The demo path works end to end from consent to printed voucher.
- No fabricated data appears in production mode.
- A blank upload cannot satisfy a mandatory document.
- Submit is idempotent and errors are visible.
- Manual typing is reliable at realistic latency.
- CORS and WebSocket origins are restricted.
- Audit output contains no raw PII.
- The 91.7 percent and 100 percent claims are either measured honestly or removed.
- The scope statement is consistent with the repository.
- The frontend build and backend tests pass in a clean environment.
- The demo script matches the actual UI.
- The team has a backup recording and a tagged submission commit.
