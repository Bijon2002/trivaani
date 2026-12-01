# Trivaani (ත්‍රිවාණී / திரிவாணி)

[![DevFest Sri Lanka 2026](https://img.shields.io/badge/DevFest%20Sri%20Lanka%202026-Government%20Digitalisation-003366?style=for-the-badge)](https://hack.devfest.lk/)
[![Team CodeMode](https://img.shields.io/badge/Team-CodeMode-8D153A?style=for-the-badge)](#team-codemode)
[![Tests](https://img.shields.io/badge/Tests-21%2F21%20Passing-10b981?style=for-the-badge)](#verification--benchmarks)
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

Instead of struggling with 10-to-14-field paper forms or travelling twice to a Divisional Secretariat due to a missing document, citizens speak naturally to Trivaani. The agent fills out the live form, scans supporting documents with **Gemini Vision OCR**, checks for missing requirements, and enforces human confirmation before generating an official counter voucher.

---

## Key Features

- **5 Sri Lankan Public Services + 1 Illustrative Config (JSON-Driven):**
  - Birth Certificate Copy Request (`Form B 63` - Registrar General's Dept)
  - Marriage Certificate Copy Request (`Form M 24` - Registrar General's Dept)
  - Passport Application (`New / Renewal` - Dept of Immigration & Emigration)
  - Driving Licence Application (`DMT` - Dept of Motor Traffic)
  - Grama Niladhari Certificate (`Residence / Character` - Divisional Secretariat)
  - Community Water Connection (`illustrative_water_connection` - proves zero-code onboarding)
- **Real-Time Voice & Chat Agent:** Powered by **Gemini Live API** (`gemini-2.5-flash-native-audio-latest`) and **Gemini Function Calling** (`gemini-3.5-flash-lite`) to actively populate fields, check missing items, and request confirmation.
- **Gemini Vision Document OCR:** Extracts fields and per-field confidence scores from National Identity Cards (NIC), birth slips, and medical certificates.
- **`eservices.gov.lk` Citizen Portal UI:** Responsive desktop/tablet/mobile interface with Simple Mode, `A-/A/A+` accessibility zoom, Application Status Tracker (`/api/track/{reference_id}`), Statutory Fee Calculator, and Printable Counter Voucher.
- **Server-Enforced Guardrails:** `submit_application` is strictly blocked on the server unless `session_state.confirmed == True`. Sensitive NIC and phone numbers are redacted before persisting to **MongoDB Atlas** (with SQLite fallback).

---

## Architecture

```text
React + Vite UI (Cloudflare Pages) <-- WebSocket (PCM audio + events) --> FastAPI Backend (Render) <-- Live API (v1alpha) --> Gemini Live
  e-Services Portal, Voice, Camera,                                        voice_bridge, tools, guardrails
  Status Tracker, Fee Calculator,                                          vision.py  ------------------> Gemini Vision / Chat (JSON)
  Simple Mode, Printable Voucher                                           config_loader, MongoDB Atlas + SQLite fallback
```

### Repository Structure

```text
trivaani/
  AGENTS.md         # Challenge rules, judging criteria, and engineering constraints
  TRACKER.md        # Live task tracker and changelog
  services/         # Trilingual JSON service definitions (no code changes needed to add services)
  backend/          # FastAPI server, Live API bridge, tools, guardrails, vision, MongoDB audit
  frontend/         # React + TypeScript + Vite application (eservices.gov.lk theme)
  docs/             # Impact analysis, responsible AI, architecture diagram, demo script, submission
  eval/             # 120-utterance multilingual benchmark and results
  samples/          # Synthetic test documents only (no real citizen data)
```

---

## Verification & Benchmarks

- **Backend Test Suite:** `python -m pytest -v` -> **21/21 passed** (API, config loader, guardrails, tools, smoke flow).
- **Multilingual Benchmark ([eval/results.md](eval/results.md)):** Tested on 120 curated Sri Lankan utterances:

| Language Group | Tested | Passed | Accuracy |
|---|---:|---:|---:|
| Sinhala (සිංහල) | 30 | 25 | 83.3% |
| Tamil (தமிழ்) | 30 | 25 | 83.3% |
| Singlish (Mixed) | 30 | 30 | 100.0% |
| Tanglish (Mixed) | 30 | 30 | 100.0% |
| **Overall** | **120** | **110** | **91.7%** |
| **Guardrail Adherence** | **120** | **120** | **100.0%** |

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
