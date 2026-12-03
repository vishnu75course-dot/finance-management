<div align="center">

# FinFlow AI — Personal Finance & Predictive Analytics Platform

**An intelligent, full-stack personal finance management platform combining real-time expense tracking, NLP/Voice & OCR receipt entry, AI financial advisory, and Machine Learning expenditure forecasting.**

[![React](https://img.shields.io/badge/React-19.0.1-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express-4.22-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20Auth-3ECF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)
[![Python](https://img.shields.io/badge/Python-Flask%20%2B%20XGBoost-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.1-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com/)

</div>

---

## Table of Contents

- [Project Overview](#project-overview)
- [Problem Statement](#problem-statement)
- [Objectives](#objectives)
- [Features](#features)
- [Technologies Used](#technologies-used)
- [Architecture Diagram](#architecture-diagram)
- [Database Schema](#database-schema)
- [Folder Structure](#folder-structure)
- [Installation Instructions](#installation-instructions)
- [Environment Configuration](#environment-configuration)
- [API Documentation](#api-documentation)
- [Screenshots](#screenshots)
- [Testing Instructions](#testing-instructions)
- [Deployment Instructions](#deployment-instructions)
- [Future Enhancements](#future-enhancements)

---

## Project Overview

**FinFlow AI** is a modern, responsive web application built to simplify personal financial management and empower users with predictive insights. It integrates a React 19 + TypeScript frontend with an Express/Node.js backend, Supabase PostgreSQL persistence (with an automatic local virtual database fallback), OpenAI-powered conversational advisory, Tesseract.js receipt OCR, Web Speech API voice entry, and a Python Flask Machine Learning microservice powered by Linear Regression and XGBoost.

---

## Problem Statement

Most individuals struggle to maintain consistent financial awareness because:
1. **Manual data entry is tedious**, causing users to abandon traditional expense trackers.
2. **Existing tools are purely descriptive**, showing past spending without forecasting upcoming monthly expenses or identifying budget risks early.
3. **Cloud-only apps fail when offline or when free-tier database instances pause**, blocking authentication and data persistence across devices.
4. **Desktop-centric dashboards break on mobile viewports**, making on-the-go expense logging difficult.

---

## Objectives

- **Frictionless Expense Logging:** Enable natural-language text input, voice-to-text dictation (English & Tamil), and receipt image scanning (OCR) to parse transactions automatically.
- **Actionable Financial Visibility:** Provide real-time dashboards, category budgets, savings goals, bill reminders, and historical reports with interactive charts.
- **Predictive Intelligence:** Forecast next-month expenses and evaluate model fit (MAE, RMSE, R²) using walk-forward validated Linear Regression and XGBoost pipelines.
- **Resilient Persistence:** Store user data in Supabase PostgreSQL while seamlessly falling back to a local virtual JSON database (`data.json` locally / `/tmp/finflow-data.json` in serverless environments) if Supabase is paused or unreachable.
- **Cross-Device Responsiveness:** Deliver a clean mobile drawer navigation and responsive layout across desktop, tablet, and smartphone viewports.

---

## Features

- **Authentication & Multi-Device Resilience:** Email/password registration, login, JWT session management, password reset flow, and automatic local virtual database fallback when Supabase is unreachable.
- **Interactive Dashboard:** Monthly balance summary, baseline expected income vs. actual expenses, savings rate, category breakdown charts, and recent activity feed.
- **Smart Transactions Management:**
  - **NLP Quick Entry:** Parse natural phrases (e.g., *"I spent 500 rupees on petrol yesterday"*) via OpenAI with a deterministic parser fallback.
  - **Voice Input:** Speech-to-text transaction dictation (`SpeechToTextButton`).
  - **Receipt OCR Scanning:** Client-side image text extraction using `tesseract.js` (`eng+hin`) and structured receipt parsing.
  - **Filtering & Search:** Filter by type (income/expense), category, month, and search query, with duplicate transaction warnings.
- **Budgets & Goals Tracking:** Set category spending limits with live progress bars, overspending alerts, and savings goal progress tracking.
- **Bill Reminders & Calendar:** Track upcoming recurring bills and due dates.
- **AI Financial Insights & Gemini Chatbot:** Authenticated personalized FinFlow AI assistant (`/api/ai/chat`) powered by Google Gemini (`@google/genai` with `gemini-3.5-flash-lite` free-tier default), backed by backend-calculated user financial summaries (transactions, budgets, goals, reminders, reports, and ML forecasts), per-user rate limiting, prompt-injection protection, and English, Tamil, and Tanglish support.
- **ML Expenditure Analysis (`/ml-analysis`):**
  - Dedicated **Linear Regression** and **XGBoost Regression** prediction graphs (Actual vs. Predicted expenses, historical + next-month forecasts, and prediction errors).
  - **Algorithm Comparison** section comparing walk-forward validation **MAE**, **RMSE**, **R²**, and identifying the best-performing model.
  - Adaptive time-series granularity (`Monthly` → `Weekly` → `Daily` → `Per-Transaction`) with leak-free lagged features and **Custom Dataset Studio** (`test_dataset.csv` or custom CSV upload).
- **Reports & Analytics:** Monthly income vs. expense bar charts, savings trends, category distribution pie charts, cumulative balance growth, and historical ledger table.
- **Resilient Error Handling:** Page-level React `ErrorBoundary` and responsive mobile drawer navigation.

---

## Technologies Used

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 6, React Router DOM 7, Tailwind CSS 4, Lucide React, Recharts 3, Motion |
| **Client AI / OCR** | Tesseract.js 5 (OCR), Web Speech API (Voice-to-Text), Deterministic NLP Parser |
| **Backend API** | Node.js, Express 4, TypeScript (`tsx`), Multer, JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, CORS |
| **AI & NLP Services** | Google Gemini SDK (`@google/genai`, `gemini-3.5-flash-lite`) + Backend Financial Engine + Optional OpenAI (`gpt-4o-mini`) |
| **Database & Auth** | Supabase (`@supabase/supabase-js` PostgreSQL + GoTrue Auth) + Virtual JSON Store (`data.json`) |
| **ML Microservice** | Python 3, Flask, scikit-learn, XGBoost, Pandas, NumPy, Joblib |
| **Deployment & Tooling** | Vercel (`@vercel/node`, `vercel.json`), Nodemon, `tsc` |

---

## Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["Client Browser / Mobile Device (React 19 + Vite + Tailwind CSS)"]
        UI["Pages: Dashboard, Transactions, Budgets, Goals, Reports, MLAnalysis"]
        OCR["Tesseract.js OCR & Web Speech API"]
        API_SVC["src/services/api.ts & mlApi.ts"]
        UI --> OCR
        UI --> API_SVC
    end

    subgraph Backend["Express API Server (server.ts / Vercel api/index.ts)"]
        AUTH_MW["Auth Middleware (Supabase JWT + Local JWT)"]
        AUTH_RT["/api/auth/* (routes/auth.ts)"]
        DATA_RT["/api/data/* (routes/data.ts)"]
        AI_RT["/api/ai/* (finflowChatbotService.ts, Insights, NLP)"]
        ML_PROXY["/api/ml/* Proxy (routes/ml.ts)"]
    end

    subgraph Storage["Data & Auth Layer"]
        SUPA["Supabase (PostgreSQL + Auth)"]
        VDB["Virtual JSON Store (data.json / /tmp/finflow-data.json)"]
    end

    subgraph External["AI & ML Services"]
        GEMINI["Google Gemini API (@google/genai)"]
        FLASK["Python Flask ML Service (port 5001)\nLinear Regression & XGBoost (.pkl)"]
    end

    API_SVC -->|HTTP/JSON| AUTH_RT
    API_SVC -->|Bearer Token| AUTH_MW
    AUTH_MW --> DATA_RT
    AUTH_MW --> AI_RT
    API_SVC --> ML_PROXY

    AUTH_RT -->|Primary| SUPA
    AUTH_RT -->|Network Fallback| VDB
    DATA_RT -->|Primary| SUPA
    DATA_RT -->|Local JWT Fallback| VDB

    AI_RT -->|Authenticated Summary| GEMINI
    AI_RT -->|Forecasts & Metrics| FLASK
    ML_PROXY -->|HTTP Proxy| FLASK
```

---

## Database Schema

FinFlow AI uses **Supabase PostgreSQL** as its primary relational database and mirrors the same entity structure in its **Virtual JSON Database (`data.json`)** fallback.

```mermaid
erDiagram
    USERS ||--o{ TRANSACTIONS : owns
    USERS ||--o{ BUDGETS : sets
    USERS ||--o{ GOALS : tracks
    USERS ||--o{ REMINDERS : schedules
    USERS ||--o{ INSIGHTS : receives

    USERS {
        uuid id PK
        string name
        string email UK
        string phone
        string password
        numeric monthly_income
        string currency
    }

    TRANSACTIONS {
        string id PK
        uuid user_id FK
        string title
        numeric amount
        string type "income | expense"
        string category
        date date
        timestamp created_at
    }

    BUDGETS {
        string id PK
        uuid user_id FK
        string category
        numeric limit
        numeric spent
    }

    GOALS {
        string id PK
        uuid user_id FK
        string title
        numeric target
        numeric current
    }

    REMINDERS {
        string id PK
        uuid user_id FK
        string title
        numeric amount
        string category
        date due_date
        string status "pending | paid"
    }

    INSIGHTS {
        string id PK
        uuid user_id FK
        string type "tip | warning"
        string message
        string category
    }
```

---

## Folder Structure

```text
finance manage/
├── api/                        # Vercel serverless entrypoint
│   └── index.ts                # Unified Express serverless handler
├── config/
│   └── supabaseClient.js       # Lazy-initialized Supabase admin & auth clients
├── middleware/
│   └── auth.ts                 # Dual JWT middleware (Supabase + local fallback)
├── ml_service/
│   ├── app.py                  # Flask ML microservice (port 5001)
│   └── test_reliability.py     # ML reliability scoring tests
├── models/                     # Serialized ML pipelines & session state
│   ├── linear_regression_pipeline.pkl
│   ├── xgboost_pipeline.pkl
│   └── session.json
├── routes/
│   ├── auth.ts                 # Express authentication routes
│   ├── data.ts                 # CRUD routes for transactions, budgets, goals, reminders, profile
│   └── ml.ts                   # Proxy routes to Python Flask ML service
├── src/
│   ├── components/             # Layout, Navbar, Sidebar, Calendar, ErrorBoundary, SpeechToTextButton
│   ├── pages/                  # Dashboard, Transactions, Budgets, Goals, Reports, Insights, MLAnalysis, etc.
│   ├── services/               # api.ts & mlApi.ts frontend HTTP clients
│   ├── utils/                  # nlpParser.ts (deterministic NLP & receipt OCR parser)
│   ├── App.tsx                 # Route definitions & ProtectedRoute wrapper
│   ├── DataContext.tsx         # Global state, auth session, and CRUD context
│   └── types.ts                # TypeScript domain interfaces
├── supabase/
│   └── schema.sql              # Supabase PostgreSQL tables, indexes, and role grants
├── utils/
│   ├── finflowChatbotService.ts # Authenticated Gemini chatbot & backend financial calculation engine
│   └── localAuthStore.ts       # Local/serverless JSON store & JWT/bcrypt helpers
├── data.json                   # Local virtual database store
├── nodemon.json                # Nodemon watcher configuration (ignores data.json & dist/)
├── server.ts                   # Express + Vite middleware dev/prod server & ML spawner
├── test_dataset.csv            # Sample dataset for ML training & evaluation
├── vercel.json                 # Vercel build & API rewrite configuration
├── vite.config.ts              # Vite bundler configuration
└── package.json                # Project scripts and Node dependencies
```

---

## Installation Instructions

### Prerequisites
- **Node.js** (v18+ recommended; tested on v24)
- **npm**
- **Python 3.9+** (required for the ML microservice on port `5001`)

### 1. Clone the Repository
```bash
git clone https://github.com/vishnu75course-dot/finflow.git
cd finflow
```

### 2. Install Node.js Dependencies
```bash
npm install
```

### 3. Install Python ML Service Dependencies
```bash
pip install flask flask-cors numpy pandas scikit-learn xgboost joblib
```

### 4. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your credentials (see [Environment Configuration](#environment-configuration)).

### 5. Start the Development Server
```bash
npm run dev
```
This starts:
- **Express + Vite App Server** on `http://localhost:3000` (bound to `0.0.0.0:3000` for LAN/mobile access)
- **Python Flask ML Microservice** automatically spawned on `http://localhost:5001`

---

## Environment Configuration

Create a `.env` file in the project root based on `.env.example`:

```env
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
SUPABASE_ANON_KEY=your_supabase_anon_key
JWT_SECRET=your_jwt_secret
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
```

| Variable | Required | Description |
| :--- | :---: | :--- |
| `SUPABASE_URL` | Optional* | Supabase project URL. If unreachable, FinFlow falls back to the virtual JSON database. |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional* | Supabase service role key for server-side database & admin auth operations. |
| `SUPABASE_ANON_KEY` | Optional* | Supabase anonymous key for standard user auth flows. |
| `JWT_SECRET` | Recommended | Secret key used to sign local fallback JWTs (defaults to a dev secret if omitted). |
| `GEMINI_API_KEY` | Required for AI Chat | Google Gemini API key read exclusively on the backend by `@google/genai`. |
| `GEMINI_MODEL` | Optional | Free-tier Gemini model name (defaults to `gemini-3.5-flash-lite`). |
| `OPENAI_API_KEY` | Optional | Optional key for AI insights/NLP parsing; falls back to deterministic engines when omitted. |
| `PORT` | Optional | HTTP server port (defaults to `3000`). |

*\*Note: If Supabase is paused or offline, authentication and CRUD operations automatically persist to the local virtual database (`data.json`).*

---

## API Documentation

### Authentication (`/api/auth`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Register a new user account |
| `POST` | `/api/auth/login` | Authenticate user and receive access/refresh tokens |
| `POST` | `/api/auth/logout` | Sign out current session |
| `POST` | `/api/auth/refresh` | Refresh access token using `refresh_token` |
| `POST` | `/api/auth/forgot-password` | Send password reset email |
| `POST` | `/api/auth/reset-password` | Update user password (Bearer token required) |
| `GET` | `/api/auth/me` | Fetch currently authenticated user profile |

### Financial Data (`/api/data`, Bearer Token Required)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/data/profile` | Get user profile (`name`, `monthlyIncome`, `currency`) |
| `PUT` | `/api/data/profile` | Update user profile settings |
| `GET` | `/api/data/transactions` | List user transactions |
| `POST` | `/api/data/transactions` | Create a new transaction |
| `PUT` | `/api/data/transactions/:id` | Update an existing transaction |
| `DELETE` | `/api/data/transactions/:id` | Delete a transaction |
| `GET` | `/api/data/budgets` | List budgets enriched with live category spending |
| `POST` | `/api/data/budgets` | Create or update a category budget limit |
| `DELETE` | `/api/data/budgets/:category` | Delete a category budget |
| `GET` | `/api/data/goals` | List savings goals |
| `POST` | `/api/data/goals` | Create a savings goal |
| `PUT` | `/api/data/goals/:id` | Update goal progress/target |
| `DELETE` | `/api/data/goals/:id` | Delete a savings goal |
| `GET` | `/api/data/reminders` | List bill reminders |
| `POST` | `/api/data/reminders` | Create a bill reminder |
| `PUT` | `/api/data/reminders/:id` | Update reminder status/details |
| `DELETE` | `/api/data/reminders/:id` | Delete a reminder |
| `GET` | `/api/data/insights` | Fetch stored financial insights |
| `POST` | `/api/data/insights` | Save an insight |

### AI & NLP (`/api/ai`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/ai/chat` | Authenticated personalized Gemini AI assistant (`authMiddleware` + verified Supabase calculations + ML forecasts) |
| `POST` | `/api/ai/insights` | Generate 3 actionable financial insights from user data |
| `POST` | `/api/ai/nlp-parse` | Parse natural language into structured `transaction`, `reminder`, or `goal` JSON |

### Machine Learning Proxy (`/api/ml` → Flask `127.0.0.1:5001`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/ml/health` | Check Python Flask ML service status |
| `POST` | `/api/ml/upload-dataset` | Upload a CSV dataset (`multipart/form-data`) |
| `POST` | `/api/ml/load-kaggle-sample` | Load bundled `test_dataset.csv` into ML store |
| `POST` | `/api/ml/train` | Train Linear Regression & XGBoost models |
| `GET` | `/api/ml/results` | Retrieve training metrics (`MAE`, `RMSE`, `R2`) and predictions |
| `POST` | `/api/ml/predict` | Run manual feature prediction |
| `POST` | `/api/ml/smart-predict-proxy` | Predict next-month expenditure with reliability scoring |

---

## Screenshots

> Add screenshots of your running application under `docs/screenshots/` and link them below:

| View | Preview |
| :--- | :--- |
| **Dashboard Overview** | `![Dashboard](docs/screenshots/dashboard.png)` |
| **Transactions & NLP/OCR Entry** | `![Transactions](docs/screenshots/transactions.png)` |
| **ML Expenditure Analysis** | `![ML Analysis](docs/screenshots/ml-analysis.png)` |
| **Mobile Responsive Drawer** | `![Mobile View](docs/screenshots/mobile.png)` |

---

## Testing Instructions

### Type Checking & Production Build
```bash
# Run TypeScript type check
npm run lint

# Build production frontend bundle
npm run build
```

### Backend & Workflow Verification Scripts
With the server running (`npm run dev`), you can run the included verification scripts:
```bash
# Test receipt OCR parser regression suite
node test_receipt_regression.js

# Test end-to-end API workflow
node test_workflow_e2e.js

# Test user registration endpoint
node test-register-api.js

# Check Supabase table connectivity
node test-tables.js

# Test Python ML reliability scoring
python ml_service/test_reliability.py
```

---

## Deployment Instructions

### Deploying to Vercel
This repository includes a preconfigured `vercel.json` and serverless API handlers under `api/`:

1. Push your repository to GitHub.
2. Import the repository in the [Vercel Dashboard](https://vercel.com/).
3. Configure **Environment Variables** in Vercel Project Settings (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `JWT_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL`).
4. Vercel automatically runs:
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **API Routing:** Rewrites `/api/(.*)` to `/api/index.ts` and falls back SPA routes to `/index.html`.

> **Note:** For full ML forecasting in production, host `ml_service/app.py` separately (e.g., Render, Railway, or Fly.io) and point `routes/ml.ts` to the deployed ML service URL.

---

## Future Enhancements

- **Bank & UPI Auto-Sync:** Automated transaction import via Account Aggregator / Open Banking APIs.
- **Multi-Currency Live FX Conversion:** Real-time exchange rate conversion for international expenses.
- **Recurring Transaction Automation:** Automatic monthly ledger entries for salaries, subscriptions, and EMIs.
- **Exportable PDF/CSV Financial Statements:** One-click tax-ready and monthly summary exports.
- **Push & Email Notifications:** Scheduled alerts for upcoming bill reminders and budget thresholds.
- **Dedicated Cloud ML Hosting:** Deploy the Python Flask ML service on a containerized endpoint with scheduled model retraining.
