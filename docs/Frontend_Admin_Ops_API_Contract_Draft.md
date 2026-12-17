# Admin operations API contract draft

**Status:** Frontend integration proposal. `backend/app/api/v1/admin.py` currently contains only the router declaration; these endpoints must be reviewed and implemented by the backend owner before the admin UI can run live.

## Schema constraint

This UI introduces no database tables or migrations. The API should project and update the supplied existing models:

- `orders` for due dates, statuses, and SLA reporting.
- `assignments` for order-to-worker routing.
- `worker_profiles` for credential and CSR review state.
- `sensitive_tags` / `sensitive_index` for redaction review; the API must return only the context needed for the assigned reviewer.
- `payment_tiers` / `rate_table_entries` for pricing administration.
- `payroll_records` for payroll adjustments.
- `audit_log` for an immutable record of every privileged change and export.

If any action cannot be represented by existing approved columns, stop and have the backend owner review the model design. Do not infer a schema change from the UI.

## Endpoints used by the frontend

| Endpoint | Existing-model mapping | Required behavior |
| --- | --- | --- |
| `GET /api/v1/admin/operations/overview` | Aggregate from orders, assignments, worker profiles, finance | Live counts, workflow counts, and safe exception summaries; no client matter details unless operationally needed. |
| `GET /api/v1/admin/orders` | orders + assignments | Paginated order projections with status, service label, due date, and assigned worker. |
| `GET /api/v1/admin/orders/{order_id}/assignment-options` | worker_profiles + assignments | Return eligible candidates and reasons; backend remains authoritative for qualification and availability. |
| `POST /api/v1/admin/orders/{order_id}/assignment` | assignments + audit_log | Body: `worker_id`, `reason`; validate CSR/service fit, prevent conflicting assignments, audit actor and prior/new assignment. |
| `PATCH /api/v1/admin/orders/{order_id}/sla` | orders + audit_log | Body: `due_at`, `reason`; validate state/business rules and audit the old/new deadline. |
| `GET /api/v1/admin/workers/verifications?status=pending` | worker_profiles | List credential review projections and expiry; never return uploaded credential contents unless separately authorized. |
| `PATCH /api/v1/admin/workers/{worker_id}/credentials/{credential_reference}/verification` | worker_profiles + audit_log | Body: `decision` (`verified` or `rejected`), `reason`; persist reviewer and timestamp using supported existing fields. |
| `GET /api/v1/admin/redactions?status=pending` | sensitive_tags / sensitive_index + order | Pending redaction decisions with a matter-safe summary; sensitive excerpt is disclosed only to an authorized admin. |
| `POST /api/v1/admin/redactions/{redaction_id}/decision` | sensitive_tags / sensitive_index + audit_log | Body: `decision` (`approved` or `rejected`), `reason`; enforce required second-person review/release policy server-side. |
| `GET /api/v1/admin/pricing` | payment_tiers + rate_table_entries | Return editable, version-aware pricing projections, never raw payroll split or margins. |
| `PATCH /api/v1/admin/pricing/{source}/{entry_id}` | payment_tiers or rate_table_entries + audit_log | Body: `value`, `active`, `reason`; validate units, effective date/versioning, and impact on existing quotes. |
| `GET /api/v1/admin/payroll?status=review` | payroll_records | Return authorized review items, period, status, amount, and currency. |
| `POST /api/v1/admin/payroll/{record_id}/adjustments` | payroll_records + audit_log | Body: `adjustment_minor`, `reason`; validate payroll state, compute authoritative new amount, prevent duplicate submission, and audit before/after values. |
| `GET /api/v1/admin/qa/analytics?window=30d` | qa_reviews + orders | Return QA volume, average score, critical errors and recent trend for the requested bounded window. |
| `GET /api/v1/admin/payments?status=attention` | wallets + wallet_transactions + orders | Paginated payment and invoice exceptions; expose client-safe references and statuses, never payment credentials. |
| `GET /api/v1/admin/rules` | Existing versioned configuration or approved rule registry | Return active and prior rule versions, effective dates, and immutable version identifiers. |
| `POST /api/v1/admin/rules` | Existing versioned configuration + audit_log | Create a new rule version with validation, reason, effective date and audit record; never overwrite a version already used by an order. |
| `GET /api/v1/admin/notifications/templates` | Existing notification configuration | Return editable templates and version identifiers; do not expose secrets or send messages on read. |
| `PATCH /api/v1/admin/notifications/templates/{template_id}` | Existing notification configuration + audit_log | Validate and save a new template version with audit actor/reason; preview/test-send must be a separate, explicitly authorized action. |
| `GET /api/v1/admin/audit?from=YYYY-MM-DD&to=YYYY-MM-DD&actor=&event_type=&cursor=` | audit_log | Return paginated audit events with sensitive values redacted and bounded date ranges. |
| `GET /api/v1/admin/audit/export?from=YYYY-MM-DD&to=YYYY-MM-DD&format=csv` | audit_log | Stream CSV after admin authorization, range limits, and sensitive-field redaction. Log the export itself. |

All routes require a verified admin session and perform authorization on the server. UI role checks are not security controls. Mutations should return 409 for stale/conflicting records, 403 for insufficient permission, and 422 for invalid input. The API should use idempotency/version checks for retries and record actor, timestamp, reason, and before/after state in the existing audit log.

## Frontend behavior

- The admin pages do not show demo queue/metric values as live data. Loading, empty, API-unavailable, and conflict states are distinct.
- Assignment choices are limited to backend-returned eligible workers; the API must recheck eligibility when saving.
- SLA, credential, redaction, pricing, and payroll updates require a reason. The backend validates the reason and enforces business policy.
- Payroll values use minor currency units; the server computes the final amount.
- Audit downloads are requested with the authenticated cookie and are never generated from browser-side data.
