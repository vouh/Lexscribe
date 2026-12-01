# Legal Transcription Platform — Functional Specification

> Converted from [`originals/Legal Transcription Platform - Functional Specification -For Developer Use.docx`](<originals/Legal Transcription Platform - Functional Specification -For Developer Use.docx>).

As of 2026-11-24 · Prepared by Erick Otuoma

Scope: Texas-only. Certified (CSR) and uncertified records. Remote transcribers. Transcription + proofreading services. This document consolidates the decisions and concepts worked through to date, for hand-off to the development team.

## 1. Overview & Business Model

A remote legal transcription service operating in Texas only, producing court and business transcripts from audio/video, plus proofreading. The platform's core job is to make distributed, remote work consistent and legally compliant without relying on any individual transcriber's memory.

Two service lines:

- Transcription — creating a transcript from a client's audio or video recording.
- Proofreading / scoping — reviewing a transcript someone else produced against the audio for errors and format compliance.
Two delivery modes:

- Certified — signed by a Texas CSR or, for a transcription of a non-stenographic recording, by a court-approved transcriber.
- Uncertified — the client's own reporter certifies; we deliver a correctly formatted but unsigned transcript.
All formatting and redaction rules in this document are Texas-specific. Everything downstream — template, certificate, redaction regime, price, and which transcriber is eligible — is determined by a small set of answers captured at client intake (Section 9).

## 2. Key Concepts — Shared Vocabulary

These four terms govern the whole operation and must mean the same thing to the client, the transcriber, and the system.

- Verbatim — word-for-word, exactly as spoken, including errors, false starts, fillers, and repetition. True (strict) verbatim keeps everything; clean (intelligent) verbatim removes fillers and tidies false starts. Court records are true verbatim; business transcripts may be either.
- Redaction — hiding specific sensitive data points before a document is filed or made public. In Texas the method is the letter X in place of each hidden character. It hides data, not testimony.
- Tagging — the transcriber marking where sensitive data sits, without removing it. The verbatim words stay; a machine-readable marker (e.g. {{SENS:SSN}}) is attached. The system harvests all tags into a sensitive-data index (page:line → type).
- Redacted vs. unredacted copy — the unredacted copy is the complete, true record we certify and retain securely. The redacted copy is a derived version with sensitive items X-masked, produced only when a filing/public copy is required. The original is never altered in place.

## 3. The Three Transcript Types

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

## 4. Client-Side System — Functional Requirements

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

## 5. Pricing & Cost Model

Per-audio-minute model, priced on tier + speakers + audio difficulty. The numbers below are industry-typical starting points, now confirmed.

Base rate per audio minute (clean, ≤2 speakers, good audio):

Surcharges (added per audio minute):

Deadline is priced via the tier, not a separate surcharge. Certification is part of the standard service — its labour sits inside the transcriber's 25% split, not a separate line. Redacted-copy production is a flat per-job fee. Proofreading/scoping is priced separately — per page or per audio hour — since it is review, not creation.

Cost model — per job: transcriber 25% (base + surcharge, including certification) + QA proofreader 5% + additionals 10% = 40% total cost; the remaining 60% is net margin:

Worked example — 30 min, 3 speakers, poor audio, standard tier: base $1.50 + poor audio $0.50 + 1 extra speaker $0.25 = $2.25/min → $67.50 to client; transcriber 25% = $16.88, QA 5% = $3.38, additionals 10% = $6.75; $40.50 net margin (60%).

Where this lives: the client-facing estimator shows the price only; the cost and wage breakdown above is management-only — it sits in the back-end calculator and drives payroll (Section 6).

## 6. Worker-Side System — Functional Requirements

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

## 7. The Order — Data Model

Every order, regardless of type, is the same stack of artifacts. Each is a first-class object. Two of them (the tag layer and the index) exist even when empty — "none found" is an affirmative, recorded result, not a skipped step.

Layers 1–6 and 8–10 are on every order; only layer 7 is conditional. A job is not "complete" until all mandatory layers exist and are confirmed — including an index affirmatively marked empty when clean.

Lifecycle states: intake → assign → transcribe (layers 3–5) → QA (layer 8) → certify (layer 6) → redact if required (layer 7) → deliver (layer 9), with the audit trail (layer 10) recording the whole path.

## 8. Texas Redaction Rules — Reference

The rule set depends on case type — which is why case type is an intake gate. This is a working reference, not legal advice; Texas counsel have signed off the SOP.

Operating principles:

- Flag, don't delete. A reporter's record is verbatim; the transcriber tags, a human decides redaction.
- Who decides: the filing party/attorney, not the transcriber. Exception: 9.8 cases, where initials are used from the start.
- Method: the letter X in place of each omitted character.
- Keep the original: the unredacted certified record is always retained; the redacted copy is a derived version.
- When needed: whenever the transcript or a copy may be filed or made public; tagging is done on every job regardless.

## 9. Intake Field Specification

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

## 10. Decisions & Next Steps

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
