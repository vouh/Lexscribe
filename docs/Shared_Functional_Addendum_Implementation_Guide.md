# Shared Functional Addendum — Implementation Guide

**For:** Kelvin Kibiru (Dev 2 — GS Deck / LexScribe operations) · Kelvin Ndungu (Dev 1 — client platform)  
**Also:** Desmond (architecture) · GlobalSolutions management  
**Supplements:** [`GlobalSolutions_Shared_Functional_Addendum_KelvinK_KelvinN_v1.0.md`](GlobalSolutions_Shared_Functional_Addendum_KelvinK_KelvinN_v1.0.md), [`GlobalSolutions_Kelvin_Kibiru_Transcription_Operations_Development_Plan_v1.1_Official_Brand.md`](GlobalSolutions_Kelvin_Kibiru_Transcription_Operations_Development_Plan_v1.1_Official_Brand.md), [`Functional_Specification_For_Developer_Use.md`](Functional_Specification_For_Developer_Use.md), [`Developer_2_Development_Plan.md`](Developer_2_Development_Plan.md)  
**Product:** GlobalSolutions Texas Legal Transcription Platform (LexScribe / GS Deck)  
**Doc status:** Implementation briefing · decisions and open dependencies flagged  
**Issued from source material:** 17 November 2026 (Ops Engine v1.1 + Shared Addendum)

---

## 1. How to use this guide

This file does **not** replace the workstream plans or the PDF originals. Use it as the **build checklist**: what both developers must implement the same way, who owns what, and how to prove done.

Read alongside:

1. Kibiru — Transcription Operations / GS Deck workstream  
2. Ndungu — Client platform / website scope  
3. Functional Specification (developer use)  
4. This guide — shared vocabulary, order stack, gates, ATs, open decisions  

**Architectural rule:** Client platform, operations platform, and future social acquisition must behave as **one connected system** even if built by different people.

**Where docs conflict:** Flag explicitly and get management confirmation before hard-coding. Do not silently pick a side.

---

## 2. Executive mandate (desired outcome)

Adapt GS Deck / LexScribe into a controlled transcription **production engine** while preserving support for other GlobalSolutions lines. This is adaptation and integration — not a replacement platform.

| Outcome | Meaning |
|---|---|
| Secure workflow | Paid client order → authorised workers → TX-formatted transcript → verified delivery |
| Auditable | Every assignment, AI call, edit, QA decision, download, and payout is logged |
| Measurable | Quality index, pages, capacity, AI ON/OFF impact |
| Settled | Monthly worker earnings with 5% seven-day dispute retention |

### Accountability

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

### Scope

**In scope (ops):** Identity, screening, assignment, secure audio workspace, AI toggle, edit/redaction, document generation, independent QA, rework, quality scores, capacity metrics, worker ledger, dashboards, client callbacks.

**Out of scope for Kibiru:** Public marketing site, prospecting, client checkout/Stripe UI, social CRM — unless explicitly delegated.

**Service restriction:** Launch supports authorised **unofficial/reference** transcription, proofreading, and subcontract work. Official filing / certified court records need a separate legal pathway — no automatic certification implied.

---

## 3. Shared source-of-truth rules (both developers)

| Area | Required behaviour | Status |
|---|---|---|
| Jurisdiction | Texas-only launch | Confirmed |
| Services | Transcription + proofreading/scoping | Confirmed |
| Delivery modes | Unofficial/reference only at launch; certification requires a separate approved pathway | Launch decision |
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

## 4. Shared vocabulary (do not redefine)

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

## 5. End-to-end workflow (one connected system)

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

### State machine (ops)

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

### Exception branches

- Poor / unintelligible audio → timestamp + query; pause/reprice only after authorised action.  
- Uncertain speaker → flag for reviewer; never guess.  
- Uncertain redaction authority → escalate; keep original evidence restricted.  
- Missed acceptance gate or unapproved AI → block delivery + logged escalation.

---

## 6. Impact by developer

### 6.1 Kelvin Ndungu — client platform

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

### 6.2 Kelvin Kibiru — operations / GS Deck (LexScribe worker + core)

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

### LexScribe code map (Kibiru)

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

## 7. AI and workspace (implementation)

| Mode | Behaviour |
|---|---|
| **AI ON** | Authorised provider draft → worker verifies **full** recording; correct omissions, hallucinations, names, legal terms, speakers, timestamps, punctuation, format; redactions only under approved instructions. AI is internal tooling — never “certified” by itself. |
| **AI OFF** | Full manual transcript. **No** AI API, background transcription, or AI audio analysis. |

### Workspace minimums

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

## 8. Texas formatting (implementation)

- Profile: Texas first; configurable by proceeding / contract / deliverable.  
- Private/reference must **not** be labeled as official court record.  
- UFM baseline: 8.5×11, **25 numbered double-spaced lines** per full page where UFM applies (not the old 15-line screenshot assumption).  
- Verbatim speech integrity; correct Q./A., parentheticals, speakers.  
- Timestamps when contract requires.  
- Redaction only when authorised + audited.  
- Title / appearances / indexes / exhibits / certification pages only when required for that output.

Authoritative: Texas Judicial Branch Uniform Format Manual §§ 2.1–2.19, 3.13–3.22.

---

## 9. Quality, training, allocation

### Rubric (100 points)

| Dimension | Weight |
|---|---|
| Critical content accuracy | 40% |
| Texas format / compliance | 25% |
| Source verification / correction | 20% |
| Revision / first-pass quality | 15% |

Worker quality index = mean of last **10** eligible reviewed jobs (weekly). Incomplete evidence = “not scored”, not zero. **Critical errors** (invented/omitted testimony, wrong speaker, unauthorised redaction) **block release** regardless of score.

### Four-stage gate

| Gate | Checkpoint |
|---|---|
| G1 Prepared | Recording, instructions, AI auth, eligibility |
| G2 Verified | Full playback; flags resolved or declared |
| G3 Reviewed | Independent reviewer + rubric |
| G4 Released | QA lead; version/hash; delivered |

### Pre-shift

15-minute timed assessment before authorised shift. Fail → block new claims; retake per policy. Proposed pass threshold **90%** (calibrate after pilot).

### Routing inputs

Jurisdiction eligibility · task specialisation · score/tier · capacity · regional/client restrictions · no self-review. Timestamps in **UTC**; display local zones. Shifts configurable (do not hard-code EST).

---

## 10. Commercial / settlement

Earlier plans conflict on per-page and per-minute pricing. The launch decision is **per audio minute**, with the client rate set by an admin. The client platform should snapshot the agreed rate and duration with each quote. Worker task pay is entered by the admin on the task. The proposed 25% share is a planning assumption and has no automated calculation at launch. The client dashboard and checkout belong to the client platform developer.

### Settlement (confirmed shape)

- At `delivered_at`: earnings + 5% retained + `retention_release_at = delivered_at + 7 days`.  
- Release hold only when acceptance/dispute conditions met.  
- Monthly payroll cut-off: payable, held, adjustments, FX — auditable USD + conversion evidence.  
- Worker share (e.g. 25%) is a planning assumption. Automatic share calculation is deferred; admins enter task pay.

---

## 11. Shared order stack (conceptual)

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

### Shared fields (first-class — not free-text notes)

`order_id` · transcript type · case type · certification mode · redaction requirement · deadline · AI ON/OFF · template_id · quote/cap · billable pages · version IDs · payment/auth state

### Integration events (Desmond-approved)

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

## 12. Security (both platforms)

- Private object storage; encryption in transit/at rest; short-lived links; malware scan; integrity hashes.  
- RBAC + MFA for privileged roles; no cross-tenant access.  
- Separate redacted/unredacted; never overwrite original audio or audit history.  
- Log access, downloads, overrides, AI calls, QA, retention/purge.  
- Cross-border processing only where agreements allow.  
- Retention/deletion by client agreement — not a fixed “30 days” promise without approval.  
- Incident response: contain, preserve, notify, remediate.

---

## 13. Delivery phases and gates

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

## 14. Acceptance tests (shared)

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

## 15. Immediate actions

| Who | Action | Output |
|---|---|---|
| Kelvin Ndungu | Gap website vs intake, upload, estimator, confidentiality, account, payment | Gap analysis + revised build sequence |
| Kelvin Kibiru | Gap LexScribe vs templates, lint, tagging/index, routing, audit, calculator | Gap analysis + ops build sequence |
| Both | Align shared fields, states, payloads | Shared interface / data contract draft |
| Desmond | Integration + social feed + source-of-truth | Architecture brief preventing drift |

---

## 16. Open decisions (do not hard-code)

1. Exact per-page (or per-minute) price card, surcharges, chargeable admin pages.  
2. Whether worker share starts at 25%; reviewer pay; minimum earnings.  
3. Quality tier cut-offs, assessment pass mark, critical-error denominators.  
4. Approved AI vendor(s) and which clients allow AI.  
5. Launch transcript types: unofficial/reference only vs separate certified pathway timing.  
6. Legal drafting for monthly pay + 7-day 5% hold + dispute release.  
7. Official GlobalSolutions logo / brand sign-off for external use.  
8. **Pricing basis:** per audio minute at launch, with the rate set by an admin.

---

## 17. Final instruction

Do not treat the client platform and operations platform as separate businesses. They are two faces of the same transcription system:

- **Website** gathers and configures the work  
- **GS Deck / LexScribe** executes, validates, and records the work  
- **Finance / reporting** close the loop  
- **Social ops** feeds the same intake engine  

All four layers must stay aligned. Read this guide **with** your existing plan. Where this guide conflicts with older documents, **flag and ask** before hard-coding.

---

## Appendix A — Standards references

- Texas Judicial Branch — Uniform Format Manual (reporters’ records): https://www.txcourts.gov/jbcc/court-reporters-certification/statutes-rules-and-resources-for-court-reporters-firms/uniform-format-manual/  
- Texas Court Reporters Certification — statutes, rules, resources portal  
- ABA Formal Opinion 512 (2024) — generative AI ethics (confidentiality / supervision); apply only as relevant to client circumstances  

## Appendix B — Entity inventory (minimum)

`orders` · `audio_assets` · `processing_authorisations` · `transcript_versions` · `segments` · `speaker_labels` · `redaction_events` · `template_versions` · `worker_profiles` · `competency_assessments` · `assignments` · `qa_reviews` · `critical_issues` · `revision_requests` · `quote_estimates` · `actual_page_counts` · `settlement_ledger` · `payout_batches` · `dispute_holds` · `access_audit_logs`

---

## 18. Client feedback on segments and transcript formats

Sources reviewed include the client's segment and parenthetical feedback, the Transcript Template Catalog (18 December 2026), and Transcript Format Examples. This section defines the proposed operations work. The examples are fictional training illustrations. The earlier launch decision limits delivery to unofficial/reference work.

### 18.1 Segment requirements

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

### 18.2 Parentheticals

| ID | Requirement |
|---|---|
| PAR-01 | Represent a parenthetical as a separate action segment at the observed audio position. Render it on its own line with the appropriate indentation, parentheses and initial capital. Never merge it into spoken dialogue. |
| PAR-02 | Offer editable standard phrases for witness sworn or excused, exhibit marked or admitted, discussion off the record, jury present or excused, recess, proceedings concluded, objection sustained or overruled, and testimony stricken. Include exhibit identifiers and times where applicable. |
| PAR-03 | Let workers insert missed actions, move an action to the correct timestamp, convert incorrectly transcribed speech into an action, and delete invented actions. Require listening to the source. Flag uncertain timing or meaning with a best estimate. |
| PAR-04 | Validate parentheses, capitalization, separate-line placement and required fields. Flag orphaned or misaligned actions and unresolved uncertainty for QA. Automated checks cannot establish whether the event actually occurred. |

Standard examples include (The witness was sworn), (Defendant’s Exhibit 1 marked), (Defendant’s Exhibit 1 admitted), (Discussion off the record), (The witness was excused), (Jury present), (Jury excused), (Recess from 10:18 a.m. to 10:28 a.m.), (Proceedings concluded at 11:42 a.m.), (Objection sustained), (Objection overruled), and (Testimony stricken).

### 18.3 Template selection and output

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

### 18.4 Acceptance criteria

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

### 18.5 Questions for client confirmation

1. Does each click start a new segment and close the previous one, or should the worker also set an explicit end? How should simultaneous speakers or overlapping actions be represented?
2. For words crossing a boundary or missing word timestamps, should the worker choose the segment, and what evidence should QA see?
3. Please confirm the B3 box treatment, optional index/appearance rules, and the exact approved masking and initials policy for each case type. The catalog mentions termination, which is not currently a distinct case type.

### 18.6 Implementation and operations

- The editor captures playback boundaries, supports dialogue and action segments, splitting, timing changes, speaker and Q/A labels, flags and verification. AI word alignment preserves actions and surfaces ambiguous or untimed words for manual review.
- Provider output and confirmed replacement snapshots are retained with transcription jobs. A confirmed rerun preserves the worker's timeline where available.
- Admin task details configure the proceeding, timestamp mode, approved house style, optional front matter and protected identities. B1–B5 resolve to unsigned reference output. The catalog mapping retains V1–V10 for future approved pathways.
- Juvenile and termination orders require protected-name review. Other orders can enable it explicitly. Admins confirm the client’s redaction categories before a proofreader approves exact selected spans. Changed source content invalidates approval.
- DOCX and PDF reference downloads share the preview pagination. Redacted downloads require a current approved copy. The original transcript remains stored separately.
- Apply Alembic revision `0012` after `0011` before using these fields. Existing orders fall back to the prior format until an admin selects a proceeding and confirms any required policies.
- Review representative client documents and house fonts before production sign-off. Official certificates remain outside launch scope.
