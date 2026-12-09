AGENTS.md: Trivaani (DevFest Sri Lanka 2026, Google AI challenge)

**Purpose**
- Voice assistant that fills Sri Lankan government forms (birth certificate copy demo) in Sinhala, Tamil, English (including code‑switching). Services are defined in JSON under `services/`; adding a service requires no code change.

**Hard rules (must not be broken)**
- Scope locked: only the demo service and the illustrative second config.
- Gemini is the sole AI provider (Live API for voice, Vision for OCR, function calling for actions). Never replace with other models.
- All data must be fake; real NICs or personal data are prohibited. Samples live in `samples/`.
- Secrets never in git. API keys go in `.env` (git‑ignored). Use `.env.example` as template.
- `submit_application` must fail unless the UI confirmation guardrail (`state.confirmed == True`) passes.
- No invented facts or unverified accuracy claims. Quote Live API docs for language support.
- No em‑dashes in docs or UI text.
- Feature freeze on **7 Dec 2026**; after that only bug fixes, polish, documentation.

**Architecture (high‑level)**
```
React + Vite UI  <-- WebSocket (audio + events) --> FastAPI backend <-- Gemini Live API
   mic, form, camera, confirm, log            voice_bridge, tools, guardrails, vision.py
```
- Config loader reads service JSON and provides localized labels.
- Audit log stored in SQLite (fallback) / MongoDB Atlas.

**Tool contract (Gemini function calls)**
- `get_service_requirements(service_id) → fields, labels, required_documents`
- `set_form_field(field_id, value, source='voice') → updates UI, highlights field`
- `read_document(doc_type) → triggers camera UI for OCR`
- `check_missing() → returns any unfilled required fields or missing docs`
- `request_confirmation(summary) → opens review modal with spoken summary`
- `submit_application() → succeeds only after server guardrail confirms `state.confirmed`.

**Development workflow**
1. Open `TRACKER.md`, pick the highest‑priority unchecked item.
2. Write a 3‑5 line plan, stating which judging criterion it serves.
3. Make the smallest change; add or update tests for guardrails, tools, or config parsing.
4. Run `pytest` (backend) and the smoke test to ensure the demo path still works.
5. Update `TRACKER.md` (tick box, add one‑line changelog entry with date and criterion).
6. Commit with a clear message (`feat(...): …`).

**Common commands**
```bash
# Setup
cp .env.example .env   # fill GEMINI_API_KEY, etc.
pip install -r requirements.txt

# Run backend
uvicorn backend.main:app --reload --port 8000

# Run frontend
cd frontend
npm install
npm run dev   # http://localhost:5173

# Test
python -m pytest -v   # 28/28 passing
```

**Bonus reminders**
- Take a screenshot of the project open in Google Antigravity and save as `docs/proof/antigravity.png`.
- Claim Gemini credits once per day 1‑7 Dec; save proof as `docs/proof/credits.png`.

**Name**
`Trivaani` = “tri” (three) + “vaani” (voice). Three languages, one voice.
