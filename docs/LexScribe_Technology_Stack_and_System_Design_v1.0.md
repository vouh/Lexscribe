# LexScribe Technology Stack and System Design v1.0

> Converted from [`originals/LexScribe_Technology_Stack_and_System_Design_v1.0.pdf`](originals/LexScribe_Technology_Stack_and_System_Design_v1.0.pdf). Multi-column tables are kept as preformatted text. The PDF is authoritative.

LEXSCRIBE SOLUTIONS

Legal Transcription & Proofreading Platform

TECHNOLOGY, STACK & SYSTEM DESIGN

Version 1.0 -- Final

```text
Prepared by      SpectreTech Limited
Prepared for     LexScribe Solutions
Project          Texas Legal Transcription & Proofreading Platform
Covers         Tech stack · backend model · project structure · five-area design · data
```

model
```text
Scope            Texas-only launch; Texas UFM, Federal and Plain Verbatim
Document date    26 November 2026
```

SPECTRETECH LIMITED · RELIABLE TECH SOLUTIONS

## 1 Technology Stack

This document is the consolidated technology, stack and system-design reference for the LexScribe Solutions platform -- a secure,
Texas-only legal transcription and proofreading system supporting Texas UFM, Federal and Plain Verbatim formats, certified and
uncertified delivery, AI-assisted drafting with mandatory human verification, controlled redaction, QA, payments and payroll. It aligns with
the Solution Design Document and sets out the full stack, the one-backend architecture, the project structure folder by folder, the five
application areas, and the complete data model.

The platform is a Next.js + Python FastAPI + PostgreSQL system, built as a secure modular monolith (not microservices) with
background workers. The frontend is one Next.js codebase with four role-based route groups; the backend is one FastAPI application --
the Central Platform Core -- serving all of them.

```text
Layer / responsibility        Technology
Frontend & application        Next.js App Router + TypeScript
Styling & UI                  Tailwind CSS + shadcn/ui
Forms & client validation     React Hook Form + Zod
Backend API                   Python FastAPI
```

Backend schemas / validation  Pydantic v2
```text
Database                      PostgreSQL
ORM & migrations              SQLAlchemy 2.0 + Alembic
Authentication                Managed identity provider -- AWS Cognito or Auth0 (selected in foundation)
Authorization                 Backend-enforced RBAC; assignment-scoped access; MFA for workers/admins

Transcript editor             Tiptap / ProseMirror
Background processing         Celery
Queue & cache                 Redis
AI transcription              Model selected from a five-candidate benchmark (·1.1); self-hosted open-weight path preferred for
```

confidential audio
```text
Document generation           python-docx + docxtpl
PDF processing                PyMuPDF + pypdf
File storage                  Cloudflare R2 (S3-compatible private object storage) -- encryption, versioning, presigned access
File scanning                 ClamAV

Secrets management            Cloud secrets manager; no production credentials in source
Payments                      Stripe Checkout/Elements + verified webhooks
Email notifications           Resend
Monitoring                    Sentry + infrastructure monitoring
Deployment                    Docker Compose + Nginx + HTTPS on dedicated cloud/VPS
Testing                       pytest, frontend unit/integration tests and end-to-end tests
```

Stack decision: this is the recommended baseline. Individual providers may change after cost, contractual and data-residency review; the
layered architecture stays stable. Object storage is standardized on Cloudflare R2 via its S3-compatible API, so one storage adapter,
presigned-URL flow and encryption policy cover uploads, working files and delivery packages.

### 1.1 AI Transcription -- model evaluation & selection

AI drafting is an integrated capability, not a separate product, and never approves or certifies a legal record. Rather than fixing one model
up front, the platform benchmarks five candidates during the foundation phase and uses the best for transcription, measured on word
error rate, speaker diarization, legal-terminology handling, confidence-score usefulness (for the 85% review threshold), confidentiality fit,
latency and cost per audio-minute. Every provider sits behind the orchestration core's adapter boundary, so the chosen model plugs in --
and can be swapped later -- without touching portal or workflow code.

```text
Candidate                        Type                      Why it is on the shortlist
AssemblyAI Universal-3.5 Pro     External API              Strong candidate for accuracy, speaker identification and transcription features.

OpenAI GPT-4o Transcribe         External API              Worth testing for difficult speech, accents and legal terminology.

Qwen3-ASR 1.7B                   Open-weight (self-        Open-weight option you can self-host on a GPU -- keeps audio in the controlled
                                 host)                     environment.

NVIDIA Parakeet TDT 0.6B         Open-weight (self-        Lightweight open-weight model worth benchmarking for speed and accuracy.
```

host)

```text
Deepgram Nova-3                  External API              Strong commercial alternative to compare against the others.
```

Confidentiality gating: the two self-hosted open-weight models (Qwen3-ASR, Parakeet TDT) are the default route for confidential
recordings since audio never leaves the controlled environment. The three external APIs (AssemblyAI, GPT-4o Transcribe, Deepgram
Nova-3) may be used only per-order with explicit client authorization and a passed provider review (no-training terms, retention, access
controls).

## 2 Backend Architecture -- One Centralised Backend

A frequent question with four dashboards is whether each needs its own backend. It does not. There is one backend, shared by all four
dashboards -- the Central Platform Core. The dashboards are four experiences over one API, separated by role, not four separate

servers.

```text
Piece                         How many                     What it is
Frontend                      1 app
```

One Next.js codebase with four route groups -- (public), (client), (worker), (admin). Four
```text
Backend                       1 app                        experiences, one deployment.
Backend processes             2 types
```

One FastAPI application -- the Central Platform Core. All four dashboards call this same API.

The same backend runs as a web/API process (behind Nginx) and one or more Celery worker
processes for long jobs. Same codebase, different run mode -- still one backend.

```text
Data services                 3                            PostgreSQL, Redis, Cloudflare R2.
```

Why one centralised backend, not four:

One source of truth -- one price, one order state, one permission rule, one audit trail. Four backends would fork the pricing and
workflow logic.
Security in one place -- the Security Core authorises every request; a worker simply receives a narrower scope than an admin.
Shared logic -- orders, files, pricing and notifications are common to every dashboard; splitting would duplicate them.

Role separation is by RBAC + routers, not by separate servers: the admin and worker UIs hit different endpoints on the same backend,
which decides what each role may see.

In one line: a single modular-monolith backend (the Central Platform Core), deployed as a web process plus worker process, serving all
four dashboards through role-scoped APIs -- explicitly not microservices. Any module (payments, documents, AI) can be extracted into
its own service later without redesign. The realistic first candidate for separation is the GPU-bound AI/media worker, run as its own worker
pool while still sharing the one backend codebase and database.

```text
One Next.js app -- four route groups  Client Dashboard                             Worker Dashboard                                    Admin Dashboard
```

Public Website

ONE BACKEND -- Central Platform Core (FastAPI)

role-scoped APIs · RBAC · one order state · one audit trail

```text
                                      Web / API process                                   Celery worker process

                         PostgreSQL                                Cloudflare R2                                                       Redis
```

Figure 1 -- Four dashboards, one centralised backend, run as a web process and a worker process.

### 2.1 Four Thin Route Files & Event-Driven Handoffs

Each frontend surface has its own thin route file under `backend/app/api/v1/` (`public.py`, `client.py`, `worker.py`, `admin.py`). Route files **never** call each other directly — all shared business logic, state transitions, and cross-dashboard communication flow through the **Central System (Core)**:

```text
  [public.py]   [client.py]   [worker.py]   [admin.py]     <-- Thin doors (1 per surface)
       |             |             |             |
       +-------------+------+------+-------------+
                            v
        +-----------------------------------------+
        |         CENTRAL SYSTEM (Core)           |
        |  - Order State Machine  - Event Bus     |
        |  - Auth & Role-Scoped RBAC              |
        |  - Shared Business Logic (Pricing,      |
        |    Rules, Redaction, Payroll, Audit)    |
        +-------------------+---------------------+
                            |
             +--------------+--------------+
             v                             v
       PostgreSQL                   Celery + Redis
  (Single shared database)     (Event-driven async jobs)
```

How one dashboard triggers work for another via events:

1. **Client pays 50% deposit (`client.py`):** Central `OrderService` updates the order in PostgreSQL (`INTAKE -> PAID_DEPOSIT`) and emits `order.deposit_paid` -> queues ClamAV scan + AI draft (if consented) and exposes the order in the **Admin** and **Worker** queues.
2. **Worker submits transcript & tags (`worker.py`):** Central `TranscriptService` updates state (`IN_PROGRESS -> QA_REVIEW`) and emits `transcript.submitted` -> harvests inline sensitive-data tags and routes the job to the **Admin Redaction Approval** queue.
3. **Admin approves redaction (`admin.py`):** Central `RedactionService` records the approval lock and emits `redaction.approved` -> Celery renders the final DOCX/PDF deliverables and advances state to `READY_FOR_DELIVERY` so the **Client** immediately sees the balance due and download links.

## 3 Project Structure

The repository has three top-level parts: one Next.js frontend (all four dashboards), one FastAPI backend (the centralised backend), and
infrastructure. The tree below is followed by a description of what each folder contains.

legal-transcription-platform/

```text
 frontend/                           # ONE Next.js app -- all 4 dashboards

 backend/                            # ONE FastAPI app -- the centralised backend

 infrastructure/                     # packaging & deployment
```

docker-compose.yml

3.1 frontend/ -- one Next.js app, four route groups

frontend/app/
(public)/ (client)/ (worker)/ (admin)/
components/ features/ lib/ middleware.ts

```text
Folder                                Contains
```

app/(public)/
Marketing pages: Home, About, Services, format comparison, sample transcripts, confidentiality, pricing +
```text
app/(client)/                         quote estimator, contact/enquiry, registration/login entry.
```

app/(worker)/
```text
app/(admin)/                          Client dashboard: intake wizard, secure upload, orders list + order detail/timeline, quotes, Stripe checkout,
components/                           invoices, downloads, revisions.
```

features/
Worker dashboard: assignment queue, transcript editor, media player, tagging UI, QA feedback, earnings,
```text
lib/                                  qualification profile.
```

middleware.ts
Admin dashboard: order board, worker/CSR verification, assignments, redaction approval, QA analytics,
pricing/rule config, payroll & margin.

Shared shadcn/ui building blocks (buttons, tables, dialogs, forms) used by all four groups.

Self-contained feature modules (intake, editor, quote, payments, QA), each with its own components, hooks
and types.

API client, Zod schemas, auth/session helpers, formatting utilities.

Route guards -- redirect/deny before a page loads; the backend still re-checks every request.

3.2 backend/app/ -- the centralised backend (Central Platform Core)

backend/app/

```text
 core/                   #  CENTRAL MANAGEMENT SYSTEM (Core 1) --  joins all       parts
```

config.py
```text
  orchestration/ events/ dispatch/ adapters/                       request
```

security/ #  SECURITY CORE (Core 2) -- wraps every

auth/ rbac/ signing/ crypto/

api/ services/ rules/ documents/ redaction/ validation/ payroll/
payments/ ai/ workers/ models/ schemas/ repositories/ audit/
alembic/ tests/ main.py

Core 1 -- Central Management System (joins all parts)

```text
Folder                   Contains
```

core/orchestration/
The order state machine -- states, allowed transitions, guard conditions, and the workflow coordinator that
moves an order from intake to delivery.

```text
core/events/             Event bus, event definitions (e.g. OrderPaid, DraftReady) and subscribers.

core/dispatch/           Celery job-dispatch helpers, task registration, idempotency keys, retry policy.

core/adapters/           Provider registry + adapter interfaces for the swappable externals: AI models, Stripe, R2, Resend, identity.

core/config.py           Settings, environment loading, feature flags.
```

Core 2 -- Security Core (wraps every request)

```text
Folder                   Contains

security/auth/           Identity-provider integration (Cognito/Auth0), token validation, session handling, MFA.

security/rbac/           Role & permission definitions, assignment-scope checks, FastAPI auth dependencies.

security/signing/        Presigned-URL broker -- issues short-lived signed R2 upload/download links.

security/crypto/         Encryption helpers and secrets-manager access.

audit/                   Central audit-trail writer and audit query APIs (who did what, when).
```

Core 3 -- Shared Services, supporting packages & data access

```text
Folder                   Contains

services/                Business services shared across roles: pricing/quote engine, assignment router, notifications, glossary.

rules/                   Rule-spec loader + versioned JSON specs for Texas UFM, Federal and Plain Verbatim.

documents/               Word generation (python-docx), docxtpl templates, the export pipeline.

redaction/               Tag harvester, sensitive-data index builder, derivative-copy generator, redaction validation.

validation/              Linters (25-line, layout, margins, tabs) and QA checks on rendered output.

payroll/                 Management-only calculator, allocation model (25/5/10/60), payslip records.

api/                     FastAPI routers grouped by audience (public/client/worker/admin), dependencies, OpenAPI schema,
```

versioning.

```text
payments/                Stripe client, checkout/intent creation, webhook handlers (authoritative payment state).

ai/                      Per-provider model adapters (the five candidates), the segment pipeline, confidence triage, benchmark
```

harness.

```text
workers/                 Celery app + task modules: transcribe, scan (ClamAV), render DOCX/PDF, notify.

models/                  SQLAlchemy ORM models (the entities in Section 5).

schemas/                 Pydantic v2 request/response schemas.

repositories/            Data-access layer -- queries, transactions, unit-of-work.

alembic/                 Database migrations (Developer 2 only).

tests/                   pytest suites for rules, pagination, document output and workflows.

  Folder                 Contains
 main.py                 App entry point -- mounts routers, middleware, lifespan.

3.3 infrastructure/      Contains
```

Dockerfiles for the web process and the worker process.
```text
  Folder                 Reverse-proxy and TLS configuration.
 docker/                 Deploy scripts, environment templates, R2/bucket and backup configuration.
 nginx/                  Composition of web, worker, PostgreSQL, Redis and Nginx.
```

deployment/
docker-compose.yml

## 4 Application Design -- The Five Areas

Four frontend experiences plus the shared backend. The four frontends are route groups in one Next.js codebase; all four call the one
backend.

Area 1 -- Public Website

Frontend. Home/About/Services; format comparison (UFM vs Federal vs Plain Verbatim); sample transcripts; confidentiality page; pricing
with an instant quote estimator (service price only); contact/enquiry; registration & login entry with MFA enrolment. Backend. Public
content endpoints; read-only quote-estimator API (pricing service); enquiry capture  Resend; registration via identity provider + email
verification; rate-limiting on public forms.

Area 2 -- Client Dashboard
Frontend. Login/MFA; profile & billing; dynamic intake wizard (RHF + Zod); chunked upload to R2; per-order AI consent toggle; quote
review/acceptance/expiry/re-quote; Stripe checkout (prepay or deposit+balance); invoices; order timeline; revisions; secure downloads.
Backend. Client auth + RBAC; order creation & state-machine entry; intake cascade rules; presigned-upload broker  ClamAV + media
metadata; pricing/quote APIs with locked snapshots; Stripe intents + authoritative webhooks; invoice generation; signed delivery access;
audit of client actions.

Area 3 -- Worker Dashboard (Transcriber / Proofreader)

Frontend. Login/MFA; qualification profile (skills, certifications, CSR eligibility); assignment queue scoped to clearance; synchronized
media player; structured editor (Tiptap/ProseMirror) with confidence highlighting, snippets, glossary autocomplete, sensitive-data
markers; true/clean verbatim guidance; AI-draft review; tagging UI; QA feedback; earnings. Backend. Worker auth + assignment-scoped
file access; assignment router (eligibility/CSR checks); AI ingestion pipeline (Celery)  structured segments + confidence; segment
persistence + correction history; editor autosave; glossary service; tag harvester  sensitive-data index; QA endpoints; earnings from
locked pricing.

Area 4 -- Admin / Management Dashboard

Frontend. Admin login/MFA; order board; worker/CSR verification; assignment management; redaction approval queue; QA analytics; rate
& rule-spec administration; payroll & margin dashboard (25/5/10/60); invoice/payment oversight; audit & access history. Backend. Admin
auth + elevated RBAC; verification endpoints; assignment routing/override; redaction approval  derivative engine (records approver +
rule version); QA aggregation; rate-config & rule-spec versioning; payroll engine (locked inputs, adjustment history); audit query/export.

Area 5 -- Backend (Central Platform Core + engines)
Central Platform Core. Core 1 Integration & Orchestration (core/); Core 2 Security (security/ + audit/); Core 3 Shared Services
(services/, rules/, documents/, redaction/, validation/, payroll/). Domain, data & integrations. PostgreSQL (SQLAlchemy 2.0
+ Alembic); Cloudflare R2; Celery + Redis; Stripe, Resend, identity provider, ClamAV; the AI model-adapter layer where the five-candidate
evaluation plugs in; OpenAPI/Pydantic contracts; Sentry + infrastructure monitoring.

## 5 Data Model & Database Schema

PostgreSQL holds all structured records and workflow state; Cloudflare R2 holds the large binary artifacts (recordings, working files,
exports, delivery packages), referenced from the database by object key. The model centres on the order, which every other entity relates
to. The diagram shows the core relationships; the entity tables that follow list the fields for each table, grouped by domain. Types are
indicative (PostgreSQL / SQLAlchemy); every table carries created_at, and mutable tables carry updated_at.

```text
 quotes                  client_profiles   1:1 users 1:1                                             worker_profiles                      media_files
payments                                                                                                                              transcription_ jobs
invoices                               1:        client 1:                                                            1:             transcript_segments
```

orders

```text
                                                               assignments     qa_reviews
```

certifications
worker :1
index

```text
                         sensitive_tags                        redactions
```

type ref

```text
                         payroll_records                       intake_answers                              rule_specs
```

every entity writes audit events

audit_log

Figure 2 -- Core data model: the order is the hub; solid lines are foreign-key relationships, dashed lines are references. Cardinality shown as 1:1 / 1: / :1.

```text
A · Identity & Access    Type                                               Notes
```

Primary key.
```text
users                    uuid PK                                            client · transcriber · proofreader · certifier · admin.
Field                    enum                                               Login identifier.
                         citext uniq                                        Display name.
id                       text                                               Subject id from Cognito/Auth0.
role                     text                                               Required true for worker/admin.
email                    bool                                               active · pending · suspended.
full_name                enum
```

auth_provider_id
mfa_enabled
status

```text
client_profiles          Type                                               Notes
Field                                                                        users (1:1).
                         uuid FK                                            Firm / organisation.
user_id                  text                                               Name, email, phone.
company                  jsonb                                              Postal/billing address.
billing_contact          jsonb
```

address

```text
worker_profiles          Type                                               Notes
Field                                                                        users (1:1).
                         uuid FK                                            Transcription / proofreading skills.
user_id                  text[]                                             Evidence, issuing body, expiry.
skills                   jsonb                                              Legally eligible to certify.
certifications           bool                                               Certification number, if any.
csr_eligible             text                                               Controls which jobs can be assigned.
csr_number               enum
```

clearance_level

```text
worker_profiles          Type                              Notes
Field                                                      pending · verified · rejected.
```

enum
```text
verification_status                                        Notes
                         Type                              Primary key.
B · Orders & Intake                                         users (client).
                         uuid PK                           texas_ufm · federal · plain_verbatim.
orders                   uuid FK                           Civil, criminal appeal, juvenile, etc.
Field                    enum                              Routes to an eligible certifier.
                         text                              standard · expedited · rush · same_day.
id                       bool                              true · clean.
client_id                enum                              Per-order AI consent.
transcript_type          enum                              Disclosure wording accepted.
case_type                bool                              State-machine state (draft  delivered).
certification_required   text                               quotes (locked).
delivery_tier            enum
verbatim_mode            uuid FK                           Notes
```

ai_authorized
```text
consent_version          Type                               orders.
status                                                     Intake step / field key.
accepted_quote_id        uuid PK                           Captured value (cascade-driven).
```

uuid FK
```text
intake_answers           text                              Notes
Field                    jsonb
```

orders.
```text
id                       Type                              Client-stated reason.
order_id                                                   open · in_progress · resolved.
question_key             uuid PK
answer                   uuid FK                           Notes
```

text
```text
revision_requests        enum                               orders.
Field                                                      Increment on re-quote.
                         Type                              Per audio-minute, by tier.
id                                                         Applied surcharge lines + amounts.
order_id                 uuid PK                           Locked on acceptance.
reason                   uuid FK                           draft · accepted · expired.
status                   int
```

numeric
```text
C · Pricing & Payments   jsonb
```

numeric
```text
quotes                   enum
```

Field

id
order_id
version
base_rate
surcharges
total_price
status

```text
quotes                     Type                            Notes
Field                                                      Quote expiry.
```

timestamptz
```text
expires_at                 timestamptz                     Notes
accepted_at                                                 orders.
                           Type                            Stripe reference.
payments                                                   full · deposit · balance.
Field                      uuid PK                         pending · succeeded · failed.
                           uuid FK                         Authoritative via Stripe webhook.
id                         text
order_id                   enum                            Notes
stripe_payment_intent_id   numeric                          orders.
type                       enum                            Human-readable invoice no.
amount                     bool                            R2 object key for the PDF.
status                     timestamptz
webhook_verified                                           Notes
captured_at                Type                             orders.
```

Cloudflare R2 object key.
```text
invoices                   uuid PK                         original · working · export · delivery.
Field                      uuid FK
                           text uniq                       Extracted on inspect.
id                         numeric                         Integrity hash.
order_id                   text                            pending · clean · infected.
number                     timestamptz                     Immutable originals preserved.
```

amount
```text
pdf_r2_key                 Type                            Notes
issued_at                                                   orders.
                           uuid PK                          media_files.
```

D · Media & Transcription  uuid FK
text
```text
media_files                enum
Field                      text
```

bigint
```text
id                         int
order_id                   text
r2_key                     enum
kind                       int
```

mime_type
```text
size_bytes                 Type
```

duration_seconds
```text
checksum                   uuid PK
scan_status                uuid FK
version                    uuid FK
```

transcription_ jobs
Field

id
order_id
media_file_id

```text
transcription_ jobs               Type                     Notes
Field                                                      Selected candidate (e.g. qwen3-asr).
                                  text                     Async job reference.
model_used                        text                     queued · running · done · failed.
celery_task_id                    enum                     Quality metric after review.
status                            numeric
ai_correction_rate                                         Notes

transcript_segments               Type                      orders.
Field                                                      Stable ordering.
                                  uuid PK                  Timestamps for media seek.
id                                uuid FK                   speakers.
order_id                          int                      Transcript text.
segment_index                     int                      Flagged below 85% threshold.
start_ms / end_ms                 uuid FK                  pending · verified · corrected.
speaker_id                        text
text                              numeric                  Notes
confidence                        enum                      transcript_segments.
review_status                                              Before edit (history).
```

After edit.
```text
segment_corrections · speakers                              users (worker).
```

orders.
```text
Field                             Type                     Speaker attribution.

correction.segment_id             uuid FK                  Notes
correction.previous_text          text
correction.new_text               text                     UFM · Federal · Plain Verbatim.
```

Case-specific variant.
```text
correction.corrected_by           uuid FK                  Versioned; retained per order.
speaker.order_id                  uuid FK                  Machine-readable layout/cert rules.
speaker.label / display_name      text                     Current active version.
```

orders (matter glossary).
```text
E · Formatting & Rules            Type                     Editor autocomplete source.

rule_specs · glossary_terms       uuid PK                  Notes
Field                             enum
```

text
```text
rule.id                           int
rule.transcript_type              jsonb
rule.case_type                    bool
rule.version                      uuid FK
rule.spec                         text
```

rule.active
glossary.order_id
glossary.term / expansion

F · Sensitive Data & Redaction

sensitive_tags · sensitive_index

```text
Field                             Type

tag.id                            uuid PK

sensitive_tags · sensitive_index                           Notes
```

orders / segments.
```text
Field                             Type                     SSN, DOB, minor, financial, etc.
```

Index position.
```text
tag.order_id / segment_id         uuid FK                   users (worker).
tag.tag_type                      enum                      orders.
```

Affirmative empty result recorded.
```text
tag.page / line                   int                      Harvested tag  page/line map.
tag.created_by                    uuid FK
```

Notes
```text
index.order_id                    uuid FK
index.is_empty                    bool                      orders.
index.entries                     jsonb                     media_files (redacted copy).
```

Rule version applied.
```text
redactions                        Type                      users (authorised approver).
Field                                                      pending · approved · generated.
```

uuid PK
```text
id                                uuid FK                  Notes
order_id                          uuid FK                   orders.
derivative_file_id                text                      users (worker).
rule_set_version                  uuid FK                  transcriber · proofreader · certifier.
approved_by                       enum                     Deadline & lifecycle.
status                                                      users (proofreader).
```

Counts by error category.
```text
G · Assignment, QA & Certification                         Quality metric & pass/fail.
```

users (eligible).
```text
assignments · qa_reviews · certifications                  Signed certificate artifact.

Field                             Type                     Notes

assignment.order_id               uuid FK                   orders / users.
assignment.worker_id              uuid FK                  transcriber (25%) · qa (5%) · additionals (10%).
assignment.role                   enum                     From locked quote inputs.
assignment.due_at / status        ts / enum                Allocation percentage.
qa.reviewer_id                    uuid FK                  Management-only; auditable.
qa.error_categories               jsonb                    pending · approved · paid.
qa.score / outcome                numeric / enum
cert.certifier_id                 uuid FK
cert.certificate_r2_key           text

H · Payroll                       Type

payroll_records                   uuid PK
Field                             uuid FK
```

enum
```text
id                                numeric
order_id / worker_id              numeric
role                              numeric
base_amount / surcharge_amount    enum
```

share_pct
calculated_amount
status

```text
I · Delivery, Notifications & Audit     Type               Notes
```

orders.
```text
deliveries · notifications · audit_log  uuid FK            Final delivery package.
Field                                   text               Delivery & access tracking.
                                        timestamptz         users.
delivery.order_id                       uuid FK            Event type; email (Resend).
delivery.package_r2_key                 enum                users.
delivery.delivered_at / accessed_at     uuid FK            What was done, to what.
notification.user_id                    text / uuid        Context for traceability.
notification.type / channel             jsonb / inet
```

audit.actor_id
audit.action / entity_type / entity_id
audit.metadata / ip

Design rules baked into the schema: originals are immutable and preserved (redaction writes a new derivative, never edits the source);
quotes lock to the order so pricing, estimator and payroll all read the same numbers; the sensitive-data index records an affirmative empty
result; and every state-changing action writes to audit_log. Large binaries live in Cloudflare R2, referenced by r2_key -- the database

never stores media bytes.


