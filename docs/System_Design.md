# LexScribe System Design

Solution design, technology stack, architecture, data model, interface design, and website image references.

This is an internal project document. It preserves the original sections, including earlier plans and versions. Where earlier requirements conflict with later product decisions, follow the current decisions recorded in [Functional specification integration audit](Product_Requirements.md#docs-functional-specification-integration-audit).

AI and other internal implementation details must never be mentioned to clients, on the public site, or in the client dashboard.

## Implementation update, 2026-12-29

The eight phases in [Core_Implementation_Plan.md](Core_Implementation_Plan.md) are built. Where older sections below differ, this list is current.

| Area | Main modules | Tables |
|---|---|---|
| Monthly settlement | `services/settlement.py`, `api/v1/settlement.py` | `settlement_batches`, `settlement_lines` |
| Leads | `services/leads.py`, `api/v1/leads.py` | `leads`, `lead_events`, `lead_followups`, `lead_intake_tokens` |
| Social operations | `api/v1/social.py` | `content_items`, `rota_shifts`, `research_entries` |
| Order controls | `services/order_controls.py`, `payments/extra_pages.py`, `services/multipart.py` | `order_controls`, `processing_terms`, `page_charges` |
| Certification | `services/certification.py` | `certifier_credentials`, `certificate_wordings`, `transcript_certificates` |
| Qualification | `services/qualification.py`, `services/assessment_attempts.py`, `services/preshift.py` | `assessment_attempts`, `qualification_records`, `resource_acknowledgements`, `module_completions`, `assessment_audiences` |
| Issues and routing | `api/v1/issues.py`, `services/operational_alerts.py`, `services/routing.py` | `operational_issues`, `shift_handovers` |
| Launch controls | `security/case_files.py`, `services/retention.py`, `services/audit_archive.py`, `monitoring.py` | `retention_rules`, `legal_holds`, `retention_runs`, `audit_archives`, `audit_archive_items` |

`audit_log` refuses updates and deletes in the database. Staff need `orders.files` as well as the page's own permission to open recordings, transcripts, protected identities, glossaries and transcript previews. Expert pay tiers, `payment_tiers` and `rate_table_entries` were removed in migration 0049.

## Documentation

- [LexScribe Product Requirements](Product_Requirements.md)
- [LexScribe System Design](System_Design.md)
- [LexScribe Development and Operations](Development_and_Operations.md)

### Formal documents

- [Formal Requirements and Operations](formal/Formal_Requirements_and_Operations.pdf)
- [Formal System Design](formal/Formal_System_Design.pdf)
- [Formal Transcript Templates and Examples](formal/Formal_Transcript_Templates_and_Examples.pdf)

## Contents

- [LexScribe Solutions SDD Final v1.0](#docs-lexscribe-solutions-sdd-final-v1-0)
- [LexScribe Technology Stack and System Design v1.0](#docs-lexscribe-technology-stack-and-system-design-v1-0)
- [System Design and Platform Requirements v2](#docs-formal-lexscribe-system-design-and-responsibilities-v2)
- [Design System — Dashboard Development Guide](#docs-design-design-system)
- [Dashboard Design References](#docs-readme)
- [Recreated landing images](#docs-recreated-landing-images)
- [Generated landing images](#docs-generated-landing-images)

---

<a id="docs-lexscribe-solutions-sdd-final-v1-0"></a>

# LexScribe Solutions SDD Final v1.0

*Previously: `docs/LexScribe_Solutions_SDD_Final_v1.0.md`*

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

### 1 Executive Summary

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

### 2 Scope -- What Is Included

The following capabilities form the proposed launch scope, organized around the client, worker and management journeys.

```text
# Feature                       Clarified scope
 1 Public website               Home, About, Services, transcript-format comparison, sample transcripts, confidentiality, pricing, contact
```

and enquiry pages.
### 2 Client registration & access

```text
3 Client Portal                 Secure client accounts, authentication, profile and billing contact management.
```

Order creation, order status timeline, revision requests, invoices and secure document downloads.

```text
4 Dynamic intake                Multi-step intake with mandatory gates and conditional configuration for transcript type, case type,
5 Secure file upload            certification, audio and delivery.
```

### 6 Pricing & quotations

```text
7 Stripe payments               Private object storage, presigned chunked uploads, progress tracking, file validation and malware scanning.
```

### 8 AI transcription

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

### 12 Sensitive-data workflow

```text
13 Redaction engine               Inline tags, tag harvesting, page/line index, affirmative empty-index result and human approval gates.
```

### 14 QA & validation

Separate redacted derivative DOCX/PDF generation; preservation of unredacted originals.
### 15 Certification

Automated linter, rendered document checks, proofreader workflow, error categories and worker quality
```text
16 Management dashboard           metrics.

17 Payroll calculator             Eligibility-controlled routing and certificate configuration for CSR or other legally eligible certifying
```

professionals.
### 18 Notifications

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

### 3 Scope -- What Is NOT Included (this phase)

Native Android or iOS applications. The web application will be responsive for desktop, tablet and mobile browsers.
Jurisdiction expansion beyond the Texas-focused launch, including additional state-specific rule engines.
Automated legal advice, independent legal interpretation or autonomous decisions about whether a record must be redacted.
Autonomous certification by AI or by the platform. Certification remains a controlled human professional action.
Direct integration with court filing systems or e-filing portals.
Advanced integrations with law-firm practice-management systems unless separately approved.
Training external AI models on client recordings or using confidential data for model improvement.
Enterprise multi-tenant white-label deployments beyond the agreed LexScribe operating model.
Any additions to these boundaries will be handled through a documented change request and may affect the delivery date.

### 4 Proposed Technical Stack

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

### 5 Central Platform Core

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

#### 5.1 Integration & Orchestration Core -- the system that connects everything

This is the connective tissue. Every portal and every worker action enters the platform through one API surface, and every long-running
job leaves through one dispatcher. Rather than each module calling each other ad hoc, the orchestration core owns the authoritative order
state machine and an internal lifecycle/event flow, so a single order moves through intake, payment, upload, AI draft, review, QA,
certification, redaction and delivery in one governed sequence. All third-party systems (Stripe, Whisper/AI providers, Cloudflare R2,
Resend) are reached only through adapters registered here, so providers can be swapped or added without touching portal code.

One entry surface: FastAPI routes expose a single, OpenAPI-documented contract consumed by all four frontends.
One source of order truth: the order state machine validates every transition and emits lifecycle events.
One dispatcher: background work is queued to Celery through a single job-dispatch service with retries and idempotency.
One integration boundary: external providers sit behind adapters, keeping confidentiality and swap-ability under control.

#### 5.2 Security Core -- the system that secures everything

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

#### 5.3 Shared Services Core -- the system that streamlines functions for workers and dashboards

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

### 6 System Architecture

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

### 7 Application Design -- Five Areas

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

### 8 AI Transcription, Email & Notifications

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

### 9 Hosting & Deployment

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

### 10 Development Phases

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

### 11 Commercial Terms & Cost Model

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

### 12 Risks & Mitigations                Mitigation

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

### 13 Codebase Structure

The repository is organized so the frontend route groups, the Central Platform Core and the backend domain modules each have a clear
home, and so the three cores of Section 5 map directly to backend packages. Developer ownership boundaries follow this structure.

legal-transcription-platform/

```text
 frontend/                      # Developer 1 -- Next.js App Router

  app/                          # marketing site, pricing, enquiry
```

## client portal: orders, intake, downloads
```text
   (public)/                    # worker portal: queue, editor, earnings
```

## management dashboard
```text
   (client)/                    # shared shadcn/ui components
```

## feature modules (intake, quote, editor)
```text
   (worker)/                    # api client, Zod schemas, utils
```

## Developer 2 -- FastAPI modular monolith
(admin)/
## CENTRAL MANAGEMENT SYSTEM (Core 1) -- joins all parts
```text
   components/                 # order state machine -- joins all parts
```

## lifecycle / event bus
```text
   features/                   # Celery job dispatcher (retries, idempotency)
```

## provider registry: AI models, Stripe, R2, Resend
lib/
## SECURITY CORE (Core 2) -- wraps everything
```text
 backend/                      # identity (Cognito/Auth0), sessions, MFA
```

## roles + assignment-scoped access
```text
  app/                         # presigned-URL broker for R2
```

## encryption + secrets access
core/
## entry surface -- routers, OpenAPI contract
```text
    orchestration/              #  CORE 3: pricing, assignment, notifications, glossary
```

## CORE 3: UFM / Federal / Plain Verbatim rule specs
```text
    events/                     #  CORE 3: python-docx + docxtpl generation
```

## CORE 3: derivative-copy engine
```text
    dispatch/                   #  CORE 3: 25-line / layout linter, QA checks
```

## CORE 3: management-only calculator
```text
    adapters/                   # Stripe adapter + webhooks
```

## AI model adapters + segment pipeline
```text
   security/                    # Celery tasks: transcribe, scan, render, notify
```

## SQLAlchemy models
```text
    auth/                       # Pydantic v2 schemas
```

## data access + transactions
```text
    rbac/                       #  central audit trail (Core 2)
```

## migrations (Developer 2 only)
```text
    signing/                    # pytest
```

## Docker, Nginx, deployment, R2 config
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

### 14 Definition of Completion

Public, client, worker and management application areas operate in the agreed launch scope.
Orders can complete the configured lifecycle from intake through secure delivery.
AI-enabled orders produce structured drafts and expose human review controls; AI-disabled orders follow the manual route.
Texas UFM and Federal exports pass the agreed line/page/layout validation checks; Plain Verbatim follows its approved template.
Sensitive-data tags and indexes are recorded; redacted derivatives do not modify retained originals.
Payment, assignment, QA, certification and payroll events are auditable.
Role permissions, file access, backups, monitoring and deployment checks pass acceptance testing.

Target completion: 12 January 2027. · Prepared by: SpectreTech Limited -- Reliable Tech Solutions.

---

<a id="docs-lexscribe-technology-stack-and-system-design-v1-0"></a>

# LexScribe Technology Stack and System Design v1.0

*Previously: `docs/LexScribe_Technology_Stack_and_System_Design_v1.0.md`*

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

### 1 Technology Stack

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

#### 1.1 AI Transcription -- model evaluation & selection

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

### 2 Backend Architecture -- One Centralised Backend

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

#### 2.1 Four Thin Route Files & Event-Driven Handoffs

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

### 3 Project Structure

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

### 4 Application Design -- The Five Areas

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

### 5 Data Model & Database Schema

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

---

<a id="docs-formal-lexscribe-system-design-and-responsibilities-v2"></a>

# System Design and Platform Requirements v2

*Previously: `docs/formal/LexScribe_System_Design_and_Responsibilities_v2.pptx`*

### Slide 1

LEXSCRIBE SOLUTIONS  ·  ENGINEERING & DESIGN ALIGNMENT

System Design & Platform
Requirements

High-level functional requirements, workflows, data models, and backend architecture across the Public Website and Client, Worker, and Admin dashboards.

PART 1  ·  FRONTEND

Public Website & 3 Dashboards — functional requirements, step-by-step workflows, and high-level data needed to guide navigation & UI.

PART 2  ·  BACKEND & SYNC

Central FastAPI structure, event-driven communication, async processing, cross-dashboard sharing, and Dev 1 / Dev 2 ownership.

Texas Legal Transcription & Proofreading  |  Texas UFM · Federal · Plain Verbatim

### Slide 2

PART 1 · FRONTEND

Public Website

First touchpoint for law firms and legal teams — explain services, estimate pricing, and convert visitors into portal users.

LexScribe Solutions  |  System Design & Platform Requirements

2 / 10

FUNCTIONAL REQUIREMENTS (WHAT MUST BE BUILT)

▪  Service Showcase: Clearly present Texas UFM, Federal, and Plain Verbatim standards, human verification, and security guarantees.

▪  Interactive Quote Estimator: Let visitors estimate turnaround and cost before signing up (backed by backend pricing rules).

▪  Enquiry & Lead Capture: Allow prospective firms to submit general or custom-volume enquiries routed to email.

▪  Client Registration: Account sign-up with email verification and anti-abuse protection.

▪  Portal Sign-In: Client login modal (email/password, Google sign-in, password reset) plus dedicated Staff/Admin login entry.

DATA NEEDED (HIGH-LEVEL)

▪  Format Specs: Texas UFM, Federal, Plain Verbatim descriptions & rules.

▪  Quote Inputs: Estimated audio duration, format, turnaround tier.

▪  Enquiries: Name, firm, email, phone, message.

▪  Auth Credentials: Email, password / OAuth token, verification & reset state.

WORKFLOW

01

Browse Formats & Security

02

Estimate Price & Turnaround

03

Register or Send Enquiry

04

Verify Email & Sign In

05

Route to Client or Staff Portal

### Slide 3

PART 1 · FRONTEND

Client Dashboard

Self-service portal for attorneys and paralegals to submit confidential media, pay, track progress, and download certified transcripts.

LexScribe Solutions  |  System Design & Platform Requirements

3 / 10

FUNCTIONAL REQUIREMENTS (WHAT MUST BE BUILT)

▪  Order Intake & AI Consent: Guided order creation selecting format, turnaround, case details, and explicit AI opt-in/opt-out consent.

▪  Encrypted Media Upload: Direct-to-cloud upload for large audio/video files with upload progress and virus-scan status.

▪  Live Order Tracking: Real-time visibility into order stages (Intake, In Progress, QA, Ready for Delivery).

▪  50/50 Billing & Invoices: Pay 50% deposit upfront and 50% balance before download via Stripe, with downloadable invoices.

▪  Certified Delivery & Redaction: Download immutable originals and approved redacted derivatives (DOCX & PDF) with sensitive-data index.

DATA NEEDED (HIGH-LEVEL)

▪  Client Profile: Attorney/firm details, billing contacts, MFA status.

▪  Order & Matter: Case name, format, turnaround, AI consent, instructions.

▪  Media Metadata: File name, duration, scan status, storage reference.

▪  Payments & Deliverables: Quote snapshot, Stripe status, invoices, signed download links.

WORKFLOW

01

Create Order & Confirm Quote

02

Upload Media (Encrypted)

03

Pay 50% Deposit

04

Track Live Progress

05

Pay 50% Balance & Download

### Slide 4

PART 1 · FRONTEND

Worker Dashboard

Dedicated workspace for vetted legal transcribers and proofreaders to claim jobs, edit against audio, tag sensitive data, and track pay.

LexScribe Solutions  |  System Design & Platform Requirements

4 / 10

FUNCTIONAL REQUIREMENTS (WHAT MUST BE BUILT)

▪  Job Queue & Acceptance: Browse eligible assignments (filtered by Texas CSR / role) and accept or decline work.

▪  Synced Media & Rich Editor: Tiptap transcript editor synchronized with an HTML5 audio/video player and keyboard shortcuts.

▪  AI Draft & Speaker Tools: Load AI-assisted drafts (when consented) with confidence highlights, speaker turns, and timestamps.

▪  Inline Sensitive-Data Tagging: Mark PII/sensitive spans directly in text to feed the automated redaction index, plus matter glossary sidebar.

▪  QA Review & Earnings: Proofreader review mode for quality checks, plus personal earnings summary and CSR credential profile.

DATA NEEDED (HIGH-LEVEL)

▪  Worker Profile: Role (transcriber/QA), Texas CSR credentials, availability.

▪  Assignments: Assigned orders, deadlines, status, pay rate.

▪  Transcript Content: Speaker segments, timestamps, autosaved edits, glossary.

▪  Tags & QA: Inline sensitive-data tags, QA feedback notes, payout history.

WORKFLOW

01

Claim Eligible Job

02

Load Audio & AI Draft

03

Transcribe & Tag Sensitive Data

04

Submit to Proofreader QA

05

QA Approves & Logs Earnings

### Slide 5

PART 1 · FRONTEND

Admin Dashboard

Central operations console for routing orders, verifying credentials, approving redactions, managing rules/payroll, and auditing activity.

LexScribe Solutions  |  System Design & Platform Requirements

5 / 10

FUNCTIONAL REQUIREMENTS (WHAT MUST BE BUILT)

▪  Operations & Order Routing: Monitor all active orders, SLA deadlines, and assign or reassign jobs to eligible workers.

▪  Worker & CSR Verification: Onboard transcribers/proofreaders and verify Texas CSR licenses before granting queue access.

▪  Redaction Approval Queue: Review harvested sensitive-data indexes and apply human approval locks before redacted release.

▪  Rules & Pricing Control: Manage versioned formatting specs (UFM, Federal, PV) and authoritative pricing/turnaround tiers.

▪  Payroll & Audit Export: Run management-only payroll (with adjustment history), track QA metrics, and export security audit logs.

DATA NEEDED (HIGH-LEVEL)

▪  Global Orders: All orders, SLA health, assignment history, bottlenecks.

▪  Workforce Records: Worker status, CSR verification docs, QA scores.

▪  Compliance & Rules: Redaction approval locks, rule-set & pricing versions.

▪  Finance & Audit: Payroll runs, adjustments, immutable system audit logs.

WORKFLOW

01

Verify Workers & CSR

02

Route & Monitor Orders

03

Approve Redactions

04

Run Worker Payroll

05

Audit & Export Logs

### Slide 6

PART 2 · BACKEND

Backend System Design & Structure

A modular FastAPI Central Platform Core keeps business rules, security, and state in one place while offloading heavy work to background workers.

LexScribe Solutions  |  System Design & Platform Requirements

6 / 10

NEXT.JS FRONTEND

Public Website

Client Dashboard

Worker Dashboard

Admin Dashboard

FASTAPI CENTRAL PLATFORM CORE

Single API & Business Logic Layer

Auth, JWT & RBAC

Order State Machine

Authoritative Pricing

Rule Engine (UFM/Fed/PV)

Redaction & Tag Harvester

DOCX / PDF & 25-Line Linter

Payroll & Billing

Central Audit Trail

PostgreSQL

Single source of truth for users, orders, transcripts, payroll & audit logs.

Celery + Redis

Async task queue for ClamAV scan, AI transcription, and DOCX/PDF rendering.

Cloudflare R2

Encrypted object storage for raw audio/video and certified deliverables.

Stripe & Resend

50/50 payment intents/webhooks and transactional email notifications.

WHY THIS STRUCTURE WORKS

All portals share one validated backend core—preventing duplicated business logic, keeping pricing and formatting rules consistent, and isolating heavy media/AI jobs so the UI stays fast.

### Slide 7

PART 2 · BACKEND

One Central System, 4 Thin Route Files (Event-Driven)

Each surface has its own clean route file, but they never call each other directly—all business logic and cross-dashboard events flow through the Central Core.

LexScribe Solutions  |  System Design & Platform Requirements

7 / 10

MODULAR MONOLITH ARCHITECTURE  (backend/app/)

public.py

Quotes & Auth

client.py

Orders & Pay

worker.py

Editor & QA

admin.py

Ops & Payroll

CENTRAL SYSTEM (CORE)

• Order State Machine   • Event Bus   • Auth & Role-Scoped RBAC
• Shared Business Logic: Pricing, Rules, Redaction, Payroll & Audit

PostgreSQL

Single shared database
for all 3 dashboards

Celery + Redis

Event-driven async jobs
(Scan, AI, Render, Email)

HOW ONE TRIGGERS ANOTHER

1. Client Pays Deposit (client.py)

Core updates state to PAID_DEPOSIT & emits order.deposit_paid -> queues ClamAV/AI and opens job in Admin & Worker queues.

2. Worker Submits Transcript (worker.py)

Core updates state to QA_REVIEW & emits transcript.submitted -> harvests tags and pushes to Admin Redaction Approval.

3. Admin Approves Redaction (admin.py)

Core locks approval & emits redaction.approved -> Celery renders final DOCX/PDF and unlocks Client download.

### Slide 8

PART 2 · BACKEND

Data Communication & Async Processing

Fast, typed API calls handle everyday actions, direct cloud URLs handle large media, and background workers run heavy tasks without blocking users.

LexScribe Solutions  |  System Design & Platform Requirements

8 / 10

1. HOW DATA COMMUNICATES

▪  Typed REST Contracts: Next.js calls FastAPI via versioned /api/v1/ endpoints validated by Pydantic schemas.

▪  Auth & Scoped RBAC: Every request carries a JWT; the backend enforces role and assignment-level access before returning data.

▪  Direct Media Transfers: Large audio/video files never pass through the API server—FastAPI issues short-lived Cloudflare R2 presigned URLs for direct upload and download.

▪  Webhook Sync: Stripe webhooks notify FastAPI immediately when deposits or balances clear, advancing the order state automatically.

Browser
(Client / Worker)

FastAPI
(Presigned URL)

Cloudflare R2
(Direct Upload)

2. HOW HEAVY TASKS RUN (ASYNC)

When a user uploads media or submits a transcript, FastAPI responds immediately and queues background jobs in Redis for Celery workers:

ClamAV Scan & Metadata

Scans uploaded files for malware and verifies exact media duration.

AI Draft Transcription

Runs the selected ASR model (only if client opted in) and stores timed segments.

DOCX / PDF & 25-Line Linter

Generates Texas UFM / Federal / PV files and checks 25-line & margin compliance.

Redaction & Email Alerts

Builds redacted derivatives without altering originals and sends Resend notifications.

### Slide 9

PART 2 · BACKEND

How the 3 Dashboards Connect & Share Information

One PostgreSQL Order State Machine powers all three portals—every action updates a single source of truth and automatically unlocks the next role's view.

LexScribe Solutions  |  System Design & Platform Requirements

9 / 10

CLIENT DASHBOARD

Submits order, uploads media, pays 50/50, downloads final docs.

WORKER DASHBOARD

Claims job, transcribes & tags sensitive data, completes QA.

ADMIN DASHBOARD

Routes orders, verifies CSR, approves redactions, runs payroll.

SHARED ORDER STATE MACHINE  (SINGLE SOURCE OF TRUTH IN POSTGRESQL)

INTAKE

PAID DEPOSIT

ASSIGNED

IN PROGRESS

QA REVIEW

REDACTION LOCK

DELIVERED

Every state transition automatically updates what each dashboard sees—zero duplicate records, zero manual handoffs.

Role-Scoped Views

Same order record, filtered by RBAC—clients see status & invoices, workers see assigned media & editor, admins see full operations.

Event-Driven Handoffs

Deposit paid -> enters Worker/Admin queue. Worker submits -> triggers QA & Redaction queue. Admin approves -> unlocks Client download.

Single Audit Trail

Every upload, edit, approval lock, and payout writes to one central audit log for legal compliance and traceability.

### Slide 10

TEAM RESPONSIBILITIES

Ownership Split & Collaboration Handshakes

Clear boundaries let both developers build in parallel while staying aligned on shared API contracts and UI components.

LexScribe Solutions  |  System Design & Platform Requirements

10 / 10

DEVELOPER 1  ·  NDUNG'U

Product, Client & Admin Frontend Lead

▪  Public Website: Landing page, format showcase, quote estimator UX, enquiry & registration flows.

▪  Client Dashboard: Order intake wizard, upload UX, live tracking, Stripe checkout & delivery downloads.

▪  Admin Dashboard: Routing views, CSR verification UI, redaction approval queue, payroll & audit views.

▪  Shared UI System: Design tokens, layout shell, and reusable frontend primitives.

DEVELOPER 2  ·  KIBIRU

Backend Core, Engines & Worker Lead

▪  Central Platform Core: FastAPI APIs, Auth/RBAC, Order State Machine, PostgreSQL & Alembic migrations.

▪  Core Engines: Pricing, UFM/Federal/PV rule engine, DOCX/PDF + 25-line linter, Redaction & Payroll.

▪  AI & Infrastructure: 5-model AI transcription layer, Celery/Redis workers, Cloudflare R2, Docker & VPS.

▪  Worker Dashboard: Full-stack ownership of Worker queue, Tiptap editor, synced media player & QA.

SHARED HANDSHAKES & GOVERNANCE

1. Contract-First APIs: Cross-review changes to backend/app/schemas/ and frontend/lib/.   2. Database Safety: Only Dev 2 generates Alembic migrations after checking dashboard read needs.   3. Joint Sign-Off: Both developers review AI model benchmark selection and redaction approval payloads.

---

<a id="docs-design-design-system"></a>

# Design System — Dashboard Development Guide

*Previously: [Design System — Dashboard Development Guide](System_Design.md#docs-design-design-system)*

**Source:** extracted from the reference UI screenshots (Global Solutions web app).
**Use:** the shared visual language for all dashboards — Public site, Client, Worker and Admin — built in **Next.js + Tailwind CSS + shadcn/ui**.
**Note:** hex values are sampled from the screenshots (accurate to ±a few points). Fonts are best-match recommendations — swap for the licensed originals if the brand owns specific families.

---

### 1. Color Palette

#### 1.1 Brand & ink
| Token | Hex | Use |
|---|---|---|
| `navy` / ink | `#1D224C` | Primary text, headings, logo, sidebar background, dark UI |
| `navy-soft` | `#3A3F63` | Secondary headings, strong body text |
| `muted` | `#66688F` | Secondary/body text, captions, placeholder (indigo-grey) |

#### 1.2 Accents
| Token | Hex | Use |
|---|---|---|
| `amber` (primary action) | `#F0A401` | Primary CTAs, active nav indicator, key highlights |
| `amber-hover` | `#D68F00` | Hover/pressed state of amber |
| `terracotta` (accent) | `#B8432A` | Eyebrow labels, underlines, links of note, decorative |
| `coral` | `#D96751` | Bright highlight / illustration accent |
| `violet` | `#5C4FC5` | Secondary accent, info, small decorative marks (paper planes) |
| `teal` | `#0A6E88` | Tertiary accent, data viz, illustration |
| `green` (success) | `#3E9B6E` | Approved / verified / success states, checkmarks |
| `sky` | `#A8DBF7` | Soft info backgrounds, subtle tints |

#### 1.3 Surfaces & lines
| Token | Hex | Use |
|---|---|---|
| `bg` | `#FEFAF4` | Page background (warm white) |
| `surface` | `#FFFFFF` | Cards, panels, inputs |
| `cream` | `#FFF1DA` | Hero panels, icon tiles, highlighted blocks |
| `cream-2` | `#F6E4C4` | Deeper cream, hover on cream, dividers on cream |
| `border` | `#EADFD0` | Warm hairline borders, card outlines |
| `border-neutral` | `#E6E3DC` | Neutral dividers, table row lines |

#### 1.4 Status (dashboards)
| Token | Hex | Tinted bg (12%) |
|---|---|---|
| success | `#3E9B6E` | `#E7F3EC` |
| warning | `#F0A401` | `#FDF1D9` |
| error | `#C0392B` | `#F7E6E3` |
| info | `#5C4FC5` | `#ECEAF8` |

#### 1.5 CSS custom properties
```css
:root{
  /* ink */
  --navy:#1D224C; --navy-soft:#3A3F63; --muted:#66688F;
  /* accents */
  --amber:#F0A401; --amber-hover:#D68F00;
  --terracotta:#B8432A; --coral:#D96751;
  --violet:#5C4FC5; --teal:#0A6E88; --green:#3E9B6E; --sky:#A8DBF7;
  /* surfaces */
  --bg:#FEFAF4; --surface:#FFFFFF;
  --cream:#FFF1DA; --cream-2:#F6E4C4;
  --border:#EADFD0; --border-neutral:#E6E3DC;
  /* status */
  --success:#3E9B6E; --warning:#F0A401; --error:#C0392B; --info:#5C4FC5;
  /* text-on-dark */
  --on-navy:#F3F1EC; --on-navy-muted:#A9ADC9;
}
```

---

### 2. Typography

Two families: a **display serif** for headings and a **humanist sans** for UI/body. A monospace is used for IDs, timestamps and transcript codes.

| Role | Family (recommended) | Fallback |
|---|---|---|
| Display / headings | **Fraunces** or **Playfair Display** (serif) | Georgia, serif |
| UI / body | **Mulish** or **Nunito Sans** (sans) | system-ui, sans-serif |
| Mono | **IBM Plex Mono** / **JetBrains Mono** | ui-monospace, monospace |

#### 2.1 Eyebrow / label style
Uppercase, bold, letter-spaced, terracotta — e.g. "READY WHEN YOU ARE", "CATEGORY".
```css
.eyebrow{font-family:Mulish,sans-serif;font-weight:700;font-size:12px;
  letter-spacing:.12em;text-transform:uppercase;color:var(--terracotta);}
```

#### 2.2 Type scale (desktop)
| Token | Size / line-height | Weight | Family |
|---|---|---|---|
| display | 48 / 56 | 700 | serif |
| h1 | 34 / 40 | 700 | serif |
| h2 | 26 / 32 | 600 | serif |
| h3 | 20 / 28 | 600 | sans |
| body-lg | 18 / 28 | 400 | sans |
| body | 15 / 24 | 400 | sans |
| small | 13 / 20 | 500 | sans |
| caption | 12 / 16 | 500 | sans |

Headings use `--navy`; body uses `--navy-soft`; secondary text uses `--muted`.

---

### 3. Spacing, radius, elevation

**Spacing scale (px):** `4 · 8 · 12 · 16 · 24 · 32 · 48 · 64` — base unit 4, default gap 16, section padding 24–32.

**Radius:**
```css
--radius-pill:999px;   /* circular icon buttons, play button */
--radius-btn:10px;     /* standard buttons, inputs */
--radius-card:16px;    /* cards, panels */
--radius-tile:14px;    /* icon tiles */
```

**Elevation (soft, warm-tinted):**
```css
--shadow-sm:0 1px 3px rgba(29,34,76,.06);
--shadow-card:0 2px 10px rgba(29,34,76,.06);
--shadow-pop:0 8px 24px rgba(29,34,76,.10);
```

---

### 4. Core components

#### 4.1 Buttons
- **Primary:** `--amber` background, `--navy` text, `--radius-btn`, 600 weight, arrow icon optional. Hover → `--amber-hover`.
- **Secondary:** `--surface` background, `--navy` text, `1px solid --border`. Hover → `--cream`.
- **Ghost / link:** `--terracotta` text, no fill, underline on hover.
- **Icon button:** circular (`--radius-pill`), used for play/media controls (coral/amber fill, white glyph).

```css
.btn-primary{background:var(--amber);color:var(--navy);font-weight:600;
  border-radius:var(--radius-btn);padding:12px 20px;}
.btn-primary:hover{background:var(--amber-hover);}
```

#### 4.2 Cards
White surface, `--radius-card`, `--shadow-card`, optional `1px solid --border`. Internal padding 20–24. Feature cards lead with a cream icon tile.

#### 4.3 Icon tiles
Cream (`--cream`) rounded square (`--radius-tile`), 40–48px, holding a navy/terracotta line icon. Used in feature rows and empty states.

#### 4.4 Forms & inputs
- Input: `--surface` bg, `1px solid --border`, `--radius-btn`, 12px padding, `--navy` text, `--muted` placeholder.
- Focus: `2px` ring in `--violet` at 40% + border `--violet`.
- Error: border `--error`, helper text `--error`, tinted bg `#F7E6E3`.
- Labels: `small` size, 600, `--navy-soft`.

#### 4.5 Status badges
Pill, tinted background + solid text in the status color:
```css
.badge-success{background:#E7F3EC;color:#2F7B55;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:600;}
/* warning / error / info follow the same pattern with their tokens */
```

---

### 5. Dashboard layout (Client · Worker · Admin)

- **Sidebar:** `--navy` background, `--on-navy` text, `--on-navy-muted` for inactive items. Active item: `--amber` left indicator bar + lighter row. Logo at top.
- **Top bar:** `--surface` background, `1px solid --border` bottom, page title in `h3`, user menu + notifications on the right.
- **Content area:** `--bg` (warm white) background, cards in `--surface`, generous 24–32 padding.
- **Tables:** header row on `--cream` or neutral `#F6F4EF`, navy header text; rows separated by `--border-neutral`; zebra optional with `#FBF8F2`; row hover `--cream` at 50%.
- **KPI / stat tiles:** white card, big number in serif `h1` navy, label in `caption` muted, trend arrow in `--green`/`--error`.
- **Charts:** series order → `violet → teal → amber → terracotta → green`; grid lines `--border-neutral`; never rely on color alone (add labels/patterns).

#### 5.1 Required UI states (every list/table/panel)
- **Empty:** cream icon tile + one-line explanation + primary action.
- **Loading:** skeletons in `#F1EDE6`, not spinners, for content blocks.
- **Error:** inline card, `--error` accent, retry action.
- **Success/toast:** `--green` accent, auto-dismiss, bottom-right.

---

### 6. Tailwind theme extension

```js
// tailwind.config.js → theme.extend
colors:{
  navy:'#1D224C', 'navy-soft':'#3A3F63', muted:'#66688F',
  amber:'#F0A401','amber-hover':'#D68F00',
  terracotta:'#B8432A', coral:'#D96751',
  violet:'#5C4FC5', teal:'#0A6E88', green:'#3E9B6E', sky:'#A8DBF7',
  bg:'#FEFAF4', surface:'#FFFFFF', cream:'#FFF1DA','cream-2':'#F6E4C4',
  border:'#EADFD0','border-neutral':'#E6E3DC',
  success:'#3E9B6E', warning:'#F0A401', error:'#C0392B', info:'#5C4FC5',
},
borderRadius:{ pill:'999px', btn:'10px', card:'16px', tile:'14px' },
boxShadow:{
  sm:'0 1px 3px rgba(29,34,76,.06)',
  card:'0 2px 10px rgba(29,34,76,.06)',
  pop:'0 8px 24px rgba(29,34,76,.10)',
},
fontFamily:{
  display:['Fraunces','Playfair Display','Georgia','serif'],
  sans:['Mulish','Nunito Sans','system-ui','sans-serif'],
  mono:['IBM Plex Mono','ui-monospace','monospace'],
},
```

---

### 7. Design principles (from the reference)

1. **Warm, editorial, trustworthy** — serif headings + warm-white/cream surfaces, not a cold SaaS grey.
2. **One loud action per view** — amber is reserved for the single primary action; everything else is quiet.
3. **Terracotta for voice, not volume** — eyebrows, underlines and small marks, never large fills.
4. **Soft elevation** — low, warm-tinted shadows; generous whitespace; rounded corners throughout.
5. **Navy anchors structure** — sidebars, headings and logo; it is the backbone, amber is the spark.
6. **Accessibility** — maintain ≥4.5:1 contrast for body text (navy/`--muted` on white pass; amber is a *background* for navy text, never navy-on-white-sized body text in amber).

---

<a id="docs-readme"></a>

# Dashboard Design References

*Previously: `docs/README.md`*

- [Design system](System_Design.md#docs-design-design-system): colours, type, spacing, components. Implemented as tokens in `frontend/app/globals.css`.
- [Dashboard reference](design/admin-dashboard-overview.png) ([alt](design/admin-dashboard-overview-alt.jpeg)): the visual target for every dashboard.

---

<a id="docs-recreated-landing-images"></a>

# Recreated landing images

*Previously: `docs/Recreated_Landing_Images.md`*

These images supersede the first set described in [Generated landing images](System_Design.md#docs-generated-landing-images). Six reference-guided images were created using the built-in image generation tool. Recovered images in `tmp/original-landing` provided subject, framing and photographic-style references. Generated people are illustrative. Generation does not constitute legal clearance.

### Prompt set

#### hero

Asset `frontend/public/landing/hero-recreated.webp`

Create a new photorealistic website hero inspired by the reference's general subject and framing: a confident middle-aged woman standing at a high desk beside an open laptop, looking toward camera in a bright modern office. Woman on right half, laptop middle-left, generous office space at left. A different fictional woman with shoulder-length dark wavy hair, subtle navy blouse and terracotta cardigan, naturally resting hands. Change office architecture to glass partitions with plants and pale timber, soft natural daylight. Preserve the approachable realistic corporate portrait mood and wide horizontal aspect ratio. Realistic skin texture and hands, no glamour smoothing. No text, logo or watermark. Reference is subject/style guidance, create new person and setting.
+
#### team

Asset `frontend/public/landing/team-recreated.webp`

Create a new realistic wide editorial corporate photograph using reference for subject and atmosphere: exactly two professional women conversing over a laptop and notes at a light wood meeting table. One seated center-left turned toward the other seated right, candid friendly interaction, pen on notepad. Different fictional faces, woman at left with medium-length brown hair and glasses in a sage blouse, woman at right with shoulder-length black hair in navy blazer. Background warm pale brick with subtle glass divider, soft daylight, authentic hands and natural skin, ordinary approachable office photography. Keep the original scene category and broad framing, create a fresh composition and setting. No logo, readable text or watermark.
+
#### upload

Asset `frontend/public/landing/upload-recreated.webp`

Create a photorealistic close-up horizontal photograph of a person's hands writing with a pen on paperwork, the same general subject as reference. Only torso and hands in frame, shallow focus, desk fills lower half, soft cool daylight, restrained realistic office mood. New charcoal-blue cotton shirt with rolled cuffs, different natural hand positions, brushed silver pen, cream sheets on pale walnut desk. Realistic five-finger anatomy, true photographic texture. Preserve the reference's close-up working-hands style while making a new scene. No logo, readable writing or watermark.
+
#### verify

Asset `frontend/public/landing/verify-recreated.webp`

Create a fresh realistic vertical business portrait matching the reference's category and photographic style: a friendly middle-aged woman with short curly hair, smiling naturally at camera, head and upper torso, seated in an office with softly blurred frosted glass background. Completely different fictional face with warm brown skin, dark softly curled bob, ivory textured blazer over muted navy blouse, small earrings, no necklace. Natural daylight, visible skin texture, authentic mature facial features, professional approachable headshot, no plastic smoothing. Keep portrait framing and calm pale teal office colors. New subject and background details. No logo, text or watermark.
+
#### library

Asset `frontend/public/landing/library-recreated.webp`

Create a new realistic wide architectural photograph in the spirit of the reference: a historic dark wood library gallery, tall shelves of aged leather-bound books on the right, a rolling wooden ladder, marble classical portrait busts along the aisle receding into shadow on the left. Oblique perspective with foreground shelf and a nearest bust at center-left. Different architecture, new arrangement and sculpted faces, warm cream and brown book spines, deep blue-black woodwork, soft window light from right, rich photographic detail. Preserve historic library mood and broad composition without recreating the exact location. No readable text or watermark.
+
#### law

Asset `frontend/public/landing/law-recreated.webp`

Create a new realistic horizontal close-up photograph of a bronze Lady Justice statuette holding balanced scales, using the reference for general subject, photographic style and uncluttered framing. Figure on right half, scales reaching toward left, softly blurred light beige stone wall behind. A distinct sculptural design with different facial structure, robe folds, plinth and scale ornamentation; dark aged bronze with subtle warm highlights. Side daylight, realistic metal patina, shallow depth of field, dignified editorial legal image. No papers, books, laptop or other scene replacement. No text, logos or watermark.

---

<a id="docs-generated-landing-images"></a>

# Generated landing images

*Previously: `docs/Generated_Landing_Images.md`*

These six original images were created with the built-in image generation tool for LexScribe. The people and workplaces are illustrative fictional scenes. They replace the previous stock photographs throughout the public pages.

The site serves optimized WebP assets from `frontend/public/landing/`. The files use an `-original` suffix to avoid stale cached stock images.

### Generation prompts

#### hero

Asset `frontend/public/landing/hero-original.webp`

Wide cinematic horizontal photograph for the full-bleed hero of a premium legal transcription website. A beautiful quiet contemporary law office at dusk, walnut table, a single unbranded studio headphone and a neatly clipped transcript on the RIGHT side, tall windows and warm indirect light, deep navy shadows, cream stone and muted brass. The LEFT half should be dark calm architectural negative space for white headline overlay. Editorial architectural photography, sophisticated, grounded, natural surfaces. No text, no logos, no watermarks. Completely original scene, do not reproduce any stock photograph.
+
#### team

Asset `frontend/public/landing/team-original.webp`

Wide horizontal editorial photograph of three fictional legal transcription professionals collaborating around a walnut desk in a modern small legal office. Diverse adults, natural candid expressions, one wearing headphones, reviewing papers together with a laptop. Rich navy clothing, ivory walls, warm brass details, soft window daylight, realistic hands, thoughtful professional atmosphere. Composition works in wide and square crops. No readable text or logos or watermarks. Original scene, not based on a stock photo.
+
#### upload

Asset `frontend/public/landing/upload-original.webp`

Wide horizontal premium editorial still life for confidential audio upload. Close view of a modern unbranded laptop on a walnut legal office desk, soft abstract blue audio waveform on screen with no letters or numbers, professional black headphones beside a slim paper folder. Cream stone background, warm daylight, deep navy and subtle brass, photographic realism, simple clean framing. No text, logos or watermark. Original scene.
+
#### verify

Asset `frontend/public/landing/verify-original.webp`

Wide horizontal close editorial photograph of a fictional female legal transcriber listening intently through professional over-ear headphones, reading a transcript next to an unbranded laptop, hands resting naturally on desk. Modern quiet workspace with ivory and navy palette, warm walnut, side-window light, authentic focus, shallow depth of field, no readable text, logos or watermark. Original composition.
+
#### library

Asset `frontend/public/landing/library-original.webp`

Wide horizontal atmospheric architectural photograph of an elegant private legal reference library, richly textured dark walnut shelves with plain unlettered bound volumes, a cream stone worktable with neatly organized paper folders and a subtle brass reading lamp. Navy shadows and warm amber light, calm precise symmetrical rhythm, expensive restrained editorial look. No readable titles, no text, no logo, no watermark. Entirely original room.
+
#### law

Asset `frontend/public/landing/law-original.webp`

Wide horizontal premium editorial photograph of a finished legal transcript packet, neatly clipped unlettered cream pages in a navy document folder, on a walnut desk with a subtle out-of-focus brass balance scale behind it, warm side light across textured paper, clean sophisticated composition, ivory navy and muted gold, shallow depth of field. No readable text, no logos, no watermark. Original composition.
