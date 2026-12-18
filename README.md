# Horus Lens

Cross-lingual global news anomaly detection, omission mapping, and forward inference workbench.

Horus Lens collects live multilingual wires and physical/digital "wake" telemetry, translates non-English headlines to English, and uses a free LLM to write a structured intelligence brief with omissions, adjacent anomalies, forward angles, and a prediction ledger.

## What it does

- **Multilingual wires**: 56 RSS/Atom/JSON feeds across 17 languages (EN, FR, DE, ES, AR, RU, ZH, JA, KO, TR, HI, ID, PT, IT, UK, FA, HE), plus maritime, energy, central bank, cyber, supply-chain, health, agriculture, sanctions, hazard, and SEC 8-K wires.
- **English normalization**: non-English titles and summaries are translated to English automatically. The original text is kept and shown below the translation.
- **Wake telemetry**: military ADS-B airspace tracks, GNSS accuracy degradation, IODA/RIPEstat internet blackouts, USGS/EONET/SIGMET/FAA airport/NOAA space-weather events, 17-language Wikimedia views, Open-Meteo sea state, CISA KEV, Yahoo macro prices, FRED credit series, NY Fed SOFR/RRP, SEC filings, GDACS hazards, and global unrest headlines.
- **Background tracker**: polls every 4 minutes, detects blip-offs, holding orbits, bureau silence spikes, convergent anomalies, and macro escalation chains. State is saved to `data/horus-state.json`.
- **Historical corpus**: indexes Wikipedia current events for precedent matching and novelty alerts.
- **LLM brief**: structured JSON brief with omissions, adjacent anomalies, forward angles, cross-lingual signal matrix, precedent analogs, and coined novel phenomena.
- **Prediction ledger**: stores forward angles and auto-scores them on every tracker poll. Numeric watch thresholds (for example USD/JPY < 160, US 30Y > 5.50%, SEC 8-K > 350/7d, IODA dark ASNs > 3) are parsed and checked against live readings. An entry becomes Corroborated when a threshold is hit (or 3+ translated wire matches with stressed macro benchmarks), and Invalidated when its horizon expires without a hit. The ledger shows per-indicator checks and hit rate by confidence.
- **Dossier export**: Markdown + JSON export of the current picture.

## Free LLM providers (no paid tier required)

The LLM layer (`server/llm.ts`) uses any OpenAI-compatible chat completions endpoint.

Default (no key, no card): **Kilo Gateway** free models, anonymous use, 200 requests/hour per IP.
- Base URL: `https://ai-gateway.kilo.ai/api/v1`
- Default model: `z-ai/glm-5.3:free` with automatic fallback to other free models.

Optional free keys (set one in `.env.local`; first match wins):
- `GROQ_API_KEY` — Groq free tier (`openai/gpt-oss-120b`), no credit card.
- `OPENROUTER_API_KEY` — OpenRouter free models (`:free`), 50 requests/day without credits.
- `GEMINI_API_KEY` — Google AI Studio free tier (optional).
- `LLM_BASE_URL` + `LLM_MODEL` + `LLM_API_KEY` — any other OpenAI-compatible endpoint.

Free grounded cross-check (`useLiveSearch`): uses Google News RSS search and the Wikipedia API. No paid search API.

## Translation

- Primary: free Google Translate web endpoint (no key, batched, cached on disk in `data/translation-cache.json`).
- Fallback 1: free MyMemory API (`api.mymemory.translated.net`), no key needed. Set `MYMEMORY_EMAIL` to raise its daily quota.
- Fallback 2: free LLM batch translation via the configured LLM provider.

## Run locally

Prerequisites: Node.js 22+ (tested on Node 26), npm.

```bash
npm install
cp .env.example .env.local   # optional: add a free provider key
npm run dev
```

Open `http://127.0.0.1:3000`.

No key is needed to start. The default free provider works anonymously.

## Scripts

- `npm run dev` — start server with Vite middleware (development).
- `npm run build` — build the frontend to `dist/`.
- `npm start` — run the server (set `NODE_ENV=production` to serve `dist/`).
- `npm run lint` — TypeScript typecheck.
- `npm test` — unit tests for parsing, dedupe, corridor inference, and asymmetry.

## Configuration

See `.env.example` for all variables. Important ones:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Server port |
| `HOST` | `127.0.0.1` | Bind address |
| `HORUS_DATA_DIR` | `./data` | State, caches, translation cache |
| `WIRE_MAX_AGE_DAYS` | `7` | Drop wire items older than this |
| `HORUS_API_TOKEN` | unset | If set, mutating API calls need `x-api-token` or `Authorization: Bearer` |
| `HORUS_RATE_LIMIT_POSTS` | `30` | Max mutating API calls per IP per minute |

## Data sources

All data is live and real: public RSS/Atom feeds, Federal Register API, adsb.lol, IODA, RIPEstat, USGS, NASA EONET, FAA, NOAA SWPC, GDACS, Wikimedia, Open-Meteo, CISA KEV, SEC EDGAR, NY Fed, US Treasury, ECB, FRED, Yahoo Finance, Google News RSS (used as the unrest fallback when GDELT is rate-limited), Wikipedia, and MyMemory.
