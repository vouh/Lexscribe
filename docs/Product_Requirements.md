# LexScribe Product Requirements

Business rules, functional requirements, implementation status, transcription operations, and transcript formats.

This is an internal project document. It preserves the original sections, including earlier plans and versions. Where earlier requirements conflict with later product decisions, follow the current decisions recorded in [Functional specification integration audit](Product_Requirements.md#docs-functional-specification-integration-audit).

AI and other internal implementation details must never be mentioned to clients, on the public site, or in the client dashboard.

## Documentation

- [Operations document gap review and prioritised implementation queue](Operations_Document_Review.md) — Social Ops acquisition, training gaps, draft-policy conflicts and private resource content from the supplied December 2026 documents. Planned items are not completed features.
- [LexScribe Product Requirements](Product_Requirements.md)
- [LexScribe System Design](System_Design.md)
- [LexScribe Development and Operations](Development_and_Operations.md)

### Formal documents

- [Formal Requirements and Operations](formal/Formal_Requirements_and_Operations.pdf)
- [Formal System Design](formal/Formal_System_Design.pdf)
- [Formal Transcript Templates and Examples](formal/Formal_Transcript_Templates_and_Examples.pdf)

## Contents

- [Functional specification integration audit](#docs-functional-specification-integration-audit)
- [Legal Transcription Platform — Functional Specification](#docs-functional-specification-for-developer-use)
- [GlobalSolutions Shared Functional Addendum KelvinK KelvinN v1.0](#docs-globalsolutions-shared-functional-addendum-kelvink-kelvinn-v1-0)
- [Shared Functional Addendum — Implementation Guide](#docs-shared-functional-addendum-implementation-guide)
- [GlobalSolutions Kelvin Kibiru Transcription Operations Development Plan v1.1 Official Brand](#docs-globalsolutions-kelvin-kibiru-transcription-operations-development-plan-v1-1-official-brand)
- [Transcript Template Catalog](#docs-formal-transcript-template-catalog)
- [Transcript Format Examples](#docs-formal-transcript-format-examples)

---

<a id="docs-functional-specification-integration-audit"></a>

# Functional specification integration audit

*Previously: `docs/Functional_Specification_Integration_Audit.md`*

Reviewed 2026-12-27 against [Legal Transcription Platform — Functional Specification](Product_Requirements.md#docs-functional-specification-for-developer-use) and the later product decisions in this project conversation.

The application now connects client intake, quotations, private upload authorization, scanning and measured duration, payment confirmation, admin intake approval, worker eligibility, assignments and claims, editing, independent QA, optional redaction, final approval, frozen delivery files, revisions and payroll records. This is an implementation review with automated integration evidence. It is not a declaration that live external services, infrastructure controls, document layouts or legal policies have been approved.

### Governing product decisions

| Original specification | Current authorized implementation |
|---|---|
| Signed CSR/court-approved transcripts | Unsigned reference delivery by default. A client can ask for certification on a court order and an admin confirms it. An independent certifier with a verified, unexpired credential signs after QA. Nothing can be issued until a super admin saves the approved wording for that certificate type. Plain verbatim is never certified. |
| Fixed example client base rate | Administrator configures the USD rate per audio minute. Tier multipliers and surcharges are returned from the backend to the public estimator. |
| Automatic 25%/5%/10%/60% allocation | Deferred by the product owner. Worker pay comes from the administrator's task amount and currency. No percentage wage split is applied. |
| AI-assisted production | Off by default and never shown to clients (product owner, 2026-12-27). An admin allows it per order when client permission is on file, on top of the global and worker controls. Every draft remains subject to human verification and independent QA. |
| Retention/deletion policy | Product owner confirmed on 2026-12-27 to keep automatic deletion disabled for now. Originals and approved versions remain retained. Rules and legal holds can be set up; the daily job only lists what would be removed. |
| Expert pay tiers | Removed on 2026-12-29. Pay is agreed on each task. Skill levels (Provisional to Specialist) are separate and stay. |
| Sales and social team | Leads, follow-ups, sign-up links, content approval, rota, research and acquisition reports are built. Social team pay and the first-ten bonus are out of scope. |
| Monthly settlement | A calendar month is closed, approved by a second person and paid as one batch. Rates and fees are entered by an admin. |

### Requirement coverage

“Integrated” means the UI and API are connected and the behavior is implemented. External service configuration and final customer acceptance are separate requirements.

| Spec section / requirement | Implementation and evidence | Status |
|---|---|---|
| 1–3 Texas scope, three formats, transcription and standalone proofreading | Saved intake restricts jurisdiction to Texas; UFM/federal/plain formats resolve to B1–B5 templates. Proofreading imports a scanned client PDF/DOCX as an unverified draft, then uses the proofreading and final-release flow. | Integrated; layouts require client acceptance |
| 2 True/clean verbatim | Court intake requires true verbatim. Business work can select clean mode. Controlled actions and stricken material stay in the working record. | Integrated |
| 2 Tagging, index, original and derived copy | Complete selected-span tags, affirmative empty index, page/line harvesting, approved policy and source hash, character-for-character X masking; the original text remains intact. | Integrated |
| 4 Service menu, scope and QA explanation | Public format/workflow/confidentiality/delivery pages, unsigned launch messaging and watermarked fictional PDF samples. | Integrated |
| 4 Instant estimate | Public pricing exposes the admin base rate and backend quote rules. Estimator and saved quote share those rules. No worker wages are exposed. Unconfigured pricing cannot silently produce a fallback price. | Integrated |
| 4 Intake and cascading choices | Client new-order page captures identity, matter, record/service, case/privacy, source, output, deadlines, confidentiality terms and references; API validates court verbatim and matching proceeding. Protected cases require approved name/initial mappings before assignment. | Integrated |
| 4 Secure uploads | Server-generated private R2 PUT URLs, quarantine, server-read checksum, ClamAV stream scan, ffprobe duration, conditional copy to an original key beyond the upload URL's scope. Unscanned recordings block checkout and assignment. Failed uploads can be removed from the order before quote acceptance without destroying retained storage evidence. | Integrated; R2, CORS and scanner setup required |
| 4 Payment 50/50 | Every order: 50% (rounded up) before work starts, 50% when the transcript is ready, through Stripe Checkout with signed webhook evidence. The server checks session, quote, exact currency and amount, and replayed event IDs cannot credit twice. The first half is enforced on intake and assignment; the second before the client can open the transcript. | Integrated; Stripe test/live acceptance required |
| 4 Price lock, expiry and re-quote | Quote is saved and expiry checked before acceptance. Pre-production reviewed re-quotes can use verified duration. Open unpaid Stripe sessions are expired before replacement. Paid or processing payments require resolution rather than silently changing the price. | Integrated; refunds/adjustments remain an admin/provider operation |
| 4 Client account, download, revisions and invoices | Own-order scope, status and media state, stored delivery history, authenticated PDF/DOCX downloads, revision request/review/rework/redelivery, printable quote/receipt page. Existing delivery bytes remain unchanged after working edits. | Integrated |
| 4 Confidentiality / AI policy | NDA version and exact accepted text recorded; live-job onboarding and pre-shift gates; admin-only AI controls; short-lived scoped media access. | Integrated; business must publish approved NDA |
| 4 Infrastructure protection | R2/private access and application permissions are implemented. TLS termination, database/backups at-rest encryption, object-store policies and operational access controls require deployment verification. | Deployment dependency |
| 4 Retention/deletion | Product owner confirmed that automatic deletion must remain disabled for now. | Implemented current decision; future deletion requires a separate policy |
| 5 Admin pricing and separate scoping/redaction quotes | Per-minute client pricing; proofreading, redaction, fixed deadlines, non-English and multiple-volume requests enter reviewed quoting. | Integrated |
| 5 Management wage split | Superseded by admin-entered worker pay. | Explicitly deferred |
| 6 Lifecycle and ownership | Admin intake, published/open or assigned tasks, claims awaiting approval, acceptance, worker submission, independent QA, admin final release, delivery and revision states. Audit records persist handoffs. | Integrated |
| 6 Common rules | Existing JSON rule profiles, template resolution and canonical paginator drive guidance/validation/exports. Controlled actions and snippets come from the backend. Generated onboarding bank snapshots the same rule specs and is a draft until reviewed/published. | Integrated; business review of rule content required |
| 6 Format reports | Pre-handoff and final checks persist source hash, worker/order and typed issues. Admin QA analytics displays validation history and recorded review error categories. | Integrated |
| 6 Glossary | Saved intake terms, scoped editor access, autocomplete and capitalization warnings. No full glossary is exposed to unaccepted open-task candidates. | Integrated |
| 6 QA loop and routing | Independent QA, category scoring, worker feedback, rolling quality index and tier, qualification review by jurisdiction/format/clearance and existing onboarding gates. Admin uses QA evidence to route work and publish retraining. | Integrated with admin-directed routing/retraining; no new automatic retraining policy. Admins verify Texas CSR numbers on the qualification page |
| 6 Audit / chain of custody | Upload/scan checksums, task handoffs, edits, approvals, payment events, release hashes and client downloads are recorded. Admin has audit history and version-bound QA/release evidence. | Integrated; not a cryptographically immutable external audit archive |
| 6 Payroll | Final approval creates records from agreed task pay; revision disputes hold unpaid records. Currency mismatch is rejected. Wallet credit is idempotent and later retention release credits only the remaining delta. Orders become settlement eligible automatically seven days after delivery when nothing is open or disputed. | Integrated internal ledger; external bank/mobile-money payout not added |
| 6 Worker gate | Admin qualification, signed NDA, onboarding formatting result and current pre-shift pass precede live acceptance. | Integrated |
| 7 Ten artifact layers | See artifact mapping below. | Integrated under unsigned launch decision |
| 8 Case privacy rules | Case-based policy suggestions, explicit approved categories, full-span tagging, attorney/filing-party decision notes, derived mask and protected initials. Source changes invalidate prior approval. | Integrated; counsel owns policy/category approval |
| 9 House style, exhibits, volumes | Intake saves requirements; admin configures supported house options. Reference files and glossary reach accepted workers. Volume expectations trigger reviewed quoting. Admins set pages per volume; each volume is a separate PDF/DOCX with continuous page numbers, its own sensitive-data index and matching redacted files. | Integrated; layouts require client acceptance |
| Notifications | Workflow events create dashboard notifications in the same transaction, and optional emails after commit. Admins edit the wording. Deadline and quote-expiry reminders run every 15 minutes in the worker. Messages carry the order reference only. | Integrated; email needs Resend and a running worker |
| Admin operations | Overview, order board and detail, order margins, searchable audit log, payroll and audit CSV export, payout recording, quote rules and format-rule viewer. | Integrated |
| Sign-in codes | Admins and workers enter an emailed code after their password (`LOGIN_MFA_REQUIRED`, on by default). | Integrated; needs Resend |
| Transcription models | AssemblyAI, Deepgram Nova-3, and a self-hosted service for Qwen3-ASR and Parakeet TDT, offered only when configured. `scripts/benchmark_transcription.py` compares word error rates. | Adapters tested with mocked responses only |
| 10 Reference/onboarding pack | Public format samples, editor guidance/controlled snippets and generated three-format rule-based onboarding instructions/test; admin-authored resources remain available. | Integrated; publish business-approved materials before live work |

### Order artifact mapping

| Layer | Persisted evidence |
|---|---|
| 1 Source | `MediaFile` private original key, scan status, server checksum/version/duration; source manifest frozen in each delivery snapshot |
| 2 Order | `Order`, `OrderIntake`, accepted `Quote` and assignment/status records |
| 3 Working transcript | `TranscriptSegment`, speakers and correction history |
| 4 Tags | Inline selected spans and harvested `SensitiveTag` rows; no-tag work is explicitly harvested |
| 5 Index | `SensitiveIndex` including affirmative `is_empty`, plus snapshot at release |
| 6 Final original | Frozen unredacted PDF/DOCX with source hash and approved template; unsigned reference copy unless certification was confirmed on the order |
| 7 Conditional copy | Approved source-bound redaction record and separately frozen masked PDF/DOCX |
| 8 QA | Independent `QaReview` with source hash and persisted `FormatReport` issues/results |
| 9 Delivery | Versioned file bytes, checksums and approver; revisions create another version rather than replacing old files |
| 10 Audit | Scoped action records with actor/time/entity, payment evidence and download/version events |

### Validation

Verification result on 2026-12-27: **77 backend tests passed** (one upstream Starlette/httpx deprecation warning), **frontend production build passed** and targeted ESLint passed for the new production pages, and Ruff passed for the new backend modules and integration suite. The local PostgreSQL migration and reads through the new models also passed.

Automated backend tests cover the saved standard workflow through v1 delivery and v2 revision, standalone proofreading, wrong-client access, payment mismatch/replay/invalid signature, quote expiry, verified duration/re-quote, old unpaid checkout expiration, discarded-upload evidence, private scan/frozen-source behavior, multiple recordings and AI offsets, bespoke authorization expiry/capture, original-preserving redaction/stale approval, public sample watermarks, versioned NDA, worker format qualifications, rule-generated onboarding and retained-pay release. Earnings totals keep currencies separate and do not count an amount already credited to the wallet as still payable.

External R2/ClamAV/Stripe/AI boundaries are mocked in the automated suite. These tests do not establish that live payments or live malware scanning succeeded. The frontend production build also checks route compilation and TypeScript. It does not substitute for a browser-driven acceptance run with real services.

Migration `0015` (notifications and delivery volumes) was applied, rolled back and reapplied on a temporary PostgreSQL 18 database. Local database `lexscribe` was backed up and migrated from `0013` to `0014`; it still needs `0015`. Existing internal/legacy orders keep their prior financial authorization; new client orders require commercial gates. Existing delivered legacy work is not automatically invented into approved frozen packages. Obtain a fresh admin/QA approval if historical work needs packaging.

### Remaining sign-off requirements

1. Configure private R2, exact-origin CORS, ClamAV, Stripe keys and signed webhook delivery, plus email. Prove the complete flow using test-mode payment and harmless test media before accepting real cases.
2. Automatic deletion stays disabled as confirmed by the product owner. Publish the interim retention position and approve legal-hold/deletion/backup handling before introducing a future purge policy.
3. Review actual PDF/DOCX output for each approved house variant. Federal rules currently identify their source as a provisional house convention; no claim of court approval is made by this audit.
4. Review a real multi-volume set in PDF and DOCX before offering it to clients.
5. Publish the approved NDA and reviewed rule-based onboarding assessment. Approve operational deadlines and worker qualifications; do not treat generated training content as legal approval.

No live deployment, push or automatic file deletion was performed by this audit. See the runbook for configuration and acceptance steps.

---

<a id="docs-functional-specification-for-developer-use"></a>

# Legal Transcription Platform — Functional Specification

*Previously: `docs/Functional_Specification_For_Developer_Use.md`*

As of 2026-11-24 · Prepared by Erick Otuoma

> Implementation review, 2026-12-27: see [Integration audit](Product_Requirements.md#docs-functional-specification-integration-audit) for requirement coverage, evidence and remaining launch dependencies, and [Production workflow runbook](Development_and_Operations.md#docs-production-workflow-runbook) for configuration and acceptance steps. Later product decisions take precedence over the original wording below: launch deliveries are unsigned reference copies, the administrator sets the client base rate and worker task amounts, and the proposed 25/5/10/60 cost split is deferred. The product owner confirmed automatic deletion must stay disabled for now. Live service credentials and service-backed acceptance remain required before production sign-off.

Scope: Texas-only. Certified (CSR) and uncertified records. Remote transcribers. Transcription + proofreading services. This document consolidates the decisions and concepts worked through to date, for hand-off to the development team.

### 1. Overview & Business Model

A remote legal transcription service operating in Texas only, producing court and business transcripts from audio/video, plus proofreading. The platform's core job is to make distributed, remote work consistent and legally compliant without relying on any individual transcriber's memory.

Two service lines:

- Transcription — creating a transcript from a client's audio or video recording.
- Proofreading / scoping — reviewing a transcript someone else produced against the audio for errors and format compliance.
Two delivery modes:

- Certified — signed by a Texas CSR or, for a transcription of a non-stenographic recording, by a court-approved transcriber.
- Uncertified — the client's own reporter certifies; we deliver a correctly formatted but unsigned transcript.
All formatting and redaction rules in this document are Texas-specific. Everything downstream — template, certificate, redaction regime, price, and which transcriber is eligible — is determined by a small set of answers captured at client intake (Section 9).

### 2. Key Concepts — Shared Vocabulary

These four terms govern the whole operation and must mean the same thing to the client, the transcriber, and the system.

- Verbatim — word-for-word, exactly as spoken, including errors, false starts, fillers, and repetition. True (strict) verbatim keeps everything; clean (intelligent) verbatim removes fillers and tidies false starts. Court records are true verbatim; business transcripts may be either.
- Redaction — hiding specific sensitive data points before a document is filed or made public. In Texas the method is the letter X in place of each hidden character. It hides data, not testimony.
- Tagging — the transcriber marking where sensitive data sits, without removing it. The verbatim words stay; a machine-readable marker (e.g. {{SENS:SSN}}) is attached. The system harvests all tags into a sensitive-data index (page:line → type).
- Redacted vs. unredacted copy — the unredacted copy is the complete, true record we certify and retain securely. The redacted copy is a derived version with sensitive items X-masked, produced only when a filing/public copy is required. The original is never altered in place.

### 3. The Three Transcript Types

The client must pick one of these at intake; it sets the template, the required skill level, the QA checklist, and the price.

One-glance tells: box + numbered lines = Texas UFM; numbered lines, no box = federal; no numbers, named speakers, timestamps = plain verbatim. The same short exchange in each:

TEXAS UFM (body page)
 3   Q.   Please state your name for the record.
 4   A.   Grace Otieno.
(ruled box around text, 25 numbered double-spaced lines, Courier)

FEDERAL
 3   Q    Please state your name for the record.
 4   A    Grace Otieno.
(numbered lines, no box, Q/A often without periods)

PLAIN VERBATIM (business)
[00:00:12]  INTERVIEWER:   Please state your name for the record.
[00:00:15]  GRACE OTIENO:  Grace Otieno.
(no line numbers, full speaker names, timestamps)

Note: a Texas firm can bring a federal matter, which uses a different, national redaction standard — worth supporting even while Texas-only.

### 4. Client-Side System — Functional Requirements

What the client-facing system must let a client do. Every feature answers one of three buyer anxieties: accuracy they can file, on a deadline, without their confidential material leaking.

Public website

- Service menu (transcript types + proofreading), each with format and certification stated.
- Proof: sample/redacted transcripts (watermarked), jurisdictions and house styles matched, QA process shown as a real workflow.
- A dedicated confidentiality & data-handling page (the differentiator for remote transcribers handling US legal audio).
- Certification scope stated plainly: what we can certify vs. deliver uncertified.
- Instant quote / turnaround estimator — client enters audio length, number of speakers, audio quality, and tier → price and delivery date (price only, no cost/wage breakdown), using the rate figures in Section 5 so the estimate is instant and matches the final quote.
- Intake / enquiry form (Section 9) — the control point; captures everything needed to configure the job, with cascading logic.
- Secure upload portal — encrypted upload, not email. The intake itself must look secure.
- Client account area — order status, secure download of finished files, revision requests, and invoices.
- Payment — secured before work commences. Standard jobs: the client prepays in full (card captured at order) before a transcriber is assigned. Bespoke / large orders are quoted and booked separately from the standard flow, on 50% deposit + 50% on delivery terms — a Stripe pre-authorisation taken up front and captured on full delivery. Lock the quoted price at order, expire quotes, and provide a re-quote path for when audio is worse than declared.
- Confidentiality & data handling — stated on the site and enforced in the system: NDAs as standard, encryption in transit and at rest, access limited to the assigned transcriber and QA, a retention/deletion policy, and a clear position on any AI tooling.

### 5. Pricing & Cost Model

Per-audio-minute model, priced on tier + speakers + audio difficulty. The numbers below are industry-typical starting points, now confirmed.

Base rate per audio minute (clean, ≤2 speakers, good audio):

Surcharges (added per audio minute):

Deadline is priced via the tier, not a separate surcharge. Certification is part of the standard service — its labour sits inside the transcriber's 25% split, not a separate line. Redacted-copy production is a flat per-job fee. Proofreading/scoping is priced separately — per page or per audio hour — since it is review, not creation.

Cost model — per job: transcriber 25% (base + surcharge, including certification) + QA proofreader 5% + additionals 10% = 40% total cost; the remaining 60% is net margin:

Worked example — 30 min, 3 speakers, poor audio, standard tier: base $1.50 + poor audio $0.50 + 1 extra speaker $0.25 = $2.25/min → $67.50 to client; transcriber 25% = $16.88, QA 5% = $3.38, additionals 10% = $6.75; $40.50 net margin (60%).

Where this lives: the client-facing estimator shows the price only; the cost and wage breakdown above is management-only — it sits in the back-end calculator and drives payroll (Section 6).

### 6. Worker-Side System — Functional Requirements

Core principle: separate content from format, and make the system own the format. The transcriber gets the words and markup right; the template and validator — not the transcriber's memory — own the 25 lines, the format box, the tabs, and the certificate page.

- Job lifecycle — intake → assign → transcribe → QA/proofread → certify → redact (only if required) → deliver. Each state records owner, timestamp, status; handoffs are explicit.
- Template library — templates keyed to (transcript type × case type), each driven by a single machine-readable rule spec. A worker selects the matter's template and can never format from scratch. Explain to the developer as the enforcement layer, not just document files.
- Single rule spec (source of truth) — the format rules (line count, pitch, tab offsets, speaker-label forms, approved parentheticals, interruption = --, never delete stricken text) encoded once, driving the editor template, the validator, and the onboarding test.
- Format validator / linter — runs before handoff; flags violations and logs every one by type against the transcriber and job (this is the objective quality dataset).
- Insertable snippets & controlled vocabulary — standard parentheticals as hotkey/dropdown inserts, identical every time.
- Per-matter glossary / term bank — confirmed spellings/renderings of names, terms, and exhibits, tied to the matter; the editor autocompletes and validates against it.
- Sensitive-data tagging workflow — recognise → tag (never silently delete) → harvest a sensitive-data index → optionally generate a redacted copy while retaining the unredacted original.
- QA scoring & feedback loop — per-worker accuracy by error category over time; drives routing and targeted retraining.
- Assignment / routing — match jobs to workers by jurisdiction, transcript type, and clearance; CSR-signature jobs only to CSRs.
- Audit trail / chain of custody — who touched each file, when, and which version.
- Cost & payroll calculator (management-only) — a back-end calculator, visible to management only, computing per job: transcriber pay (25% of base + surcharge, including certification), QA pay (5%), additionals (10%), and net margin (60%). It reads the same rate figures as the client estimator so payroll is correct and consistent with what was quoted.
- Onboarding gate — every worker passes a formatting test and signs a confidentiality agreement before any live job.

### 7. The Order — Data Model

Every order, regardless of type, is the same stack of artifacts. Each is a first-class object. Two of them (the tag layer and the index) exist even when empty — "none found" is an affirmative, recorded result, not a skipped step.

Layers 1–6 and 8–10 are on every order; only layer 7 is conditional. A job is not "complete" until all mandatory layers exist and are confirmed — including an index affirmatively marked empty when clean.

Lifecycle states: intake → assign → transcribe (layers 3–5) → QA (layer 8) → certify (layer 6) → redact if required (layer 7) → deliver (layer 9), with the audit trail (layer 10) recording the whole path.

### 8. Texas Redaction Rules — Reference

The rule set depends on case type — which is why case type is an intake gate. This is a working reference, not legal advice; Texas counsel have signed off the SOP.

Operating principles:

- Flag, don't delete. A reporter's record is verbatim; the transcriber tags, a human decides redaction.
- Who decides: the filing party/attorney, not the transcriber. Exception: 9.8 cases, where initials are used from the start.
- Method: the letter X in place of each omitted character.
- Keep the original: the unredacted certified record is always retained; the redacted copy is a derived version.
- When needed: whenever the transcript or a copy may be filed or made public; tagging is done on every job regardless.

### 9. Intake Field Specification

The enquiry form is where the whole job is configured. Fields marked [gate] must be answered before a quote or assignment.

- 1. Identity & matter — client name, firm, contact, billing contact; matter/case name, cause number, court, county; case style/caption details.
- 2. What kind of record — [gate] certified or uncertified; [gate] transcript type (UFM / federal / plain verbatim); verbatim style; proceeding type.
- 3. Case type — [gate] civil / criminal / juvenile / parental-rights termination / non-court; will it be filed or made public?
- 4. Privacy & redaction — redacted filing copy needed, or tag-and-index only; who makes the final redaction decision; any standing protection.
- 5. Audio/source — [gate] total length and file count/format; [gate] number of speakers; audio quality; accents; language/interpreter; known speaker names/roles.
- 6. Output & formatting — template/house style; timestamping; exhibit handling; delivery format; multi-volume expectations.
- 7. Commercial & legal — [gate] turnaround tier / hard deadline; quote acceptance and payment; NDA required.
- 8. Reference material — glossary/term list, name spellings, exhibit list, prior volumes.
Cascade logic (build this in): selecting juvenile surfaces the initials-from-start rule; uncertified swaps the certificate page; transcript type loads the matching template and QA checklist; case type loads the applicable redaction rule set. Intake is not just data collection — it is how the job configures itself.

### 10. Decisions & Next Steps

All build decisions are finalised:

- Cost split: transcriber 25% (base + surcharge, incl. certification) + QA 5% + additionals 10% = 40%; net margin 60%.
- Rates: confirmed; the client estimator uses these figures for instant quotes.
- Payment: standard jobs prepay in full; bespoke/large orders booked separately on 50/50 with a Stripe pre-auth captured on delivery.
- Launch scope: all three transcript types (UFM, federal, plain verbatim) at launch.
- Legal: Texas counsel have signed off the redaction SOP and certification wording.
- Calculators: client estimator shows price only; a management-only back-end calculator computes wages and drives payroll.
Next steps — build sequence:

- Developers absorb this specification (client + worker systems, data model, rate and wage figures).
- Build the redaction workflow and the intake form (with the cascade logic in Section 9).
- Build the transcriber reference & onboarding pack: the format samples, the three-format comparison, the glossary concept, and the "tag, don't delete" card.

|  | Texas UFM | Federal | Plain verbatim |
|---|---|---|---|
| Governed by | Uniform Format Manual (Supreme Court of Texas) | Judicial Conference / AO guidelines + local rules | House style (no external standard) |
| Purpose | Official trial/appellate record | Official federal court record | Meetings, interviews, EUOs, research |
| Visible format | Ruled box + 25 numbered double-spaced lines; Q./A. on fixed tabs | 25 numbered lines, no box; different margins | No line numbers/box; full speaker names; timestamps |
| Certification | CSR or court-approved transcriber | Official court reporter | None |
| Redaction regime | Texas rules (21c / 9.8–9.10) | Federal standard (last-4, initials, year, city/state) | None unless asked |
| Verbatim | Strict; stricken text stays in | Strict | Client picks true or clean |

| Tier | Delivery | Base / audio min |
|---|---|---|
| Standard | 4–5 business days | $1.50 |
| Expedited | 2 business days | $2.25 |
| Rush | 24 hours | $3.00 |
| Same-day | ≤8 hours | $4.00 |

| Surcharge | Add / min |
|---|---|
| Poor / inconsistent audio | +$0.50 |
| Each speaker beyond 2 | +$0.25 |
| Heavy accents / non-native speakers | +$0.50 |
| Strict verbatim (vs. clean) | +$0.25 |
| Timestamping | +$0.20 |

| Tier | Price/min | Transcriber 25% | QA 5% | Additionals 10% | Net margin 60% |
|---|---|---|---|---|---|
| Standard | $1.50 | $0.375 | $0.075 | $0.15 | $0.90 |
| Expedited | $2.25 | $0.5625 | $0.1125 | $0.225 | $1.35 |
| Rush | $3.00 | $0.75 | $0.15 | $0.30 | $1.80 |
| Same-day | $4.00 | $1.00 | $0.20 | $0.40 | $2.40 |

| # | Layer | Presence | Purpose |
|---|---|---|---|
| 1 | Source recording | Always | Original audio/video, stored securely and immutably; never edited |
| 2 | Order record (metadata) | Always | All intake fields, case style, assignments, status, deadlines — the spine |
| 3 | Working transcript | Always | Verbatim content in the correct template |
| 4 | Tag layer | Always | Inline sensitive-data markers (confirmed 'none' if clean) |
| 5 | Sensitive-data index | Always | Harvested report of page:line → type (may be empty) |
| 6 | Unredacted certified original | Always | Complete final record + certificate page; retained |
| 7 | Redacted copy | Conditional | Generated only when a filing/public copy is needed; derived from #6 with X-masking |
| 8 | QA record | Always | Validator report, error log by category, transcriber's score |
| 9 | Delivery package | Always | Client-facing final file(s) in the agreed format(s) |
| 10 | Audit trail | Always | Who touched what, when, which version — spans all layers; chain of custody |

| Case type | Rule | What is sensitive |
|---|---|---|
| Civil | TRCP 21c / TRAP 9.9 | Driver's licence, passport, SSN, tax ID; bank/credit-card/financial account numbers; birth date; home address; name of anyone who was a minor when suit was filed |
| Criminal appeals | TRAP 9.10 | Similar list; minor's name/DOB/address sensitive if minor when offense committed. Exempt: defendant's own DOB/address/government ID (other than SSN/DL), charging instruments |
| Juvenile & parental-rights termination | TRAP 9.8 | Minor's identity protected — initials/aliases from the first keystroke |

---

<a id="docs-globalsolutions-shared-functional-addendum-kelvink-kelvinn-v1-0"></a>

# GlobalSolutions Shared Functional Addendum KelvinK KelvinN v1.0

*Previously: `docs/GlobalSolutions_Shared_Functional_Addendum_KelvinK_KelvinN_v1.0.md`*

Shared Functional Addendum

For Kelvin Kibiru and Kelvin Ndungu

GlobalSolutions Texas Legal Transcription Platform

This document supplements the previously issued Kelvin Kibiru and Kelvin Ndungu development
plans.

Purpose: to highlight functional requirements that both developers must understand and implement
consistently.

Prepared for internal developer handoff
Based on the functional specification prepared by Erick Otuoma

1. How to Use This Addendum

This document does not replace the previously issued workstream plans. It should be read
alongside:

Kelvin Kibiru -- Transcription Operations / GS Deck workstream
Kelvin Ndungu -- Existing Website Scope Amendment / Client Platform workstream
The uploaded functional specification: "Legal Transcription Platform -- Functional

Specification"

Primary purpose: ensure that both systems use the same vocabulary, intake logic, order structure,
transcript types, certification logic, redaction workflow, and audit expectations.

Architectural rule: the client-facing platform, operations platform, and future social acquisition
module must behave as one connected system even if developed by different people.

2. Executive Summary of What Is Newly Clarified

Launch jurisdiction is Texas only.
Service lines are: (a) transcription, and (b) proofreading/scoping.
Delivery modes are: certified and uncertified.
Three transcript types must be supported at launch: Texas UFM, federal, and plain verbatim

business transcripts.
The system must distinguish between true verbatim, clean verbatim, tagging, redaction, redacted

copies, and unredacted originals.
The intake form is a configuration engine, not a simple enquiry form. It determines template,

certificate, redaction regime, price, eligibility, and QA checklist.
The worker-side platform must own formatting through templates and validation, rather than

relying on transcriber memory.
Every order must maintain an audit trail and preserve the unredacted original.
Client pricing, worker payroll, and management reporting must all read from the same source-of-

truth commercial logic.

3. Shared Source-of-Truth Business Rules  Confirmed/Required Rule
Texas-only launch scope.
```text
 Area                                     Transcription plus proofreading/scoping.
 Jurisdiction                             Certified and uncertified records.
 Services                                 Texas UFM, federal, and plain verbatim.
 Delivery modes                           Secure upload, controlled access, audit trail, and
 Transcript types                         no alteration of the original record.
 Confidentiality principle                Tag first; redaction is controlled and derived. The
```

original unredacted copy is retained.
```text
 Redaction principle                      Transcript type, certification mode, and case type
```

determine which worker may receive the job.
```text
 Eligibility principle                    Formatting, content quality, redaction handling,
```

QA principle

```text
Area                  Confirmed/Required Rule
```

and chain-of-custody are objective, logged, and
reviewable.

4. Shared Vocabulary That Both Developers Must Respect

Verbatim: Court records are true verbatim. Business transcripts may be true or clean verbatim. This
choice must be captured at intake and passed into the order configuration.

Tagging: Workers identify sensitive content and apply structured tags such as {{SENS:SSN}}. Tagging is
not deletion.

Redaction: A derived redacted copy may be produced when required for filing or public use. The
original remains unchanged.

Redacted vs unredacted copy: The unredacted version is the master record; the redacted version is
generated only where required.

Certificate logic: Certified jobs require the correct certificate page and, where applicable, routing to a
CSR or approved transcriber.

5. End-to-End Workflow: One Connected System

1. 1. Lead enters system via website, social ops, direct enquiry, or returning client account.
2. 2. Client completes intake and upload. The intake answers configure the order automatically.
3. 3. Client receives quote/estimator output and payment terms.
4. 4. Payment is secured before assignment according to the job type and commercial rules.
5. 5. Order is created and pushed into GS Deck / operations.
6. 6. System loads the correct template, certificate rule, redaction rule set, and QA checklist.
7. 7. Job is assigned to an eligible worker based on transcript type, jurisdiction, certification, and

clearance.
8. 8. Transcriber works inside a controlled production workflow using templates, validation, glossary

support, and sensitive-data tagging.
9. 9. QA/proofreading verifies transcript quality, format compliance, and redaction/tagging accuracy.
10. 10. Certified/uncertified output is finalised, redacted copy produced if required, and delivery

package released to the client portal.
11. 11. Client downloads, requests revision if applicable, or accepts delivery.
12. 12. Finance, payroll, reporting, and performance data are updated from the same order record.

6. Specific Impact on Kelvin Ndungu (Client Platform)

```text
Client Platform Area  What Must Change / Exist         Why It Matters
Service presentation  Website must present the three   Clients must know what can be
                      transcript types,                certified, what is uncertified,

Client Platform Area       What Must Change / Exist         Why It Matters
Confidentiality page       proofreading/scoping, and        and which format they are
Estimator / quote engine   certification scope clearly.     ordering.
```

Add a dedicated confidentiality  This directly addresses buyer
```text
Intake form                and data-handling page.          concerns about remote legal
Secure upload                                               transcription.
Client account area        Estimator must reflect the       Quotes and final billing must
Payment flow               approved pricing logic and       remain commercially
Sample / proof materials   output only the client-facing    consistent.
```

price.
Build the full intake gate with  The intake is the control point
```text
                           cascade logic from the           that configures the entire job.
```

functional specification.
```text
                           Upload must be encrypted and     Email-based file transfer should
                           tied to the order object.        be avoided.
                           Must support status tracking,    Client experience and retention
                           secure downloads, revision       depend on visibility and
                           requests, and invoices.          control.
                           Standard jobs prepay in full;    Assignment cannot happen
                           bespoke/large orders require a   before the financial gate is
                           separate quoted flow.            satisfied.
                           Show redacted/watermarked        This reduces buyer anxiety and
                           examples and explain the QA      supports conversion.
```

process.

7. Specific Impact on Kelvin Kibiru (Operations / GS Deck)

```text
Operations Area            What Must Exist                  Why It Matters
Template library           Templates must be keyed by       Workers should never format
Single rule spec           transcript type · case type and  from scratch.
```

loaded automatically.
```text
Format validator / linter  Formatting rules must be         This creates consistency and
Glossary / term bank       encoded once and drive           reduces hidden variation.
Sensitive-data workflow    templates, validators, and
Assignment routing         onboarding.                      This becomes the objective
                           System must log format           quality dataset.
```

violations by type and by
```text
                           worker.                          Accuracy and consistency
                           Per-matter names, terms, and     depend on it.
```

exhibit references must be
```text
                           stored and reused.               This is the required legal and
                           Recognise  tag  index            operational workflow.
```

optionally redact derived copy.  Not every worker can perform
```text
                           Jobs must route by transcript    every job.
```

type, certification
requirements, jurisdiction, and
worker clearance.

```text
Operations Area        What Must Exist                   Why It Matters
QA scoring             Feedback loops must record        This drives retraining and job
Audit trail            error category trends over time.  routing.
                       Track who touched each file,      Chain-of-custody is part of the
Management calculator  when, and which version was       product.
```

changed.
```text
Onboarding gate        Commercial engine must            Payroll accuracy must match
                       compute worker pay, QA pay,       the commercial model.
```

additionals, and margin.
```text
                       Workers must pass                 This protects production quality
                       formatting/compliance checks      from day one.
```

before live work.

8. Cross-System Integration Requirements

One order ID must exist across the client platform and GS Deck.
The intake form must pass structured configuration data directly into operations.
Order states must be shared and synchronised across both systems.
Pricing data used for estimation, quoting, billing, and payroll must come from the same controlled

commercial engine.
Client-visible statuses must be derived from actual operational states, not manually re-entered text.
Revision requests must reopen the correct job state and preserve the prior audit history.
Certification mode, transcript type, case type, redaction requirement, and deadline must be passed

as first-class fields, not hidden notes.
Sensitive-data tags and the sensitive-data index should be treated as system artifacts, not optional

comments.

9. Shared Order Data Model (Conceptual)

Every order should be treated as a stack of linked artifacts. The exact technical schema can vary, but
these layers must exist conceptually and operationally:

Client/order shell (identity, matter, commercial terms, deadline, intake answers).
Source media package (audio/video and upload metadata).
Transcript draft / working content layer.
Template / formatting layer.
Sensitive-data tagging layer.
Certificate / certification layer.
Redacted copy layer (conditional when required).
QA layer (checks, findings, approvals).
Delivery package layer (client-ready outputs, invoices, download actions).
Audit trail layer (events, timestamps, owners, versions).

10. Important Planning Note: Commercial Model Conflict to Resolve

This uploaded functional specification introduces a per-audio-minute pricing model. Earlier
management discussions and previous development plans referenced a per-page model. Because this
affects both Kelvin Ndungu and Kelvin Kibiru, the developers should not hard-code a single
irreversible pricing basis until management confirms the final rule.

Recommended approach: implement a configurable pricing engine abstraction.
Client platform should be able to show an estimator using the chosen commercial basis.
Operations/payroll logic should read the same configurable commercial inputs.
Until final confirmation, build the architecture so that pricing basis can be changed without

rewriting the order model.

11. Social Ops / Acquisition Implication

The recently discussed social operations plan should be understood as a lead-generation layer that
feeds the same intake and order system. It should not become a disconnected workflow.

Social leads should route into the same intake form / CRM entry path used by other prospects.
Qualified leads from LinkedIn/Facebook should land in the client platform, not remain trapped in

DMs.
GS Deck should eventually expose a social/acquisition module or at minimum a lead-tracking

bridge.
Desmond should lead the architecture for this layer because it touches website, CRM, GS Deck, QA,

and reporting.

12. Immediate Actions Required from Both Developers

```text
Developer        Immediate Action                    Output Expected
Kelvin Ndungu    Review current website scope        A gap analysis and revised
                 against the intake, upload,         implementation sequence for
Kelvin Kibiru    estimator, confidentiality,         globalsolutionsug.online.
```

account-area, and payment
```text
Both developers  requirements in this                A gap analysis and revised
Desmond          addendum.                           operations build sequence.
```

Review GS Deck against
```text
                 template enforcement,               A shared interface/data
                 validation, tagging/indexing,       contract draft.
                 assignment routing, audit trail,    An architecture/integration
                 and management calculator           brief that prevents duplication
                 requirements.                       and drift.
```

Align on shared fields, order
states, and data payloads
passed between systems.
Own overall integration
architecture, including social
ops feed, data contracts, and

```text
Developer  Immediate Action            Output Expected
```

source-of-truth decisions.

13. Final Instruction to Both Developers

Do not treat the client platform and operations platform as separate businesses. They are two
faces of the same transcription system. The website gathers and configures the work; GS Deck
executes, validates, and records the work; finance and reporting close the loop; social operations feed
the intake engine. All four layers must remain aligned.

Read this addendum together with your existing plan, not in isolation. Where this addendum
creates a direct conflict with older documents, flag the conflict explicitly and request management
confirmation before hard-coding the behaviour.

GlobalSolutions -- Internal Developer Addendum
For Kelvin Kibiru, Kelvin Ndungu, and Desmond

---

<a id="docs-shared-functional-addendum-implementation-guide"></a>

# Shared Functional Addendum — Implementation Guide

*Previously: `docs/Shared_Functional_Addendum_Implementation_Guide.md`*

**For:** Kelvin Kibiru (Dev 2 — GS Deck / LexScribe operations) · Kelvin Ndungu (Dev 1 — client platform)  
**Also:** Desmond (architecture) · GlobalSolutions management  
**Supplements:** [GlobalSolutions Shared Functional Addendum KelvinK KelvinN v1.0](Product_Requirements.md#docs-globalsolutions-shared-functional-addendum-kelvink-kelvinn-v1-0), [GlobalSolutions Kelvin Kibiru Transcription Operations Development Plan v1.1 Official Brand](Product_Requirements.md#docs-globalsolutions-kelvin-kibiru-transcription-operations-development-plan-v1-1-official-brand), [Legal Transcription Platform — Functional Specification](Product_Requirements.md#docs-functional-specification-for-developer-use), [Developer 2 (Kibiru) — Development Plan](Development_and_Operations.md#docs-developer-2-development-plan)  
**Product:** GlobalSolutions Texas Legal Transcription Platform (LexScribe / GS Deck)  
**Doc status:** Implementation briefing · decisions and open dependencies flagged  
**Issued from source material:** 17 November 2026 (Ops Engine v1.1 + Shared Addendum)

**Integration review — 27 December 2026:** The saved client-to-worker-to-delivery flow, revisions, commercial gates, scoped media, persisted QA/format reports, admin redaction/qualification controls and internal payroll ledger are now connected. See the [requirement-by-requirement audit](Product_Requirements.md#docs-functional-specification-integration-audit) and [setup/acceptance runbook](Development_and_Operations.md#docs-production-workflow-runbook). Launch scope remains unsigned delivery with admin-entered task pay. The product owner confirmed automatic deletion must stay disabled. External service configuration and service-backed acceptance are still required; the earlier checklist below must not be read as proof that live providers or court layouts have been approved.

---

### 1. How to use this guide

This file does **not** replace the workstream plans or the PDF originals. Use it as the **build checklist**: what both developers must implement the same way, who owns what, and how to prove done.

Read alongside:

1. Kibiru — Transcription Operations / GS Deck workstream  
2. Ndungu — Client platform / website scope  
3. Functional Specification (developer use)  
4. This guide — shared vocabulary, order stack, gates, ATs, open decisions  

**Architectural rule:** Client platform, operations platform, and future social acquisition must behave as **one connected system** even if built by different people.

**Where docs conflict:** Flag explicitly and get management confirmation before hard-coding. Do not silently pick a side.

---

### 2. Executive mandate (desired outcome)

Adapt GS Deck / LexScribe into a controlled transcription **production engine** while preserving support for other GlobalSolutions lines. This is adaptation and integration — not a replacement platform.

| Outcome | Meaning |
|---|---|
| Secure workflow | Paid client order → authorised workers → TX-formatted transcript → verified delivery |
| Auditable | Every assignment, AI call, edit, QA decision, download, and payout is logged |
| Measurable | Quality index, pages, capacity, AI ON/OFF impact |
| Settled | Monthly worker earnings with 5% seven-day dispute retention |

#### Accountability

| Role | Owner |
|---|---|
| Product / workforce ops | Kelvin Kibiru |
| Client enquiries, quotes, invoice, payment, delivery | Kelvin Ndungu |
| Shared data model, APIs, security, release | Desmond |
| Client billing model | Admin-set per audio minute (see §10) |
| AI | Admin controls global, worker and task access; OFF means manual transcription |
| Production standards | Texas templates; validate against authorised purpose |
| QA / training | 100-point rubric; 15-minute pre-shift gate |
| Worker settlement | Monthly payroll; 5% held 7 days |

#### Scope

**In scope (ops):** Identity, screening, assignment, secure audio workspace, AI toggle, edit/redaction, document generation, independent QA, rework, quality scores, capacity metrics, worker ledger, dashboards, client callbacks.

**Out of scope for Kibiru:** Public marketing site, prospecting, client checkout/Stripe UI, social CRM — unless explicitly delegated.

**Service restriction:** Launch supports authorised **unofficial/reference** transcription, proofreading, and subcontract work. Official filing / certified court records need a separate legal pathway — no automatic certification implied.

---

### 3. Shared source-of-truth rules (both developers)

| Area | Required behaviour | Status |
|---|---|---|
| Jurisdiction | Texas-only launch | Confirmed |
| Services | Transcription + proofreading/scoping | Confirmed |
| Delivery modes | Unofficial/reference by default; certification on confirmed court orders once its wording is approved | Decision, 2026-12-29 |
| Transcript types | Texas UFM, federal, plain verbatim | Confirmed |
| Client pricing | Admin sets the USD rate per audio minute (see §10) | Launch decision |
| AI transcription | Admin per-order ON/OFF; verify when ON, manual when OFF | Confirmed |
| Worker specialism | Redaction, timestamps, speaker ID, fidelity, punctuation, TX format | Confirmed |
| Pre-shift gate | Mandatory 15-minute assessment, pass/fail recorded | Confirmed |
| Quality score | Single 100-point rubric; independent QA before every delivery | Confirmed |
| Worker payment | Monthly; 5% retained 7 days after delivery | Confirmed |
| 25% worker share | Planning assumption; admin enters task pay at launch | Launch decision |
| Client page rates | Screenshot tiers illustrative — need commercial sign-off | Proposed |
| Confidentiality | Secure upload, controlled access, audit; **never alter original** | Confirmed |
| Redaction | Tag first → controlled derived redaction; keep unredacted master | Confirmed |
| Eligibility | Type × certification × case type → who may claim | Confirmed |

**Build principle:** Encode settled rules in config. Pricing, tiers, vendor charges, and retention must be admin-adjustable without code changes, with audit.

---

### 4. Shared vocabulary (do not redefine)

| Term | Meaning |
|---|---|
| **Verbatim** | Court: true verbatim. Business: true or clean — captured at intake |
| **Tagging** | Identify sensitive content with structured markers e.g. `{{SENS:SSN}}` — **not** deletion |
| **Redaction** | Derived redacted copy when required; original unchanged |
| **Unredacted** | Master record |
| **Certificate logic** | Certified jobs need correct certificate page and CSR/approved routing where required |
| **Billable page** | Chargeable page under selected template/pricing policy |
| **AI ON/OFF** | Recorded authorisation for AI draft production per assignment |
| **Source verification** | Full human audio↔text check; uncertainties flagged |
| **Hold / retention** | Temporary 5% of worker earnings for 7-day acceptance/dispute |
| **Official record** | Court/authorised transcript — separate statutory path |

---

### 5. End-to-end workflow (one connected system)

1. Lead enters (website, social, enquiry, returning client).  
2. Client completes **intake + upload** → answers **configure** the order.  
3. Quote/estimator + payment terms.  
4. Payment secured before assignment (per commercial rules).  
5. Order created → pushed into GS Deck / LexScribe ops.  
6. System loads template, certificate rule, redaction rules, QA checklist.  
7. Assign eligible worker (type, jurisdiction, certification, clearance).  
8. Transcriber works in controlled editor (templates, validation, glossary, tagging).  
9. Independent QA / proofreading.  
10. Finalise certified/uncertified output; redacted copy if required; deliver to client portal.  
11. Client download / revision / accept.  
12. Finance, payroll, reporting update from the **same order record**.

#### State machine (ops)

| State | Owner / trigger | Exit |
|---|---|---|
| `ORDER_RECEIVED` | Client platform → integration | Payment / production auth confirmed |
| `INTAKE_REVIEW` | Ops lead | Audio, use, brief, template, page estimate accepted |
| `ELIGIBILITY_CHECK` | GS Deck | Skills, permissions, 15-min gate, capacity |
| `ASSIGNED` | Ops / routing | Worker accepts scope + deadline |
| `DRAFT_IN_PROGRESS` | Worker | Manual or authorised AI draft |
| `VERIFICATION` | Worker | Full playback, speaker/timestamp/redaction/format |
| `INDEPENDENT_QA` | Reviewer | Decision + structured evidence |
| `REWORK_REQUIRED` | Reviewer → worker | Corrected revision rechecked |
| `APPROVED_FOR_DELIVERY` | QA lead | Page count + artefacts frozen |
| `DELIVERED` / `ACCEPTED` | Client platform | Receipt + acceptance/dispute |
| `SETTLEMENT_ELIGIBLE` | Finance job | 7-day hold + disputes clear → monthly payroll |

**Separation of duties:** First-pass transcriber must **not** approve their own final QA. Store reviewer identity, decision, time, version ID.

#### Exception branches

- Poor / unintelligible audio → timestamp + query; pause/reprice only after authorised action.  
- Uncertain speaker → flag for reviewer; never guess.  
- Uncertain redaction authority → escalate; keep original evidence restricted.  
- Missed acceptance gate or unapproved AI → block delivery + logged escalation.

---

### 6. Impact by developer

#### 6.1 Kelvin Ndungu — client platform

| Area | Must exist | Why |
|---|---|---|
| Service presentation | Three transcript types, proofreading/scoping, cert scope | Buyers know what they order |
| Confidentiality page | Dedicated data-handling page | Buyer trust |
| Estimator / quote | Approved pricing logic; client-facing price only | Commercial consistency |
| Intake form | Full cascade gate from Functional Spec | Configures the entire job |
| Secure upload | Encrypted, tied to order (no email transfer) | Chain of custody |
| Client account | Status, downloads, revisions, invoices | Retention |
| Payment | Standard = prepay; large/bespoke = quoted flow | No assign before financial gate |
| Samples | Redacted/watermarked examples + QA explanation | Conversion |

#### 6.2 Kelvin Kibiru — operations / GS Deck (LexScribe worker + core)

| Area | Must exist | Why |
|---|---|---|
| Template library | Keyed by transcript type × case type; auto-load | No format-from-scratch |
| Single rule spec | One encoding → templates, validators, onboarding | Consistency |
| Format validator / linter | Log violations by type and worker | Objective quality dataset |
| Glossary / term bank | Per-matter names, terms, exhibits | Accuracy |
| Sensitive-data workflow | Recognise → tag → index → optionally redact derived copy | Legal ops path |
| Assignment routing | Type, cert, jurisdiction, clearance | Not every worker every job |
| QA scoring + feedback | Rubric + error-category trends | Retraining + routing |
| Audit trail | Who/when/version | Chain of custody |
| Management calculator | Worker pay, QA pay, additionals, margin | Payroll matches commercial model |
| Onboarding / pre-shift gate | Pass formatting/compliance before live work | Day-one quality |

#### LexScribe code map (Kibiru)

| Concern | Primary locations |
|---|---|
| Worker dashboard / editor | `frontend/app/(worker)/`, `frontend/features/editor/` |
| Worker + admin APIs | `backend/app/api/v1/worker.py`, `admin.py` |
| Rules / TX format | `backend/app/rules/`, `backend/app/validation/` |
| Documents / preview | `backend/app/documents/` |
| Redaction | `backend/app/redaction/` |
| AI pipeline | `backend/app/ai/`, Celery workers |
| Payroll / holds | `backend/app/payroll/` |
| Audit | `backend/app/audit/` |
| Schema / migrations | `backend/app/models/`, `backend/alembic/` |

**Do not** own public marketing or client checkout UI without reviewed PR with Ndungu.

---

### 7. AI and workspace (implementation)

| Mode | Behaviour |
|---|---|
| **AI ON** | Authorised provider draft → worker verifies **full** recording; correct omissions, hallucinations, names, legal terms, speakers, timestamps, punctuation, format; redactions only under approved instructions. AI is internal tooling — never “certified” by itself. |
| **AI OFF** | Full manual transcript. **No** AI API, background transcription, or AI audio analysis. |

#### Workspace minimums

| Function | Requirement |
|---|---|
| Audio player | Play/pause, speed, skip, shortcuts |
| Segment editor | Timestamp-linked blocks, speakers, uncertainty, provenance |
| Redaction | Authorised category, reviewer approval, redacted/unredacted boundaries |
| Version control | Original / working / revisions / QA final + history |
| Glossary | Per-case + jurisdiction; versioned |
| Export | Template DOCX/PDF; deterministic page count + checksum |
| Audit | Assignment, AI, downloads, edits, reviews, delivery |

Default AI **OFF** when permission unclear. No personal consumer AI accounts. Record model, auth, time, version, cost when ON.

---

### 8. Texas formatting (implementation)

- Profile: Texas first; configurable by proceeding / contract / deliverable.  
- Private/reference must **not** be labeled as official court record.  
- UFM baseline: 8.5×11, **25 numbered double-spaced lines** per full page where UFM applies (not the old 15-line screenshot assumption).  
- Verbatim speech integrity; correct Q./A., parentheticals, speakers.  
- Timestamps when contract requires.  
- Redaction only when authorised + audited.  
- Title / appearances / indexes / exhibits / certification pages only when required for that output.

Authoritative: Texas Judicial Branch Uniform Format Manual §§ 2.1–2.19, 3.13–3.22.

---

### 9. Quality, training, allocation

#### Rubric (100 points)

| Dimension | Weight |
|---|---|
| Critical content accuracy | 40% |
| Texas format / compliance | 25% |
| Source verification / correction | 20% |
| Revision / first-pass quality | 15% |

Worker quality index = mean of last **10** eligible reviewed jobs (weekly). Incomplete evidence = “not scored”, not zero. **Critical errors** (invented/omitted testimony, wrong speaker, unauthorised redaction) **block release** regardless of score.

#### Four-stage gate

| Gate | Checkpoint |
|---|---|
| G1 Prepared | Recording, instructions, AI auth, eligibility |
| G2 Verified | Full playback; flags resolved or declared |
| G3 Reviewed | Independent reviewer + rubric |
| G4 Released | QA lead; version/hash; delivered |

#### Pre-shift

15-minute timed assessment before authorised shift. Fail → block new claims; retake per policy. Proposed pass threshold **90%** (calibrate after pilot).

#### Routing inputs

Jurisdiction eligibility · task specialisation · score/tier · capacity · regional/client restrictions · no self-review. Timestamps in **UTC**; display local zones. Shifts configurable (do not hard-code EST).

---

### 10. Commercial / settlement

Earlier plans conflict on per-page and per-minute pricing. The launch decision is **per audio minute**, with the client rate set by an admin. The client platform should snapshot the agreed rate and duration with each quote. Worker task pay is entered by the admin on the task. The proposed 25% share is a planning assumption and has no automated calculation at launch. The client dashboard and checkout belong to the client platform developer.

#### Settlement (confirmed shape)

- At `delivered_at`: earnings + 5% retained + `retention_release_at = delivered_at + 7 days`.  
- Release hold only when acceptance/dispute conditions met.  
- Monthly payroll cut-off: payable, held, adjustments, FX — auditable USD + conversion evidence.  
- Worker share (e.g. 25%) is a planning assumption. Automatic share calculation is deferred; admins enter task pay.

---

### 11. Shared order stack (conceptual)

Every order is a stack of linked artifacts (schema may vary; layers must exist):

1. Client/order shell (identity, matter, commercial terms, deadline, intake answers)  
2. Source media package  
3. Transcript draft / working content  
4. Template / formatting layer  
5. Sensitive-data tagging layer  
6. Certificate / certification layer  
7. Redacted copy layer (conditional)  
8. QA layer  
9. Delivery package layer  
10. Audit trail layer  

#### Shared fields (first-class — not free-text notes)

`order_id` · transcript type · case type · certification mode · redaction requirement · deadline · AI ON/OFF · template_id · quote/cap · billable pages · version IDs · payment/auth state

#### Integration events (Desmond-approved)

| Event | Direction | Payload (min) |
|---|---|---|
| `order.authorised` | Client → Deck | order_id, policy, deadline, template_id, quote, cap |
| `assignment.updated` | Deck internal | assignment_id, worker_id, status, version |
| `qa.approved` | Deck → Client | order_id, final_version_id, billable_pages, QA status |
| `delivery.confirmed` | Client → Deck | order_id, delivered_at, ack / dispute |
| `dispute.opened/closed` | ↔ | case, state, revision scope, settlement impact |
| `payout.eligible` | Deck → finance | ledger ID, release date, currency |

Never infer payment from browser redirect alone — verify server-to-server auth events.

---

### 12. Security (both platforms)

- Private object storage; encryption in transit/at rest; short-lived links; malware scan; integrity hashes.  
- RBAC + MFA for privileged roles; no cross-tenant access.  
- Separate redacted/unredacted; never overwrite original audio or audit history.  
- Log access, downloads, overrides, AI calls, QA, retention/purge.  
- Cross-border processing only where agreements allow.  
- Retention/deletion by client agreement — not a fixed “30 days” promise without approval.  
- Incident response: contain, preserve, notify, remediate.

---

### 13. Delivery phases and gates

| Phase | Work package | Exit evidence |
|---|---|---|
| 0 Technical audit | Codebase, auth, storage, reusable entities | Architecture map + approved schema |
| 1 Production core | Intake, template, AI toggle, player/editor, states | Manual + AI-ON sample to draft/verification |
| 2 Quality engine | Rubric, independent QA, critical gates, TX lint | Cannot bypass QA; assessment history |
| 3 Workforce & finance | Training gate, routing, page ledger, payroll + 7-day hold | Correct allocation + payout maths |
| 4 E2E integration | Client events, pages, disputes, audit | Mocked + sandbox across both platforms |
| 5 Controlled pilot | Synthetic/licensed audio, security, incident | Go/no-go: Ops + Desmond + both Kelvins |

**Definition of done (Phase 1 system):** Test order moves client auth → allocation → optional AI → human edit → independent QA → page reconciliation → secure delivery → correct worker settlement — with full audit.

---

### 14. Acceptance tests (shared)

| ID | Test | Required result |
|---|---|---|
| AT-01 | AI OFF enforced | No AI draft/provider event; manual job completable |
| AT-02 | AI ON authorised | Permission stored; version tracked; human verify + QA mandatory |
| AT-03 | TX formatting | Full pages show required 25 lines/pagination; verbatim |
| AT-04 | QA segregation | Transcriber cannot approve own final; critical flag blocks release |
| AT-05 | Pre-shift rule | Fail blocks new acceptance; retake audited |
| AT-06 | Comparable scoring | Same rubric AI/manual; 10-job index reproducible |
| AT-07 | Page reconciliation | Final billable maps to template; over-cap needs approval |
| AT-08 | Monthly settlement | 5% hold, 7-day release, dispute, FX reconcile |
| AT-09 | Permissions | No cross-worker/client file or unnecessary contacts |
| AT-10 | Idempotent integration | Duplicate signed webhook does not duplicate order/payout/delivery |
| AT-11 | Audit and rollback | Overrides logged; final version reconstructible |
| AT-12 | Cross-shift handover | TZ conversion, ownership, SLA timers consistent |

---

### 15. Immediate actions

| Who | Action | Output |
|---|---|---|
| Kelvin Ndungu | Gap website vs intake, upload, estimator, confidentiality, account, payment | Gap analysis + revised build sequence |
| Kelvin Kibiru | Gap LexScribe vs templates, lint, tagging/index, routing, audit, calculator | Gap analysis + ops build sequence |
| Both | Align shared fields, states, payloads | Shared interface / data contract draft |
| Desmond | Integration + social feed + source-of-truth | Architecture brief preventing drift |

---

### 16. Open decisions (do not hard-code)

1. Exact per-page (or per-minute) price card, surcharges, chargeable admin pages.  
2. Whether worker share starts at 25%; reviewer pay; minimum earnings.  
3. Quality tier cut-offs, assessment pass mark, critical-error denominators.  
4. Approved AI vendor(s) and which clients allow AI.  
5. Launch transcript types: unofficial/reference only vs separate certified pathway timing.  
6. Legal drafting for monthly pay + 7-day 5% hold + dispute release.  
7. Official GlobalSolutions logo / brand sign-off for external use.  
8. **Pricing basis:** per audio minute at launch, with the rate set by an admin.

---

### 17. Final instruction

Do not treat the client platform and operations platform as separate businesses. They are two faces of the same transcription system:

- **Website** gathers and configures the work  
- **GS Deck / LexScribe** executes, validates, and records the work  
- **Finance / reporting** close the loop  
- **Social ops** feeds the same intake engine  

All four layers must stay aligned. Read this guide **with** your existing plan. Where this guide conflicts with older documents, **flag and ask** before hard-coding.

---

### Appendix A — Standards references

- Texas Judicial Branch — Uniform Format Manual (reporters’ records): https://www.txcourts.gov/jbcc/court-reporters-certification/statutes-rules-and-resources-for-court-reporters-firms/uniform-format-manual/  
- Texas Court Reporters Certification — statutes, rules, resources portal  
- ABA Formal Opinion 512 (2024) — generative AI ethics (confidentiality / supervision); apply only as relevant to client circumstances  

### Appendix B — Entity inventory (minimum)

`orders` · `audio_assets` · `processing_authorisations` · `transcript_versions` · `segments` · `speaker_labels` · `redaction_events` · `template_versions` · `worker_profiles` · `competency_assessments` · `assignments` · `qa_reviews` · `critical_issues` · `revision_requests` · `quote_estimates` · `actual_page_counts` · `settlement_ledger` · `payout_batches` · `dispute_holds` · `access_audit_logs`

---

### 18. Client feedback on segments and transcript formats

Sources reviewed include the client's segment and parenthetical feedback, the Transcript Template Catalog (18 December 2026), and Transcript Format Examples. This section defines the proposed operations work. The examples are fictional training illustrations. The earlier launch decision limits delivery to unofficial/reference work.

#### 18.1 Segment requirements

| ID | Requirement |
|---|---|
| SEG-01 | Store each segment as one unit of dialogue or one action/event. Include stable ID, order, type, speaker when applicable, text, start/end audio times, review status, flags, and sensitive tags or redaction references. Support dialogue and parenthetical/action types, with an event category where applicable. |
| SEG-02 | Let the worker listen first and click Add segment while audio plays or is paused. Capture the player’s current time as the new boundary. Maintain timeline order and allow correction of boundaries and speaker/type. Do not move the click to the end of the previous segment. |
| SEG-03 | Build the segment skeleton before running AI. Store word timestamps and speaker labels from authorised AI output where available. Assign words to the appropriate time window automatically, preserving order. Keep the original AI result and record subsequent edits. |
| SEG-04 | Preserve worker-authored action segments when filling the skeleton. Show unmatched words, overlapping speakers, missing timestamps and boundary crossings for review. Do not silently discard words or fabricate precise timing. If word timing is unavailable, offer a clearly flagged manual alignment path. |
| SEG-05 | Allow editing, splitting, moving boundaries, deleting and reviewing segments. Changes must preserve audio alignment, speaker attribution and the audit trail. Recheck affected segments after structural edits. |
| SEG-06 | Within each segment, support corrections, uncertainty/inaudible flags and sensitive tagging. Record the exact selected sensitive span and category when authorised for redaction. Preserve the unredacted master and require review before producing a separate redacted copy. |
| SEG-07 | Require human source verification of every segment before final submission. Keep unresolved issues visible to independent QA. Assemble the ordered, reviewed segments into the selected document format. |

The current editor has timed segments, speaker selection, playback, review controls and tags. The current Add segment logic can move a click to the previous segment’s end, and the AI adapter groups utterances or words into its own chunks. The requested rolling clock skeleton and word-to-segment alignment need additional work. Segment type, action categories, span-level redaction and structural edit history also need implementation review.

#### 18.2 Parentheticals

| ID | Requirement |
|---|---|
| PAR-01 | Represent a parenthetical as a separate action segment at the observed audio position. Render it on its own line with the appropriate indentation, parentheses and initial capital. Never merge it into spoken dialogue. |
| PAR-02 | Offer editable standard phrases for witness sworn or excused, exhibit marked or admitted, discussion off the record, jury present or excused, recess, proceedings concluded, objection sustained or overruled, and testimony stricken. Include exhibit identifiers and times where applicable. |
| PAR-03 | Let workers insert missed actions, move an action to the correct timestamp, convert incorrectly transcribed speech into an action, and delete invented actions. Require listening to the source. Flag uncertain timing or meaning with a best estimate. |
| PAR-04 | Validate parentheses, capitalization, separate-line placement and required fields. Flag orphaned or misaligned actions and unresolved uncertainty for QA. Automated checks cannot establish whether the event actually occurred. |

Standard examples include (The witness was sworn), (Defendant’s Exhibit 1 marked), (Defendant’s Exhibit 1 admitted), (Discussion off the record), (The witness was excused), (Jury present), (Jury excused), (Recess from 10:18 a.m. to 10:28 a.m.), (Proceedings concluded at 11:42 a.m.), (Objection sustained), (Objection overruled), and (Testimony stricken).

#### 18.3 Template selection and output

| Base | Selection and document structure |
|---|---|
| B1 UFM court proceeding | Hearing, trial or motion. Title/cover, appearances, index where required, numbered body in a ruled box. |
| B2 Deposition | Deposition. Title, appearances and stipulations, index where required, numbered ruled body, changes/signature page. |
| B3 EUO/sworn statement | Examination under oath or sworn statement. Cover with claim and parties, appearances, numbered Q&A body. |
| B4 Federal | Federal matter. Federal title and appearances, index where required, numbered body without a ruled box. |
| B5 Plain verbatim | Non-court business recording. Header with title, date and participants, speaker-labelled paragraphs, optional timestamps, no line numbers or certificate. |

TEMPLATE-01: Select the base from structured intake fields. Plain verbatim selects B5, federal selects B4, and the remaining proceeding type selects B1, B2 or B3. Store the selected template version and show it in the worker workspace. Reject incomplete or contradictory intake for review.

TEMPLATE-02: B1 through B4 use true verbatim. B5 permits true or clean verbatim. Preserve speech in the master and apply approved clean formatting to the appropriate output. Support timestamps off, periodic or per speaker change. Record the interval for periodic timestamps.

TEMPLATE-03: The catalog names V1–V10 using base and source/certificate combinations. V1/V2/V4/V5/V7/V8 include certificate variants in the reference material. At launch produce unsigned unofficial/reference outputs only. Retain the catalog mapping for future separately approved work and never generate a signed or official certificate automatically. B5 has no certificate. B4’s certificate variant requires a separate approved pathway.

TEMPLATE-04: Support protected identities as initials from the first line when required by the order. The catalog mentions juvenile and termination cases. Map termination explicitly in the intake vocabulary and confirm applicable policy with the client before enabling that rule. Preserve restricted identity mapping for authorised review.

TEMPLATE-05: Apply standard or approved client house style for captions, fonts and margins. Use a common numbered body renderer for B1–B4 and a plain renderer for B5. Validate applicable page layout, Q/A, speaker labels and parentheticals. The examples show 25 numbered lines and a box for B1/B2, no box for B4, and a numbered B3 example. Confirm B3 box treatment and optional index/appearance rules with the client before freezing templates.

TEMPLATE-06: Always produce a per-matter glossary and sensitive-data index, including an explicit “none found” result when appropriate. Populate page/line references after pagination. Produce a separate redacted copy only when authorised and requested. Apply masking to approved spans, retain the original, and record reviewer approval and output versions. Restrict access to the index because it can contain private values.

#### 18.4 Acceptance criteria

| ID | Evidence required |
|---|---|
| SEG-AT-01 | Click at 12.4 seconds during playback and verify the new boundary remains at that position even when an earlier segment ends later. |
| SEG-AT-02 | Fill a human-created skeleton with timed AI words. Verify each word appears once in the correct window, action segments remain intact, and ambiguous words are flagged. |
| SEG-AT-03 | With AI off, complete the same workflow manually without an AI provider call. |
| PAR-AT-01 | Insert a missed exhibit action, reposition a recess, convert spoken-looking action text and remove an invented event. Confirm separate lines and audit history. |
| PAR-AT-02 | Flag uncertain action timing and block final approval while a critical issue remains unresolved. |
| TEMPLATE-AT-01 | Exercise B1–B5 selection, true/clean constraints, timestamp settings and protected identities using the sample cases. No launch output contains an official certificate. |
| TEMPLATE-AT-02 | Render representative pages and verify applicable line numbering, box treatment, page order, glossary, sensitive index and page/line references against the examples. |
| TEMPLATE-AT-03 | Generate an authorised redacted copy and verify the master remains unchanged, the selected spans are masked, and access and approval are recorded. |

#### 18.5 Questions for client confirmation

1. Does each click start a new segment and close the previous one, or should the worker also set an explicit end? How should simultaneous speakers or overlapping actions be represented?
2. For words crossing a boundary or missing word timestamps, should the worker choose the segment, and what evidence should QA see?
3. Please confirm the B3 box treatment, optional index/appearance rules, and the exact approved masking and initials policy for each case type. The catalog mentions termination, which is not currently a distinct case type.

#### 18.6 Implementation and operations

- The editor captures playback boundaries, supports dialogue and action segments, splitting, timing changes, speaker and Q/A labels, flags and verification. AI word alignment preserves actions and surfaces ambiguous or untimed words for manual review.
- Provider output and confirmed replacement snapshots are retained with transcription jobs. A confirmed rerun preserves the worker's timeline where available.
- Admin task details configure the proceeding, timestamp mode, approved house style, optional front matter and protected identities. B1–B5 resolve to unsigned reference output. The catalog mapping retains V1–V10 for future approved pathways.
- Juvenile and termination orders require protected-name review. Other orders can enable it explicitly. Admins confirm the client’s redaction categories before a proofreader approves exact selected spans. Changed source content invalidates approval.
- DOCX and PDF reference downloads share the preview pagination. Redacted downloads require a current approved copy. The original transcript remains stored separately.
- Apply Alembic revision `0012` after `0011` before using these fields. Existing orders fall back to the prior format until an admin selects a proceeding and confirms any required policies.
- Review representative client documents and house fonts before production sign-off. Official certificates remain outside launch scope.

---

<a id="docs-globalsolutions-kelvin-kibiru-transcription-operations-development-plan-v1-1-official-brand"></a>

# GlobalSolutions Kelvin Kibiru Transcription Operations Development Plan v1.1 Official Brand

*Previously: `docs/GlobalSolutions_Kelvin_Kibiru_Transcription_Operations_Development_Plan_v1.1_Official_Brand.md`*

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

### 1 Business rules · 2 Platform reuse · 3 Operational workflow · 4 AI and workspace · 5 Texas

formatting · 6 Quality and training · 7 Allocation and shifts · 8 Finance · 9 Integrations and data ·
10 Security · 11 Dashboards · 12 Delivery phases · 13 Acceptance tests · 14 Risks and decisions ·
Appendix: standards and definitions.

### 01 Confirmed rules and controlled assumptions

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

### 02 Reuse-first system adaptation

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

### 03 End-to-end operational workflow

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

### 04 AI assistance and transcription workspace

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

### 05 Texas-specific formatting and transcript integrity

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

### 06 Quality architecture: one transparent score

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

### 07 QA controls and escalation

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

### 08 Training, testing and eligibility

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

### 09 Allocation, shifts and workforce control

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

### 10 Per-page production economics and settlement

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

### 11 System contracts, roles and audit data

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

### 12 Security, privacy and integrity requirements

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

### 13 Management dashboard: daily operating cockpit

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

### 14 Delivery plan and development gates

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

### 15 Developer acceptance tests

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

### 16 Developer ownership and open decisions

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

---

<a id="docs-formal-transcript-template-catalog"></a>

# Transcript Template Catalog

*Previously: `docs/formal/Transcript Template Catalog.pdf`*

The original page layouts are preserved in [Formal Transcript Templates and Examples](formal/Formal_Transcript_Templates_and_Examples.pdf).

### Page 1

```text
Transcript Template Catalog

As of 2026-12-18 · Prepared by Erick Otuoma

Every version of transcript a worker could be asked to produce, and how the system pre-
populates the correct template from a client order. For developers building the text-formatting
engine, and for workers to understand the full range. Companion to the Functional Specification
and the Redaction Workflow & Intake Form.


1. How the System Picks a Template
Every transcript is one base structure plus a set of toggles. The client order sets both, so the
worker portal opens the right template already configured. The worker never builds a format
from scratch.

   Base structure: decides the overall shape of the document, such as the front pages, whether
    the body has a ruled box and numbered lines, and whether a certificate is attached. There
    are five of them (Section 2).
   Toggles: smaller settings layered onto the base, such as which certificate page appears,
   whether names become initials, timestamps, and whether a redacted copy is produced
    (Section 3).
  The order fills both in advance: the intake answers map to a base plus its toggles (Section
     5). The template loads pre-configured, so the worker only transcribes.

Why build it this way:

   Consistency becomes structural, not something each worker has to remember.
  A new client need is usually a new toggle or one new base, not a rewrite of everything.
   Developers build a single template engine driven by (base + toggles), rather than dozens of
    separate documents.


2. The Base Structures
Five base document shapes. The first four share the same numbered-line body engine; they
differ mainly in their front and end matter and whether the body sits in a ruled box. The fifth is
the plain, non-court format.

Base           Used for          Front matter     Body style       End matter
B1 UFM Court     Hearings, trials,    Title/cover page,  25 numbered      Certificate
Proceeding       motions          appearances,       lines in a ruled
                                    index             box; Q&A and
                                                       colloquy
B2 Deposition     Depositions       Cover,          25 numbered      Signature/errata
```

### Page 2

```text
                                 appearances       lines in a ruled    page, then
                               and stipulations,   box; Q&A and      certificate
                                    index             colloquy
B3 EUO / Sworn   Examinations     Cover (claim and  25 numbered      Certificate
statement        under oath,        parties),             lines; Q&A          (lighter front
                 recorded sworn   appearances                       matter than B1)
                 statements
B4 Federal court   Federal court      Federal title      25 numbered     Federal
transcript         matters           page,                lines, no box       certificate
                                   appearances,
                                    index
B5 Plain           Interviews,       Simple header     Speaker-labelled  None
verbatim         meetings, non-      (title, date,        paragraphs,
(business)         court recordings   parties)           optional
                                                   timestamps; no
                                                                line numbers, no
                                                box


Notes for the build:

  B1 to B4 can reuse one body-rendering component (25 lines, speaker/Q&A rules). The
    differences are the box on or off, and the front and end matter.
  B5 is a separate, simpler renderer: no box, no line numbers, full speaker names.
  The index and appearances pages are optional blocks: a short job (such as a single motion)
   may skip the index.


3. The Toggles
Toggles are the settings the order layers onto a base. Each one is driven by an intake answer.

Toggle               Options           What it changes       Set by (intake)
Source & certificate    Stenographic (CSR) /   The front page          Certified? plus how it
                        Electronic recording    wording and which    was recorded
                      (court-approved         certificate page is
                         transcriber) /           attached, or none
                        Uncertified (no
                           certificate)
Verbatim mode       True / Clean         Whether fillers and    Verbatim style
                                                    false starts are kept
                                             or tidied
Timestamping          Off / Periodic / Per     Timestamps printed   Timestamping
                      speaker change         in the body
Protected identity    Names / Initials from  A minor's name       Case type (juvenile or
                          start               shown as initials       termination)
                                            throughout, from the
                                                             first line
```

### Page 3

```text
Redaction output      Unredacted only /     Whether a second, X-   Filed/public plus
                       Also produce         masked copy is        redacted-copy choice
                      redacted copy         generated from the
                                                        final record
House style          Our standard / Client   Caption wording,      House style
                     template                fonts, margins where
                                         a client supplies their
                                 own


Rules the engine must enforce:

   Court bases (B1 to B4) are always true verbatim. The clean option applies only to plain
    verbatim (B5).
   Plain verbatim (B5) is never certified: the certificate toggle does not apply to it.
   Federal (B4) uses the federal certificate; it cannot take the CSR or court-approved-
    transcriber certificate.
  The redacted-copy toggle produces an extra output, it does not change the original. The
   unredacted certified record is always kept.
   Protected identity is not optional once the case type demands it: juvenile and termination
    force initials.


4. The Version Matrix
The named configurations a worker could be asked to produce. Each is a base plus its
source/certificate toggle. The remaining toggles (initials, timestamps, redacted copy) layer on
top without creating a new version.

Version              Base                    Certificate           Produced when
V1 Court record,      B1                 CSR             UFM hearing/trial,
stenographic                                                      reported by a CSR,
                                                                               certified
V2 Court record,      B1                   Court-approved     UFM hearing/trial
from recording                                  transcriber           from an audio
                                                                       recording, certified
V3 Court record,      B1                None            UFM hearing/trial,
uncertified                                                                      client's own reporter
                                                                                  certifies
V4 Deposition,       B2                 CSR                   Deposition reported
stenographic                                                  by a CSR, certified
V5 Deposition, from   B2                   Court-approved        Deposition from an
recording                                       transcriber            audio recording,
                                                                               certified
V6 Deposition,       B2                None                  Deposition, client's
uncertified                                           own reporter
                                                                                  certifies
```

### Page 4

```text
V7 EUO / sworn      B3                   Court-approved       Examination under
statement                                       transcriber, or none    oath or recorded
                                                           sworn statement
V8 Federal transcript   B4                    Federal                Federal court matter
V9 Plain verbatim,     B5                None                Non-court recording,
true                                                              every word kept
V10 Plain verbatim,    B5                None                Non-court recording,
clean                                                                                      fillers tidied


Add-on toggles that can apply to any of V1 to V8 without changing the version:

    Initials from start when the case type is juvenile or termination.
  Timestamping (periodic or per speaker) when the client asks.
   Redacted copy produced alongside the original when the transcript will be filed or made
    public.

So the full set the system can emit is these ten versions, each optionally carrying one or more of
those three add-ons.


5. Pre-population Logic & Worked Examples
This is the logic the booking vehicle runs when an order arrives. It reads the intake answers,
picks the base, sets each toggle, then opens that template pre-configured on the worker's
portal.

Picking the base:

   Transcript type = plain verbatim, then base = B5.
   Transcript type = federal, then base = B4.
   Otherwise, use the proceeding type: hearing/trial/motion then B1; deposition then B2; EUO
    or sworn statement then B3.

Setting the toggles:

   Certified? and how it was recorded set the certificate: certified + stenographic then CSR;
    certified + from a recording then court-approved transcriber; uncertified then none.
   Verbatim style sets the verbatim mode (B5 only; B1 to B4 are forced to true).
   Timestamping sets the timestamp toggle.
   Case type = juvenile or termination forces initials from the start.
   Filed/public plus the redacted-copy choice sets whether a redacted copy is produced.
  House style = client template swaps caption, fonts and margins.

Worked examples:
```

### Page 5

```text
  County court hearing, court's audio recording, civil, to be filed, redacted copy needed:
   base B1, from a recording so court-approved transcriber (version V2), true verbatim, names,
    plus the redacted-copy step. Portal opens V2 with redaction enabled.
   Deposition reported by our CSR, certified, not public: base B2, CSR (V4), true verbatim, no
    redacted copy. Portal opens V4.
   Insurance EUO from an audio recording, for the adjuster's own use, timestamps per
    speaker: base B3, uncertified so no certificate (V7 uncertified), true verbatim, timestamps
    per speaker. Portal opens V7.
  Law firm's internal interview recording, clean verbatim, periodic timestamps: base B5,
    clean (V10), no certificate, periodic timestamps. Portal opens V10.
   Juvenile court hearing, from a recording, certified, to be filed: base B1, court-approved
    transcriber (V2), true verbatim, initials forced from the start, redacted copy per the filing
    need. Portal opens V2 with initials enforced.

The outcome: the worker opens a template that is already the right version with the right
toggles. Their job is to transcribe and tag, not to choose or configure the format.
```

---

<a id="docs-formal-transcript-format-examples"></a>

# Transcript Format Examples

*Previously: `docs/formal/Transcript Format Examples.pdf`*

The original page layouts are preserved in [Formal Transcript Templates and Examples](formal/Formal_Transcript_Templates_and_Examples.pdf).

### Page 1

```text
           TRANSCRIPT FORMAT EXAMPLES



 Rendered examples of every transcript version a worker could produce,
  with the mandatory pages for each: cover/title, appearances, index,
 body, certificate, and any special pages. Companion to the Transcript
                           Template Catalog.


  Formatted to the Uniform Format Manual for Texas Reporters' Records.
All names, numbers and certificates are invented: this shows form only.





                      SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 2

```text
              Mandatory Pages by Base

Base                     Mandatory pages (in order)


B1 UFM Court             Title or cover page, appearances, index, body,

                         certificate (unless uncertified)

B2 Deposition            Title page, appearances + stipulations, index, body,

                         changes & signature page, certificate

B3 EUO                   Cover (claim + parties), appearances, body, certificate

B4 Federal               Federal title page, appearances, index, body,

                         federal certificate

B5 Plain verbatim        Header (title, date, participants), body. No certificate.

Always-present, regardless of base:

  • Sensitive-data index (the list of tagged private items; 'none found' if clean)

  • Per-matter glossary / term list (correct spellings of names and terms)

  • A redacted copy, only when the order requires one





            SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 3

```text
         BASE B1 — UFM COURT PROCEEDING

Versions V1 (stenographic), V2 (from recording), V3 (uncertified)





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 4

```text
B1 TITLE PAGE  (V1, stenographic: 'reported by machine shorthand')



                     REPORTER'S RECORD
                    VOLUME 1 OF 1 VOLUME
             TRIAL COURT CAUSE NO. CR-2024-0831


   THE STATE OF TEXAS        )   IN THE DISTRICT COURT
                             )
   VS.                       )   167TH JUDICIAL DISTRICT
                             )
   MARCUS D. ELLISON,        )   TRAVIS COUNTY, TEXAS
           Defendant.        )


             *  *  *  *  *  *  *  *  *  *  *  *
          HEARING ON DEFENDANT'S MOTION TO SUPPRESS
             *  *  *  *  *  *  *  *  *  *  *  *


   On the 14th day of October, 2024, the following
   proceedings came on to be heard in the above-entitled and
   numbered cause before the Honorable Carla J. Reyes, Judge
   presiding, held in Austin, Travis County, Texas:

        Proceedings reported by machine shorthand.





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 5

```text
B1 COVER PAGE  (V2, from recording: electronic-recording cover)


              TRANSCRIPTION OF ELECTRONICALLY
                    RECORDED PROCEEDINGS

                   CAUSE NO. CR-2024-0831


   THE STATE OF TEXAS        )   IN THE DISTRICT COURT
                             )
   VS.                       )   167TH JUDICIAL DISTRICT
                             )
   MARCUS D. ELLISON,        )   TRAVIS COUNTY, TEXAS
           Defendant.        )


             *  *  *  *  *  *  *  *  *  *  *  *
          HEARING ON DEFENDANT'S MOTION TO SUPPRESS
             *  *  *  *  *  *  *  *  *  *  *  *


   Date of proceedings:  October 14, 2024
   Location:  District Courthouse, Austin, Travis County, Texas
   Judge presiding:  Honorable Carla J. Reyes
   Method of recording:  Digital audio recording (court system)

   WITNESS:   Officer Raymond Soto

   Transcription prepared by:  court-approved transcriber





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 6

```text
B1 APPEARANCES PAGE  (all B1 versions)


                    A P P E A R A N C E S


 FOR THE STATE OF TEXAS:          FOR THE DEFENDANT:

 MS. DANA WHITFIELD               MR. ALLEN T. PRUITT
 SBOT NO. 24055417                SBOT NO. 24088150
 Travis County District           Pruitt & Associates
   Attorney's Office              1204 Nueces Street, Ste 300
 509 West 11th Street             Austin, Texas 78701
 Austin, Texas 78701              ATTORNEY FOR DEFENDANT
 ATTORNEY FOR THE STATE





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 7

```text
B1 INDEX PAGE  (all B1 versions)

                          VOLUME 1
                HEARING ON MOTION TO SUPPRESS
 OCTOBER 14, 2024                               Page      Vol.

 Announcements ................................. 4        1
 Defendant's Motion to Suppress urged .......... 4        1

 DEFENSE WITNESS             Direct    Cross
 Raymond Soto                 5         7

 Argument of Counsel ........................... 8        1
 Ruling of the Court ........................... 9        1
 Adjournment ................................... 9        1
 Reporter's Certificate ........................ 10       1





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 8

```text
       B1 BODY  (25-line ruled box; all B1 versions)



                                                                       5

 1                          P R O C E E D I N G S

 2

 3                   (Open court, defendant present, no jury)

 4

 5                   THE COURT: We're on the record in Cause No.

 6    CR-2024-0831. Mr. Pruitt, you may call your first witness.

 7                   MR. PRUITT: The defense calls Officer Raymond

 8    Soto.

 9                   (The witness was sworn)

10

11                              RAYMOND SOTO,

12    having been first duly sworn, testified as follows:

13

14                            DIRECT EXAMINATION

15    BY MR. PRUITT:

16         Q.   Please state your name for the record.

17         A.   Raymond Soto.

18         Q.   What first drew your attention to the vehicle?

19         A.   It was traveling without a functioning rear license

20    plate lamp.

21                   MR. PRUITT: Pass the witness.

22

23

24

25

                           SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 9

```text
B1 CERTIFICATE  (V1): Reporter's Certificate, signed by a CSR

                      REPORTER'S CERTIFICATE

 THE STATE OF TEXAS            )
 COUNTY OF TRAVIS              )

        I, Jordan M. Avery, Official Court Reporter in and for the
   167th District Court of Travis County, State of Texas, do
   hereby certify that the above and foregoing contains a
   true and correct transcription of all portions of evidence
   and other proceedings requested in writing by counsel for
   the parties.

        WITNESS MY OFFICIAL HAND this the ____ day of
   ____________, 2024.



                             Jordan M. Avery, Texas CSR No. 9999
                             Expiration Date: 12/31/2026
                             Official Court Reporter
                             167th District Court, Travis County, Texas





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 10

```text
B1 CERTIFICATE  (V2): Certification of court-approved Transcriber

                   CERTIFICATION OF TRANSCRIBER

        I, Naomi R. Carter, court-approved transcriber, certify
   that the foregoing is a true and correct transcription, to
   the best of my ability, from the audio recording of the
   proceedings in the above-entitled matter.

        I further certify that I am neither counsel for, related
   to, nor employed by any of the parties, and am not
   financially interested in the outcome.



        Signature of Transcriber           Date



        Naomi R. Carter
        Approved Transcriber
        Houston, Texas





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 11

```text
B1 (V3): Uncertified — no certificate page





                V3 — Uncertified Court Record



 Same pages as V1/V2 (title, appearances, index, body), with one

           difference: NO certificate page is attached.


  The record ends after the body. The client's own reporter adds

  their certificate when they file it. We deliver the formatted,

                    unsigned transcript only.


In the system this is the 'certificate = none' toggle on base B1.





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 12

```text
           BASE B2 — DEPOSITION

Versions V4 (CSR), V5 (from recording), V6 (uncertified)





         SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 13

```text
B2 TITLE PAGE  (deposition)



                   CAUSE NO. 2024-CV-55120


   ALUBONE HOLDINGS, LLC,    )   IN THE DISTRICT COURT
           Plaintiff,        )
   VS.                       )   334TH JUDICIAL DISTRICT
                             )
   RIVERGATE SUPPLY CO.,     )
           Defendant.        )   HARRIS COUNTY, TEXAS



             *  *  *  *  *  *  *  *  *  *  *  *

                     ORAL DEPOSITION OF
                        GRACE OTIENO
                     SEPTEMBER 9, 2024

             *  *  *  *  *  *  *  *  *  *  *  *


   ORAL DEPOSITION OF GRACE OTIENO, produced as a witness at
   the instance of the Defendant, taken in the above-styled
   cause on September 9, 2024, from 9:30 a.m. to 11:05 a.m.,
   before Jordan M. Avery, CSR, reported by machine
   shorthand, at 1000 Louisiana Street, Houston, Texas,
   pursuant to the Texas Rules of Civil Procedure.





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 14

```text
B2 APPEARANCES + STIPULATIONS


                    A P P E A R A N C E S


 FOR THE PLAINTIFF:               FOR THE DEFENDANT:

 MS. PRIYA OWENS                  MR. DANIEL HALE
 Owens Trial Law, PLLC            Hale & Cruz LLP
 Houston, Texas                   Houston, Texas


 S T I P U L A T I O N S

 It is stipulated by and between counsel that the
 deposition of GRACE OTIENO may be taken pursuant to notice
 and the Texas Rules of Civil Procedure; that objections,
 except as to form, are reserved until the time of trial.





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 15

```text
B2 INDEX  (examination, exhibits, signature, certificate)

                         I N D E X

 Appearances ...................................           2
 Stipulations ..................................           2
 EXAMINATION
 Direct Examination by Mr. Hale ................           4
 Cross-Examination by Ms. Owens ................          22

 Changes and Signature .........................          30
 Reporter's Certification ......................          32

 EXHIBITS
 Exhibit 1  Supply agreement ...................           8
 Exhibit 2  Delivery log .......................          14





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 16

```text
       B2 BODY  (deposition, 25-line ruled box)



                                                                       4

 1                              GRACE OTIENO,

 2    having been first duly sworn, testified as follows:

 3

 4                            DIRECT EXAMINATION

 5    BY MR. HALE:

 6         Q.   Please state your name and your role at Alubone

 7    Holdings.

 8         A.   Grace Otieno. I'm the operations manager.

 9         Q.   Did you sign the supply agreement with Rivergate?

10         A.   Yes, on March 14th.

11                   MR. HALE: I'll mark this as Exhibit 1.

12                   (Deposition Exhibit 1 marked)

13

14

15

16

17

18

19

20

21

22

23

24

25

                           SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 17

```text
B2 CHANGES AND SIGNATURE PAGE  (errata; mandatory for depositions)

                      CHANGES AND SIGNATURE

 I, GRACE OTIENO, have read the foregoing deposition and
 hereby affix my signature that same is true and correct,
 except as noted below:

 PAGE   LINE        CHANGE                    REASON

 ____   ____   ____________________   ______________

 ____   ____   ____________________   ______________

 ____   ____   ____________________   ______________

 ____   ____   ____________________   ______________




                            GRACE OTIENO

 SUBSCRIBED AND SWORN TO before me on this ____ day of
 ____________, 2024.





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 18

```text
B2 CERTIFICATE  (V4 CSR; note V5/V6 variants)

                     REPORTER'S CERTIFICATION
                       DEPOSITION OF GRACE OTIENO

        I, Jordan M. Avery, Certified Shorthand Reporter in and
   for the State of Texas, hereby certify that the witness
   was duly sworn and that the transcript is a true record of
   the testimony given by the witness.

        I further certify that I am neither counsel for, related
   to, nor employed by any party, and have no financial
   interest in the action.



                             Jordan M. Avery, Texas CSR No. 9999
                             Expiration Date: 12/31/2026
                             Firm Registration No. 000


 Note: for V5 this page is replaced by the court-approved
 transcriber certification; for V6 (uncertified) it is
 omitted.





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 19

```text
 BASE B3 — EUO / SWORN STATEMENT

                  Version V7





SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 20

```text
B3 COVER PAGE  (claim and parties)



                   EXAMINATION UNDER OATH
                             OF
                      DAVID N. MWANGI

                   Claim No. HO-2024-44821


   IN RE:                       )   CLAIM FOR BENEFITS
                                )
   DAVID N. MWANGI              )   UNDER POLICY NO.
           Claimant.            )   HO-99217



   Date:  August 5, 2024
   Location:  Offices of Summit Mutual, Dallas, Texas
   Taken by:  Counsel for the insurer
   Method of recording:  Digital audio recording





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 21

```text
B3 APPEARANCES


                    A P P E A R A N C E S


 FOR THE INSURER:                 FOR THE CLAIMANT:

 MS. LAUREN KHAN                  MR. JOSEPH ABARA
 Summit Mutual Legal              Abara Law Office
 Dallas, Texas                    Dallas, Texas


 ALSO PRESENT:

 David N. Mwangi, Claimant





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 22

```text
       B3 BODY  (examination under oath)



                                                                       3

 1                             DAVID N. MWANGI,

 2    having been first duly sworn, testified as follows:

 3

 4                               EXAMINATION

 5    BY MS. KHAN:

 6         Q.   Please state your full name for the record.

 7         A.   David Ngugi Mwangi.

 8         Q.   Were you the owner of the property on the date of

 9    loss?

10         A.   Yes, I was.

11         Q.   Tell me, in your own words, what happened that night.

12         A.   I came home around nine and found the back door open.

13

14

15

16

17

18

19

20

21

22

23

24

25

                           SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 23

```text
B3 CERTIFICATE  (V7): court-approved transcriber

                   CERTIFICATION OF TRANSCRIBER

        I, Naomi R. Carter, court-approved transcriber, certify
   that the foregoing is a true and correct transcription, to
   the best of my ability, from the audio recording of the
   proceedings in the above-entitled matter.

        I further certify that I am neither counsel for, related
   to, nor employed by any of the parties, and am not
   financially interested in the outcome.



        Signature of Transcriber           Date



        Naomi R. Carter
        Approved Transcriber
        Houston, Texas





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 24

```text
BASE B4 — FEDERAL COURT TRANSCRIPT

                  Version V8





 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 25

```text
B4 TITLE PAGE  (federal; appearances on title page)


                UNITED STATES DISTRICT COURT
             FOR THE SOUTHERN DISTRICT OF TEXAS
                      HOUSTON DIVISION


   UNITED STATES OF AMERICA,   )   Criminal Action
                               )
   VS.                         )   No. H-24-CR-0912
                               )
   ANDRE L. FOSTER,            )
           Defendant.          )


                TRANSCRIPT OF MOTION HEARING
             BEFORE THE HONORABLE ELAINE T. PARK
                UNITED STATES DISTRICT JUDGE
                      OCTOBER 2, 2024


 APPEARANCES:
      For the Government:  Mr. Carl Reyes, AUSA
      For the Defendant:   Ms. Tanya Brooks, Federal Public Defender
      Court Reporter:      Megan L. Dole, RMR, CRR





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 26

```text
       B4 BODY  (federal: numbered lines, NO box)



                                                                       2

 1                          P R O C E E D I N G S

 2

 3                   THE COURT: We're on the record in United States

 4    versus Foster. Counsel, state your appearances.

 5                   MR. REYES: Carl Reyes for the United States, Your

 6    Honor.

 7                   MS. BROOKS: Tanya Brooks for Mr. Foster.

 8                   THE COURT: We're here on the defendant's motion

 9    to compel. Ms. Brooks.

10         Q    Agent, when did you first request the records?

11         A    In July of last year.

12

13

14

15

16

17

18

19

20

21

22

23

24

25

                           SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 27

```text
B4 CERTIFICATE  (V8): federal official court reporter



                           CERTIFICATE


        I certify that the foregoing is a correct transcript from
   the record of proceedings in the above-entitled matter.



                             Megan L. Dole, RMR, CRR
                             Official Court Reporter
                             United States District Court
                             Southern District of Texas





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 28

```text
BASE B5 — PLAIN VERBATIM (BUSINESS)

Versions V9 (true), V10 (clean) — no certificate





  SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 29

```text
B5 BODY  (V9, true verbatim: every word, fillers kept)


                         TRANSCRIPT
         Client Intake Interview — Rivergate Matter


   Date:  September 2, 2024
   Recording length:  00:42:11
   Participants:  Interviewer (I), Grace Otieno (G)
   Style:  true verbatim (every word kept)

 [00:00:05]  I:         Okay, so, um, can you, can you just tell
   me what happened with the, with the first
   shipment?

 [00:00:12]  G:         Yeah so -- I mean, honestly it was, it was
   a mess. They, uh, they just never showed
   up, you know?

 [00:00:19]  I:         Right, right.

 [00:00:21]  G:         And I called like three times and nobody,
   nobody picked up.





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 30

```text
B5 BODY  (V10, clean verbatim: same passage, tidied)


                         TRANSCRIPT
         Client Intake Interview — Rivergate Matter


   Date:  September 2, 2024
   Recording length:  00:42:11
   Participants:  Interviewer (I), Grace Otieno (G)
   Style:  clean verbatim (fillers removed)

 [00:00:05]  I:         Can you tell me what happened with the
   first shipment?

 [00:00:12]  G:         It was a mess. They never showed up.

 [00:00:19]  I:         Right.

 [00:00:21]  G:         I called three times and nobody picked up.





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 31

```text
             ADD-ONS

  Toggles that layer onto any court version





SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 32

```text
       ADD-ON: initials from start (juvenile/termination)





 1         (Add-on: initials from the start, juvenile/termination)

 2

 3    BY MS. OWENS:

 4         Q.   Who was in the vehicle with you?

 5         A.   My daughter, A.O.

 6         Q.   And how old was A.O. at that time?

 7         A.   She was seven.

 8

 9                   (The child is referred to by initials throughout,

10                   by order of the Court)

11

12

13

14

15

16

17

18

19

20

21

22

23

24

25

                           SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 33

```text
       ADD-ON: timestamping





 1                (Add-on: timestamping, per speaker change)

 2

 3                   THE COURT: [10:02:14] Go ahead, Counsel.

 4                   MR. PRUITT: [10:02:16] Thank you, Your Honor.

 5         Q.   [10:02:18] State your name, please.

 6         A.   [10:02:20] Raymond Soto.

 7

 8

 9

10

11

12

13

14

15

16

17

18

19

20

21

22

23

24

25

                           SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 34

```text
ADD-ON: redacted copy (derived from the tagged original)



                      Add-on: Redacted copy


 Unredacted certified original (retained):

    6   A.   Grace Otieno. I was born March 3rd, 1986.
    8   A.   4418 Rockaway Place, Houston.
   10   A.   My daughter, Amara Otieno.


 Redacted copy (derived; X per omitted character):

    6   A.   Grace Otieno. I was born XXXXXXXXXXXXXXX.
    8   A.   XXXXXXXXXXXXXXXXXXX, Houston.
   10   A.   My daughter, XXXXX XXXXXX.





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 35

```text
  ALWAYS-PRESENT REFERENCE PAGES

           Produced with every job





SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```

### Page 36

```text
GLOSSARY / TERM LIST + SENSITIVE-DATA INDEX

              Per-Matter Glossary / Term List

 Matter: Alubone Holdings v. Rivergate Supply  (2024-CV-55120)

 Term heard                Render as                Note

 Grace Otieno              Otieno (not Otiano)      Plaintiff's ops mgr

 Rivergate Supply Co.      Rivergate (one word)     Defendant

 Amara (child)             A.O. (initials)          Juvenile protection

 Exhibit P-1               the supply agreement     Signed 14 Mar 2024

 bill of lading            b/l after first use      Shipping term

 Also always produced: the sensitive-data index

   Page:Line   Type          Item flagged
   3:6         DOB           March 3rd, 1986
   3:8         ADDRESS       4418 Rockaway Place, Houston
   3:10        MINOR-NAME    Amara Otieno





                 SAMPLE — TRAINING ILLUSTRATION, NOT A CERTIFIED RECORD OF ANY REAL PROCEEDING
```
