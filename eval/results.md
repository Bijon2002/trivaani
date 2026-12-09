# Evaluation and Benchmark Results: Trivaani

Rule-based scripted parser check on 120 curated benchmark utterances (30 each across Sinhala, Tamil, Singlish, and Tanglish). This checks expected-value matching in the benchmark data, not live Gemini speech accuracy.

| Language Group | Total Tested | Passed | Match Rate (%) |
|---|---|---|---|
| Sinhala (සිංහල) | 30 | 25 | 83.3% |
| Tamil (தமிழ்) | 30 | 25 | 83.3% |
| Singlish (Mixed) | 30 | 30 | 100.0% |
| Tanglish (Mixed) | 30 | 30 | 100.0% |
| **Overall** | **120** | **110** | **91.7%** |

## What This Check Covers

1. **Expected-value matching:** The script checks whether expected names, dates, districts, phone numbers, and NIC values appear in each utterance using regex and keyword rules.

2. **Script coverage:** The dataset includes native-script, romanized, and code-mixed utterances, but the checker does not transcribe audio.

3. **No guardrail score:** Confirmation and submission guardrails are covered by the backend pytest suite, not by this script.

4. **Not a Gemini evaluation:** Live voice and OCR quality must be measured separately with a configured Gemini API key.

