# StudentHub — Agent Handoff & Architecture Guide

## Overview
**StudentHub** is an AI-powered multi-college student service marketplace where verified students offer services (tutoring, coding, design, campus media), post open jobs, search using natural-language AI matching, book services, and chat in real time.

## Architecture (3 Services)
1. **Frontend (`frontend/`)** — React 19, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7, TanStack React Query v5, React Hook Form + Zod, Axios, Socket.IO client.
   - **Design System**: Hallmark **Ink** theme (`frontend/src/styles/tokens.css`, `frontend/src/styles/base.css`, `frontend/src/index.css`) — light paper (`--color-paper`), hueless black ink (`--color-ink`), hairline rules (`--color-rule`), and chromatic teal (`--color-accent`) for open availability and focus states. Fonts: `Epilogue` + `IBM Plex Mono`.
2. **Backend (`backend/`)** — Node.js, Express 4 (CommonJS), MongoDB / Mongoose 8, Socket.IO, Zod validation, JWT + httpOnly refresh cookies, Helmet, CORS, rate limiting, `multer` uploads.
   - **Payments**: Strategy pattern in `backend/src/services/payments/` (`MockPaymentService`, `RazorpayPaymentService`).
3. **AI Service (`ai-service/`)** — Python FastAPI + Uvicorn + Pydantic + NumPy (`app/main.py`, `app/search/nlp.py`).
   - Provides `/api/health`, `/api/intent`, semantic ranking/explanations, text embeddings, and content moderation.

## What Is Built & Wired Up
- **Authentication (`frontend/src/context/AuthContext.tsx`, `useAuth.ts`, `lib/api.ts`)**:
  - In-memory JWT access tokens with `POST /api/auth/refresh` httpOnly cookie hydration, `Login.tsx`, and `Register.tsx` (loads colleges from `GET /api/colleges`).
- **Home & Discovery (`frontend/src/pages/Home.tsx`, `components/SearchBar.tsx`, `components/WorkerCard.tsx`)**:
  - 2-column Ledge hero with AI search bar + live **Campus availability** ledger, 3-column **Featured students** grid (`GET /api/users/workers`), and **Browse by discipline** ruled list (`GET /api/categories`).
- **AI Search (`frontend/src/pages/SearchResults.tsx`)**:
  - Calls `POST /api/search/ai` and `POST /api/search/parse` to display `"AI understood:"` category, skill, and max-budget chips above ranked `WorkerCard` results.
- **Worker Profile & Booking (`frontend/src/pages/WorkerDetail.tsx`, route `/workers/:id`)**:
  - Displays student profile, skills, active services, and reviews. Includes **Request** modal (`POST /api/requests`), **Save** toggle (`POST /api/users/:id/save`), and **Message** button (`POST /api/messages/conversations`).
- **Open Jobs Board (`frontend/src/pages/Jobs.tsx`, route `/jobs`)**:
  - Browse open jobs (`GET /api/jobs`), post a job (`POST /api/jobs`), and apply (`POST /api/jobs/:id/applications`).
- **Real-Time Campus Chat (`frontend/src/pages/Messages.tsx`, route `/messages`)**:
  - Conversation list + thread over REST (`GET/POST /api/messages/...`) with live Socket.IO `message:new` updates and navbar unread badge (`GET /api/messages/unread`).
- **Live Dashboard (`frontend/src/pages/Dashboard.tsx`, route `/dashboard`)**:
  - Wired to `/api/requests`, `/api/services/mine`, `/api/reviews/pending`, and `/api/users/me/saved` for toggling `Open`/`Paused` availability, publishing/pausing services, transitioning request states (`accept`, `reject`, `start`, `deliver`, `complete`), and submitting reviews.
- **Tests**:
  - `backend/tests/app.test.js` (Jest + Supertest against `studenthub_test`).
  - `ai-service/tests/test_ai.py` (Pytest).

## Local Setup & Commands
- **Prerequisites**: Node.js >= 18, Python >= 3.9, MongoDB running on `127.0.0.1:27017`.
- **Backend Env**: Copy `backend/.env.example` to `backend/.env` and set `JWT_SECRET` and `JWT_REFRESH_SECRET` (`backend/.env` is gitignored).
- **Install**: `npm install` (and `pip install -r ai-service/requirements.txt` if needed).
- **Seed Demo Data**: `npm run seed:fresh`
  - Demo users (password `password123`): `rahul@abc.edu`, `ananya@xyz.edu`, `vikram@xyz.edu`.
- **Run All Services**: `npm run dev` (Backend `:5000`, Frontend `:5173`, AI Service `:8000`).
- **Verify**:
  - `npm run lint` (`oxlint`)
  - `npm run build` (`vite build`)
  - `npm test` (Backend Jest suite)
  - `cd ai-service && python -m pytest -q` (AI Pytest suite)

## Remaining / Future Work
- Wire `Profile.tsx` (`/profile`) editing forms (`PATCH /api/users/me`) for updating bio, skills, and portfolio.
- Add end-to-end tests for authenticated booking, jobs, and messaging flows.
- Replace `MockPaymentService` with live Razorpay keys when deploying.
