# Operations documents: site gap review and implementation list

**Status: documentation and planning only. The missing features described below are not implemented by this document and are not authorised for development by the latest request.** The earlier resource-content import is recorded separately under Completed during this review. Priorities describe a possible future build order, not a commitment to start work today.

## Scope and outcome

Reviewed the six supplied text attachments against the current repository. The two copies of the **60-Day Traction & Systems Integration Blueprint v1.1** are byte-identical and count as one source. This is a code-level gap review, not evidence that live services, staffing, business terms or launch gates have passed acceptance.

The largest missing module is **Social Operations / Acquisition**. The existing transcription portal should be extended, not replaced. Contact messages and support chats are not a CRM. Existing finance totals are not campaign attribution reports. General worker access must not be reused for social operators because it could expose recordings or production information.

## What already exists

| Requirement | Current evidence | Remaining qualification |
| --- | --- | --- |
| Secure client intake, quotation and payment | `backend/app/services/intake.py`, `backend/app/payments/checkout.py`, `backend/app/api/v1/production.py` | Social lead/campaign IDs are not linked through this journey. Existing payment plans must be reconciled with the new acquisition definitions. |
| Payment gate before task publication | `backend/app/services/tasks.py`, `intake.require_payment` | The gate accepts paid, secured and deposit-paid states. Do not count an authorization or checkout creation as collected revenue. |
| Assigned/open tasks, claims and independent review | `services/tasks.py`, `services/eligibility.py`, `services/reviews.py` | Reuse these. Social operators need separate restricted permissions. |
| Segment-first production, AI controls, tagging, coverage and formatting checks | `services/transcripts.py`, `services/task_transcription.py`, `services/redaction_workflow.py`, `app/validation`, `app/documents` | These production controls do not automatically exist inside an audio assessment's text-answer field. |
| MCQ, written and audio assessments | `models/assessments.py`, `services/assessments.py`, `services/assessment_practical.py` | Practical answers support manual marks and feedback. The handbook's full qualification pathway is not complete. |
| Mandatory assessments | Active compulsory-set checks in `repositories/assessments.py` and `services/eligibility.py`; migration `0028` is present in the working tree | This is concurrent work in the repository. Verify its migration and acceptance before relying on it locally or live. It does not establish the entire handbook pathway. |
| Worker verification, NDA, format/clearance and pre-shift checks | `models/identity.py`, `services/eligibility.py` | Missing explicit theory + manual practical + AI practical + supervised-sign-off milestones. |
| Private client/worker resources with admin text/file editing | `models/resources.py`, `services/resources.py`, `components/resources/resource-library.tsx` | Ready to reuse for the audience-specific text pack below. |
| Support, notifications, audit and earnings | Existing support routes, `app/audit`, `services/earnings.py`, `services/wallets.py` | Support is useful for questions, but is not yet a structured incident, appeal or Social Ops handover system. |

## Proposed future implementation queue — missing or incomplete

This is a prioritised backlog for review. No missing feature in this queue is being built now. First means the recommended starting group for future development, not a deadline or instruction to begin. A future implementation should establish the core Social Ops journey and access controls before advanced reporting or bonus automation. Items below are **planned**, except the resource pack explicitly identified in the final section.

| Priority / ID | Build or complete | Acceptance condition |
| --- | --- | --- |
| First 1 / SO-01 | Restricted Social Operator and Social Lead capabilities; management approval capability | Operators see assigned leads, approved scripts and shifts; the lead manages team leads/rota; the designated Founder approver releases content. Direct API tests deny recording, transcript, payroll, rate-edit and unrelated customer access. No broad admin role granted just to manage leads. |
| First 2 / SO-02 | Persistent lead tracker and deduplication | Capture organisation/contact, channel/source URL, campaign/UTM, owner/pod, first-seen time, service/format/jurisdiction, approximate duration, speakers, deadline, buying authority, contact permission, next action/date and reason. Duplicate review/merge preserves activity and ownership history. No legal recordings or card details stored in CRM notes. |
| First 3 / SO-03 | Pipeline and follow-up queue | Spotted → Logged → Engaged → Pending qualification → Qualified → Intake started → Quoted → Payment pending → Won/Paid, with Nurture and Lost/Disqualified outcomes. Qualification requires the approved fields and lead review. Opt-out blocks further outreach and records reason/time. Operators cannot manually set financial states. |
| First 4 / SO-04 | Attributed secure-intake handoff | An opaque lead token/campaign reference follows the prospect into intake and maps to canonical client, quote and order IDs. Do not put names, emails or case details into URLs. Invalid tokens cannot reassign another lead. Repeat visits and account creation preserve attribution without duplicate clients. |
| First 5 / SO-05 | Payment and fulfilment reconciliation | Use verified backend payment events, replay protection and canonical IDs. Checkout creation/authorization alone never creates a paid acquisition. Track actual captured receipts, refunds and chargebacks. Production follows the approved existing payment plan; Social Ops sees outcome metadata only. A mock lead reaches quote → verified receipt → task routing → delivery without exposing case files. |
| First 6 / SO-06 | Content/script approval library | Draft → lead review → Founder approval → scheduled → published. Store exact approved version, evidence for claims, approver/time and published URL. Material edits invalidate approval. This records manual publication; it does not promise LinkedIn/Meta API publishing or enforce activity outside the site. |
| First 7 / SO-07 | Basic handover and escalation | Record shift/person, new items, open lead IDs, due follow-ups, risks and successor acknowledgement. Permissioned reassignment retains history. Confidential-material incidents, complaints and opt-outs route to the responsible manager; no ordinary follow-up after an opt-out. |
| Next / SO-08 | Rota and research log | Use `America/Chicago` as the scheduling zone, display local time and test both DST changes and shifts crossing midnight. Support three pods, primary owner/backup, three-hour blocks and acknowledged handovers. Research entries store source URL, theme, objections and proposed content; Friday summary can be generated from saved records. |
| Next / SO-09 | Acquisition scorecard | Qualified leads, staffed-window median response time, qualified-to-quote, quote-to-paid unique clients, captured revenue net of relevant reversals, completeness, content compliance and acquisition cost. Explicit denominators/cohort windows; exclude duplicate/test records and unpaid quotes. Link every number to its source events. |
| Approval-dependent / SO-10 | First-ten-client bonus and Social Ops payroll | Once terms are approved, atomically assign unique customers cohort positions 1–10 by first qualifying captured-payment event. Client 11+ excluded. Separate base from each eligible person's individual 2.5%; do not divide a shared 2.5% pool. Snapshot eligibility, amounts, refund treatment and approval with itemised statements and dispute history. This is distinct from transcription-job payroll. |
| Qualification foundation / TR-01 | Full qualification pathway | Track theory, Practical A (AI OFF), Practical B (AI ON) and supervised QA sign-off separately; require every applicable milestone. Existing compulsory sets help but a single general onboarding timestamp is not a full pathway. Use synthetic/licensed test media, not real client cases. |
| Next / TR-02 | Critical-safety marking and practical rubric | Add critical MCQ flags and fatal practical findings that override an otherwise passing total. Handbook proposes theory 40 questions / 40 minutes / 80% plus all critical questions, and each practical 85% plus safeguards. Practical dimensions: accuracy 40, segment/speaker/timeline 20, privacy/escalation 15, document output 15, review/audit 10. Version the rubric; keep production ranking separate. Do not silently replace the existing production QA rubric. |
| Next / TR-03 | Real timed attempts and practical workspace | Save server start/deadline, resumes, answer drafts and expiry handling. Current time-limit settings alone do not enforce elapsed time. Add assessment-scoped segment editing, verification, AI-on/off enforcement, alignment, tags, validator and output preview. Existing audio practicals currently collect a text answer; this is not evidence of segment-first proficiency. |
| Next / TR-04 | Training acknowledgements, incidents and appeals | Versioned reading/orientation acknowledgements; supervised approval; platform-fault incident and reschedule without consuming a worker's fair attempt; reassessment/appeal decision history. Do not treat opening a resource as signed acknowledgement. |

## Detailed explanation of each missing part

### SO-01 — Separate access for the social acquisition team

**What this means:** people finding customers need a different workspace from people transcribing recordings. An operator should handle enquiries without receiving the permissions of a transcriber or administrator.

**Proposed behaviour:** an operator sees their assigned leads, follow-ups, approved scripts and shifts. The Social Lead sees team queues, assignment and handovers. The designated management approver can approve public content and commercial exceptions. These can be capabilities rather than necessarily introducing new global account roles; the exact approach is a future design choice.

**Why the current system is insufficient:** existing worker and admin roles serve production and management. Giving an operator admin access merely to manage leads would expose unrelated customer information and controls.

**Example:** Desmond assigns a Facebook enquiry to Operator A. A can update the enquiry, but cannot open its recording, change a quote or inspect a worker's pay. The server must enforce that restriction even if A enters another page or API address directly.

### SO-02 — A proper lead tracker

**What this means:** a lead is a potential customer, not yet necessarily a registered client or an order. Each genuine enquiry needs one persistent record that the team can follow from discovery to purchase.

**Proposed screen:** a searchable lead list with owner, channel, stage, next action and due date; opening a row shows qualification details and an activity timeline. Capture the prospect's organisation, permitted contact details, original post/message reference, source/campaign, service and format, estimated duration, speakers, deadline and buying authority. Staff can add notes and record actions with author/time.

**Duplicate handling:** flag likely duplicates for review rather than silently creating another customer or merging unrelated people. An authorised merge must preserve activities, original references and ownership history.

**Example:** the same firm enquires on LinkedIn and Facebook. The team reviews the match and connects both interactions to one lead instead of counting two acquired customers. Recordings and sensitive case files remain in the order system, not lead notes.

### SO-03 — Clear sales stages and due follow-ups

**What this means:** the team needs to know what happens next for each prospect. A contact-message inbox does not explain whether an enquiry is qualified, awaiting a quote or no longer interested.

**Proposed behaviour:** operators record discovery, contact and missing information; the Social Lead confirms qualification. The system provides a queue of due and overdue follow-ups, with an owner and reason. Qualified means the relevant service, source recording, timing and buying path are understood, not simply that someone replied.

**Stage rules:** staff can manage conversation stages, but quote and payment stages should come from the order/payment system. Nurture means suitable but not ready; Lost/Disqualified requires a reason. An opt-out records when and why contact stopped and blocks further ordinary outreach actions within the site. It cannot technically prevent a person using an external social account outside the system.

**Example:** a buyer needs work next month. Set a permitted follow-up date under Nurture rather than marking the enquiry Lost or repeatedly messaging them.

### SO-04 — Connect the social enquiry to the secure order

**What this means:** when a prospect leaves a social conversation and creates an order, the site should remember which lead and campaign brought them there. Attribution means connecting that source to the eventual customer/order.

**Proposed behaviour:** issue a secure intake link containing an opaque reference, then retain the association through sign-up, intake, quote and order creation. Campaign labels such as source, medium and campaign describe where the visit came from. Names, email addresses and case information must not be placed in the link.

**Why it matters:** otherwise the team can see a paid order but cannot reliably show which campaign produced it, or calculate an acquisition bonus without manual guesses.

**Example:** Operator A sends a link for lead L-014. The buyer registers later and submits order O-108. The saved association links L-014 to the real client, quote and order while preserving the existing client account if that buyer already has one.

### SO-05 — Reliable payment and delivery feedback

**What this means:** Social Ops should receive trustworthy commercial outcomes from the existing platform instead of typing “Paid” after seeing a screenshot or a successful checkout redirect.

**Proposed behaviour:** verified payment events update the linked lead using the canonical order/customer IDs. Retrying the same event must not count another sale or another bonus. Captured receipts, remaining balance, refunds and chargebacks must be distinguishable. Delivery and acceptance updates can then show whether acquired work reached completion.

**Existing functionality to reuse:** the order, quote, payment, task-routing and delivery systems already exist. The missing part is the controlled lead linkage and reporting, not a second checkout or second production engine.

**Decision needed:** the site supports split/deposit and secured-payment states, while the new documents describe acquired paying clients. Management must define whether the first captured deposit qualifies or full settlement is required. A payment authorization alone is not a captured receipt. Social Ops should receive commercial status, not recordings or transcript access.

### SO-06 — Approved scripts and public content

**What this means:** proposed posts and sales scripts need a review record before operators use them. A general resource note is not a content approval workflow.

**Proposed screen:** a content list with draft text, intended channel, factual evidence, reviewer, approval status and planned publication date. The proposed route is author → Social Lead review → designated Founder approval → scheduled → published. Store the approved version and the final public URL.

**Important behaviour:** a material edit creates a new version needing approval; a previous approval must not automatically cover different wording. Unsupported claims, unapproved guarantees and confidential case examples cannot be marked ready merely because the text has been saved.

**Example:** an operator drafts an explanation of secure intake. Desmond reviews it, the authorised approver signs off, and the operator records the URL after manually publishing. Direct LinkedIn/Facebook publishing integrations are not assumed or required for this first version. The final approver remains a business decision because the source documents conflict.

### SO-07 — Shift handovers and escalations

**What this means:** an unfinished conversation must not disappear when its owner finishes a shift. A concern also needs a responsible person and outcome, rather than remaining buried in a chat.

**Proposed behaviour:** the outgoing operator records the shift/person, new items, open lead IDs, due follow-ups, risks and named successor. The successor acknowledges receipt. Reassignment changes responsibility while retaining the original activity history.

**Escalations:** capture the category, affected lead/order reference, short description, severity, assignee, status and resolution. Categories include pricing exceptions, certification questions, complaints, account warnings and possible confidentiality incidents. Sensitive attachments stay in authorised case storage; the handover should reference them rather than duplicate them.

**Example:** a buyer asks about a certificate shortly before shift end. The operator flags it for the lead, records the pending response and hands ownership to the next operator. Nobody invents an answer just to clear the queue.

### SO-08 — Shift scheduling and market-research records

**What this means:** management needs to publish who covers each channel and time block, including a backup. Research findings also need a searchable home separate from actual sales leads.

**Proposed screens:** a weekly rota showing operator, pod, channel, primary/backup responsibility and shift times; a research log recording the source link, question, recurring objection, topic and suggested content idea. Management can turn those entries into a weekly topic summary.

**Time handling:** anchor Texas coverage to `America/Chicago` and display the operator's local time as appropriate. Store actual timestamps and handle daylight-saving changes and shifts crossing midnight. Do not use a permanent Texas-to-East-Africa offset.

**Boundary:** the nine-operator, three-pod, three-shift arrangement is a draft staffing assumption. A scheduling screen must not silently create a wage policy, overtime entitlement or approved attendance rule.

### SO-09 — Reports that show actual customer acquisition

**What this means:** management needs to know which activities produce suitable paid work. Message totals and likes alone do not answer that question.

**Proposed reports:** unique qualified leads; qualified-to-quote conversion; quote-to-paid conversion; paid receipts and reversals by channel/campaign; response time during staffed windows; overdue follow-ups; record completeness; approved-content compliance; and acquisition cost using approved staffing/tool costs.

**Calculation rules:** define the time window, eligible cohort and denominator beside each metric. Separate new clients from repeat orders and test records. Ratios with no eligible records should show no data rather than inventing a percentage. Every commercial total should link back to its underlying leads, orders and payment events.

**Example:** ten qualified leads produce six quotes and two qualifying paying clients. Report the separate stages; do not report all six quoted prospects as acquired customers. This depends on SO-02 through SO-05 and reliable recorded costs.

### SO-10 — Separate Social Ops base pay and limited bonus

**What this means:** the draft acquisition incentive is a different payment scheme from paying a transcriber for a completed task. It needs separate records, approved rules and statements.

**Source proposal, not an activated site policy:** eligible operators each receive a USD 50 monthly base; the lead receives a USD 100 monthly base; each eligible individual has their own 2.5% bonus on approved revenue from the first ten qualifying new paying clients. It is not one shared 2.5% pool. Customer eleven onwards is outside that draft scheme.

**Proposed behaviour after approval:** allocate the first-ten cohort once, using distinct verified customers and authoritative payment order. Preserve the cohort assignment against duplicate accounts/events. Show base pay, qualifying receipts, adjustments, bonus, approval and payout separately. Restrict each person's statement to the appropriate audience.

**Unresolved rules:** repeat purchases, the eligible revenue period, deposits versus full payment, partial months, leavers, refund treatment and payout dates. Do not automate payouts or revise existing transcription rates from this draft. The lead's proposed 12th–11th service cycle should also remain configurable until approved.

### TR-01 — A complete worker qualification journey

**What this means:** passing one assessment is not necessarily proof that a worker can perform every required production step. The handbook describes several independent milestones.

**Proposed progression:** foundation study/orientation → theory pass → manual Practical A → authorised AI Practical B → supervised assignment approved by independent QA → permission for the relevant work. Track completion, result, assessor, applicable version and any restrictions at each milestone.

**Current gap:** the site has assessment types, compulsory-set checks and general qualification timestamps. Those help, but do not explicitly represent the whole sequence or a supervised-work release decision.

**Example:** a candidate passes theory and the AI practical but fails the manual practical. Their qualification record must still show the missing manual pass. A high score in another test must not fill that milestone automatically. Use non-client test recordings; passing company training does not confer professional certification.

### TR-02 — Critical safeguards and a practical marking rubric

**What this means:** a good overall percentage must not hide a serious privacy or integrity failure. The assessor also needs to explain which skills need improvement.

**Source proposal:** theory uses 40 MCQs over 40 minutes, with at least 80% and all critical-safety questions correct. Each practical requires at least 85/100 and no critical failure. Practical marks are split into accuracy/content integrity (40), segments/speakers/timeline (20), privacy/escalation (15), document output (15), and review/audit discipline (10).

**Proposed marking behaviour:** record dimension scores, evidence/feedback and separate critical findings. Determine the outcome from both the total and the safeguards. Keep the rubric version used for the submission so a later rubric change does not rewrite the old result.

**Example:** a candidate earns 90 but makes an assessor-confirmed critical disclosure. The result cannot be a normal pass. Any critical finding should have a reason and review route. These are proposed training rules, not a replacement for the existing production QA scoring or rankings.

### TR-03 — Timed attempts and realistic practical tests

**What this means:** a displayed time limit is different from an enforced test, and a single text box cannot demonstrate the entire segment-based production process.

**Timed attempts:** a future implementation should save the attempt start, deadline and answer drafts on the server; define resume and expiry behaviour; and prevent a page refresh or device-clock change from granting extra time. Platform faults need a recorded reschedule route. The handbook's manual/AI practical working times are proposed assessment settings, subject to approval.

**Practical workspace:** reuse production components within an assessment-specific permission boundary: playback, timed segments, speaker/event labels, verification, uncertainty, sensitive tags, alignment, format checks and document preview. Enforce AI OFF for the manual practical and only the approved access for the AI practical.

**Current boundary:** audio assessment upload/playback and typed transcription/proofreading answers are built. They do not yet demonstrate all these production skills. Assessment artifacts must stay separate from real orders, client delivery and production earnings.

### TR-04 — Acknowledgements, platform faults and appeals

**What this means:** the company needs evidence that a worker accepted the relevant instructions, plus a fair process when a test breaks or a grade is challenged.

**Proposed behaviour:** retain the handbook/policy version acknowledged, person and timestamp; record supervisor orientation and supervised sign-off separately. Opening a resource page is not an acknowledgement. If wording changes, preserve the old acknowledgement and request a new one where required.

**Faults and appeals:** link an incident or appeal to its exact assessment/attempt. Save the worker's explanation, reviewer, evidence, decision and any authorised reschedule or reassessment. A platform-fault attempt should have an explicit reviewed disposition rather than silently counting as an ordinary failed attempt. Preserve the original result when a decision changes it.

**Example:** the recording fails to load during a practical. The worker reports it, the assessor records the platform fault and schedules a replacement attempt under an agreed policy. The incident is not treated as evidence of poor transcription skill.

## Proposed dependency order and future completion check

For a later implementation, build restricted access and saved leads first, then pipeline/follow-ups, attributed intake and verified payment feedback. Add content approvals and handovers before launching a supervised acquisition pilot. Scheduling, research summaries, scorecards and approved bonus calculations depend on those saved operational records. The qualification work can be developed separately, but release must still depend on its approved milestones.

A future acceptance demonstration should follow one prospect from enquiry to approved qualification, secure intake, quote, verified payment, production and delivery. It should also demonstrate an opt-out, a duplicate lead, a shift handover, an unauthorised-access refusal and a replayed payment event. For training, demonstrate a normal pass, a critical-safety failure, an incomplete milestone, an expired attempt and a reviewed platform-fault reschedule. These are completion criteria for future work, not tests reported as passing today.

## Draft conflicts and decisions — do not silently turn these into site policy

1. **Content approval:** the blueprint describes Desmond approving final publication; the A–Z handbook and management charter reserve final public approval for Ronald. Proposed implementation: Desmond reviews, designated Founder approves. Confirm the final authority before enabling publication approvals.
2. **False identities:** one blueprint bullet suggests ghost accounts, contradicting the same document's account rules and the handbook. Exclude it from requirements and resources. Do not implement fake-account, fabricated-engagement or invented-credential features.
3. **Transcriber pay:** the new handbook proposes 20% of accepted quotation; prior user instructions specify admin-set task payments and deferring percentage automation. Preserve current rates. Record the policy conflict for management instead of changing pay from a provisional handbook.
4. **Social pay:** operator USD 50 base, lead USD 100 base and individual 2.5% first-ten bonuses are draft source terms, not enabled payroll policy. The lead's proposed cycle is 12th–11th. Revenue period, repeat receipts, partial-month/leaver treatment, payout dates, refund adjustments and approved agreements remain decisions before automated payouts.
5. **Payments:** the handbook uses paid-before-routing language while the current site supports deposit/secured payment states. Confirm whether acquisition counts the first captured deposit or only full settlement. Until defined, report actual receipts separately from full-paid status and never count a mere authorization as revenue.
6. **Brand:** source names are provisional. Do not rename the site or advertise a new legal identity from these drafts.
7. **Rota:** three three-hour shifts per operator per week and nine operators are planning assumptions, not an activated attendance or wage policy.
8. **Retention:** keep automatic deletion disabled as previously instructed. No retention period is supplied by these documents.

## Private text resources previously added

The resource pack contains **five client notes and seven worker notes**, edited into short operational guidance rather than publishing the raw internal documents. Existing admin editing, search, categories and authenticated audience filtering are reused. Text notes need no file upload and never enter the public-site library.

| Audience | Titles |
| --- | --- |
| Client | Preparing a transcription order; Choosing your transcript requirements; Keeping recordings and case details private; Reviewing your delivered transcript; Getting help with an order |
| Worker | The segment-first workflow; Working with and without AI; Unclear speech, speakers and events; Sensitive information and redaction; Before submitting to QA; Training and permission boundaries; Transcription quick glossary |

Excluded: internal salary/bonus agreements, personal appointment details, unapproved marketing scripts, acquisition targets, draft pricing percentages, unsupported accuracy/turnaround claims, and source-specific legal-layout assertions that should remain in approved format rules. Social-operator procedures should later have their own restricted audience, not be distributed to every transcriber or client.

Pack source: `backend/app/data/operations_resources.json`. Importer: `backend/scripts/import_operations_resources.py`. Import defaults to preview, requires an active admin attribution and explicit `--apply` for writes, and is limited to the local development database. Re-running skips existing IDs and preserves admin edits/unpublished notes; it never overwrites or republishes them. Publishing this pack does not accept draft remuneration, prove staff acknowledgement, or complete the Social Ops module.

### Completed during this review

- Published all 12 text notes to the **local development database**, attributed to the active super-admin account. Confirmed all 12 persisted and a repeat preview reports zero missing notes. The client library now has five published notes; the worker library includes the seven new notes alongside its existing content.
- Added this implementation queue to the project documentation through links in Product Requirements and Development and Operations.
- Seven focused resource tests passed, covering authenticated audience separation, unscanned-file restrictions, private downloads, preview-without-writes and preserving admin edits/unpublished notes on repeated imports. New Python files passed Ruff checks.
- No live-server publication, Social Ops module implementation, compensation change, new branding or automatic deletion was performed by this review.

## Source register

- **Social Operations A–Z Playbook v1.1**, 25 December 2026 — attachment `0fc8869a-6723-411f-8562-67b65426f221`.
- **Operator Engagement & Remuneration Terms v1.1** — attachment `6e13280c-4e72-406b-81ad-2548f0e613b3`.
- **Transcriber A–Z Handbook GS-TRN-HBK-01**, provisional, 25 December 2026 — attachment `732d1547-159d-4f06-9219-58f9d7c34dbe`.
- **60-Day Traction & Systems Integration Blueprint v1.1** — attachments `d8272749-3fee-4357-859f-cc18e2da8ecc` and identical `e91367df-e809-4e95-842a-099667892191`.
- **Desmond Management Appointment and Remuneration v1.1** — attachment `2173927d-3d14-4355-8a24-59856fb3e50c`.
