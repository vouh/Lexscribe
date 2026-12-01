# LexScribe Developer Roles Engineering Charter v1.2

> Converted from [`originals/LexScribe_Developer_Roles_Engineering_Charter_v1.2.pdf`](originals/LexScribe_Developer_Roles_Engineering_Charter_v1.2.pdf). Multi-column tables are kept as preformatted text. The PDF is authoritative.

LEXSCRIBE SOLUTIONS

Legal Transcription & Proofreading Platform

DEVELOPER ROLES & ENGINEERING CHARTER

Version 1.2 -- Final

```text
Prepared by    SpectreTech Limited
Prepared for   Engineering Team -- 2 Developers
Developer 1    Ndung'u -- Frontend, Client & Admin Experience
Developer 2    Kibiru -- Backend, Core Transcription & Engine
Reference      Technology, Stack & System Design v1.0; SDD Final v1.0
```

Document date  26 November 2026

SPECTRETECH LIMITED · RELIABLE TECH SOLUTIONS

## 1 Executive Overview & Team Structure

The Legal Transcription Platform spans public marketing and quote estimation, four role-based experiences (Public Website, Client
Dashboard, Worker Dashboard and Admin Dashboard), structured transcript editing, Texas UFM/Federal/Plain Verbatim formatting,
controlled sensitive-data redaction, QA, Stripe payments and automated payroll -- all served by one centralised backend, the Central
Platform Core.

Responsibilities are divided by vertical domain and portal ownership so neither engineer blocks the other. The two engineers are:

```text
Engineer                       Primary codebase ownership            Core mandate

  DEV 1 · NDUNG'U              frontend/app/(public)/  lib/          Owns the public marketing site, interactive quote estimator, Client
Frontend, Client & Admin       frontend/app/(client)/                Dashboard, Admin Dashboard, the shared shadcn/ui design
Experience Engineer            frontend/app/(admin)/                 system, client-side auth/route guards and the typed FastAPI
                               frontend/components/ ·                client.
```

DEV 2 · KIBIRU
```text
Backend, Core Transcription &  backend/ & infrastructure/            Owns the Central Platform Core (FastAPI), PostgreSQL schema &
Engine Engineer                frontend/app/(worker)/                migrations, rule engines, DOCX/PDF rendering, redaction, the AI
                               frontend/features/editor/             model layer, Celery/Redis workers, Cloudflare R2 and VPS
```

deployment, plus the Worker Dashboard and Tiptap editor wired
to the engine.

Core governance rule: neither engineer modifies files inside the other's primary directories without a reviewed Pull Request. Shared
frontend utilities (frontend/components/, frontend/lib/) and backend contracts (backend/app/schemas/) follow a documented

interface so both build independently. The order of this charter follows the request: Developer 1 (Ndung'u) first, each engineer broken
down area by area with the folders they touch, the functionalities and the expected outcome.

## 2 DEV 1 · NDUNG'U Frontend, Client & Admin Experience

Ndung'u owns the public acquisition funnel, the client self-service lifecycle and the management dashboards in Next.js (App Router) +
TypeScript, plus the shared UI system every area reuses.

### 2.1 Client Dashboard

Folders he touches: frontend/app/(client)/ · frontend/features/intake/ · frontend/components/ · frontend/lib/

Functionalities:
Multi-step dynamic intake wizard (React Hook Form + Zod) with mandatory gates and conditional configuration for transcript type,
case type, certification, audio and delivery.
Direct-to-Cloudflare R2 presigned chunked audio/video upload UI with progress tracking and client-side validation.
Per-order AI consent / opt-out toggle surfaced from the order configuration.
Quote review, acceptance, expiry and re-quote screens; Stripe Checkout/Elements payment and deposit/balance screens.
Order status timeline, revision request forms, invoices & payment history, and secure certified/uncertified and redacted download
views.

Expected outcome: a client can register, configure an order, upload confidential media securely, pay, track status and download approved
deliverables end-to-end -- with every price and payment confirmed by the backend, never computed in the browser.

### 2.2 Admin / Management Dashboard

Folders he touches: frontend/app/(admin)/ · frontend/components/ · frontend/lib/

Functionalities:
Order lifecycle board across the full workflow; job assignment interface.
Worker qualification and Texas CSR licence verification screens.
Sensitive-data redaction approval queue UI and sensitive-index review modal.
QA analytics charts; pricing/margin view; payroll review tables; audit-log viewers.
Rate configuration and rule-spec administration screens (consuming the backend versioning service).

Expected outcome: management can run the whole operation -- assign work, verify workers, approve redactions, read QA analytics and review
payroll -- from one dashboard, with all authoritative actions executed by backend engines.

### 2.3 Public Website

Folders he touches: frontend/app/(public)/ · frontend/components/

Functionalities:
Home, About and Services pages; Texas UFM vs Federal vs Plain Verbatim comparison; sample transcripts; confidentiality page.
Pricing page with the interactive quote estimator UI (service price only, driven by the backend estimator API).
Contact/enquiry entry points; registration and login entry with MFA enrolment screens.

Expected outcome: a visitor understands the service, gets an instant estimate that matches the real pricing engine, and can register and enrol in
MFA.

### 2.4 Worker Dashboard -- shared shell (with Dev 2)

Folders he touches: frontend/components/ (shared primitives) · frontend/app/(worker)/ layout shell only

Role: Ndung'u provides the shared shadcn/ui design system, the navigation/app shell and the typed API client that the Worker Dashboard
reuses. He does not build the worker workspace or the Tiptap editor -- those are Kibiru's (Section 3.2). This is a standing collaboration
point (Section 5).

Expected outcome: the Worker Dashboard looks and behaves consistently with the rest of the app without Ndung'u building its core screens.

### 2.5 Cross-area -- Shared UI System & App Shell

Folders he touches: frontend/components/ · frontend/lib/ · frontend/middleware.ts

Base Tailwind + shadcn/ui component library; global navigation shells; role-aware route guards; AWS Cognito / Auth0 login & MFA
screens; typed FastAPI client wrappers generated from the OpenAPI contract; loading, empty and error states.

What Dev 1 (Ndung'u) does NOT do
Does not build the Worker Dashboard workspace or the Tiptap/ProseMirror transcript editor.
Does not calculate authoritative prices, taxes, deposits or payroll splits in frontend code (calls backend endpoints).
Does not create or alter PostgreSQL tables or Alembic migrations.
Does not call AI transcription providers directly -- AI runs server-side behind the Core adapter.

## 3 DEV 2 · KIBIRU Backend, Core Transcription & Engine

Kibiru owns the entire data, API, document-processing, AI and infrastructure stack -- the one centralised backend (Central Platform Core)
-- paired with end-to-end ownership of the Worker Dashboard and Tiptap editor, so transcription workflows ship without waiting on
external UI. His role is shown per area (the backend each area depends on), then the cross-area Core and engines.

### 3.1 Client Dashboard -- backend

Folders he touches: backend/app/api/ (client routes) · core/orchestration/ · services/ · payments/ · security/signing/ ·

workers/

Functionalities: order creation and state-machine entry; intake cascade rules; authoritative pricing and quote versioning/expiry APIs;
Cloudflare R2 presigned upload URLs; ClamAV scan and media-metadata tasks; Stripe payment intents with authoritative webhooks and
50/50 deposit/balance logic; invoice generation; signed delivery-package access.

Expected outcome: every client screen is backed by secure, authoritative endpoints -- pricing, payments and uploads are correct, confirmed
server-side and tamper-resistant.

### 3.2 Worker Dashboard -- full frontend + backend

Folders he touches: frontend/app/(worker)/ · frontend/features/editor/ · backend/app/ai/ · workers/ · services/ ·

security/rbac/

Frontend functionalities: worker job queue and assignment acceptance; synchronized HTML5 audio/video player with keyboard
shortcuts (play/pause, rewind, speed); matter glossary sidebar; proofreader QA review panels; earnings tracker; Tiptap/ProseMirror editor
with speaker-turn blocks, timestamps, confidence highlighting, legal snippets and inline sensitive-data tags wired to autosave and tag-
harvester APIs.
Backend functionalities: AI ingestion pipeline (Celery) running the selected transcription model; structured segments with confidence
scoring and correction history; assignment router with eligibility/CSR checks; glossary service; editor autosave APIs.

Expected outcome: a worker receives a job, reviews the AI draft against the audio, corrects and tags it, and submits to QA -- the whole workspace
built and tested by one engineer with no cross-dependency.

### 3.3 Admin / Management Dashboard -- backend

Folders he touches: backend/app/services/ · rules/ · payroll/ · redaction/ · audit/ · api/ (admin routes)

Functionalities: assignment routing engine; worker/CSR verification endpoints; redaction approval locks that trigger the derivative engine
(recording approver and rule-set version); rule-spec versioning service; management-only payroll engine (locked inputs, adjustment
history); QA aggregation; audit query and export.

Expected outcome: admin actions are backed by authoritative engines -- assignments, redaction approvals and payroll are correct, locked and fully
auditable.

### 3.4 Public Website -- backend

Folders he touches: backend/app/api/ (public routes) · services/ · security/auth/

Functionalities: read-only quote-estimator API (same pricing service the admin/payroll use); enquiry capture routed to Resend;
registration via the identity provider with email verification; rate-limiting and anti-abuse on public forms.

Expected outcome: the public estimator returns the same numbers the real pricing engine uses, and registration is secure from the first touch.

### 3.5 Cross-area -- Central Platform Core & engines

Central management system (core/orchestration/, events/, dispatch/, adapters/): the single order state machine, event bus,
Celery job dispatch and the provider registry that joins all parts (AI, Stripe, R2, Resend, identity).
Security Core (security/auth/, rbac/, signing/, crypto/; audit/): identity integration, JWT verification, MFA policy, assignment-
scoped RBAC, the R2 presigned-URL broker, encryption/secrets and the central audit trail.
Database & migrations (models/, repositories/, alembic/): the full PostgreSQL data model, SQLAlchemy 2.0 models, transactional
integrity, indexing and sequential Alembic migrations -- only Kibiru writes migrations.
Rule engine & document pipeline (rules/, documents/, validation/): versioned JSON rule specs for Texas UFM, Federal and Plain
Verbatim; generation via python-docx + docxtpl; PDF via PyMuPDF + pypdf; 25-line and layout linting.
Tagging & redaction engine (redaction/): harvesting inline tags into a page/line sensitive-data index (with affirmative empty result),
human approval gates, derivative DOCX/PDF generation without altering immutable originals, and masking verification.
AI model layer (ai/): adapters for the five transcription candidates -- AssemblyAI Universal-3.5 Pro, OpenAI GPT-4o Transcribe, Qwen3-
ASR 1.7B, NVIDIA Parakeet TDT 0.6B and Deepgram Nova-3 -- plus the benchmark harness and confidence triage. The candidates are
tested and the best is used for production; self-hosted open-weight models are preferred for confidential audio.
Async workers, billing & DevOps (workers/, payments/, payroll/, infrastructure/): Celery + Redis queues (ClamAV scanning,
media extraction, rendering, Resend emails), Stripe webhooks and 50/50 logic, payroll, Docker Compose, Nginx/HTTPS, Sentry,
Cloudflare R2 configuration and VPS backup/restore drills.

What Dev 2 (Kibiru) does NOT do
Does not build pages inside app/(public)/, app/(client)/ or app/(admin)/.
Does not make breaking changes to FastAPI response schemas consumed by the Client or Admin dashboards without updating
Pydantic contracts and notifying Ndung'u.

## 4 Module-by-Module Ownership Matrix

```text
Platform domain                   Lead owner       Dev 1 · Ndung'u deliverable              Dev 2 · Kibiru deliverable
Auth & App Shell                  Shared contract
Central Platform Core & Security  Dev 2            Login/MFA screens, route guards,         Identity config, JWT validation, backend
Public Site & Quote Estimator     Dev 1            shared shadcn/ui shell.                  RBAC guards.
Client Dashboard & Payments       Dev 1
                                                   Consumes the OpenAPI contract via        core/ orchestration, security/ RBAC, audit,
                                                   the typed client.                        provider registry.
```

Marketing pages, intake wizard, instant  Cascade config, authoritative pricing &
```text
                                                   quote UI.                                quote versioning API.

                                                   Uploader UI, order tracker, Stripe       R2 presigned URLs, ClamAV scan, Stripe
                                                   checkout, downloads.                     webhooks, 50/50 logic.

Platform domain                  Lead owner  Dev 1 · Ndung'u deliverable           Dev 2 · Kibiru deliverable
Admin Dashboard                  Dev 1
                                             Order board, CSR verification,        Assignment routing, redaction approval
Worker Dashboard                 Dev 2       redaction approval & payroll UI.      locks, payroll engine.

Transcript Editor & Rule Engine  Dev 2       Shared layout shell & base shadcn/ui  Full job queue, synced media player, QA
                                             primitives.                           review & earnings UI.
```

AI Transcription & Model Evaluation Dev 2
None (isolated in features/editor/).  Tiptap/ProseMirror editor + JSON rule specs
```text
Tagging, Redaction & Doc Output Dev 2                                              + autosave APIs.
```

Surfaces per-order AI consent in
```text
                                             intake.                               Five-model benchmark, adapters, segment
```

pipeline, confidence triage.
Admin redaction approval screen &
```text
                                             client download triggers.             Inline tag UI + harvester, redaction engine,
```

DOCX/PDF linter.

## 5 Collaboration & Shared Discussions

Ownership says who commits the files, not who may help. Either engineer may pair with or assist the other on any part that is blocking or
that crosses their boundary. The standing collaboration points are:

```text
Where they pair                  What Ndung'u & Kibiru discuss / assist on
```

API & schema contract
```text
Pricing & quotes                 Any change to backend/app/schemas/ (Pydantic) or frontend/lib/ (typed client) is agreed and cross-
Worker editor & design system    reviewed; the OpenAPI contract is the handshake between them.
```

Redaction approval
```text
AI model evaluation              Ndung'u's estimator/checkout UI and Kibiru's authoritative pricing engine agree the request/response shape
Data model                       together so the displayed and locked prices always match.
```

Auth & MFA
Kibiru builds the editor and worker workspace; Ndung'u advises on design-system consistency and shares
components so it matches the rest of the app.

Ndung'u's admin approval queue and Kibiru's redaction engine & approval locks agree the approval payload,
states and audit fields.

Both review the five-model benchmark results and jointly select the production transcription model.

Kibiru owns the schema but consults Ndung'u on what each dashboard needs to read and display before
migrations are written.

Ndung'u's login/MFA screens and Kibiru's identity config / JWT / RBAC agree the token and claims shape.

Branch & contract-first handshake: feature branches use owner prefixes (fe/... for Ndung'u; be/... or wk/... for Kibiru). Any PR modifying
backend/app/schemas/ or frontend/lib/ requires cross-review from both before merging.

## 6 Repository Structure & PostgreSQL Governance

Both engineers work inside one monorepo along strict directory boundaries, with isolated local PostgreSQL databases synchronized via
Git-committed Alembic migrations.

legal-transcription-platform/

frontend/

app/(public)/ # [NDUNG'U] marketing, samples, quote estimator

app/(client)/ # [NDUNG'U] intake, uploads, payments, downloads

app/(admin)/ # [NDUNG'U] order board, verification, approvals, payroll

app/(worker)/ # [KIBIRU] worker workspace + QA (shell: Ndung'u)

features/intake/ # [NDUNG'U] intake wizard & pricing widgets

features/editor/ # [KIBIRU] Tiptap editor, audio player, tag UI

components/ # [SHARED -- Ndung'u leads] shadcn/ui primitives, layouts

```text
  lib/                   # [SHARED -- Ndung'u leads] typed API client, auth, Zod
```

backend/app/ # [KIBIRU] Central Platform Core

```text
  core/                  # orchestration, events, dispatch, adapters
```

security/ # auth, rbac, signing (R2), crypto

api/ services/ rules/ documents/ redaction/ validation/ payroll/

payments/ ai/ workers/ models/ schemas/ repositories/ audit/
alembic/ tests/
infrastructure/ # [KIBIRU] Docker, Nginx, Cloudflare R2, VPS & backups

docker-compose.yml

Database migration protocol: only Kibiru generates Alembic revisions (alembic revision --autogenerate). When Ndung'u pulls
main, he runs alembic upgrade head to sync his local schema.

Contract-first handshake: any PR touching backend/app/schemas/ or frontend/lib/ requires cross-review from both engineers.

## 7 Parallel Execution Plan (Zero-Wait Workflow)

Because Kibiru owns the Worker Dashboard and editor end-to-end, both engineers run in parallel from Day 1.

```text
Phase                    Dev 1 · Ndung'u (Public, Client & Admin)               Dev 2 · Kibiru (Core, Engine & Worker)

1. Foundation            Next.js scaffold, shadcn/ui primitives, shared shell,  Docker, PostgreSQL, Alembic baseline, Central Core & Security,
                         Cognito/Auth0 login & MFA UI.                          FastAPI auth/RBAC, R2 presigned URLs, audit core.

2. Intake & Pricing      Public site, dynamic intake forms (RHF + Zod),         Intake cascade rules, pricing calculator, quote versioning &
                         interactive quote estimator UI.                        expiry endpoints.

3. Portals & Routing     Client order tracker, Admin assignment board, CSR      Order state machine, ClamAV scan, Worker Dashboard job queue
                         verification screens.                                  & profile/CSR screens.

4. Editor, Rules & AI    Admin glossary management & order detail views.        Tiptap editor, synced player, UFM/Federal/PV JSON rule specs;
```

five-model AI benchmark and selection.

```text
5. Tagging & Redaction Admin redaction approval queue & sensitive-index         Inline tag UI in Tiptap, tag harvester, derivative redaction engine.
```

review modal.

```text
6. QA & Doc Output       Client certified/uncertified download views &          Proofreader QA screen, python-docx/PDF rendering, 25-line
                         revision UI.                                           PyMuPDF linter, Celery.

7. Billing & Payroll     Stripe checkout/deposit screens, invoice history,      Stripe webhooks, 50/50 logic, transcriber/QA payroll engine,
                         Admin payroll & margin dashboard.                      Resend alerts.

8. Hardening & Launch    E2E UI testing across Public/Client/Admin,             Worker E2E tests, VPS Docker/Nginx deployment, TLS, Sentry,
                         responsiveness & accessibility polish.                 DB/R2 restore drills.
```

## 8 Definition of Done & Charter Sign-Off

Backend & Worker Dashboard (Kibiru): endpoints validate inputs via Pydantic, enforce assignment-scoped RBAC, log sensitive
actions to the audit trail, pass pytest suites, and deliver functional Worker Dashboard & Tiptap workflows with the selected AI model
wired in.
Public, Client & Admin (Ndung'u): pages build cleanly in TypeScript with zero errors, handle loading/empty/error states, validate
forms via Zod, and enforce role-based route visibility.
Document, redaction & migration integrity: exported Texas UFM and Federal DOCX/PDF pass automated 25-line and margin checks,
redacted derivatives never alter immutable originals, and alembic upgrade head applies cleanly on staging.

Reference baseline: Technology, Stack & System Design (v1.0) and Solution Design Document (Final v1.0). · Prepared by: SpectreTech
Limited -- Reliable Tech Solutions.


