# Trivaani (ත්‍රිවාණී / திரிவாணி)

[![DevFest Sri Lanka 2026](https://img.shields.io/badge/DevFest%20Sri%20Lanka%202026-Government%20Digitalisation-003366?style=for-the-badge)](https://hack.devfest.lk/)
[![Team CodeMode](https://img.shields.io/badge/Team-CodeMode-8D153A?style=for-the-badge)](#team-codemode)
[![Tests](https://img.shields.io/badge/Tests-28%2F28%20Passing-10b981?style=for-the-badge)](#verification--benchmarks)
[![Live Demo](https://img.shields.io/badge/Live%20Portal-trivaani.pages.dev-FFBE29?style=for-the-badge&logo=cloudflare&logoColor=002244)](https://trivaani.pages.dev)

> **One voice assistant for any citizen, in Sinhala, Tamil, or English.**  
> Built in Sri Lanka by **Team CodeMode** (SLIIT Northern Uni, Jaffna) for **GDG Sri Lanka - DevFest 2026 (AI Kasthiram)**.

---

## Live Deployment

- **Citizen e-Services Portal (Frontend):** https://trivaani.pages.dev (Cloudflare Pages)
- **Voice & AI API (Backend):** https://trivaani-backend.onrender.com (Render)

---

## What is Trivaani?

**Trivaani** (*tri* = three, *vaani* = voice/speech) is a trilingual, citizen-first AI voice assistant that helps Sri Lankans complete government applications through natural conversation in **Sinhala (සිංහල)**, **Tamil (தமிழ்)**, or **English** (including **Singlish** and **Tanglish** code-switching).

Instead of struggling with long paper forms or travelling twice to a Divisional Secretariat due to a missing document, citizens speak naturally to Trivaani. The agent fills out the live form, scans supporting documents with **Gemini Vision OCR**, checks for missing requirements, and enforces human confirmation before generating a printable submission summary.

---

## Key Features

- **Two Active Service Configs (JSON-Driven, Scope-Locked):**
  - Birth Certificate Copy Request (`Form B 63` - Registrar General's Dept) is the end-to-end demo.
  - Community Water Connection (`illustrative_water_connection`) proves zero-code onboarding with an illustrative config.
  - Additional sample configs for marriage certificates, passports, driving licences, and Grama Niladhari certificates are kept in `examples/` as non-active examples.
- **Real-Time Voice & Chat Agent:** Powered by **Gemini Live API** (`gemini-2.5-flash-native-audio-latest`) and **Gemini Function Calling** (`gemini-3.5-flash`) to actively populate fields, check missing items, and request confirmation.
- **Gemini Vision Document OCR:** Extracts fields and per-field confidence scores from National Identity Cards (NIC), birth slips, and medical certificates.
- **`eservices.gov.lk` Citizen Portal UI:** Responsive desktop/tablet/mobile interface with Simple Mode, `A-/A/A+` accessibility zoom, Application Status Tracker (`/api/track/{reference_id}`), Statutory Fee Calculator, and Printable Submission Summary.
- **Server-Enforced Guardrails:** `submit_application` is strictly blocked on the server unless `session_state.confirmed == True`. Sensitive NIC and phone numbers are redacted before persisting to **MongoDB Atlas** (with SQLite fallback).

---

## Architecture

```text
React + Vite UI (Cloudflare Pages) <-- WebSocket (PCM audio + events) --> FastAPI Backend (Render) <-- Live API (v1alpha) --> Gemini Live
  e-Services Portal, Voice, Camera,                                        voice_bridge, tools, guardrails
  Status Tracker, Fee Calculator,                                          vision.py  ------------------> Gemini Vision / Chat (JSON)
  Simple Mode, Printable Summary                                         config_loader, MongoDB Atlas + SQLite fallback
```

### Repository Structure

```text
trivaani/
  AGENTS.md         # Challenge rules, judging criteria, and engineering constraints
  TRACKER.md        # Live task tracker and changelog
  services/         # Active JSON service definitions (birth certificate demo + illustrative config)
  examples/         # Non-active sample service configs for future onboarding
  backend/          # FastAPI server, Live API bridge, tools, guardrails, vision, MongoDB audit
  frontend/         # React + TypeScript + Vite application (eservices.gov.lk theme)
  docs/             # Impact analysis, responsible AI, architecture diagram, demo script, submission
  eval/             # Scripted parser benchmark and results
  samples/          # Synthetic test documents only (no real citizen data)
```

---

## Verification & Benchmarks

- **Backend Test Suite:** `python -m pytest -v` -> **28/28 passed** (API, auth, config loader, guardrails, tools, upload, tracking, audit, and WebSocket smoke flow).
- **Frontend Production Build:** `npm run build` passes TypeScript checking and the Vite production build.
- **Scripted Parser Benchmark ([eval/results.md](eval/results.md)):** 120 scripted utterances checked with regex and keyword extraction. This verifies expected-value matching in the benchmark data, not live Gemini speech accuracy:

| Language Group | Tested | Passed | Match Rate |
|---|---:|---:|---:|
| Sinhala (සිංහල) | 30 | 25 | 83.3% |
| Tamil (தமிழ்) | 30 | 25 | 83.3% |
| Singlish (Mixed) | 30 | 30 | 100.0% |
| Tanglish (Mixed) | 30 | 30 | 100.0% |
| **Overall** | **120** | **110** | **91.7%** |

- **Gemini Live and Vision paths:** require a valid `GEMINI_API_KEY`. `DEMO_MODE` provides a scripted fallback only for the birth certificate demo when the key is absent or the Live connection fails.

---

## Quickstart (Local Development)

### 1. Environment Setup
```bash
cp .env.example .env
# Add your GEMINI_API_KEY and optional MONGODB_URI in .env
```

### 2. Run Backend
```bash
pip install -r requirements.txt
uvicorn backend.main:app --reload --port 8000
```

### 3. Run Frontend
```bash
cd frontend
npm install
npm run dev
```
Open **http://localhost:5173** in your browser.

---

## Team CodeMode

Built at **SLIIT Northern Uni, Jaffna** for **GDG Sri Lanka - DevFest 2026 (AI Kasthiram)**:

- **Bijosilin Marisilin (Bijon)** - Team Lead & AI Architect
- **Sabeesan Gnanavel** - Full-Stack & Portal Engineer
- **Abishanan Pathmarajah** - Vision & Data Engineer
- **Puvanenthira Mathushan** - Backend & QA Engineer
