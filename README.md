# LexScribe Solutions

A secure legal transcription and proofreading platform for Texas. It supports Texas UFM, Federal and Plain Verbatim formats, certified and uncertified delivery, AI-assisted drafts that a person always verifies, controlled redaction, QA, payments and payroll.

**Architecture:** one Next.js frontend (four role-based route groups) and one FastAPI backend (the Central Platform Core), plus PostgreSQL, Redis, Celery and Cloudflare R2. This is a modular monolith, not microservices. See [`docs/`](docs/README.md).

## Repository layout

```
frontend/                     ONE Next.js app (App Router, TypeScript, Tailwind v4)
  app/(public)/               [Dev 1] marketing site, quote estimator
  app/(client)/client/        [Dev 1] intake, uploads, payments, downloads
  app/(admin)/admin/          [Dev 1] order board, verification, approvals, payroll
  app/(worker)/worker/        [Dev 2] worker dashboard: queue, editor, QA, earnings
  features/editor/            [Dev 2] transcript editor, media player, tag UI
  features/intake/            [Dev 1] intake wizard and pricing widgets
  components/                 [shared, Dev 1 leads] app shell + UI primitives
  lib/                        [shared, Dev 1 leads] typed API client, utils, mocks
  proxy.ts                    role-aware route guards (Next 16 "middleware")
backend/                      [Dev 2] FastAPI Central Platform Core
  app/core/                   orchestration, events, dispatch, adapters, config
  app/security/               auth, rbac, signing (R2), crypto
  app/api/v1/                 routers by audience: public, client, worker, admin
  app/{services,rules,documents,redaction,validation,payroll,payments,ai,workers}/
  app/{models,schemas,repositories,audit}/
  alembic/                    migrations (Dev 2 only)
  tests/
infrastructure/               [Dev 2] Dockerfiles, Nginx, deployment
docs/                         specs (originals + Markdown) and design system
docker-compose.yml
```

## Getting started

```bash
# Frontend: http://localhost:3000
cd frontend && npm install && npm run dev
#   /worker  Worker Dashboard   /admin  Admin   /client  Client

# Backend: http://localhost:8000/docs
cd backend && python -m venv .venv && . .venv/Scripts/activate   # macOS/Linux: .venv/bin/activate
pip install -e ".[dev]" && uvicorn app.main:app --reload
pytest

# Full stack
docker compose up --build
```

## Team workflow

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: owner-prefixed branches (`fe/…` Dev 1, `be/…` or `wk/…` Dev 2), PRs into `main`. Any change to `backend/app/schemas/` or `frontend/lib/` needs review from both developers.
