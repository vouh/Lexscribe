# LexScribe Solutions SDD Final v1.0

> Converted from [`originals/LexScribe_Solutions_SDD_Final_v1.0.pdf`](originals/LexScribe_Solutions_SDD_Final_v1.0.pdf). Multi-column tables are kept as preformatted text. The PDF is authoritative.

LEXSCRIBE SOLUTIONS

Legal Transcription & Proofreading Platform

SOLUTION DESIGN DOCUMENT

Version 1.0 -- Final

```text
Prepared by        SpectreTech Limited
Prepared for       LexScribe Solutions
Project            Texas Legal Transcription & Proofreading Platform
Scope              Texas-only launch; Texas UFM, Federal and Plain Verbatim
Commencement       1 December 2026
```

Target completion  12 January 2027 (six weeks)
```text
Document date      26 November 2026
```

SPECTRETECH LIMITED · RELIABLE TECH SOLUTIONS

## 1 Executive Summary

LexScribe Solutions requires a secure, Texas-focused legal transcription and proofreading platform that coordinates clients, remote
transcribers, proofreaders, qualified certifying professionals and management through one controlled workflow. The platform will accept
confidential audio and video, configure each order from structured intake answers, generate quotations, manage payments, support
transcription and proofreading, enforce transcript formatting, control sensitive-data tagging and redaction, and deliver approved
documents securely.

The proposed system combines a public marketing website with three role-based application areas: a Client Portal, a
Transcriber/Proofreader Portal, and a Management/Admin Dashboard. It supports Texas Uniform Format Manual (UFM), Federal and Plain
Verbatim transcript types, together with certified and uncertified delivery modes.

All four application areas are unified by a Central Platform Core -- a single backend heart that connects every portal and worker to the
same services, secures the whole system through one identity and access layer, and streamlines the shared functions (pricing,
assignment, document generation, notifications, audit) so each role and dashboard draws on one authoritative source rather than its own.
This core is detailed in Section 5, and the platform is designed as five areas -- public website, Client Dashboard, Worker Dashboard,
Admin Dashboard and the shared backend -- each described in Section 7.

AI-assisted transcription is included as an integrated processing capability. Where the client has authorized AI processing, a background
pipeline generates a structured draft containing timestamps, speaker identifiers, text and confidence scores. Human workers verify and
correct the draft, add annotations and sensitive-data tags, and submit the work to QA. AI does not approve legal records or perform
certification.

Core workflow: AI drafts  Human transcriber verifies, annotates and formats  automated linter and human QA validate  eligible
professional certifies where required  authorized redaction is generated  secure delivery.

The implementation follows the supplied two-developer engineering charter. Developer 1 owns the public, client and admin experiences.
Developer 2 owns the backend, infrastructure, worker portal, transcript editor and document-processing engines. Both developers work in
parallel from Day 1 through agreed API and shared-component contracts.

The target delivery period is six weeks, commencing 1 December 2026 and completing 12 January 2027. This is a planning target subject
to timely access to approved templates, provider credentials, legal rule specifications, sample recordings and client decisions.

## 2 Scope -- What Is Included

The following capabilities form the proposed launch scope, organized around the client, worker and management journeys.

```text
# Feature                       Clarified scope
 1 Public website               Home, About, Services, transcript-format comparison, sample transcripts, confidentiality, pricing, contact
```

and enquiry pages.
## 2 Client registration & access

```text
3 Client Portal                 Secure client accounts, authentication, profile and billing contact management.
```

Order creation, order status timeline, revision requests, invoices and secure document downloads.

```text
4 Dynamic intake                Multi-step intake with mandatory gates and conditional configuration for transcript type, case type,
5 Secure file upload            certification, audio and delivery.
```

## 6 Pricing & quotations

```text
7 Stripe payments               Private object storage, presigned chunked uploads, progress tracking, file validation and malware scanning.
```

## 8 AI transcription

Instant price calculation using approved base rates and surcharges, quote versioning, acceptance, expiry
and re-quote path.

Full prepayment for standard orders; separately booked 50/50 deposit and balance workflow for
bespoke/large orders.

Authorized AI ingestion, asynchronous transcription, speaker/timestamp segments, confidence scoring and
correction tracking.

```text
9 Worker Portal                 Assignment queue, qualification profile, media player, glossary, transcript editor, QA feedback and earnings
10 Transcript editor            view.
```

Tiptap/ProseMirror structured editor, synchronized audio, confidence flags, snippets, glossary autocomplete
and annotation tools.

```text
# Feature                         Clarified scope
11 Transcript formats             Texas UFM, Federal and Plain Verbatim templates driven by versioned machine-readable rule specifications.
```

## 12 Sensitive-data workflow

```text
13 Redaction engine               Inline tags, tag harvesting, page/line index, affirmative empty-index result and human approval gates.
```

## 14 QA & validation

Separate redacted derivative DOCX/PDF generation; preservation of unredacted originals.
## 15 Certification

Automated linter, rendered document checks, proofreader workflow, error categories and worker quality
```text
16 Management dashboard           metrics.

17 Payroll calculator             Eligibility-controlled routing and certificate configuration for CSR or other legally eligible certifying
```

professionals.
## 18 Notifications

```text
19 Audit trail                    Order board, worker/CSR verification, assignments, redaction approval, QA analytics, payroll and audit
20 Deployment & handover          views.
```

Management-only calculation of transcriber share, QA share, additionals and net margin from locked order
pricing.

Transactional email for registration, quotes, payments, assignments, revisions, deadlines and delivery.

Traceable access, edits, approvals, versions, certification events, processing and delivery history.

Staging and production deployment, monitoring, backup verification, technical documentation and training.

Supported transcript types

```text
Transcript type          Purpose                                  Formatting responsibility

Texas UFM                Texas trial/appellate records            Ruled box, 25 numbered double-spaced lines, fixed tabs, Q./A. layout and
```

applicable certificate configuration.
```text
Federal                  Federal court records
```

25 numbered lines, federal page layout/margins and applicable certificate
```text
Plain Verbatim           Meetings, interviews, EUOs and business  configuration.
```

records
Full speaker names, timestamps where selected, no numbered lines or ruled
box.

Certification modes

Certified orders will be routed only to personnel whose qualifications and authorization have been verified for the applicable work.
Uncertified orders will use the corresponding unsigned output configuration. The platform will record the responsible certifier and
certification event where applicable. Final eligibility and wording will follow the approved Texas counsel procedures.

## 3 Scope -- What Is NOT Included (this phase)

Native Android or iOS applications. The web application will be responsive for desktop, tablet and mobile browsers.
Jurisdiction expansion beyond the Texas-focused launch, including additional state-specific rule engines.
Automated legal advice, independent legal interpretation or autonomous decisions about whether a record must be redacted.
Autonomous certification by AI or by the platform. Certification remains a controlled human professional action.
Direct integration with court filing systems or e-filing portals.
Advanced integrations with law-firm practice-management systems unless separately approved.
Training external AI models on client recordings or using confidential data for model improvement.
Enterprise multi-tenant white-label deployments beyond the agreed LexScribe operating model.
Any additions to these boundaries will be handled through a documented change request and may affect the delivery date.

## 4 Proposed Technical Stack

The stack below is reconciled with the SpectreTech Technology Recommendation (v0) and the two-developer engineering charter; the
two documents are aligned. The backend is a Python modular monolith, with API and worker processes deployed separately. The frontend
is a Next.js App Router application with distinct route groups for public, client, worker and admin experiences.

```text
Layer / responsibility   Technology
Frontend & application   Next.js App Router + TypeScript
Styling & UI             Tailwind CSS + shadcn/ui
Forms                    React Hook Form
Frontend validation      Zod
Backend API              Python FastAPI
Backend schemas          Pydantic v2
Database                 PostgreSQL
ORM & migrations         SQLAlchemy 2.0 + Alembic
Authentication           AWS Cognito or Auth0 (final selection during foundation)
Authorization            Backend-enforced RBAC; assignment-scoped access; MFA for workers/admins
Transcript editor        Tiptap / ProseMirror
Background processing    Celery
Queue & cache            Redis
AI transcription         Model selected from a five-candidate benchmark (see ·8); self-hosted open-weight path
```

preferred for confidential audio; external APIs only with client authorization
```text
Document generation      python-docx + docxtpl
PDF processing           PyMuPDF + pypdf
File storage             Cloudflare R2 (S3-compatible private object storage) with server-side encryption and
```

versioned, presigned access
```text
File scanning            ClamAV
Secrets management       Cloud secrets manager; no production credentials in source code
Payments                 Stripe Checkout/Elements + verified webhooks
Email notifications      Resend
Monitoring               Sentry + infrastructure monitoring
Deployment               Docker Compose + Nginx + HTTPS on dedicated cloud/VPS
Testing                  pytest, frontend unit/integration tests and end-to-end tests
```

Stack note: AWS Cognito and Auth0 are alternatives, not simultaneous requirements; the final identity provider is selected during Phase 1.
Object storage is standardized on Cloudflare R2 using the S3-compatible API, so the same storage adapter, presigned-URL flow and
encryption controls apply across uploads, working files and delivery packages. The transcription model is chosen from a five-candidate
evaluation (Section 8); the self-hosted open-weight options are preferred for confidential audio, and any external transcription provider
must pass confidentiality and contract review and be explicitly authorized for the relevant order.

## 5 Central Platform Core

All four application areas -- the public website, Client Portal, Worker Portal and Management Dashboard -- connect to one shared
backend heart rather than each holding its own copy of logic, access rules or integrations. This heart is the Central Platform Core. It
exists so that one order, one price, one permission rule and one audit record are authoritative everywhere, and so that adding a new
worker role or dashboard view reuses existing services instead of rebuilding them. The Core is composed of three cooperating
subsystems.

```text
Access channels (Next.js App Router)  Client Portal                                     Worker Portal   Management Dashboard

          Public Website                  (client)                                          (worker)                (admin)
```

(public)

CENTRAL PLATFORM CORE · FastAPI modular monolith

```text
     1 · Integration & Orchestration                                 2 · Security Core                             3 · Shared Services

API gateway & routing                                    Identity (Cognito / Auth0)                     Pricing & quote engine
Order state machine                                      RBAC + assignment scope                        Assignment router
Job dispatch  Celery                                     MFA for workers / admins                       Document & redaction engine
Event & lifecycle bus                                    Encryption & secrets                           Rule-spec service (UFM/Fed/PV)
Provider adapters                                        Presigned-URL broker                           Notifications & payroll
(Stripe, Whisper, R2, Resend)                            Central audit trail                            Glossary & QA services

Backing resources                     Cloudflare R2                                     Celery + Redis  Whisper / AI
```

PostgreSQL

Figure 1 -- Central Platform Core: every channel connects through one core of three cooperating subsystems.

### 5.1 Integration & Orchestration Core -- the system that connects everything

This is the connective tissue. Every portal and every worker action enters the platform through one API surface, and every long-running
job leaves through one dispatcher. Rather than each module calling each other ad hoc, the orchestration core owns the authoritative order
state machine and an internal lifecycle/event flow, so a single order moves through intake, payment, upload, AI draft, review, QA,
certification, redaction and delivery in one governed sequence. All third-party systems (Stripe, Whisper/AI providers, Cloudflare R2,
Resend) are reached only through adapters registered here, so providers can be swapped or added without touching portal code.

One entry surface: FastAPI routes expose a single, OpenAPI-documented contract consumed by all four frontends.
One source of order truth: the order state machine validates every transition and emits lifecycle events.
One dispatcher: background work is queued to Celery through a single job-dispatch service with retries and idempotency.
One integration boundary: external providers sit behind adapters, keeping confidentiality and swap-ability under control.

### 5.2 Security Core -- the system that secures everything

Security is not scattered across features; it is a single subsystem every request passes through. Identity is delegated to the managed
provider, but authorization, scoping, encryption, signed file access and audit are enforced centrally so no portal can widen its own
access. Because workers, proofreaders, certifiers and administrators all authenticate and authorize through the same core, a permission
change applies instantly and uniformly, and every sensitive action is written to one tamper-evident audit trail.

Identity & MFA: managed provider (AWS Cognito or Auth0) with MFA required for workers and administrators.
Central RBAC: backend-enforced roles plus assignment-scoped access -- a worker sees only files for jobs assigned to them.
Encryption & secrets: TLS in transit, server-side encryption at rest, and production credentials held in a secrets manager, never in
code.
Presigned-URL broker: all Cloudflare R2 access is short-lived and signed by the core; no public buckets or permanent URLs.
Unified audit: access, edits, approvals, certification and delivery events recorded in one trail for the whole platform.

### 5.3 Shared Services Core -- the system that streamlines functions for workers and dashboards

The functions that many roles need -- pricing, assignment, document generation, rule specifications, notifications, payroll, glossary and
QA -- live once as shared services and are called by every worker type and every dashboard through the backend. A transcriber, a
proofreader, a certifier and an administrator each see a different view, but they all draw on the same pricing engine, the same assignment
router and the same document engine. This removes duplicated logic, keeps the client estimator and the management payroll calculator
mathematically identical, and means a new dashboard is a new view over existing services rather than a new silo.

```text
Shared service               Streamlines for...
Pricing & quote engine       Client estimator, admin quote management and payroll -- one locked rate source for all.
Assignment router            Worker queue, admin assignment board and CSR eligibility routing.
```

Document & redaction engine  Transcript editor export, QA rendered checks and management redaction approval.
```text
Rule-spec service            Editor configuration, document generator, format validator and onboarding tests -- one UFM/Federal/PV
```

source.
```text
Notifications & payroll      Client, worker and management events; management-only payroll from the same locked inputs.
Glossary & QA services       Editor autocomplete, proofreader workflow and worker quality metrics.
```

Why a central core: it guarantees one price, one permission model and one audit record across every portal; it lets new worker roles and
dashboards reuse services instead of rebuilding them; and because it stays a modular monolith, any service can later be extracted into its

own deployable unit without redesigning the system.

## 6 System Architecture

The system uses a layered architecture with separated frontend ownership, the Central Platform Core, backend domain modules, data
access, private file storage and asynchronous processing. It begins as a modular monolith rather than a collection of microservices. API
requests persist work and return task/order references; long-running transcription, scanning, rendering and validation jobs execute
through Celery workers.

```text
CLIENT LAYER                                             Desktop · Tablet · Mobile browsers

PRESENTATION                                             Next.js App Router · TypeScript · Tailwind · shadcn/ui
```

(public) · (client) · (worker) · (admin)

```text
CENTRAL CORE                                              Central Platform Core -- FastAPI · Pydantic v2
```

Integration & Orchestration · Security Core · Shared Services

```text
DOMAIN                       Domain modules -- AI, rules, documents, tagging, redaction, QA, payroll
```

DATA ACCESS
Python domain modules · Celery tasks

SQLAlchemy 2.0 + Alembic

```text
PERSISTENCE                      PostgreSQL                   Cloudflare R2                                                Celery + Redis

                             records · segments · audit  recordings · exports · delivery                                async jobs · queue · cache

ASYNC                        Media inspection · AI transcription · malware scan · rendering · validation · notifications
```

Figure 2 -- Layered technology stack, from browser clients down to persistence and asynchronous processing.

```text
Architecture layer       Responsibility                                                   Technology / components
Client layer                                                                              Desktop, tablet and mobile browsers.
Presentation layer       Browser access for clients, workers and administrators.          Next.js App Router, TypeScript, Tailwind, shadcn/ui.

Central Platform Core    Public site, Client Portal, Worker Portal and                    FastAPI, Pydantic v2.
```

Management/Admin Dashboard.
```text
Domain processing                                                                         Python domain modules; Celery tasks.
```

Single entry surface, order orchestration, security enforcement
```text
Data access              and shared services (Section 5).                                 SQLAlchemy 2.0 + Alembic.
```

AI transcription, transcript rules, document generation,
tagging, redaction, QA and payroll.

Models, repositories, transactions and schema migrations.

```text
  Architecture layer     Responsibility                                                     Technology / components
 Data layer                                                                                 PostgreSQL.
 File layer              Users, orders, transcript segments, tags, quotes, payroll and      Cloudflare R2 with encryption/versioning.
 Async layer             audit records.                                                     Celery + Redis.

Order workflow           Original recordings, working files, exports and delivery
```

packages.

Media inspection, AI transcription, malware scan, rendering,
validation and notifications.

```text
Client intake            Quote &                             Secure upload      Malware /              AI draft
  & config               payment                                  (R2)        media checks          (if authorized)

  Certify                QA                                  Format /         Tagging &             Human review
```

(if required)
```text
                                                             export validate  index                 & annotate

Approved redaction                          Secure delivery
```

(if requested)

Figure 3 -- End-to-end order lifecycle, orchestrated by the Central Platform Core.

Architecture governance
The backend is one domain-oriented application (the Central Platform Core) with distinct API and background worker processes.
Frontend route groups remain separated: (public), (client), (worker) and (admin).
Backend JSON contracts are defined with Pydantic and documented through OpenAPI.
Shared frontend components and API utilities follow documented interfaces.
Only Developer 2 creates or modifies PostgreSQL schema and Alembic migration files.
Developer 1 does not alter backend schemas or migrations directly; contract changes require cross-review.
Neither developer modifies the other developer's primary directories without a reviewed Pull Request.

## 7 Application Design -- Five Areas

The platform is designed as five areas: four frontend experiences -- the Public Website, Client Dashboard, Worker Dashboard and Admin

Dashboard -- and the shared Backend (the Central Platform Core of Section 5) that serves all of them. The four frontends are route
groups in one Next.js codebase; the Backend is the single FastAPI application behind them. The features required in each area are set out
below.

```text
Four frontend areas (Next.js route groups)  2 · Client Dashboard              3 · Worker Dashboard                   4 · Admin Dashboard
```

1 · Public Website

5 · Backend -- Central Platform Core (FastAPI · PostgreSQL · Cloudflare R2 · Celery/Redis)

Figure 4 -- Five areas: four frontend experiences served by one shared backend.

Area 1 -- Public Website
Frontend. Home, About and Services pages; transcript-format comparison (Texas UFM vs Federal vs Plain Verbatim); sample transcripts;
confidentiality and security page; pricing page with an instant quote estimator (per-audio-minute tiers plus surcharges, service price
only); contact and enquiry form; registration and login entry with MFA enrolment start; responsive marketing layout, SEO and accessibility.
Backend. Public content endpoints; a read-only quote-estimator API calling the Shared Services pricing engine; enquiry/lead capture
routed to a Resend notification; registration endpoint via the identity provider with email verification; rate-limiting and anti-abuse controls
on public forms.

Area 2 -- Client Dashboard

Frontend. Secure login/MFA; profile and billing-contact management; dynamic multi-step intake wizard (transcript type, case type,
certification, audio configuration, delivery) with React Hook Form + Zod and conditional gates; secure chunked upload to Cloudflare R2
with progress and validation; per-order AI consent/opt-out toggle; quote review, acceptance, expiry and re-quote; Stripe checkout (full
prepayment, or deposit plus balance for bespoke orders); invoices and payment history; order-status timeline; revision requests; secure
downloads of certified/uncertified deliverables with delivery history; notifications centre.

Backend. Client authentication and RBAC (client scope); order creation and state-machine entry; intake cascade rules and validation;
presigned-upload broker feeding ClamAV scan and media-metadata extraction (async); pricing/quote APIs with locked quote snapshots;
Stripe payment intents with authoritative webhooks; invoice generation; signed delivery-package access; revision workflow endpoints;
per-order AI-authorization flag; audit of client actions.

Area 3 -- Worker Dashboard (Transcriber / Proofreader)

Frontend. Login/MFA; qualification profile (skills, certifications, CSR eligibility); assignment queue scoped to clearance; synchronized
media player with seek-by-timestamp; structured transcript editor (Tiptap/ProseMirror) with speaker-turn blocks, timestamps, confidence
highlighting, snippets, glossary autocomplete and sensitive-data/interruption/inaudible markers; true/clean verbatim mode guidance; AI-
draft review (accept/correct segments, resolve flags); sensitive-data tagging UI; QA-feedback view with error categories; earnings view
(per-job share); deadlines and notifications.

Backend. Worker authentication, RBAC and assignment-scoped file access; assignment router performing eligibility/clearance/CSR
checks; AI ingestion pipeline (Celery) producing structured segments and confidence scores; segment persistence with correction
history; editor autosave APIs; glossary service; tag harvester building the sensitive-data index (with affirmative empty result); QA
workflow endpoints; earnings calculation from locked pricing; audit of edits and approvals.

Area 4 -- Admin / Management Dashboard

Frontend. Admin login/MFA; order board across the full lifecycle; worker and CSR verification (review qualifications and evidence);
assignment management and overrides; redaction approval queue; QA analytics (error and correction rates, worker metrics); rate
configuration and template/rule-spec administration; payroll and margin dashboard (transcriber 25% / QA 5% / additionals 10% / net
margin 60%); invoice and payment oversight; audit and access-history views; notification-template management.

Backend. Admin authentication and elevated RBAC; worker-verification endpoints; assignment routing and override; redaction approval
that triggers the derivative engine and records the approver and rule-set version; QA analytics aggregation; rate-configuration and rule-
spec versioning service; payroll engine (management-only, locked inputs, adjustment history); audit query and export APIs.

Area 5 -- Backend (Central Platform Core + engines)

Central Platform Core. Core 1 Integration & Orchestration (core/ -- order state machine, event bus, job dispatch and the provider
registry, including the AI adapter); Core 2 Security (security/ and audit/ -- identity, RBAC, MFA, encryption, the presigned-URL broker
and the central audit trail); Core 3 Shared Services (services/, rules/, documents/, redaction/, validation/, payroll/).

Domain, data and integrations. PostgreSQL (SQLAlchemy 2.0 + Alembic) for structured records; Cloudflare R2 for recordings, exports
and delivery packages; Celery + Redis for asynchronous work; integrations with Stripe, Resend, the identity provider and ClamAV; the AI
model-adapter layer where the five-candidate evaluation (Section 8) plugs in; OpenAPI/Pydantic contracts; and Sentry plus infrastructure
monitoring.

## 8 AI Transcription, Email & Notifications

AI-assisted transcription is an additional processing capability integrated into the architecture. It is not a separate application and does not
replace the human worker workflow. Developer 2 owns AI ingestion, provider integration, Celery processing, structured transcript
persistence and editor integration. Developer 1 exposes client-facing consent and configuration through intake and order views.

Model evaluation & selection

Rather than fixing one model up front, the platform benchmarks a shortlist of five candidates during the foundation phase and selects on
measured results -- accuracy (word error rate), speaker diarization, legal-terminology handling, confidence-score usefulness for the 85%
review threshold, confidentiality fit, latency and cost per audio-minute. Because every provider sits behind the Integration & Orchestration
Core's adapter boundary (Section 5), the chosen model plugs in without touching portal or workflow code and can be swapped later.

```text
Candidate                     Type                       Role in the evaluation
AssemblyAI Universal-3.5 Pro                             Strong candidate for accuracy, speaker identification and transcription features.
OpenAI GPT-4o Transcribe      External API               Worth testing for difficult speech, accents and legal terminology.
Qwen3-ASR 1.7B                                           Open-weight option self-hostable on a GPU -- keeps audio inside the controlled
                              External API               environment.
NVIDIA Parakeet TDT 0.6B                                 Lightweight open-weight model worth benchmarking for speed and accuracy.
```

Open-weight (self-
```text
Deepgram Nova-3               host)                      Strong commercial alternative to compare against the others.
```

Open-weight (self-
host)

External API

Confidentiality gating: the two self-hosted open-weight models (Qwen3-ASR, Parakeet TDT) are the default route for confidential
recordings, since audio never leaves the controlled environment. The three external APIs (AssemblyAI, GPT-4o Transcribe, Deepgram
Nova-3) may be used only on a per-order basis with explicit client authorization and a passed provider review covering no-training terms,
data retention and access controls.

AI processing sequence

```text
Step                     Processing action
1. Order authorization   Read the per-order AI setting and consent status. If AI is disabled or not authorized, route to manual transcription.

2. Secure upload         Validate file type, size and integrity; scan with ClamAV; extract media duration and metadata.

3. Background job        Create a Celery task and return a processing reference without keeping the API request open.

4. AI transcription      Run the selected transcription model (from the five-candidate evaluation above). Configure strict verbatim
```

preservation when required.

5. Structured segments Persist segment ID, start/end timestamps, speaker ID, text, confidence score and review status.

```text
6. Confidence triage     Flag segments below the configured 85% threshold for human attention. This is a review-priority signal, not a
```

guarantee of accuracy.

```text
7. Human verification    Worker plays the source recording, corrects text and speaker attribution, resolves flags and records changes.

8. Quality metrics       Record AI correction rate, flagged-segment resolution and reviewer outcomes for the quality dashboard.
```

Structured segment model

Each segment stores a stable segment identifier, start and end timestamps, speaker identifier, text, confidence score, review status,
human correction history and annotation references. The database stores transcript structure and metadata; original media remains in
private Cloudflare R2 object storage.

True and clean verbatim configuration
True verbatim preserves fillers, repetitions, false starts, grammatical errors and relevant spoken interruptions. Court transcript
workflows use strict verbatim requirements.
Clean verbatim may remove agreed fillers and tidy false starts for eligible business transcripts.
The intake choice determines AI configuration and editor guidance. The human transcriber remains responsible for verifying the actual
speech.
AI output must not silently omit stricken or disfluent testimony where selected record rules require it.

Transcript editor integration
Tiptap/ProseMirror structured speaker-turn blocks and timestamps.
Click a timestamp or segment to seek the synchronized HTML5 audio/video player.
Confidence-based highlighting for low-confidence segments.
Quick insertion of sensitive-data, interruption and inaudible markers.
Matter glossary autocomplete and validation.
Autosave to backend APIs; pagination and legal layout are controlled by the export engine, not the browser editor.

Email and notifications

Resend will deliver transactional messages for registration, quote acceptance, payment confirmation, assignment, deadlines, revision
requests and final delivery. Domain verification and sender configuration will be completed during foundation setup. Sensitive transcript
content and original recordings must not be attached to ordinary notification emails; notifications should direct authorized users to the
secure portal.

## 9 Hosting & Deployment

The platform requires a persistent FastAPI application, Celery workers, Redis, PostgreSQL connectivity, private Cloudflare R2 object
storage, media-processing capacity and reliable webhook endpoints. Conventional shared cPanel/PHP hosting is not suitable for this
operating model. The platform will be deployed on dedicated cloud/VPS infrastructure.

Deployment approach -- dedicated cloud/VPS
Run the Next.js frontend on a managed platform or container runtime suitable for the selected deployment.
Run FastAPI and Celery worker processes in Docker containers on dedicated cloud/VPS infrastructure.
Use managed PostgreSQL and Redis where practical, or securely managed private services.
Use Cloudflare R2 private object storage with server-side encryption, versioning and presigned upload/download URLs.
Use HTTPS, automated deployment, monitoring and scheduled backups.

```text
Component                Deployment approach
Next.js frontend         Managed application hosting or a containerized deployment.
FastAPI backend          Docker container behind a reverse proxy with HTTPS.
Celery workers           Separate worker containers/processes so long-running tasks do not block API traffic.
Redis                    Managed Redis or a secured private deployment.
PostgreSQL               Managed PostgreSQL service with encrypted backups and controlled network access.
File storage             Cloudflare R2 with encryption, versioning and lifecycle/retention policies.
```

Recommendation: Use dedicated cloud/VPS application hosting with managed or properly isolated PostgreSQL and Redis, and Cloudflare
R2 private object storage. Do not deploy the production transcription pipeline on conventional shared hosting. The exact provider, region,
resource size and recurring infrastructure budget must be approved before production deployment, and hosting location and cross-
border access arrangements assessed against client confidentiality and applicable contractual requirements.

## 10 Development Phases

Estimated timeline: six weeks, commencing 1 December 2026 and targeting final completion on 12 January 2027. The two developers
work in parallel using the ownership boundaries in the engineering charter. The phase plan combines the charter's eight parallel execution

workstreams into the agreed six-week calendar.

```text
Period                   Developer 1 -- Public, Client & Admin                     Developer 2 -- Backend, Engine & Worker

Week 1                   Next.js scaffold; shared shadcn/ui shell;                 Docker, PostgreSQL and Alembic baseline; FastAPI auth/RBAC; R2
1-7 Dec                  public/client/admin route groups; login and MFA screens;  presigned upload foundation; audit core; AI design/provider spike
                         route guards.                                             and consent contract.

Week 2                   Public website; transcript-format pages; dynamic intake   Intake cascade rules; authoritative pricing and quote
8-14 Dec                 wizard (RHF + Zod); quote estimator UI.                   versioning/expiry APIs; upload validation, ClamAV scan and media
```

metadata tasks.

```text
Week 3                   Client order tracker; admin assignment board; CSR         Order state machine; worker queue/profile; assignment routing; AI
15-21 Dec                verification screens; client order details.               ingestion endpoint and Celery pipeline; structured segments and
```

confidence scores.

```text
Week 4                   Admin glossary/order views; redaction approval queue;     Tiptap editor; synchronized media player; true/clean verbatim
22-28 Dec                client certified/uncertified download and revision        settings; Texas UFM/Federal/Plain JSON rule specs; tag UI and tag
                         screens.                                                  harvester.

Period                   Developer 1 -- Public, Client & Admin                      Developer 2 -- Backend, Engine & Worker
```

Week 5
```text
29 Dec-4 Jan             Stripe checkout/deposit screens; invoice history; payroll  Redaction derivative engine; DOCX/PDF rendering; 25-line and
                         and margin dashboard; QA analytics and redaction review    layout linter; QA workflow; Stripe webhooks and payroll engine;
Week 6                   UI.                                                        Resend alerts.
```

5-12 Jan
Public/client/admin E2E testing; responsive/accessibility  Worker/editor E2E tests; security and performance hardening;
```text
                         polish; acceptance fixes and administrator training.       Docker/Nginx production deployment; TLS, Sentry, backup/restore
```

verification and handover.

Milestones
End of Week 1: architecture, repository, identity, database and secure upload foundations operational.
End of Week 2: public site, intake configuration and pricing/quote path available in staging.
End of Week 3: order lifecycle, worker routing and AI draft pipeline integrated.
End of Week 4: editor, format rule specs, tagging and redaction workflow integrated.
End of Week 5: QA, payments, payroll and document generation integrated.
12 January 2027: acceptance testing, production deployment, training and technical handover targeted.

Schedule condition: The six-week target assumes prompt delivery of credentials, approved transcript samples/templates, counsel-
approved rule specifications, provider decisions and consolidated feedback. The launch scope must remain controlled; delays in external
approvals or material scope changes may affect completion.

## 11 Commercial Terms & Cost Model

The approved functional specification supplies service rates and the internal allocation model. It does not state a SpectreTech
implementation fee, deposit amount or software support fee. Those commercial terms are therefore not invented in this Solution Design

Document and must be agreed separately.

Client-facing service pricing baseline

```text
Delivery tier                        Turnaround                                             Base price / audio minute
Standard                             4-5 business days                                      $1.50
Expedited                            2 business days                                        $2.25
Rush                                 24 hours                                               $3.00
Same-day                             Within 8 hours                                         $4.00
```

Approved surcharges

```text
Condition                                                                           Additional / audio minute
Poor or inconsistent audio                                                          +$0.50

Each speaker beyond two                                                             +$0.25

Heavy accents / non-native speakers                                                 +$0.50

Strict verbatim                                                                     +$0.25

Timestamping                                                                        +$0.20
```

The client estimator displays the service price only. Accepted quotes are versioned and locked to the order. Proofreading/scoping and redacted-copy
production are separately configured charges.

Management-only job allocation

```text
Allocation                                               Share of applicable job price
Transcriber                                              25%

QA proofreader                                           5%

Additionals                                              10%

Total operational cost                                   40%

Net margin                                               60%
```

The transcriber share is calculated on base price plus applicable surcharges, including certification labour. The calculator and payroll engine are
management-only and use the same locked rate inputs as the client estimator.

Payment workflow

Standard orders: full prepayment before worker assignment.
Bespoke/large orders: separately quoted 50% deposit and 50% on delivery.
Stripe webhooks are authoritative for payment status; frontend redirects alone do not confirm payment.
Card pre-authorisation windows and capture constraints must be checked with Stripe. For work that exceeds the authorization
window, use a deposit transaction followed by a separate balance payment.

Implementation commercial terms: Project fee, payment schedule, third-party subscriptions and post-launch support are to be
documented in a separate quotation or agreement.

## 12 Risks & Mitigations                Mitigation

```text
Risk                                  Human verification is mandatory; low-confidence segments are prioritized; QA measures content
AI transcription inaccuracies         accuracy and correction outcomes.
```

Confidential recording exposure
Provider retention or training terms  Default to controlled/self-hosted processing; external AI only with client authorization and provider
```text
Incorrect legal formatting            review; encryption and assignment-scoped access.
```

Incorrect or overbroad redaction
```text
Unauthorized worker access            Review provider contracts and configuration; require no-training terms and suitable retention controls
File malware or corrupt media         before use.
```

Background task failure
```text
Payment authorization expiry          Versioned rule specifications, template-driven exports, rendered DOCX/PDF checks and mandatory
Payroll inconsistency                 QA.
```

Two-developer merge conflicts
```text
Six-week schedule pressure            Tag first; require authorized human approval; create a derivative copy; preserve the unredacted
```

source.

MFA, verified qualifications, backend RBAC and assignment-scoped file permissions via the Security
Core.

Validate file type/size/integrity, scan with ClamAV and isolate files before worker access.

Celery retry policy, idempotent task handling, task-state monitoring and recoverable processing
states.

Use Stripe-supported deposit and balance flows where pre-authorisation cannot remain valid through
delivery.

Centralized rate configuration, locked quote snapshots and auditable payroll calculations.

Strict directory ownership, feature branch prefixes, shared contracts and cross-reviewed PRs.

Freeze launch scope, parallelize work, obtain client assets/credentials early and prioritize critical-path
acceptance.

## 13 Codebase Structure

The repository is organized so the frontend route groups, the Central Platform Core and the backend domain modules each have a clear
home, and so the three cores of Section 5 map directly to backend packages. Developer ownership boundaries follow this structure.

legal-transcription-platform/

```text
 frontend/                      # Developer 1 -- Next.js App Router

  app/                          # marketing site, pricing, enquiry
```

# client portal: orders, intake, downloads
```text
   (public)/                    # worker portal: queue, editor, earnings
```

# management dashboard
```text
   (client)/                    # shared shadcn/ui components
```

# feature modules (intake, quote, editor)
```text
   (worker)/                    # api client, Zod schemas, utils
```

# Developer 2 -- FastAPI modular monolith
(admin)/
#  CENTRAL MANAGEMENT SYSTEM (Core 1) -- joins all parts
```text
   components/                 # order state machine -- joins all parts
```

# lifecycle / event bus
```text
   features/                   # Celery job dispatcher (retries, idempotency)
```

# provider registry: AI models, Stripe, R2, Resend
lib/
#  SECURITY CORE (Core 2) -- wraps everything
```text
 backend/                      # identity (Cognito/Auth0), sessions, MFA
```

# roles + assignment-scoped access
```text
  app/                         # presigned-URL broker for R2
```

# encryption + secrets access
core/
# entry surface -- routers, OpenAPI contract
```text
    orchestration/              #  CORE 3: pricing, assignment, notifications, glossary
```

#  CORE 3: UFM / Federal / Plain Verbatim rule specs
```text
    events/                     #  CORE 3: python-docx + docxtpl generation
```

#  CORE 3: derivative-copy engine
```text
    dispatch/                   #  CORE 3: 25-line / layout linter, QA checks
```

#  CORE 3: management-only calculator
```text
    adapters/                   # Stripe adapter + webhooks
```

# AI model adapters + segment pipeline
```text
   security/                    # Celery tasks: transcribe, scan, render, notify
```

# SQLAlchemy models
```text
    auth/                       # Pydantic v2 schemas
```

# data access + transactions
```text
    rbac/                       #  central audit trail (Core 2)
```

# migrations (Developer 2 only)
```text
    signing/                    # pytest
```

# Docker, Nginx, deployment, R2 config
crypto/

api/

services/

rules/

documents/

redaction/

validation/

payroll/

payments/

ai/

workers/

models/

schemas/

repositories/

audit/

alembic/

tests/

infrastructure/

docker/

nginx/

deployment/

docker-compose.yml

Core mapping: the central management system (Core 1) lives in core/ -- its orchestration/, events/, dispatch/ and adapters/
packages are what join all the parts, with api/ as the entry surface. The Security Core (Core 2) lives in security/ (auth, RBAC, signing,
crypto) and audit/, wrapping every request. The Shared Services (Core 3) span services/, rules/, documents/, redaction/,
validation/ and payroll/. Keeping these as packages inside one deployable backend preserves the modular-monolith approach while
leaving any package ready to be extracted into its own service later.

## 14 Definition of Completion

Public, client, worker and management application areas operate in the agreed launch scope.
Orders can complete the configured lifecycle from intake through secure delivery.
AI-enabled orders produce structured drafts and expose human review controls; AI-disabled orders follow the manual route.
Texas UFM and Federal exports pass the agreed line/page/layout validation checks; Plain Verbatim follows its approved template.
Sensitive-data tags and indexes are recorded; redacted derivatives do not modify retained originals.
Payment, assignment, QA, certification and payroll events are auditable.
Role permissions, file access, backups, monitoring and deployment checks pass acceptance testing.

Target completion: 12 January 2027. · Prepared by: SpectreTech Limited -- Reliable Tech Solutions.


