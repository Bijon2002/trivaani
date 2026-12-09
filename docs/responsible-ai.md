# Responsible AI and Safeguards: Trivaani

Trivaani is designed with privacy and user-control principles in mind. This document describes implemented safeguards and known limits; it is not a legal compliance certification.

## 1. Core Principle: Server-Enforced Safety

The model alone is never trusted to make final state mutations or submit citizen applications.
- Server guardrail: The backend submit path checks `session_state.confirmed == True`, `session_state.consent_granted == True`, and that required fields and documents are complete.
- If the model calls `submit_application` before the citizen explicitly clicked or spoke "Confirm" on the review screen, the server strictly rejects the tool call with `GUARDRAIL_BLOCKED: Confirmation required`.
- Two-step flow:
  1. The model calls `request_confirmation(summary)`.
  2. The UI displays the full confirmation modal listing every field.
  3. The citizen explicitly reviews and confirms.
  4. Only then can `submit_application` succeed.

## 2. Privacy and Data Handling

- Fake data only in development and testing: All test samples in `samples/` use synthetic names, fake NIC numbers (e.g., `199012304567` or `901234567V`), and fictional addresses.
- Redacted audit logs: The backend MongoDB Atlas audit log (with SQLite fallback) stores events (`FIELD_SET`, `DOC_READ`, `CONFIRM_REQUESTED`, `SUBMITTED`), and redacts full NIC numbers and phone numbers before persisting.
- Ephemeral processing: Document photos submitted for OCR and field extraction are processed in memory and not stored permanently on server disks.

## 3. Consent Screen

Before audio streaming starts, Trivaani displays a clear consent banner:
- Citizens are informed that microphone audio is streamed to the AI assistant to help fill the form.
- No biometric voiceprints are retained.
- Users can stop the assistant and close the session. Session records expire after `SESSION_TTL_SECONDS`; audit events follow `AUDIT_RETENTION_DAYS`. The prototype UI does not expose immediate user-triggered deletion.

## 4. Known Limitations

We state the limitations of Trivaani honestly:
1. Speech recognition in noisy environments: Background road or crowd noise can degrade transcription accuracy for regional accents. Users can edit any field manually in the UI.
2. Low-quality document scans: Blurry or poorly lit photos of damaged handwritten birth registers may lead to OCR misreads. Trivaani returns per-field confidence scores and prompts the user to verify low-confidence fields.
3. No live government database link: This prototype models the Form B 63 field set and simulates submission to its own audit backend. It is not currently connected to live government production registries.
4. Model voice latency: WebSocket audio streaming depends on network bandwidth. In low-bandwidth areas, the fallback text interface ensures accessibility.
5. Prototype scope: Only the birth certificate demo and illustrative config are active; additional service configs are examples.
