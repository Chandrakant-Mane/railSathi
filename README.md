<div align="center">

# RailSathi 🚆

### *One offline-resilient companion for Indian Railways & Mumbai Suburban journeys — from scanning your ticket to booking your final-drop cab.*

![Python](https://img.shields.io/badge/Python-3.12-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Microservices-009688?style=flat-square&logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-15%20PWA-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-Serverless%20SAM-FF9900?style=flat-square&logo=amazonaws&logoColor=white)

[Why RailSathi](#-why-railsathi) · [User Journey](#-how-a-journey-flows) · [Features](#-features--screens) · [Architecture](#-architecture) · [Run Locally](#-run-locally) · [API Reference](#-api-reference)

</div>

---

## 💡 Why RailSathi?

If you travel by train in India, you already know the drill: one app to find trains, another to check live status, an alarm you hope wakes you up before your station, a panic check when Leg 1 runs late, and a cab app you accidentally book while stuck at an outer signal.

**RailSathi** brings all of that into a single offline-first web app built around the things that actually go wrong during a trip—weak GPS inside tunnels, delayed connecting trains, flushed PNRs, and expired monthly passes.

---

## 🧭 How a Journey Flows

```mermaid
flowchart LR
    A["1. Scan Ticket / Pass<br/>(OCR)"] --> B["2. Track Live<br/>(Map + Timeline)"]
    B --> C{"Leg 1<br/>Delayed?"}
    C -->|No| D["3. Sleep Guardian<br/>(Wake-Up Alarm)"]
    C -->|Yes / Missed| E["Alternate Trains<br/>& IRCTC TDR Proof"]
    D --> F["4. Two-Gate Cab<br/>(Uber / Ola / Rapido)"]
```

---

## ✨ Features & Screens

| Screen / Route | What It Does | Powered By |
| :--- | :--- | :--- |
| **Live Map** `/` | Displays Leg 1 & Leg 2 routes in distinct colors, auto-refreshing every 30s. Includes an **"Inside this train?"** toggle to switch between RailRadar API data and your phone's real-time GPS. | `railradar_service`, `journey_gps_service` |
| **Search Train** `/search` | Unified search for **Express Trains** and **Mumbai Suburban Locals** with live station autocomplete, swap button, running days, platforms, intermediate stops, and a live **Station-Indicator** board. | `train_search_service` |
| **Track & Timeline** `/track` | Per-leg tracking with a **"Where is My Train"** vertical station timeline showing scheduled vs. actual **AM/PM** arrival/departure, distance (km), platform, and current halt. | `railradar_service`, `journey_gps_service` |
| **Scan Ticket / Pass** `/scan` | Upload an IRCTC e-ticket or UTS monthly pass via S3 pre-signed URLs to auto-extract train no, PNR, stations, timings, and validity. | `ocr_service` |
| **Sleep Guardian** `/wake-up` | Arms a wake-up alarm before your destination using Haversine ETA, falls back to **Dead-Reckoning** if GPS drops, and escalates via SNS if unacknowledged. | `journey_gps_service` |
| **Missed Connection & TDR** `/alerts` | Computes connection risk (`SAFE`, `MODERATE_RISK`, `HIGH_RISK`, `MISSED`), prepares a **3-hour IST TDR** refund packet with 1-tap copy, and fetches next available trains. | `railradar_service`, `pass_vault_service` |
| **Pass Vault & Commute** `/passes`, `/commute` | Stores monthly local passes with automated `3-day`, `1-day`, and `morning-of` expiry reminders, plus daily commuter train tracking. | `pass_vault_service`, `daily_commute_service` |
| **Final-Drop Cab** `/cabs` | Enforces the **Two-Gate check** (awake + moving past outer signal) before unlocking pre-filled **Uber, Ola, and Rapido** deep links. | `cab_service` |
| **Auth & Language** `/login` | Passwordless Cognito Email OTP sign-in and UI/alert translation support. | `auth_service`, `translate_service` |

---

## 🏗 Architecture

RailSathi is built as a modular set of **9 independent Python 3.12 microservices** mounted through a single FastAPI gateway (`backend/main.py`) for easy local development, and deployed serverlessly with **AWS SAM** (`backend/template.yaml`).

```mermaid
flowchart TD
    User["Next.js 15 PWA<br/>(React 19 · Leaflet · IndexedDB)"] -->|HTTPS REST| APIGW["Amazon API Gateway / FastAPI<br/>(backend/main.py)"]

    APIGW --> Auth["auth_service"]
    APIGW --> OCR["ocr_service"]
    APIGW --> Pass["pass_vault_service"]
    APIGW --> GPS["journey_gps_service"]
    APIGW --> Rail["railradar_service"]
    APIGW --> Search["train_search_service"]
    APIGW --> Cab["cab_service"]
    APIGW --> Commute["daily_commute_service"]
    APIGW --> Trans["translate_service"]

    OCR --> S3["Amazon S3 (24h TTL)"]
    OCR --> AI["Bedrock Vision<br/>→ Gemini Fallback"]
    Pass --> DB_P[("DynamoDB: PassesTable")]
    Pass --> EB["EventBridge → SNS"]
    GPS --> DB_T[("DynamoDB: TripsTable")]
    Rail --> DB_R[("DynamoDB: RailCacheTable")]
    Rail --> Ext["RailRadar Live API"]
    Search --> Ext
    Search --> DB_R
```

### Engineering Choices Worth Calling Out

- **Static vs. Live Caching:** Route polylines and station timetables are cached for **24 hours**, while live positions and delays use a **30-second TTL** so train markers stay fresh without hammering external APIs.
- **No Fake Positions or Mock Fallbacks:** On timeout/429, services serve clearly tagged cached data or `FALLBACK_GPS` instead of silently inventing live timings.
- **AI Resilience:** `ocr_service` tries **Amazon Bedrock** first and automatically fails over to **Google Gemini Vision** if throttled or unavailable.
- **Privacy by Default:** PNR lookups strip passenger names, ages, and personal details before caching or returning responses.
- **Real-World Track Edge Cases:** When a train is passing a non-halt station, the schedule timeline automatically maps its position using `nextStationCode` so the track progress line and train icon never disappear.

---

## 🛠 Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Leaflet, Zod, Zustand, IndexedDB |
| **Backend** | Python 3.12, FastAPI, Pydantic, `httpx`, `boto3`, Mangum |
| **AWS & Infra** | AWS Lambda, API Gateway (HTTP API), DynamoDB, S3, Cognito, EventBridge Scheduler, SNS, SSM Parameter Store, AWS SAM |
| **AI & Rail Data** | Amazon Bedrock, Google Gemini Vision, RailRadar Live API (`api.railradar.in`) |

---

## 🚀 Run Locally

### Prerequisites
- **Python** `3.12+`
- **Node.js** `18+` & `npm`
- **API Keys:** A [RailRadar](https://railradar.in/docs) API key *(plus a Gemini / AWS Bedrock key if you want to test image OCR)*

### 1. Clone the repository

```bash
git clone https://github.com/Chandrakant-Mane/railSathi.git
cd railSathi
```

### 2. Start the Backend (Unified FastAPI Gateway)

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env
```

Open `backend/.env` and add your keys (`RAILRADAR_API_KEY`, and optionally `GEMINI_API_KEY`), then start the server:

```bash
python -m uvicorn main:app --host 127.0.0.1 --port 8004 --reload
```

Interactive Swagger docs will be live at **`http://127.0.0.1:8004/docs`**.

### 3. Start the Frontend (Next.js PWA)

In a second terminal:

```bash
cd frontend
npm install
cp .env.example .env.local
```

Set the backend URL in `frontend/.env.local`:

```env
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8004
```

Then run:

```bash
npm run dev
```

Open **`http://localhost:3000`** in your browser.

---

<details>
<summary><b>📡 API Reference (Key Endpoints)</b></summary>

| Service | Method & Endpoint | Description |
| :--- | :--- | :--- |
| **Health** | `GET /health` | Lists mounted services and runtime mode |
| **Search** | `GET /api/v1/search/stations?q=...` | Station autocomplete (Express & Suburban) |
| **Search** | `GET /api/v1/search/trains?from=...&to=...&category=EXPRESS\|LOCAL` | Express or Mumbai Local search |
| **Search** | `GET /api/v1/search/stations/{code}/board` | Live local Station-Indicator board |
| **Search** | `GET /api/v1/search/trains/{trainNo}/stops` | Scheduled intermediate halts |
| **RailRadar** | `GET /api/v1/rail/trains/{trainNo}/live` | Live status, delay, station & estimated speed |
| **RailRadar** | `GET /api/v1/rail/trains/{trainNo}/geometry?to=...` | GeoJSON route sliced to destination |
| **RailRadar** | `GET /api/v1/rail/trains/{trainNo}/schedule?to=...` | Scheduled vs. actual station timings |
| **RailRadar** | `POST /api/v1/rail/pnr` | PII-stripped PNR status lookup |
| **RailRadar** | `POST /api/v1/trips/{tripId}/evaluate` | Multi-leg validation, `T-60m` polling & risk eval |
| **Trips & GPS** | `GET/POST/DELETE /api/v1/trips` | Trip CRUD & leg management |
| **Trips & GPS** | `POST /api/v1/tracking/{tripId}/telemetry` | Live GPS ping & Dead-Reckoning check |
| **OCR & Vault** | `POST /api/v1/documents/presigned-urls` · `/tickets/scan` | Upload & extract ticket/pass fields |
| **Cabs** | `POST /api/v1/cabs/prefills` | Two-Gate Uber / Ola / Rapido deep links |

</details>

<details>
<summary><b>🧪 Running Tests & Typechecks</b></summary>

```bash
# Backend unit tests
cd backend
python -m unittest discover -s railradar_service/tests -v
python -m unittest discover -s train_search_service/tests -v

# Frontend TypeScript check
cd frontend
npm run typecheck
```

</details>

---

## ☁️ AWS Serverless Deployment

`backend/template.yaml` defines the full serverless deployment via **AWS SAM** (HTTP API Gateway, Lambda functions, DynamoDB tables, S3 bucket, and SSM Parameter Store paths):

```bash
cd backend
sam build
sam deploy --guided
```

---

## 🔮 Roadmap

- [ ] Add live screenshots & short demo GIF directly into the README
- [ ] Push notification delivery via Web Push alongside SMS/Email SNS
- [ ] Crowd-sourced platform confirmation inside the Station-Indicator board
- [ ] Expanded regional language packs via `translate_service`

---

## 🤝 Contributing

1. Create a feature branch from `main` (`git checkout -b feat/your-feature`).
2. Never commit secrets (`.env`, `.env.local`).
3. Run the relevant backend tests and `npm run typecheck` before opening a Pull Request.

---

<div align="center">
  <b>RailSathi</b> · Built for <b>AWS WinterHack 2026</b>
</div>
