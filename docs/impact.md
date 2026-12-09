# Impact and Fit to Theme: Trivaani

Track: Government Digitalisation  
Challenge: DevFest Sri Lanka 2026 (Google AI Challenge)

## 1. Problem and Citizen Reality

In Sri Lanka, obtaining civil status documents such as certified birth certificate copies requires filling out paper forms (such as Form B 63) at Divisional Secretariats or post offices.

Citizens encounter three major bottlenecks:
1. Language and literacy hurdles: Citizens who are not fluent in official bureaucratic phrasing or who face literacy challenges struggle to fill out 14 fields correctly.
2. Missing document rejections: Applicants travel long distances to government offices only to be turned away because a mandatory supporting document (such as a valid National Identity Card or registration reference) is missing or incomplete.
3. Repetitive manual inquiries: Front-desk government officers spend hours repeating standard requirements and checking handwritten forms instead of processing applications.

## 2. Design Targets and Demo Behavior

These are design targets and observed demo behavior, not measured results from a public-office pilot.

| Dimension | Traditional Counter Process | With Trivaani Voice Assistant | Status |
|---|---|---|---|
| Form completion | Multi-field handwritten form (14 fields in the birth certificate demo) | Voice and document-assisted field entry in the browser | Target is faster completion, but no controlled timing study has been run |
| In-person trips | Applicants may need another trip if a document is missing | Real-time `check_missing()` flags gaps before submission | Target is fewer rejected trips; the demo does not submit to live government systems |
| Document completeness check | Checked at the office counter after queueing | Checked during the conversation and on submit | Server-side guardrails block incomplete submissions |
| Language barrier | Paper forms in a fixed language | Sinhala, Tamil, and English UI plus code-mixed voice input | Accuracy varies with audio quality and connection; see known limits |

## 3. Supported Languages and Code-Switching

Trivaani supports:
- Sinhala (සිංහල)
- Tamil (தமிழ்)
- English
- Mixed speech (Singlish and Tanglish), commonly spoken in daily Sri Lankan conversation

The assistant is instructed to reply in the selected language and to tolerate mixed speech. If the user switches language, the conversation can continue while the UI language is changed through the language controls. This is a prototype aid, not a certified translation service.

## 4. Simple Mode UI for Non-Tech-Savvy Citizens

For elderly citizens or users with lower digital literacy, Trivaani offers a "Simple Mode":
- One large microphone button.
- High-contrast, large text display.
- Text read-aloud for key interface content.
- Clear document upload button.
- Plain language confirmations before any submission.

## 5. Adoption Path for Public Offices

Trivaani is designed for rapid adoption across government departments:
- Config-driven service definitions: supported forms can be defined in a JSON configuration file without backend code changes. Field types and document rules must match what the loader supports.
- Deployment options: can run on public self-service kiosks at Divisional Secretariats, be linked from official web portals, or be accessed through mobile browsers. These are proposed deployment paths, not live integrations.
- Audit readiness: actions are logged with sensitive personal information redacted; logs use MongoDB Atlas when configured and SQLite as a fallback.
- Current limit: the prototype does not connect to live government registries or submit applications to official systems.
