# Developer 2 (Kibiru) — Development Plan

**Role:** Backend, Core Transcription & Engine Engineer  
**Reference:** [`LexScribe_Developer_Roles_Engineering_Charter_v1.2.md`](LexScribe_Developer_Roles_Engineering_Charter_v1.2.md), [`LexScribe_Technology_Stack_and_System_Design_v1.0.md`](LexScribe_Technology_Stack_and_System_Design_v1.0.md), [`LexScribe_Solutions_SDD_Final_v1.0.md`](LexScribe_Solutions_SDD_Final_v1.0.md)

---

## 1. Core Mandate & Codebase Ownership

Developer 2 owns the **Central Platform Core (FastAPI)**, PostgreSQL schema and Alembic migrations, rule engines, DOCX/PDF rendering, redaction, AI transcription layer, Celery/Redis workers, Cloudflare R2 and VPS deployment, plus end-to-end ownership of the **Worker Dashboard** and **Tiptap/ProseMirror transcript editor**.

### Primary Owned Directories
- `backend/` — FastAPI Central Platform Core (`app/core/`, `app/security/`, `app/api/v1/`, `app/services/`, `app/rules/`, `app/documents/`, `app/redaction/`, `app/validation/`, `app/payroll/`, `app/payments/`, `app/ai/`, `app/workers/`, `app/models/`, `app/schemas/`, `app/repositories/`, `app/audit/`, `alembic/`, `tests/`)
- `infrastructure/` — Dockerfiles, Nginx, Cloudflare R2, VPS deployment & backup/restore
- `docker-compose.yml`
- `frontend/app/(worker)/` — Worker Dashboard pages (queue, workspace, QA feedback, glossary, earnings, profile, assessments, leaderboard, work history)
- `frontend/features/editor/` — Tiptap/ProseMirror editor, synchronized audio/video player, inline sensitive-data tag UI
- **Dev 2 admin additions (approved):** `frontend/app/(admin)/admin/assessments/`, `.../command/`, `.../leaderboard/`, `.../work-history/`, `.../wallets/`, `.../payment-tiers/` — assessment + finance modules ported from Workforce Allocation Platform. Leave unrelated Dev 1 admin/client/public work alone.

### Boundaries & Governance
- **Do not** build or modify pages inside `frontend/app/(public)/` or `frontend/app/(client)/` without a reviewed PR with Dev 1 (Ndung'u).
- Admin pages outside the assessment/command/leaderboard/work-history set remain Dev 1–owned.
- **Database migrations:** Only Dev 2 generates Alembic revisions (`alembic revision --autogenerate`).
- **Contract-first handshake:** Any PR modifying `backend/app/schemas/` or `frontend/lib/` requires cross-review from both Dev 1 and Dev 2.
- **Branch naming:** Use `be/...` (backend/infra) or `wk/...` (worker dashboard/editor) prefixes, targeting `main`.

---

## 2. Responsibilities by Platform Area

### 2.1 Central Platform Core & Security
- **Orchestration (`backend/app/core/`):** Single order state machine, event bus, Celery job dispatch, and provider registry (AI, Stripe, R2, Resend, identity).
- **Security & Audit (`backend/app/security/`, `backend/app/audit/`):** Identity integration, JWT verification, MFA policy enforcement, assignment-scoped RBAC, R2 presigned-URL broker, encryption/secrets handling, and central audit trail.
- **Database & Migrations (`backend/app/models/`, `backend/app/repositories/`, `backend/alembic/`):** Full PostgreSQL data model with SQLAlchemy 2.0, transactional integrity, indexing, and sequential Alembic migrations.

### 2.2 Public & Client Backend APIs
- **Public (`backend/app/api/v1/public.py`):** Read-only quote-estimator API (backed by the authoritative pricing service), enquiry capture routed to Resend, registration with email verification, and rate-limiting/anti-abuse.
- **Client (`backend/app/api/v1/client.py`):** Order creation and state-machine entry, intake cascade rules, authoritative pricing and quote versioning/expiry APIs, Cloudflare R2 presigned upload URLs, ClamAV scan and media-metadata tasks, Stripe payment intents + webhooks with 50/50 deposit/balance logic, invoice generation, and signed delivery-package access.

### 2.3 Worker Dashboard & Transcript Editor (Full-Stack)
- **Frontend (`frontend/app/(worker)/`, `frontend/features/editor/`):**
  - Worker job queue and assignment acceptance
  - Synchronized HTML5 audio/video player with keyboard shortcuts (play/pause, rewind, speed)
  - Tiptap/ProseMirror editor with speaker-turn blocks, timestamps, confidence highlighting, legal snippets, and inline sensitive-data tags wired to autosave and tag-harvester APIs
  - Matter glossary sidebar, proofreader QA review panels, earnings tracker, and profile/CSR screens (GS Deck–style profile on LexScribe tokens)
  - Assessments (onboarding / 15-minute pre-shift MCQ), leaderboard, transcription work history
- **Backend (`backend/app/api/v1/worker.py`, `backend/app/ai/`, `backend/app/workers/`):**
  - AI ingestion pipeline (Celery) running the selected transcription model
  - Structured segments with confidence scoring and correction history
  - Assignment router with eligibility/Texas CSR checks, glossary service, and editor autosave APIs
  - MCQ assessments wired to `last_assessment_passed_at` / onboarding gates; leaderboard (assessment 40% + QA index 60%)

### 2.3b Auth email (Resend, Cognito/Auth0-compatible)
- `POST /api/v1/public/password-recovery` and `/password-reset` via Redis tokens + Resend (no Supabase)
- OTP challenge/verify for login MFA patterns; frontend `/reset-password` and SplitLoginCard forgot flow

### 2.3c Worker finance (WAP port — no RDP)
- Profile payout fields: country, phone, residence, pay_tier, payout_currency, mobile money
- Payment tiers + rate table (`/admin/payment-tiers`)
- Wallets + ledger (`/worker/wallet`, `/admin/wallets`); push payable `payroll_records` → wallet credits

### 2.4 Admin Backend & Engines
- **Admin (`backend/app/api/v1/admin.py`):** Assessment builder + score ledger, leaderboard, command intel snapshot, work history; plus planned assignment routing, worker/Texas CSR verification, redaction approval, payroll engine, QA aggregation, and audit query/export.

### 2.5 Rule Engine, Document Pipeline, Redaction & AI Layer
- **Rule Engine & Document Output (`backend/app/rules/`, `backend/app/documents/`, `backend/app/validation/`):** Versioned JSON rule specs (`texas_ufm.json`, `federal.json`, `plain_verbatim.json`), DOCX generation (`python-docx` + `docxtpl`), PDF generation (`PyMuPDF` + `pypdf`), and automated 25-line/margin linting.
- **Tagging & Redaction (`backend/app/redaction/`):** Inline tag harvester into page/line sensitive-data index (with affirmative empty result), human approval gates, derivative DOCX/PDF generation without altering immutable originals, and masking verification.
- **AI Model Layer (`backend/app/ai/`):** Adapters and benchmark harness for the five transcription candidates (AssemblyAI Universal-3.5 Pro, OpenAI GPT-4o Transcribe, Qwen3-ASR 1.7B, NVIDIA Parakeet TDT 0.6B, Deepgram Nova-3) plus confidence triage.

---

## 3. Phased Development Roadmap

| Phase | Focus | Key Deliverables |
|---|---|---|
| **1. Foundation** | Core & Infra | Docker Compose, PostgreSQL, Alembic baseline, Central Core & Security, FastAPI auth/RBAC, R2 presigned URLs, audit core |
| **2. Intake & Pricing** | Pricing Engine | Intake cascade rules, authoritative pricing calculator, quote versioning & expiry endpoints |
| **3. Portals & Routing** | State Machine & Worker UI | Order state machine, ClamAV scan, Worker Dashboard job queue & profile/CSR screens |
| **4. Editor, Rules & AI** | Core Transcription | Tiptap editor, synced media player, UFM/Federal/Plain Verbatim JSON rule specs, 5-model AI benchmark & selection |
| **5. Tagging & Redaction** | Compliance | Inline tag UI in Tiptap, tag harvester, derivative redaction engine & approval locks |
| **6. QA & Doc Output** | Deliverables | Proofreader QA screen, `python-docx`/PDF rendering, 25-line PyMuPDF linter, Celery tasks |
| **7. Billing & Payroll** | Financials | Stripe webhooks, 50/50 deposit/balance logic, transcriber/QA payroll engine, Resend alerts |
| **8. Hardening & Launch** | Production | Worker E2E tests, VPS Docker/Nginx deployment, TLS, Sentry, DB/R2 backup & restore drills |

---

## 4. Standing Collaboration Points with Dev 1 (Ndung'u)

- **API & Schema Contract:** Agree and cross-review changes to `backend/app/schemas/` and `frontend/lib/`.
- **Pricing & Quotes:** Keep estimator/checkout UI and authoritative pricing engine request/response shapes aligned.
- **Worker Editor & Design System:** Reuse shared primitives from `frontend/components/` so the Worker Dashboard matches the rest of the app.
- **Redaction Approval:** Align admin approval queue UI with redaction engine approval payloads, states, and audit fields.
- **AI Model Selection:** Jointly review the 5-model benchmark results before selecting the production model.
- **Data Model & Auth/MFA:** Consult on dashboard read needs before writing migrations; align JWT claims and MFA flows.

---

## 5. Local Development Setup

```powershell
# Frontend (http://localhost:3000 — Worker Dashboard at /worker)
cd frontend
npm install
npm run dev

# Backend against local PostgreSQL 18 (http://localhost:8000/docs)
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
# Copy .env.example → .env and set DATABASE_URL (lexscribe_user / lexscribe).
# Windows: pure-Python psycopg + libpq on PATH (or use the script below).
$env:PSYCOPG_IMPL = "python"
$env:PATH = "C:\Program Files\PostgreSQL\18\bin;$env:PATH"
alembic upgrade head
uvicorn app.main:app --reload

# Preferred one-liner (sets PSYCOPG_IMPL + PATH, optional -Migrate):
.\scripts\dev.ps1
.\scripts\dev.ps1 -Migrate

# Run backend tests
pytest
```

Migrations in order: `0001` worker schema → `0002` assessments → `0003` pay tiers/wallets → `0004` wallets.worker_id unique-index align.

For the full containerized stack (PostgreSQL, Redis, FastAPI, Celery worker, Next.js, Nginx):

```powershell
docker compose up --build
```

---

## 6. Definition of Done

- All endpoints validate inputs via Pydantic, enforce assignment-scoped RBAC, and log sensitive actions to the audit trail.
- Backend `pytest` suites pass cleanly.
- Worker Dashboard and Tiptap editor workflows function end-to-end with the selected AI model wired in.
- Exported Texas UFM and Federal DOCX/PDF deliverables pass automated 25-line and margin checks.
- Redacted derivatives never alter immutable originals.
- `alembic upgrade head` applies cleanly on staging.
