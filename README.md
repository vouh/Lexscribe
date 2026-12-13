# LexScribe Solutions

A secure legal transcription and proofreading platform for Texas. It supports Texas UFM, Federal and Plain Verbatim formats, certified and uncertified delivery, AI-assisted drafts that a person always verifies, controlled redaction, QA, payments and payroll.

**Architecture:** one Next.js frontend (four role-based route groups) and one FastAPI backend (the Central Platform Core), plus PostgreSQL, Redis, Celery and Cloudflare R2. This is a modular monolith, not microservices. See [`docs/`](docs/README.md).

## Repository layout

Charter monorepo shape (see [`STRUCTURE.md`](STRUCTURE.md) for the full tree):

```
frontend/                     ONE Next.js app — all 4 dashboards
  app/(public)/               marketing, samples, quote estimator
  app/(client)/               intake, uploads, payments, downloads
  app/(admin)/                order board, verification, approvals, payroll
  app/(worker)/               worker workspace + QA
  features/{intake,editor,quote,payments,qa}/
  components/                 shared shadcn/ui + layouts
  lib/{api,auth,schemas}/     typed client, session helpers, Zod
  proxy.ts                    role-aware route guards
backend/                      ONE FastAPI Central Platform Core
  app/core/                   orchestration, events, dispatch, adapters
  app/security/               auth, rbac, signing (R2), crypto
  app/api/                    routers by audience
  app/{services,rules,documents,redaction,validation,payroll,payments,ai,workers}/
  app/{models,schemas,repositories,audit}/
  alembic/                    PostgreSQL migrations
  tests/
infrastructure/               Docker, Nginx, VPS, R2, backups
docker-compose.yml
```

## Getting started

```bash
# Frontend: http://localhost:3000
cd frontend && npm install && npm run dev
#   /worker  Worker Dashboard   /admin  Admin   /client  Client

# Backend: http://localhost:8000/docs
cd backend && python -m venv .venv && . .venv/Scripts/activate   # macOS/Linux: .venv/bin/activate
pip install -e ".[dev]"
# Windows + local Postgres 18 (sets PSYCOPG_IMPL=python and libpq PATH):
.\scripts\dev.ps1 -Migrate
# Or manually:
#   $env:PSYCOPG_IMPL="python"; $env:PATH="C:\Program Files\PostgreSQL\18\bin;$env:PATH"
#   alembic upgrade head; uvicorn app.main:app --reload
pytest

# Full stack
docker compose up --build
```

## Team workflow

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: owner-prefixed branches (`fe/…` Dev 1, `be/…` or `wk/…` Dev 2), PRs into `main`. Any change to `backend/app/schemas/` or `frontend/lib/` needs review from both developers.
