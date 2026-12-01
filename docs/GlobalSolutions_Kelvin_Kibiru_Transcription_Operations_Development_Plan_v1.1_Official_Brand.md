# GlobalSolutions Kelvin Kibiru Transcription Operations Development Plan v1.1 Official Brand

> Converted from [`originals/GlobalSolutions_Kelvin_Kibiru_Transcription_Operations_Development_Plan_v1.1_Official_Brand.pdf`](originals/GlobalSolutions_Kelvin_Kibiru_Transcription_Operations_Development_Plan_v1.1_Official_Brand.pdf). Multi-column tables are kept as preformatted text. The PDF is authoritative.

TRANSCRIPTION OPERATIONS / INTERNAL

GLOBALSOLUTIONS / STRATEGIC OPERATIONS SERIES

TRANSCRIPTION
OPERATIONS ENGINE

GS Deck workforce infrastructure -- development and delivery plan

Kelvin Kibiru | Workforce Management & Quality Assurance

Prepared for GlobalSolutions management and the integrated development team.

WORKSTREAM A
DOCUMENT VERSION 1.1 / OFFICIAL GLOBALSOLUTIONS BRANDING
ISSUED 17 November 2026
STATUS Developer briefing · decisions and open dependencies identified
RELATED WORKSTREAMS Kelvin Ndungu (client platform) · Desmond (architecture)

Professional Support. Structured Operations. Human Quality.

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 1

TRANSCRIPTION OPERATIONS / INTERNAL

EXECUTIVE MANDATE

The assignment in one page

Convert the existing GS Deck workforce system into a controlled transcription production engine while
preserving its ability to support GlobalSolutions' other business lines. This is an adaptation-and-
integration project, not a replacement platform.

DESIRED OUTCOME

A secure, measurable, auditable workflow that receives a paid client order from Kelvin Ndungu's
platform, allocates authorised workers, produces and verifies a Texas-formatted transcript, returns
approved deliverables, and calculates monthly worker earnings with the agreed dispute retention.

```text
Accountability            Baseline decision
```

Product owner / delivery
```text
Client-side integration   Kelvin Kibiru -- workforce operations and transcription workflow
```

Architecture oversight
```text
Client billing            Kelvin Ndungu -- enquiries, client quotations, invoice and payment, client
AI support                delivery
```

Production standards
```text
QA and training           Desmond -- shared data model, API contracts, security architecture and
Worker settlement         release coordination
```

Per-page pricing only; page-count estimate is predictive, not a guaranteed
final count

AI ON/OFF per order; off means no automatic external AI/audio submission

Texas-specific formatting templates; work validated against the client's
authorised purpose

Four-category, 100-point scoring model; 15-minute pre-shift assessment

Monthly payroll; 5% of eligible earnings retained for seven days pending
acceptance/disputes

Scope boundaries

In scope. Workforce identity, screening and competence; assignment routing; secure audio workspace;
AI draft toggle; editing and redaction; document generation; independent QA; rework; quality scores;
times and capacity metrics; worker ledger; dashboards and client-system callbacks.
Out of scope for Kibiru. Public marketing website, prospecting, client invoice checkout, Stripe
configuration, social media and external sales CRM. These belong to the client-facing workstream unless
explicitly delegated.
Service restriction. The initial product supports authorised unofficial/reference transcription,
proofreading and subcontract work. Official filing or certified court records require a separately
approved legal and credential pathway; no automatic certification is implied.

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 2

TRANSCRIPTION OPERATIONS / INTERNAL

Document map

## 1 Business rules · 2 Platform reuse · 3 Operational workflow · 4 AI and workspace · 5 Texas

formatting · 6 Quality and training · 7 Allocation and shifts · 8 Finance · 9 Integrations and data ·
10 Security · 11 Dashboards · 12 Delivery phases · 13 Acceptance tests · 14 Risks and decisions ·
Appendix: standards and definitions.

## 01 Confirmed rules and controlled assumptions

```text
Rule                  Required system behaviour                                                Status

Page-based            Billable page is the pricing unit; page definition follows the selected  CONFIRMED
commercial model      contractual transcript template.

AI transcription      Admin-controlled mode, per order; workers verify AI drafts when          CONFIRMED
```

ON, transcribe manually when OFF.

```text
Worker specialism     Redaction, timestamps, speaker ID, transcript fidelity, punctuation      CONFIRMED
```

and approved TX formatting.

```text
Pre-shift gate        Mandatory 15-minute assessment with a recorded pass/fail result. CONFIRMED

Quality score         Single comparable internal 100-point measure; independent QA             CONFIRMED
```

before every delivery.

```text
Worker payment        Monthly disbursement; 5% retained for 7 days after delivery              CONFIRMED
```

subject to acceptance/dispute process.

```text
25% worker share      Illustrative commercial starting model in screenshots; must remain       PROPOSED
```

configurable.

```text
Specific client page  Screenshot tiers are illustrative and require commercial sign-off.       PROPOSED
```

rates

BUILD PRINCIPLE

Configuration should encode settled business rules; pricing, tier thresholds, vendor charges and
retention accounting must be adjustable by an authorised administrator without code changes,
subject to audit.

## 02 Reuse-first system adaptation

Retain reusable GS Deck infrastructure and extend it with a transcription-specific module. Do not
overwrite the existing hourly workstream or worker histories.

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 3

TRANSCRIPTION OPERATIONS / INTERNAL

```text
Existing capability     Action              Transcription adaptation

Worker profiles and     RETAIN +            Competency passport; TX terminology, formatting and
onboarding              EXTEND              redaction eligibility

Hours/session tracking  RETAIN + ADD        Continue time data for operational efficiency; introduce per-
```

page production ledger

```text
Assignment and claim    EXTEND              Skill-based routing, deadlines, transcript mode and conflict
queue                                       prevention

Quality dashboards      EXTEND              Legal error taxonomy, audit samples, 100-point rubric and
```

trend views

```text
Training/assessments    EXTEND              15-minute pre-shift test, track attempts, results and version of
```

assessment

```text
Administrative command  INTEGRATE           Client order events, escalation console, SLA queue, approval
centre                                      and audit

Payroll control panel   EXTEND              Monthly settlement ledger, 5% seven-day retention, FX,
```

reconciliation

Technical separation

Shared business entities: client order ID, project ID, delivery version, template ID, pricing page
count, internal worker assignment and payout batch ID.

GS Deck owns operational worker data and assignment lifecycle. The client platform owns
enquiries, invoices, payment status and customer interactions.

Desmond validates the shared authentication, access, webhook signature, storage and data contract
decisions before parallel development.

## 03 End-to-end operational workflow

State machine

```text
State                   Owner / trigger     Exit condition

ORDER_RECEIVED          Client platform     Payment/production authorisation confirmed
```

integration event

```text
INTAKE_REVIEW           Operations lead     Audio access, permitted use, brief, template and page
```

estimate accepted

```text
ELIGIBILITY_CHECK       GS Deck             Skills, region/data permissions, 15-min gate and
```

capacity verified

```text
ASSIGNED                Ops approval or     Worker accepts scope and deadline
```

controlled routing

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 4

TRANSCRIPTION OPERATIONS / INTERNAL

```text
State               Owner / trigger   Exit condition
DRAFT_IN_PROGRESS   Worker
```

Manual initial draft or authorised AI draft prepared
```text
VERIFICATION        Worker
```

Full playback verification,
```text
INDEPENDENT_QA      Reviewer          speaker/timestamp/redaction and formatting
```

completed
```text
REWORK_REQUIRED     Reviewer  worker
```

QA decision and structured evidence recorded
APPROVED_FOR_DELIV  QA lead
```text
ERY                                   Corrected revision resubmitted and rechecked
```

DELIVERED / ACCEPTED Client platform  Verified page count and signed-off final artefacts
frozen
SETTLEMENT_ELIGIBLE Finance job
Delivery receipt and acceptance/dispute status
returned

7-day retention and dispute checks satisfied; monthly
payroll

SEPARATION OF DUTIES

The worker who performs first-pass transcription may not approve their own final QA. Every
delivery needs the reviewer identity, decision, time and version ID.

Exception branches

Poor recording or unintelligible segment  mark with timestamp, add query, pause or reprice only
after authorised management/client action.

Uncertain speaker identity  explicitly flag for reviewer, never guess from context.
Uncertain redaction authority  escalate to authorised reviewer/client; preserve original evidence

in restricted storage.
Missed acceptance gate or unapproved AI use  block delivery and create a logged escalation.

## 04 AI assistance and transcription workspace

AI ON: verifier and formatter specialist

An authorised AI service may generate a working draft. The worker verifies the recording in full and
corrects all omissions, hallucinated words, names, legal terminology, speaker attribution, timestamp
drift, punctuation and applicable formatting. Redactions are applied only under the approved
instructions. AI is an internal tool, never a basis for representing a transcript as officially certified.

AI OFF: full manual production

The worker creates the transcript directly from audio and completes the same verification, speaker,
timestamp, redaction and formatting stages. No AI API call, background transcription or AI-based audio
analysis may occur on an AI-OFF job.

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 5

TRANSCRIPTION OPERATIONS / INTERNAL

```text
Workspace function      Minimum requirement
```

Audio player
```text
Segment editor          Play/pause, configurable speed, rewind/skip, keyboard shortcuts; optional
Redaction               permitted noise processing
```

Version control
```text
Glossary                Timestamp-linked editable blocks, speaker tags, uncertainty annotations and
Export                  provenance
```

Audit
Explicit authorised category, reviewer approval and redacted/unredacted access
boundaries

Original (where applicable), working draft, revisions, QA-approved final; full
change history

Per-case and jurisdiction terminology; controlled version and worker access

TX template-driven DOCX/PDF as required; deterministic page count and document
checksum

Assignment changes, AI invocation, downloads, edits, reviews and final delivery
events

AI processing requirements

Default to AI OFF for orders lacking clear permission to use the selected external provider or where
client restrictions prohibit it.

Do not allow use of personal AI accounts or consumer applications outside the approved processing
route.

Record model/provider, authorisation, processing time, output version and processing cost when AI
is ON.

Do not retain audio/prompts for provider model training where not explicitly agreed and properly
authorised; verify vendor contract and settings.

## 05 Texas-specific formatting and transcript integrity

The initial formatting profile is Texas. It must be configurable by proceeding type, assignment contract
and client-requested deliverable. A private/reference transcript must not be mislabeled as an official
court record.

Texas-format validator  Minimum validation rule

```text
Page model              8.5 · 11 in, court-appropriate fixed layout, 25 numbered double-spaced lines
```

per full page where the Uniform Format Manual applies

```text
Pagination              Correct numbering, format box / marginal lines and approved layout settings

Speech integrity        Verbatim record; do not "clean up" a witness's grammar or alter substance of
```

testimony

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 6

TRANSCRIPTION OPERATIONS / INTERNAL

```text
Texas-format validator         Minimum validation rule
```

Speaker / Q&A
```text
Time stamp                     Correct speaker identification, Q. / A. tabs, parentheticals and examination
Redaction                      sections
```

Content sections
Optional in Texas manual; include when contract requires, in permitted
position

Use only contractually authorised approach, with audit evidence and reviewer
approval

Title, appearances, indexes, exhibits and certification pages only when required
and authorised for the specific output

SOURCE-CONTROLLED SPECIFICATION

The Texas Judicial Branch Uniform Format Manual, sections 2.1-2.19 and 3.13-3.22, is the
authoritative baseline for applicable TX record formatting. Its 25-line requirement replaces the
screenshots' 15-line assumption. The contract/template governs what counts as a billable page; do
not substitute an arbitrary 250-words-per-page equivalence.

## 06 Quality architecture: one transparent score

Use one 100-point rubric for every job. A single measure should support ranking across the workforce
while the system separately records mode, job complexity, page count, reviewer and source-audio
difficulty to avoid misleading comparisons.

```text
Dimension                      Weight Evidence / measurable standard

Critical content accuracy      40%  Missing or invented words, speaker identity, inappropriate
```

redaction, material mishearing and timestamp reliability

```text
Texas format and compliance 25%     Correct page/line structure, Q&A, headings, punctuation
```

conventions and instructed deliverable sections

```text
Source verification and        20%  Systematic playback verification and resolved flags; AI-draft
correction                          correction in ON mode or equivalent fidelity check in OFF
```

mode

Revision / first-pass quality  15%  Client- or reviewer-confirmed avoidable rework, recurrence,
and first-pass acceptance

Scoring mechanics

For each assessed job, the reviewer records a 0-100 subscore for each dimension using an agreed
severity guide. Final job score = 0.40 · accuracy + 0.25 · formatting + 0.20 · verification + 0.15 · first-

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 7

TRANSCRIPTION OPERATIONS / INTERNAL

pass quality. Worker quality index = arithmetic mean of the most recent ten eligible reviewed jobs,
recalculated weekly. Incomplete evidence receives an explicit "not scored" status, not an assumed zero.

Critical errors override the mathematical aggregate: material invented or omitted testimony,
misattributed testimony or unauthorised redaction must block release until resolved, regardless of the
score. Define error denominators, tolerance and reviewer adjudication in the QA handbook.

Worker tier proposal (management to approve)

```text
Tier           Illustrative quality  Routing rule
```

index

```text
S              95-100                Eligible for complex work; review and mentor assignments if
```

separately accredited internally

```text
A              90-94.99              Standard preferred allocation

B              80-89.99              Routine work with enhanced reviewer oversight

C              Below 80              Supervised allocation, retraining or temporary pause pending
```

review

Provisional Fewer than 3 scored jobs No independent high-risk work; supervised onboarding

Do not automatically downgrade workers solely on a low sample size, unusually complex assignments
or disputed reviewer findings. Manual overrides require the QA lead and operations manager, with a
reason and audit trail.

## 07 QA controls and escalation

Mandatory four-stage gate

```text
Gate           Checkpoint                                     Evidence stored

G1 · Prepared  Recording and instructions available; AI       Source checksum, order brief,
```

setting authorised; worker eligibility passed  assessment result

```text
G2 · Verified  Worker plays and checks all material;          Edited segments, flagged intervals,
               resolves or flags uncertainty                  worker declaration

G3 · Reviewed  Independent reviewer evaluates transcript      Rubric, findings, reviewer identity,
               and redaction decisions                        rework tickets

G4 · Released  QA lead authorises approved export and final   Approved version/hash, signed release,
               page count                                     delivered status
```

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 8

TRANSCRIPTION OPERATIONS / INTERNAL

```text
Error severity   Examples                                               Response

   Class         Fabricated or missing material testimony; wrong        Block release, immediate recheck
   Critical      speaker; unauthorised redaction; sensitive disclosure  and QA lead sign-off

   Major         Repeated incorrect legal terminology; substantive      Mandatory correction and
   Minor         timestamp failure; wrong transcript structure          reassessment
```

Non-substantive typography or fixable layout defect Correct before release; track trend

100% of client-facing files receive independent QA before delivery; automate detection of layout
issues but retain human content approval.

Record reviewer agreement/disagreement, rework count, error category and remediation to
support calibration.

Provide a structured escalation route: worker  reviewer  QA lead  operations manager.

## 08 Training, testing and eligibility

Workers' prior audio-transcription experience is a useful foundation, but does not itself establish
jurisdictional competence or externally recognised credentials. GS Deck should issue accurate internal
completion records and competency badges with clearly identified issuer and assessment scope.

```text
Module                     Core content                                 Eligibility evidence

Texas transcription        Page/line layout, Q&A, speaker and verbatim  Template exercise + human-
standards                  testimony rules                              scored sample

Audio fidelity and         Consecutive speakers, overlaps, uncertain    Listening practical and
speaker ID                 passages and timestamps                      speaker-audit accuracy

Redaction and              Authority, permitted categories, restricted  Scenario assessment and NDA
confidentiality            documents and escalation                     completion

AI verification            Hallucination detection, terminology         AI ON practical and
```

corrections, complete playback verification  documented corrections

```text
SOPs and secure            File permissions, incident reporting, no     Policy acknowledgement and
handling                   unauthorised downloads or AI apps            practical review
```

15-minute pre-shift assessment

The worker completes a 15-minute, time-boxed assessment before beginning an authorised shift.
Questions are drawn from the applicable assignment glossary and current rubric version. The system
stores attempt, time, score, pass threshold and remediation prompt. Proposed pass threshold is 90%,
subject to management calibration after pilot data.

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 9

TRANSCRIPTION OPERATIONS / INTERNAL

A failed assessment blocks new production assignment acceptance and enables retake only under the
agreed policy; existing approved work is handed to management for disposition. Do not grant false
external certifications.

## 09 Allocation, shifts and workforce control

Recommended routing should rank eligible workers according to validated skill, approved access, live
capacity, recent quality, conflict flags and job complexity. Management must be able to approve or
override routes with a mandatory reason.

```text
Routing input             Rule / operational purpose
```

Jurisdiction eligibility  TX-trained and current assessment passed

```text
Task specialisation       Manual transcription, AI verification, redaction, high-complexity
```

testimony, independent QA

```text
Worker score and tier     Preferred S/A workers, but quality standards and experience must fit the
```

actual task

```text
Capacity                  Active page workload, predicted production time, availability and
```

turnaround buffer

```text
Regional and client       Restrict assignments requiring authorised location, privacy terms or
restrictions              particular personnel
```

Conflict and segregation  No self-review, incompatible roles or prohibited client direct contact

Shift coverage

Design configurable overlapping shifts for US Eastern, Central and Pacific demand; do not hard-code
EST because US daylight-saving time changes. Store all system timestamps in UTC and display local time
zones correctly. Require 15-minute pre-shift checks and structured handover notes for cross-shift
assignments.
Measure completed billable pages and work effort separately. A worker who processes difficult audio
may complete fewer pages without delivering lower-quality work; these metrics must not be conflated.

## 10 Per-page production economics and settlement

Billable pages and quote reconciliation

Kelvin Ndungu's portal will issue an estimated page-count range from audio duration and recording
characteristics. GS Deck receives the estimate, selected Texas template and agreed charge/cap, then
returns actual approved billable pages, evidence of complexity and final delivery version. A change
exceeding the authorised cap must trigger client approval before incurring extra charges.

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 10

```text
Data exchange                   Source of truth                  TRANSCRIPTION OPERATIONS / INTERNAL
```

Client platform
```text
Estimated page range, per-page  GS Deck          Use
rate, cap                       GS Deck          Authorised commercial scope at intake
```

Client platform
```text
Actual template-generated page                   Final page reconciliation
count                                            Forecast-calibration dataset; no unnecessary
```

client personal data
```text
Volume/complexity and AI-mode                    Reconcile worker payment and order status
```

metadata

Approved final charge and
payment state

Worker earnings ledger

The worker-share rate is configurable; 25% is an illustrative starting assumption from the submitted
screenshots, not a signed-off net margin. Independent QA, AI charges, banking/FX, refunds and
company overheads are separate cost entries. Payroll is monthly.

ILLUSTRATIVE EXAMPLE · NOT AN APPROVED PRICE CARD

100 billable pages · $1.25 = $125 client invoice. At a 25% worker share, the gross worker allocation
is $31.25. A 5% temporary retention of that allocation is $1.56 (rounded), with $29.69 classified as
not subject to the temporary hold. The platform retains $93.75 before QA, AI, payment, FX and other
operating costs. This is not 75% net profit.

Seven-day hold and monthly payout logic

At delivered_at, record worker earnings, 5% retained portion and retention_release_at =
delivered_at + 7 calendar days; do not disburse the hold immediately.

Release the retained balance to payable status after the seven-day window only when
acceptance/dispute conditions are satisfied; unresolved disputes move to a reviewed exception
state, not indefinite silent withholding.

At the monthly payroll cut-off, calculate all payable items, held items, approved adjustments and
realised FX/remittance fees; retain auditable original USD amounts and local currency conversion
evidence.

Contractor agreements must describe the hold, dispute procedure, payment cycle and any
deductions and must be reviewed for relevant legal compliance before launch.

## 11 System contracts, roles and audit data

Shared integration contract

Desmond should approve a single stable schema for order, transcript, assessment, delivery and
payment identities before either developer integrates. GS Deck must validate every inbound
payment/authorisation event against the authenticated server-to-server source; it must never infer
payment status from a browser redirect alone.

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 11

TRANSCRIPTION OPERATIONS / INTERNAL

```text
Event / endpoint         Publisher              Required payload
order.authorised         consumer
assignment.updated                              order_id, client policy flags, deadline, TX template_id,
qa.approved              Client platform  GS    quote and authorised cap
delivery.confirmed       Deck
dispute.opened / closed                         assignment_id, worker_id, status, version, expected
payout.eligible          GS Deck  internal      completion
```

events
order_id, final_version_id, exact billable_pages, QA
```text
                         GS Deck  client        status
```

platform
order_id, delivered_at, acknowledgement and any
```text
                         Client platform  GS    dispute
```

Deck
case ID, state, permitted revision scope and settlement
```text
                         Client platform  GS    impact

                         Deck                   worker ledger ID, release date, payable currency and
```

approval
GS Deck
finance/admin

Minimum entity inventory

orders; audio_assets; processing_authorisations; transcript_versions; segments; speaker_labels;
redaction_events; template_versions; worker_profiles; competency_assessments; assignments;
qa_reviews; critical_issues; revision_requests; quote_estimates; actual_page_counts; settlement_ledger;
payout_batches; dispute_holds; access_audit_logs.

Role-based permission model

```text
Role           May access                                 Must not access

Transcriber    Assigned recording, allowed glossary, own  Other clients' recordings, client contact
               draft and feedback                         details, payment credentials, QA approval

Reviewer       Assigned recording, working and            Approve own transcription, access payment
               comparison versions, rubric                credentials

QA lead        QA queues, override requests, audit        Change client payment history without
               sample and approvals                       finance role

Ops manager    Assignment queues, SLA, eligibility and    Unauthorised sealed material or private
               escalation                                 financial instruments

Finance admin  Approved earnings, holds, payout and FX    Audio/text content unless separately
               records                                    authorised

System admin   Configuration, monitoring, authorised      Routine content inspection without explicit
               access-grant controls                      need and audit
```

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 12

TRANSCRIPTION OPERATIONS / INTERNAL

## 12 Security, privacy and integrity requirements

Legal recordings may contain personal, privileged or sealed information. Security must be validated
before real client material enters the system. US-facing branding must not be used to misrepresent the
actual worker location or confidentiality practices.

Private object storage, encryption in transit and at rest, restricted short-lived access links, anti-
malware checks and file-integrity hashes.

Role-based permissions and MFA for privileged roles; prevent cross-tenant/file access and insecure
direct object references.

Separate redacted and unredacted versions with explicit access policy; never overwrite the original
audio or audit history.

Maintain access logs, download actions, admin overrides, AI provider calls, QA decisions and
retention/purge events.

Restrict cross-border processing to clients whose agreements permit the intended storage,
subcontractor locations and processing tools.

Document data retention and verified deletion; use a client/agreement-based schedule rather than
promising a fixed 30 days without approval.

Plan secure incident response: contain, preserve evidence, notify responsible parties under the
applicable contract/law, record remediation.

## 13 Management dashboard: daily operating cockpit

```text
View                Required metrics                                   Management action

Production queue    Unassigned jobs, complexity, deadline/SLA and      Approve/override routing;
                    eligible capacity                                  rebalance
```

Quality exceptions  Critical errors, rework by reason, pending QA and  Reassign, approve correction,
```text
                    reviewer ageing                                    retrain

Worker competence   Quality index, last 10 jobs, assessment validity,  Promote, supervise, pause or
                    specialist skills                                  assign training

Throughput & AI     Pages, effective hours, AI ON/OFF comparison,      Capacity planning; evaluate AI
impact              reviewer time, first-pass acceptance               economics

Finance & holds     Approved pages, worker earnings, 5% held, release  Approve monthly settlements
```

dates, disputed values, FX

```text
Forecast learning   Estimated versus actual pages by length, speakers  Share calibration feedback
                    and template                                       with client estimator
```

Suggested operational alerts: impending SLA breach; unexpected page variance; worker permission
failure; AI-off processing attempt; critical redaction issue; aged QA queue; unapproved hold release;
repeated correction trend.

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 13

TRANSCRIPTION OPERATIONS / INTERNAL

## 14 Delivery plan and development gates

```text
Phase           Work package                                       Exit evidence

0 -- Technical  Inspect GS Deck codebase and existing entities;    Architecture map, reuse/retire decision
audit           confirm deployment, storage, authentication        and approved schema
```

and reusable functions

```text
1 --            Order intake, template selection, AI toggle,       Manual and AI-on sample job can reach
Production      player/editor, assignment state transitions        draft/verification
```

core

```text
2 -- Quality    Rubric, independent reviewer, critical gates,      Sample jobs cannot bypass QA; valid
engine          versions, TX format validation                     structured assessment history

3 --            Training gate, routing, shifts, page ledger,       Eligible worker allocation and correct
Workforce &     monthly payroll and 7-day hold                     payout calculations
```

finance

```text
4 -- End-to-    Client events, accepted billable pages, statuses,  Full mocked and sandbox flow across both
end             dispute notifications and audit logs               platforms
```

integration

```text
5 --            Synthetic/licensed recordings, operations team     Go/no-go signed by Ops, Desmond and
Controlled      calibration, security and incident testing         both Kelvins
```

pilot

Delivery governance

Use a shared issue tracker with owner, acceptance criteria, test evidence, code review, staging link and
dependency per feature. Weekly design reviews should address API compatibility, workflow
demonstrations and operational feedback. Release of a new workflow to live clients requires
management acceptance and rollback capability.

## 15 Developer acceptance tests

```text
Test                    Required result

AT-01 AI OFF enforced   No AI draft/provider event created; worker can complete a fully manual job
```

AT-02 AI ON authorised  Provider permission stored; output version tracked; worker verification and
human QA remain mandatory

```text
AT-03 TX formatting     Applicable full pages show required 25 lines and pagination; content remains
```

verbatim

```text
AT-04 QA segregation    Transcriber cannot approve own final file; critical flagged item blocks release
```

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 14

TRANSCRIPTION OPERATIONS / INTERNAL

```text
Test                       Required result

AT-05 Pre-shift rule       Unpassed 15-minute assessment prevents new assignment acceptance; retake
```

audit preserved

```text
AT-06 Comparable scoring   Same scored rubric works for AI/manual jobs; recent 10-job index
```

reproducible

AT-07 Page reconciliation  Final billable count maps to the selected template; over-cap charges require
approval

```text
AT-08 Monthly settlement   5% hold and 7-day release, open dispute, FX and next payroll treatment
```

reconcile

```text
AT-09 Permissions          Worker cannot retrieve another worker/client file or see unnecessary client
```

contacts

```text
AT-10 Idempotent           Duplicate signed webhook does not duplicate order, payout or delivery event
```

integration

AT-11 Audit and rollback All overrides logged; final version reconstructible and recoverable

AT-12 Cross-shift handover Timezone conversion, handover ownership and SLA timers remain consistent

## 16 Developer ownership and open decisions

RACI-lite ownership

```text
Deliverable                       Accountable           Consulted / dependency
```

Desmond, operations manager, QA
```text
GS Deck worker module and QA      Kelvin Kibiru         lead
```

Kelvin Kibiru, Desmond
```text
Order, quote and customer portal  Kelvin Ndungu         Both Kelvins; management signs off
```

Kelvin Kibiru; qualified TX
```text
Shared schema, access controls, APIs Desmond            transcription adviser
```

Kelvin Kibiru; legal adviser
```text
Texas template and evaluation     Operations + QA lead
rubric                                                  Desmond, Kibiru, Ndungu, QA lead
```

Worker rates and hold agreements  Management / finance

```text
Pilot release decision            GlobalSolutions
```

management

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 15

TRANSCRIPTION OPERATIONS / INTERNAL

Decisions still requiring explicit approval

Exact per-page customer price card, complexity surcharges and definition of chargeable
administrative pages.

Whether the proposed worker share starts at 25%; independent reviewer compensation and
minimum fair worker earning thresholds.

Quality tier cut-offs, assessment pass mark and the critical-error denominator used across all
workers.

Approved AI vendor(s), data processing conditions and which clients allow AI-assisted production.
Commercially authorised transcript types: unofficial/reference only at launch; separate

official/certified pathway.
Legal contractual drafting for monthly payment, seven-day 5% hold and dispute release

mechanism.
Official GlobalSolutions logo file and final brand identity sign-off before external distribution.

DEFINITION OF DONE

Phase 1 is complete only when a complete test order moves from client authorisation through
worker allocation, optional AI draft, human editing, independent QA, page reconciliation, secure
client delivery and correct worker settlement, with end-to-end auditability.

A Appendix: source basis and standards

Source basis: management instructions in the current project and the 13 screenshots supplied for Kelvin
Kibiru (GS Deck upgrade, management system, performance rubric, pricing, payroll, AI QA and Texas
training resources). The document distinguishes confirmed operating decisions from proposed
assumptions.

Texas Judicial Branch. Uniform Format Manual for Texas Reporters' Records. Applicable provisions
include 2.1-2.19 (page formatting), 3.13-3.16 (punctuation, struck testimony and verbatim speech), 3.22
(speaker identification).

https://www.txcourts.gov/jbcc/court-reporters-certification/statutes-rules-and-resources-for-court-reporters-firms/uniform-format-manual/

Texas Judicial Branch. Court Reporters Certification: Statutes, Rules, and Resources (official reference
portal).

https://www.txcourts.gov/jbcc/court-reporters-certification/statutes-rules-and-resources-for-court-reporters-firms/

American Bar Association. Formal Opinion 512 (2024): ethics guidance on generative AI including
confidentiality and supervision obligations for legal practitioners. Applicability depends on legal-client
circumstances.

https://www.americanbar.org/content/aba-cms-dotorg/en/news/abanews/aba-news-archives/2024/07/aba-issues-first-ethics-guidance-ai-
tools/

Working glossary

```text
Term           Meaning in this plan
```

Billable page  Chargeable page as determined under the selected client-approved template and
pricing policy

```text
QA gate        A mandatory verified condition before a workflow can advance
```

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 16

TRANSCRIPTION OPERATIONS / INTERNAL

```text
Term                 Meaning in this plan
```

AI ON/OFF
Source verification  Recorded authorisation of AI draft production, controlled per assignment
SLA
```text
Hold / retention     Complete human checking of audio against text, with uncertainties explicitly
```

flagged
Official record
Agreed turnaround deadline and operational service commitment

Temporary 5% portion of worker earnings subject to seven-day acceptance and
dispute process

Court/authorised transcript requiring separate statutory, certification or approval
pathways

Pilot release readiness and handover

Before handover, Kelvin Kibiru should demonstrate one complete AI-assisted job and one complete
manual job using synthetic or expressly authorised recordings. The demonstrations must show source-
audio verification, independent QA, correct billable-page counts, controlled client handoff and an
auditable monthly remuneration entry.

```text
Handover evidence                                                          Acceptance authority

Repository, environment variables inventory and deployment instructions    Desmond -- technical
```

ownership

```text
Database schema, order/QA/ledger APIs and event retry behaviour            Desmond + Kelvin Ndungu
```

Training guide, TX template, 15-minute assessment rubric and sample files  GlobalSolutions operations /
QA lead

```text
Security test evidence, backup/restore proof, access audit and incident    Desmond + operations
procedure                                                                  manager

Quality scoring demonstration, reviewer calibration and tier audit         QA lead + Kelvin Kibiru

Payroll worked examples, hold-release report and exception approval        Management / finance
```

path

Launch gate: management signs off after a controlled pilot demonstrates reproducible quality, an acceptable workload per page, client-approved
security and functioning financial reconciliation. No external promise about certification, US staffing or security controls may exceed the
evidence actually available.

CONFIDENTIAL | DEVELOPMENT SPECIFICATION | 17 NOVEMBER 2026 · 17

