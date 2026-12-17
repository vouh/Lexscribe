# Frontend/client flow API contract draft

**Status:** Frontend proposal for Dev 2 review. These endpoints are not implemented in the current checkout; do not treat this document as a backend guarantee.

## Goal

Carry one client order from estimate through secure upload, payment, status tracking, and approved delivery. The browser displays backend state and amounts; it never calculates authoritative prices, payment status, or order transitions.

For local UI review only, set `NEXT_PUBLIC_DEMO_AUTH=true` while running `next dev`. It bypasses the frontend route guard and uses a preview-only admin identity; the flag is ignored outside development and grants no backend access. Unset it to verify real session behavior.

## Proposed endpoints

| Endpoint | Purpose | Expected result |
| --- | --- | --- |
| `POST /api/v1/public/quotes/estimate` | Anonymous, read-only price and turnaround estimate | Quote ID, amount in minor currency units, currency, delivery estimate, expiry and pricing version |
| `POST /api/v1/public/enquiries` | Capture prospective firm enquiries and custom-volume requests | Enquiry reference and accepted/received status; route to the configured team mailbox |
| `POST /api/v1/public/auth/register` | Register a client using the existing identity model | Verification-required result; backend assigns the client role from `enums.py` |
| `POST /api/v1/public/auth/verify-email` | Verify the registration email | Verified result; backend determines whether the account can sign in |
| `POST /api/v1/public/auth/resend-verification` | Resend a registration email code | Generic accepted result, with backend rate limits |
| `POST /api/v1/public/auth/sign-in` | Validate email and password and begin MFA | Short-lived challenge ID; no access token exposed to browser JavaScript |
| `POST /api/v1/public/auth/verify-mfa` | Verify the MFA challenge | Server-set HttpOnly session cookie and the authenticated role for frontend routing |
| `GET /api/v1/public/auth/session` | Validate the HttpOnly session for route guards and dashboard identity | Authenticated role, email and display name; `401` when no active session exists |
| `POST /api/v1/public/auth/sign-out` | Revoke the current session and expire its cookie | Signed-out confirmation; safe to repeat for an expired session |
| `POST /api/v1/public/auth/password-reset` | Start password recovery | Generic accepted result that does not reveal whether an email exists |
| `POST /api/v1/public/auth/password-reset/complete` | Validate a single-use reset token and change password | Password-updated result; token is invalidated |
| `GET /api/v1/public/auth/google/authorize` | Start client Google OAuth | Backend authorization URL; backend owns callback, state, and session creation |
| `POST /api/v1/client/orders` | Accept a still-valid quote and persist the complete intake | Order ID, initial state, due date, and backend-selected next payment requirement |
| `POST /api/v1/client/orders/{id}/media/upload-url` | Authorize one direct-to-R2 upload | Media ID, short-lived signed URL, method and required headers |
| `POST /api/v1/client/orders/{id}/media/{media_id}/complete` | Confirm upload and queue validation/scanning | Current media and scan states |
| `POST /api/v1/client/orders/{id}/checkout` | Create a Stripe checkout for the backend-selected payment phase | Checkout URL, amount and currency; accepts validated client success and cancellation return URLs |
| `GET /api/v1/client/orders` | List only the authenticated client's orders | `{ items, next_cursor }`; each row has order ID, matter-safe name, transcript type, proceeding, status key and client label, due/created dates, and quote total/currency |
| `GET /api/v1/client/orders/{id}` | Read an authorized order and its timeline | Order ID, matter-safe fields, status key/label, due/created dates, total/currency, payment summary and next payment, timeline events, media scan states, deliverable approval/availability, and revision eligibility |
| `GET /api/v1/client/profile` | Read the authenticated client's editable contact projection and security status | User ID, name, email, phone/firm/billing contact where supported, and MFA enabled state |
| `PATCH /api/v1/client/profile` | Update allowed client contact fields | Updated profile projection; role, identity email and MFA remain server-managed |
| `GET /api/v1/client/invoices` | List invoice/payment documents visible to the authenticated client | Paginated invoice projections with invoice/order IDs, matter-safe name, payment phase, amount/currency, status, issue date and download availability |
| `POST /api/v1/client/invoices/{id}/download` | Request an authorized short-lived invoice download link | Signed URL and expiry |
| `GET /api/v1/client/orders/{id}/invoices` | Read invoices for one authorized order | Invoice ID, phase, amount, status, issue date and download availability |
| `POST /api/v1/client/orders/{id}/deliverables/{deliverable_id}/download-url` | Request a short-lived authorized delivery link | Signed URL and expiry; only after payment and required approvals |

## Request and response rules

- Quote requests contain only pricing inputs. Public estimates are not authorization to create an order.
- Public enquiry and account forms are frontend flows only until these endpoints are implemented. Registration must use the existing `users` model and role enum; the browser must not submit a chosen role, verification state, or password hash. Confirm that the current `users` fields support name/email and the required verification lifecycle; do not create a new profile table for the UI.
- Enquiry form fields follow the meeting brief (name, firm, email, optional phone and message). The public form explicitly warns users not to submit confidential matter details or media. Enquiries may route to email if that matches the backend design; the frontend does not assume an `enquiries` table.
- Sign-in must not store bearer tokens in browser storage. The backend establishes the session in an HttpOnly, Secure cookie after MFA and enforces `enums.py` role and route access. The separate staff sign-in sends a `portal` context (`client` or `staff`) so the backend can reject a role mismatch; it never sends a requested role as authority. Password reset responses must not expose account existence. Rate limits, anti-abuse checks and any CAPTCHA/challenge are backend-enforced and must be agreed before launch.
- Order creation sends `quote_id` plus the intake snapshot: matter and proceeding, format/certification, turnaround/deadline, delivery preferences, redaction request, NDA preference, and explicit AI consent.
- The backend rechecks quote expiry and pricing version, then saves the accepted quote snapshot to the order. The frontend sends no computed total.
- The order response includes `next_payment: { phase, amount_minor, currency } | null`. `phase` may be `full`, `deposit`, or `balance`; the frontend does not assume a universal 50/50 schedule.
- The checkout request may include frontend return URLs for success and cancellation. The backend validates the origin against its configured frontend origin, creates the Stripe session with those URLs, and sends users back to `/client/payment-return?order_id=…&result=success|cancelled`. The return page treats query parameters only as display context; it reloads the order/payment state from the authenticated client API and never treats a success URL as proof of payment.
- `GET /client/orders` returns `{ items, next_cursor }`; each client-safe row includes `order_id`, matter name, transcript type, proceeding, backend status and label, due/created dates, and quoted total/currency. `GET /client/orders/{id}` returns the state timeline, payment summary, media upload/scan states, deliverable approval/availability, and a server-computed revision eligibility flag. The client UI never derives a progress percentage or state transition.
- The client invoice pages consume invoice projections from the API. The provided model inventory has no `invoices` table: do not add one from frontend work. Dev 2 should confirm how invoice identifiers, dates, and document references are derived from the existing order/finance fields and confirm durable invoice-file storage. The UI requires `invoice_id`, `order_id`, matter name, phase, amount, currency, status, issue date and a `downloadable` flag.
- Client profile and billing UI uses a proposed profile projection only. The shared inventory names `users` and `worker_profiles`, but does not specify client/firm billing columns. Dev 2 should map supported values to the existing `users` fields or another existing approved model, return MFA status from the identity service, and reject fields that do not exist; no new table is implied by this request/response contract.
- Checkout redirects do not prove payment. The UI changes payment or order status only after reading backend state updated from verified Stripe webhooks.
- The browser rejects empty, unsupported, and duplicate files before requesting upload URLs. A frontend size limit may be configured with `NEXT_PUBLIC_MAX_MEDIA_UPLOAD_BYTES`; the backend remains authoritative and returns a clear size-limit error.
- Upload requests include a browser-generated `client_file_id` idempotency key plus the file name, content type and size. Repeated upload-URL requests for that key and order should return the same media record with a fresh short-lived URL, so retries do not create duplicate media rows.
- Upload URLs are short-lived and scoped to one media object. The response returns the media ID, PUT URL, exact required headers and expiry. The browser sends only those headers and file bytes directly to R2, without API cookies, and reports byte progress; it does not send media through FastAPI. Configure R2 CORS for the deployed frontend origin, PUT, and the required headers. The completion endpoint returns upload and scan states, not a claim that scanning succeeded. `GET /client/orders/{id}` returns `media_files: [{ media_id, upload_status, scan_status }]` so the client can refresh the displayed scan state.
- Deliverable metadata distinguishes immutable original files, working/redacted derivatives, format, approval state and availability. The backend issues a download URL only when payment and redaction gates pass.
- Every endpoint enforces authentication and client/order ownership. Frontend route guards are only a usability layer.

## State shown to the client

Use the order state's server-provided value and transition history rather than inferring status from progress percentages:

`intake → awaiting_upload → scanning → awaiting_payment → ready_for_assignment → assigned → in_progress → qa_review → redaction_review → awaiting_balance → delivered`

The backend may need additional terminal states such as `cancelled`, `on_hold`, `re_quote_required`, and `failed_scan`. Dev 2 should define allowed transitions and which roles may trigger them. The client API should return the client-safe label and timestamps for the timeline.

## Model coverage to confirm

Using the model inventory shared in the meeting follow-up, confirm that existing models can persist:

- A quote snapshot and pricing version linked to the accepted order.
- Stripe payment/checkout identifiers, phase, webhook event ID, amount, currency and idempotency state. `wallet_transactions` may be worker accounting and may not be a client-payment ledger.
- Invoice number, phase, amount, status, issue date and file reference. The supplied table list does not name an `invoices` model.
- Firm/client billing contacts and membership. The supplied identity list names `users` and `worker_profiles`, but not a client/firm profile.
- Media upload, duration and malware-scan state; final deliverable versions and approval/audit metadata.
- Explicit redaction release approval: approver, decision, timestamp and the derivative it authorizes.

These can be fields on existing models if the backend design already covers them; otherwise Dev 2 should decide the model changes and generate migrations.

## Decisions for the cross-review

1. **Payment policy:** the meeting deck describes a 50% deposit and 50% balance, while the older functional specification distinguishes full prepayment for standard jobs from deposit/balance for bespoke work. The backend should return the payment schedule per quote/order; confirm the business rule before presenting fixed percentages.
2. **Upload gate:** confirm whether deposit checkout is available after upload completion or only after a clean malware scan.
3. **Quote identity:** confirm whether a public quote can be accepted after sign-in, and how it is bound to the authenticated client without trusting browser-submitted quote data.
4. **Order updates:** choose polling, server-sent events or another transport for scan and order-state changes; the REST response remains the source of truth.
5. **Invoices and delivery:** confirm whether invoices and deliverables are modelled separately or referenced from orders, and how their signed links are audited.

## Frontend implementation order

1. Keep the public estimator on the public API; display backend quote amounts and expiry.
2. Submit the complete intake snapshot with quote acceptance/order creation.
3. Upload selected media directly with per-file progress and scan states.
4. Start the backend-selected checkout phase, then reload order state after returning from Stripe.
5. Replace mock order/invoice data with the read endpoints; show delivery only from backend authorization.
