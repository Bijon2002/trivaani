# Project Submission: Trivaani

Ready-to-paste submission template for DevFest Sri Lanka 2026 (AI Kasthiram).

## 1. Overview (Presentation and clarity - 10%)
- **Project name:** Trivaani ("tri" = three, "vaani" = voice/speech)
- **One-line pitch:** One voice assistant for any citizen, in Sinhala, Tamil or English. Built in Sri Lanka, reusable for any office or country.
- **Track:** Government Digitalisation

## 2. Problem and impact (Impact and fit to the theme - 25%)
- **The problem and who it affects:**
  In Sri Lanka, many citizens visit Divisional Secretariats, the Registrar General's Department, the Department of Immigration and Emigration, and the Department of Motor Traffic to apply for essential documents (Birth/Marriage Certificates, Passports, Driving Licences, Grama Niladhari certificates). Citizens who are elderly, less tech-savvy, or only comfortable speaking Sinhala, Tamil, Singlish, or Tanglish struggle with long bureaucratic forms and may make wasted trips because a supporting document or entry is missing.
- **Impact in your track:**
  - **Time saved (design goal):** Aims to reduce form completion time versus handwritten or counter-assisted entry through voice input and document auto-fill; the prototype has not yet been timed in a public-office pilot.
  - **Fewer wasted trips:** Real-time `check_missing()` flags missing fields and documents before the citizen leaves home or queues at a counter.
  - **Inclusive access:** Native Sinhala, Tamil, and English UI + code-mixed speech support + Simple Mode (large buttons, A-/A/A+ text scaling, voice read-aloud).
  - **Public office adoption:** Config-driven JSON services let a ministry or Divisional Secretariat add supported forms without changing backend code.

## 3. Solution and Google AI (Use of Google AI and technical depth - 25%)
- **What you built:**
  A trilingual Sri Lankan citizen e-Services portal (`eservices.gov.lk` style) with a real-time AI voice assistant, Gemini Vision document scanner, server-enforced confirmation guardrails, application status tracker, statutory fee calculator, and printable submission summary.
- **Google AI products used:**
  - Google Gemini Live API (`gemini-2.5-flash-native-audio-latest`)
  - Google Gemini API (`gemini-3.5-flash` for Vision OCR and Function-Calling Chat)
  - Google AI Studio
- **How you use Google AI:**
  1. **Gemini Live API:** Streams bidirectional 16 kHz PCM microphone audio and 24 kHz audio replies over WebSockets for natural conversation in Sinhala, Tamil, English, Singlish, and Tanglish.
  2. **Gemini Function Calling:** Executes structured tools (`get_service_requirements`, `set_form_field`, `read_document`, `check_missing`, `request_confirmation`, `submit_application`) to update the live form in real time.
  3. **Gemini Vision (Structured JSON Schema):** Extracts fields and per-field confidence scores from photos of Sri Lankan NICs, birth slips, and medical certificates.
- **Architecture:**
  - **Frontend:** React + TypeScript + Vite (`frontend/`) with Web Audio API capture/playback, `eservices.gov.lk` service portal, 4-step guided wizard, Simple Mode, Status Tracker, and Fee Calculator.
  - **Backend:** FastAPI (`backend/`) managing WebSocket voice bridge, REST chat/OCR/tracking endpoints, JSON service config loader, and server-side guardrails.
  - **Database:** MongoDB Atlas (`motor` async driver) for redacted audit logs, with SQLite fallback for offline/test runs.
- **Other tools and services:**
  FastAPI, React, TypeScript, Vite, MongoDB Atlas (`motor`/`pymongo`), SQLite (`aiosqlite`), Cloudflare Pages (frontend hosting), Render (backend hosting), `pytest`.
- **Architecture diagram:**
  See `docs/architecture.png`.

## 4. What's new (Innovation and originality - 20%)
- **What makes it different:**
  - **An agent that completes the task, not a Q&A bot:** Trivaani actively fills form fields in the UI as you speak, scans documents to auto-populate fields, checks what is missing, and prepares a printable submission summary.
  - **Config-driven service definitions:** Adding a supported service requires only a JSON file in `services/` with no code changes. The active prototype demonstrates the birth certificate demo and an illustrative second service (`illustrative_water_connection`); additional sample configs for marriage certificates, passports, driving licences, and Grama Niladhari certificates are kept in `examples/` and are not active in the demo.
  - **Server-enforced safety:** `submit_application` is blocked on the server unless `session_state.confirmed == True` and the application is complete.

## 5. Working prototype (Working prototype - 15%)
- **Demo video:** *(Add YouTube / Google Drive link under 3 minutes before 10 Dec)*
- **Code repository:** https://github.com/Bijon2002/trivaani.git
- **Live link:** https://trivaani.pages.dev
- **What works today:**
  - End-to-end trilingual voice and text chat filling form fields in real time via Gemini tool calling when a Gemini key is configured.
  - Document upload and Demo Sample NIC scanning through Gemini Vision OCR with confidence scores; demo mode provides a scripted fallback for the birth certificate flow.
  - Two active service configs loaded dynamically from JSON: the birth certificate demo and the illustrative community water connection. Additional configs remain available in `examples/` as non-active samples.
  - Application Status Tracker (`/api/track/{reference_id}`) and Statutory Fee Calculator.
  - Server-enforced confirmation modal, printable B 63 submission summary, and redacted audit trail.
  - Scripted parser benchmark (`eval/results.md`, 120 utterances): Sinhala 83.3% (25/30), Tamil 83.3% (25/30), Singlish 100.0% (30/30), Tanglish 100.0% (30/30), Overall 91.7% (110/120). This is a rule-based matching check, not a live Gemini accuracy evaluation.
  - Automated test suite: 28/28 backend tests passing (`pytest`) and a clean production Vite build.

## 6. Responsible AI and what's next (Responsible AI and what's next - 5%)
- **Risks and safeguards:**
  - **Premature or hallucinated submission:** Prevented by server-side `check_submit_guardrail` requiring explicit UI confirmation (`state.confirmed == True`); any field edit resets confirmation.
  - **Personal data privacy:** Synthetic/fake data only in `samples/`; explicit citizen consent modal before mic activation; sensitive NIC and phone numbers are redacted before persisting to MongoDB Atlas / SQLite audit logs; uploaded photos are processed in memory.
  - **Known limits:** Noisy environments can lower speech accuracy (mitigated by manual field editing and text fallback); blurry document photos can cause OCR misreads (mitigated by per-field confidence scores); only the birth certificate demo and illustrative config are active, with other service configs kept as examples; there is no live government registry integration yet.
- **What's next:**
  - Partner with Divisional Secretariats for pilot self-service kiosks in Sinhala and Tamil.
  - Integrate with official government APIs (Lanka Government Cloud / e-Grama Niladhari) with citizen OTP verification.
  - Add offline-first voice caching and SMS/WhatsApp application status notifications.

## 7. Bonus points (Not scored)
- **Did your team claim the Gemini credits from Google?** Yes *(claim daily 1-7 Dec on dashboard and attach `docs/proof/credits.png`)*
- **Did your team use Google Antigravity to build it?** Yes *(attach `docs/proof/antigravity.png`)*

## 8. How you built it (Required)
- **AI tools used to build it:**
  - Google Antigravity (agent-first IDE for architecture, coding, UI design, and test verification)
  - Google Gemini Live API (`gemini-2.5-flash-native-audio-latest`)
  - Google Gemini 3.5 Flash (`gemini-3.5-flash`)
  - Google AI Studio
