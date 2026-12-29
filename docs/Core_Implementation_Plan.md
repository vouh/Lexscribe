# Core Implementation Plan

This plan builds the remaining documented LexScribe features in eight phases, starting with monthly expert settlement and the sales team system, then order handling, expert qualification, operations, and launch readiness.

## Status, 2026-12-29

All eight phases are built, with migrations `0039` to `0049`. What remains is under [Inputs needed](#inputs-needed-during-the-build): approved wording, terms and outside accounts. Certification, the processing agreement, monitoring, offsite backups and the locked audit copy stay inactive until those arrive. Retention only lists what it would delete.

## Decisions this plan follows

- Monthly settlement closes a calendar month, needs approval, and records one payout batch. An admin enters exchange rates and fees.
- The sales system covers leads, stages, follow-ups, order attribution, restricted social roles, content approval, rota, research log, and acquisition reports. Social team pay and the first-ten bonus stay out.
- Clients keep the short order form. Admins fill in the detailed order information and are the only ones who can turn on a redacted copy.
- Experts who are already approved stay approved. New experts complete all four qualification steps.
- Certification becomes available. Retention rules start in preview only. Invoices stay admin-reviewed, with an optional page cap.
- Built-in sign-in is hardened for production. Audit entries are copied to locked storage. Refunds stay in the Stripe dashboard.

## Rules for every phase

Every phase adds its own migration after `0035`, new permissions in [backend/app/services/access.py](../backend/app/services/access.py), plain-language audit names in [backend/app/services/audit_text.py](../backend/app/services/audit_text.py), backend tests, and a browser check. Existing `Admin` roles receive each new permission. User-facing text keeps saying "expert", and client screens never mention AI.

## Phase order

```mermaid
flowchart LR
  settlement[1 Settlement] --> leads[2 Leads]
  leads --> social[3 Social operations]
  social --> orders[4 Order handling]
  orders --> cert[5 Certification]
  cert --> training[6 Qualification]
  training --> ops[7 Issues and alerts]
  ops --> launch[8 Launch readiness]
```

- [ ] 1. Build monthly expert settlement with approval, manual exchange rates, and batch payouts
- [ ] 2. Build the lead tracker, pipeline, follow-ups, attribution, and social team roles
- [ ] 3. Add content approval, rota, research log, and acquisition reports
- [ ] 4. Add admin order details, redaction controls, page caps, delivery response, consent, and multipart uploads
- [ ] 5. Enable certification with verified certifiers and certificate pages
- [ ] 6. Add qualification milestones, enforced timed assessments, practical workspace, and acknowledgements
- [ ] 7. Add issues, handovers, operational alerts, and ranked routing
- [ ] 8. Harden sign-in and file access, add monitoring, backups, audit archive, retention preview, and CI

## 1. Monthly expert settlement

- Add `SettlementBatch` and `SettlementLine` models. A batch is keyed by calendar month `YYYY-MM` and moves through draft, closed, approved, and paid.
- Closing snapshots each expert's ready pay, current balance, held and disputed amounts, and adjustments from [backend/app/services/pay_engine.py](../backend/app/services/pay_engine.py). Held or disputed money carries into a later month.
- An admin enters the exchange rate, its source, and remittance fees per currency. Each line keeps the original amount, the rate, the fee, and the payout amount.
- Add a `finance.approve` permission. The person who closed a batch cannot approve it, except a super admin.
- Paying the batch credits ready pay and records one wallet payout per expert in a single transaction, reusing [backend/app/services/wallets.py](../backend/app/services/wallets.py). A retry cannot pay twice. Export the batch as CSV for the bank or mobile-money transfer.
- Add an approved conversion for job pay whose currency differs from the expert's wallet.
- Add a Monthly settlement view to [payroll-view.tsx](<../frontend/app/(admin)/admin/finance/_components/payroll-view.tsx>). The view picks its own month and runs from the current month, because past months are read-only in [backend/app/services/site_month.py](../backend/app/services/site_month.py).
- Show each expert their monthly statement on the earnings page.

## 2. Leads and social team access

- Add `leads.view`, `leads.edit`, `leads.team`, and `leads.manage` permissions, and seed Social Operator and Social Lead roles. Without `leads.team`, the server returns only leads the person owns. Read Only keeps its existing view-everything behavior.
- Create a Leads page with the tracker, detail timeline, duplicate review and merge, and a follow-up queue.
- Stages run from spotted to won, with nurture and lost. Quote, payment, and delivery stages update automatically from the linked order. An opt-out blocks further follow-ups.
- Let staff turn an enquiry into a lead.
- Issue an intake link with an opaque token. Keep it through sign-up and order creation, and link the lead to the client and order. Social staff see only commercial status, never files or transcripts.
- Hook stage updates into [backend/app/payments/events.py](../backend/app/payments/events.py) and delivery so replayed events do not double count.
- A lead counts as won on the first captured payment. Reports show deposits and fully paid orders separately.

## 3. Social operations

- Content approval: draft, lead review, final approval, scheduled, published. Store the approved version, evidence, and published URL. Editing approved content requires a new approval. Final approval uses a `content.approve` permission.
- Rota: shifts stored in UTC, planned in `America/Chicago`, shown in local time, with pods, channels, and backups. The same rota can cover experts.
- Research log with a weekly summary.
- Acquisition reports: qualified leads, conversion to quote and payment, revenue by channel and campaign, response time, and overdue follow-ups. Each figure links to its records.
- Add a social-team audience to resources.

## 4. Order handling

- Add an Order details editor to the [admin order page](<../frontend/app/(admin)/admin/orders/[orderId]/page.tsx>) for court, cause number, county, speakers, audio quality, accents, language, filing, timestamps, exhibits, volumes, and glossary. Mark the client's placeholder defaults as unconfirmed until an admin saves them.
- Show the suggested price from the existing quote rules while the admin prepares the invoice. Add optional proofreading and redaction rates to pricing settings.
- Redaction: admins enable it and approve categories on the order and in Add task. Add a redaction approval list inside QA Review using the existing `/admin/redactions` endpoints. Client intake continues to refuse it.
- Page cap: an admin can optionally set a page limit and extra-page rate on an invoice. Record the final page count at release. If the limit is exceeded, release waits until the client approves the extra charge. The extra amount is a separate charge with its own checkout, because a paid invoice cannot be changed.
- Delivery response: clients can accept a delivered transcript or raise a dispute. A dispute uses the existing revision and pay-hold flow. Silence still settles after seven days.
- Processing consent: link the terms from the order checkbox and store the accepted terms version, including where work may be processed. Orders can limit which expert countries are allowed.
- Uploads: use S3 multipart uploads for large files in [backend/app/services/uploads.py](../backend/app/services/uploads.py) and `putUpload`, with retry of failed parts.

## 5. Certification

- Remove the launch blocks in [backend/app/services/tasks.py](../backend/app/services/tasks.py), [backend/app/api/v1/admin_tasks.py](../backend/app/api/v1/admin_tasks.py), and [backend/app/schemas/production.py](../backend/app/schemas/production.py). Restore the certifier role.
- Clients can ask for certification on court orders, and admins confirm it. Plain verbatim can never be certified.
- Record credential type and expiry: Texas CSR, court-approved transcriber, or federal. Only a verified, unexpired certifier who did not transcribe the order can sign.
- After QA passes, create a certifier task. The certifier reviews the transcript and signs it. The signature is tied to the transcript hash, and any later edit voids it.
- Add certificate pages to [backend/app/documents/layout.py](../backend/app/documents/layout.py) and [backend/app/documents/export.py](../backend/app/documents/export.py). A super admin saves the certificate wording for each type before that type can be issued. The fictional sample wording is not used.
- Require a valid certificate in `validate_for_release`. Update public pages to describe certification accurately.

## 6. Expert qualification and assessments

- Add four milestones: theory, practical without AI, practical with AI, and supervised sign-off. Show them on the admin expert details and the expert profile.
- Experts already verified with a passed onboarding test are marked as previously approved. New experts need all four milestones in [backend/app/services/eligibility.py](../backend/app/services/eligibility.py).
- For the supervised step, an admin can assign a supervised task to someone who passed the first three. An independent reviewer signs it off.
- Assessments: keep every attempt, add critical questions that fail the attempt, and enforce time limits with a server start time, deadline, saved drafts, and automatic submission at expiry.
- Practical tests: build an assessment workspace from `SegmentEditor` and `MediaPlayer`, stored separately from real orders. AI is blocked in the manual practical. Grade with a versioned five-part rubric and critical findings.
- Pre-shift tests can draw questions from the expert's upcoming task glossary and the current rubric.
- Resources can require acknowledgement. Store the person, time, and a copy of the acknowledged text. Add internal completion records for each training module.

## 7. Issues, handovers, alerts, and routing

- One Issues page for incidents, appeals, QA escalations, and platform faults, each with an owner, severity, status, and outcome. Experts and clients can raise the kinds relevant to them.
- An upheld platform fault restores the assessment attempt. An appeal keeps the original result alongside the decision.
- Shift handovers list open work and risks and need the next person's acknowledgement.
- Extend `run_reminders` in [backend/app/services/notify.py](../backend/app/services/notify.py) with alerts for aged QA reviews, repeated mistakes, page-cap overruns, overdue follow-ups, and expiring credentials. Raise immediate alerts for AI attempts on AI-off orders and repeated access refusals.
- Rank eligible experts in `people_for_task` and `start_work.options` by workload, skill level, and difficulty. Add client-specific expert restrictions. Assigning past a warning requires a reason.
- Add throughput, AI comparison, and estimated-versus-actual page reports to Analytics.

## 8. Launch readiness and security

- Sign-in: allow built-in login in production in [backend/app/security/auth/local.py](../backend/app/security/auth/local.py) and [backend/app/security/auth/\_\_init\_\_.py](../backend/app/security/auth/__init__.py). Refuse to start with weak secrets, require staff MFA, use secure cookies, and add Redis-backed limits on login, registration, and password reset. Set `ENVIRONMENT=production` in [infrastructure/deployment/env.production.example](../infrastructure/deployment/env.production.example).
- Case-file access: add an `orders.files` permission for recordings, source documents, deliveries, protected identities, and glossary. Finance and Support Agent lose file access by default.
- Monitoring: start Sentry in the API, worker, and frontend, stripping case content and personal data. Add a readiness check for the database and Redis.
- Backups: add a scheduled backup service to [docker-compose.prod.yml](../docker-compose.prod.yml) that sends encrypted database dumps and file copies offsite, plus a restore-check script.
- Audit archive: block updates and deletes on `audit_log` with a database trigger, and copy hash-chained batches to a separate locked bucket.
- Retention: add rules by data type and client, plus legal holds. A daily job lists what would be deleted. Deletion runs only after a super admin enables it. Payment, payroll, and audit records are kept.
- Add a CI workflow for backend tests, lint, and the frontend build.
- Update the three main docs to match what was built.

## Inputs needed during the build

- Certificate wording for each certification type.
- The countries and processing terms to put in the client agreement.
- Sentry account, offsite backup storage, and a locked audit bucket.
- Live service keys and a test run before real client files.
- Approved NDA, training content, and a review of the PDF and Word layouts.
