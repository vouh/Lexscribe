# Monorepo structure (charter-aligned)

Engineers work in one monorepo. Directory ownership is strict. Databases stay isolated; schema changes go through Alembic.

Root product folder on disk is `LexScribe Solutions/` (charter name in docs: `legal-transcription-platform/`). Layout:

```text
legal-transcription-platform/
├── frontend/                          # ONE Next.js app — all 4 dashboards
│   ├── app/
│   │   ├── (public)/                  # marketing, samples, quote estimator
│   │   ├── (client)/                  # intake, uploads, payments, downloads
│   │   ├── (admin)/                   # order board, verification, approvals, payroll
│   │   └── (worker)/                  # worker workspace + QA
│   ├── features/
│   │   ├── intake/                    # intake wizard + pricing widgets
│   │   ├── editor/                    # Tiptap editor, audio player, tag UI
│   │   ├── quote/                     # quote estimator widgets
│   │   ├── payments/                  # payment UI modules
│   │   └── qa/                        # QA review UI
│   ├── components/                    # shared shadcn/ui + layouts
│   ├── lib/
│   │   ├── api/                       # typed API client
│   │   ├── auth/                      # session helpers (Cognito/Auth0 later)
│   │   └── schemas/                   # Zod schemas
│   └── proxy.ts                       # role-aware route guards
│
├── backend/                           # ONE FastAPI app — Central Platform Core
│   ├── app/
│   │   ├── core/                      # orchestration, events, dispatch, adapters
│   │   ├── security/                  # auth, rbac, signing (R2), crypto
│   │   ├── api/                       # routers by audience
│   │   ├── services/
│   │   ├── rules/
│   │   ├── documents/
│   │   ├── redaction/
│   │   ├── validation/
│   │   ├── payroll/
│   │   ├── payments/
│   │   ├── ai/
│   │   ├── workers/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── repositories/
│   │   ├── audit/
│   │   └── main.py
│   ├── alembic/                       # PostgreSQL migrations (Dev 2)
│   └── tests/
│
├── infrastructure/                    # Docker, Nginx, VPS, R2, backups
│   ├── docker/
│   ├── nginx/
│   └── deployment/
│
└── docker-compose.yml
```

See also [`README.md`](README.md) and [`docs/LexScribe_Technology_Stack_and_System_Design_v1.0.md`](docs/LexScribe_Technology_Stack_and_System_Design_v1.0.md) §3.
