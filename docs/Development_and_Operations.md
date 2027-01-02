# LexScribe Development and Operations

## Demo workers and assigning admin accounts

Task actions is a compact modal with Assign and Push to client. The worker picker appears after Assign, lists eligible recipients and marks the current owner Assigned. Its duplicate helper sentence and long order subtitle are removed. Administrators with an existing worker profile and MFA may receive work as well; normal clients and admins without a worker profile cannot. Regular admins with a worker profile receive the server-issued `worker:self` permission and a switcher limited to Admin and Worker; this does not grant them the client dashboard. Super-admin dashboard access remains unchanged.

An admin can schedule an **offered** task before that person's current pre-shift/compulsory assessment is complete. Identity verification, NDA, onboarding, format, skill, clearance and independent-review checks still apply when assigning. The worker must pass current readiness checks before accepting or editing work. Assignment does not create or refresh assessment results for a real account.

Two synthetic local accounts, **Demo Worker 1** and **Demo Worker 2**, were created for assignment testing. They have demo-only fixture qualifications, transcription/proofreading skills and confidentiality clearance; neither claims CSR certification. `backend/scripts/seed_demo_workers.py` is restricted to the local development database, preserves existing users/profiles/passwords on repeat runs, and stores generated temporary logins only in ignored `backups/demo-worker-logins.json`. First sign-in requires changing the temporary password. Their `.test` email addresses are not deliverable. No existing task was reassigned by the seed script, and the current admin's qualification/assessment history was preserved.

## Finance invoices

**Admin → Finance → Invoices** lists each order's current invoice, with client/order search, payment-status filtering, preview and sending. Create invoice selects an active client and an existing order that is still before production, then records a USD total, description, validity period and either full or split payment terms. Super admins placing their own client orders are also valid recipients. Paid/secured invoices cannot be repriced here. Replacing an unpaid invoice uses the existing quote/session cancellation rules and checks that the selected quote has not changed since the form loaded.

Invoices use canonical `Quote` records, not a second balance or payment ledger. The same amount, terms, invoice number and description appear in Client → Invoices, and the existing checkout/payment-confirmation flow remains authoritative. Existing quotes are listed too. This feature does not create standalone bills without an order, invent taxes or mark a payment paid manually.

Creation saves the invoice; sending is a separate reviewed action. **Send to client** creates an in-app notification and a durable email-outbox entry containing a secure portal link. Preview and email use the actual order owner, including when an admin views the client invoice route. Creation and send requests have retry identifiers to prevent duplicate invoices/mail after a lost response. The sender rechecks current invoice, client and expiry before delivery; replaced or expired unpaid requests are discarded, and a paid invoice is described as a receipt.

Email status is Not sent, Queued or Sent, based on the outbox and the provider result. Delivery requires the existing Resend configuration and notification worker; absent configuration leaves the email queued and is shown in the interface. No real client invoice or email was created or sent while implementing this feature. No database migration is required: invoice metadata is stored in the quote breakdown and delivery state uses the existing outbox.

**Payment before transcript access.** The admin pushes a finished transcript once. The client's payment amount comes from the agreed invoice: the full amount when nothing was paid, or the outstanding half for a split-payment order. Preview, download and attachment access remain blocked while the invoice is unpaid; a manually selected display stage cannot waive payment. Confirmed final payment unlocks the already-pushed transcript automatically, including orders with a manually selected stage, without another admin push. Unpushed work remains private after payment. The client order page refreshes every ten seconds and on returning to the tab. Real charges require Stripe credentials and signed webhook configuration; simulated payments are development-only and do not charge money.

**Reviewed quotes before deposit.** New client orders no longer create invoices from automated estimates. The order form shows only the 50% deposit / 50% on completion terms, and waits for an admin to review the uploaded files and issue an order-linked quote or invoice. That reviewed amount determines the deposit payable from the invoice page. The client dashboard no longer advertises the cost estimator; its old URL explains the reviewed-quote process. Older unpaid, unreviewed estimates are hidden from client order and invoice responses and refused by checkout and invoice-email delivery. They remain stored for history; existing paid, deposit-paid and secured records remain visible. Expiry reminders skip unreviewed estimates. Public estimation remains available separately and does not create payable quotes.

**Direct admin tasks and LexScribe ownership.** Add task now opens only the direct task form; the old Use existing order form, its state, extra order lookup and edit/glossary handlers have been removed from that page. Existing order workflow APIs remain available to order processing. Choose an active client or LexScribe in Client / owner. The API requires exactly one choice. LexScribe work is marked `company_owned` in the saved `OrderIntake` and uses the creating admin as the legacy ownership foreign-key custodian, without creating a fake client account. Admin task/detail views label the owner LexScribe. Company work stays out of client order/transcript lists, client notifications and invoice options; quote creation and Push to client are rejected. Scanning, qualifications, worker assignment, proofreading and worker pay continue through the normal workflow. Qualified admins may receive these tasks in their worker dashboard. No migration is required.

**Minimal task details.** The task-list Details link opens `/admin/tasks/{taskId}/details`: a compact task summary, native recording players and timestamped transcript text, plus Actions and finished-document access. The admin-only details API is read-only and does not start or approve a task. Recording links are issued only for scanned files; Refresh audio renews them. Client billing and full order management remain on their existing pages.

Task details show Client pays, Worker gets and Margin inside the details page, rather than the task list. Task margin is the displayed client quote amount minus this task's worker pay, calculated in cents in the UI and with Decimal in the API; $75.00 minus $6.00 displays $69.00. It recalculates when those values change. No margin is inferred without a client invoice or between different currencies. The order/Finance margin continues to deduct all applicable task pay across the order.

Successful task-pay edits, reviewed quotes and invoice creation broadcast an ID-only change event to open Details pages in the same browser and other tabs. Details refreshes its financial fields through the admin-only task summary endpoint, preserving audio and transcript state. Visible pages also check for external updates every five seconds and when focus returns. Failed saves do not broadcast; background read errors retain the last values and retry. Summary reads do not generate transcript-open audit entries or renew media URLs.

The sidebar uses an invisible scrollbar to preserve its curved design while remaining scrollable. Other page and dialog scroll areas use the brand's thin gold scrollbars.

**Compact admin order page.** Order details use a small summary, billing figures, transcript/files and a Taskers panel. History is removed from this page; audit records remain available through the existing management tools. Taskers lists current assigned workers by name and role, and previous workers who actually started that assignment, using withdrawn claims and acceptance records without duplicating people per task. Previous workers are labelled Previously worked and are not shown with the new assignee's pay. Stage editing, quoting and older document versions are collapsed. Correction decisions, protected names and production-start controls remain available when applicable.

Order sections now stack at full width. Within the transcript card, the sent status, email date and actions spread horizontally on larger screens and wrap on mobile. Visible order reference codes are omitted from dashboard lists, detail headers, order selectors, editor headers and document preview headings; stored references, routing IDs, search compatibility and download identifiers remain intact. Invoice responses include the order name so billing screens can display it instead of the reference.

**Stripe log, refusals and refunds.** `backend/app/payments/events.py` applies every handled Stripe event once and records it in `stripe_events` (migration `0031`). The Stripe log page was removed from Admin → Finance; its API route and records remain. Everything about worker pay is on Finance → Payroll. All pay figures come from `backend/app/services/pay_engine.py`: approved pay less the 5% hold can be paid straight away, the rest when the hold ends, and `owed = balance + ready + held`. `GET /admin/stripe-events` lists payments, refused cards with the bank's reason, unfinished payment pages, refunds and payments that need checking. The log starts with this change; earlier payments stay under Finance → Overview. Refused cards and unmatched payments notify admins. Refunds are made in the Stripe dashboard: a partial refund is recorded and leaves the order as it is, while refunding everything collected marks the invoice Refunded, locks the transcript and stops further production until a new quote is paid. Finance keeps the amount collected and takes refunds off what is left. Events from the other Stripe mode (test against a live key, or the reverse) and events that match no invoice are acknowledged and ignored. The scheduler runs `payments.recover` every five minutes to confirm clients who paid and closed the page when no webhook arrived.

**Editing and deleting tasks.** Admin → Tasks shows what the client pays (the invoice) apart from what the worker gets (the task's pay). Workers are only ever sent their own pay. **Edit** changes the deadline, worker pay and order details through `PATCH /admin/tasks/{id}`; the worker is told when pay or the deadline changes, and pay is locked once it is recorded. The client price is changed on the invoice. Tasks can be deleted singly or in bulk. Submitted, completed, reviewed or paid work cannot be deleted, nor can the review step of an order in QA; a selection containing one deletes nothing. The order, files and saved transcript stay, and an unfinished order returns to Ready to assign.

## Current estimator baseline

The existing public/client estimator and intake quote engine both read the admin-owned client rate and quote rules. The documented baseline is USD 1.50/audio minute: standard 1×, expedited 1.5×, rush 2× and same-day 2.6666666667×, rounded to USD 1.50/2.25/3.00/4.00 per minute. Existing extras are poor audio +0.50, each speaker beyond two +0.25, heavy accents +0.50, true verbatim +0.25 and timestamping +0.20 per minute. Texas/Federal strict-verbatim requirements still apply.

`backend/scripts/configure_baseline_pricing.py` previews local saved pricing. With `--apply --actor-id <active-admin-uuid>`, it fills a missing rate with the documented USD 1.50 baseline, records the existing rate-setting audit event and preserves saved admin rates, surcharge rules and issued quotes. It is restricted to local development. This enables the current calculation without changing the estimator algorithm or enabling proofreading prices; enhancements can follow later.

## Single and bulk inbox deletion

Notifications in all dashboards have per-row Delete and checkbox selection with Delete selected. Select shown applies to the current page (at most 200 records per request). Dismissed notifications are excluded from the feed and unread count; their deduplication marker remains so an old scheduled reminder does not reappear. Only the recipient can dismiss them.

Support messages have single/bulk **Delete for me** and **Clear chat**. Admins can also select conversations to clear from their own inbox. This is per-user and per-dashboard visibility: the other participant, other admins and the same super-admin's separate member view retain their copies. New messages appear normally after a clear. Clearing does not recall already sent emails or remove audit records. Existing messages are never globally erased by these controls.

Contact enquiries and Admin Resources have single and bulk deletion with confirmations. Bulk selections validate every ID before changing anything. Contact/resource deletion is restricted to admins and audited; resource deletion removes the library entry, while private stored objects follow the existing storage policy. No delete action was added to payment, order, payroll, submitted-assessment or audit history as part of this change.

Migration `0029` adds notification dismissal and the support visibility table. The local database was backed up before applying it. This update does not deploy to the live server or automatically delete any user's existing items.

## Operations document review and text resources

See [Operations document review](Operations_Document_Review.md) for the prioritised Social Ops and qualification backlog. The private text pack in `backend/app/data/operations_resources.json` contains five client guides and seven worker guides; internal pay agreements and Social Ops-only procedures are excluded. Existing Admin → Resources can edit, unpublish or delete these notes. The public site receives none of them.

From `backend`, preview with `.\.venv\Scripts\python.exe scripts/import_operations_resources.py`. To publish missing notes locally, add `--apply --actor-id <active-admin-uuid>`. The importer is restricted to development and a local database, writes the notes and audit entries in one transaction, and preserves existing notes on repeat runs, including admin edits and unpublished status. This content import does not implement the new CRM, change business terms or constitute staff acknowledgement.

## Assessment types and marking

The admin builder supports **Multiple choice**, **Audio task** and **Written answers**, independently of the assessment's purpose (onboarding, pre-shift or training). Questions must still total exactly 100 marks before activation. Existing assessments remain multiple choice.

Audio questions require a private uploaded recording that passes virus scanning and duration verification. Each question chooses transcription or proofreading and a required Texas UFM, Federal or Plain Verbatim format. Proofreading questions require a supplied starter transcript. Workers use the shared audio player and a transcript answer field, with a link to the existing format guide. A separate reference answer/marking guide is visible only to admins.

Multiple choice submissions are graded automatically. Written and audio submissions are saved as **Awaiting marking** with no assumed score/pass, block another attempt while pending, and appear under **Assessments → Review submissions** / **Assessment Scores**. Admins mark each saved answer within its snapshotted maximum and provide feedback. Only a completed passing grade updates the relevant worker assessment gate. Question prompts, marks and marking-guide snapshots preserve the assessment that was actually submitted, even if its draft later changes. A marked practical submission is read-only.

Migration `0027` adds these fields and private assessment audio metadata. The local database was backed up before applying it. Audio uploads use the existing private store and scanner settings; no external audio is fetched automatically.

To repeat the actual local audio integration check from `backend`:

```powershell
$env:PYTHONPATH = (Get-Location).Path
.\.venv\Scripts\python.exe scripts/verify_assessment_audio.py
```

This uses isolated in-memory accounts/results and a synthetic silent WAV in the local test store. It exercises real scanning, measured duration, private playback, worker submission and admin marking without changing real accounts or assessments.

## Dashboard navigation and account management

**Admin → Workers** shows workers as rows; **Details** opens the existing qualification review form. **Admin → Clients** lists client accounts with search and status filters. **Admin → Settings → Accounts** creates and manages accounts; **Roles & access** decides what staff can do (see below). Only super admins can change staff accounts. Only an existing super admin can grant the super admin role, and existing super admin accounts remain protected against edits here.

Only the most specific matching sidebar link is highlighted. Assessment Scores must never highlight both itself and its parent Assessments link.

**Workers are called experts.** Everything people read says "expert": screens, messages, emails and exports. Code, database names and web addresses (`/worker/...`) keep "worker", so links and records stay valid.

**Working months and analytics.** Admins with `finance.edit` set working months (first and last day) in Finance → Calendar. They never overlap, and days follow the viewer's time zone. Each one is also a choice in the period filter of Finance and Analytics. Deleting one removes only its dates. A working month in progress is compared with the same number of days of the one before; other periods with the equally long period before them.

Finance → Analytics (`finance.view`) covers money only. Analytics in the sidebar (`dashboard.view`) covers orders, tasks, quality and workers as well, and leaves out money or worker names when the person's role does not include them. `services/analytics.py` does all the maths: changes, least-squares trend, month-end forecast with an 80% range, client concentration, profit per order, and a Wilson range for on-time rates on few tasks. Amounts are USD; other currencies are named but not added.

With a Google key (`GOOGLE_API_KEY`, `GEMINI_API_KEY` or `GOOGLE_AI_API_KEY`), `services/wording.py` asks Gemini (`GOOGLE_AI_MODEL`, default `gemini-3.5-flash-lite`) to smooth the sentences. Amounts and names are replaced by markers before sending, and a sentence is used only if every marker comes back in the same order with no new number. Without a key, or when Google is slow, the page keeps its own sentences.

**Admin → QA Analysis** is a task-based review list at `/admin/qa`, replacing the worker charts and format-report history. Submitted, returned and completed transcription/proofreading tasks show their recorded quality score, format-check result and review status. Each row opens `/admin/qa/{task_id}` with the audio, transcript, rubric results and review notes. Scores/checks for an older transcript hash are labelled **Previous version**; missing scores are never treated as zero. Proofread submissions retain the existing final approve/return workflow. The older `/admin/tasks/{task_id}` review link redirects here.

**Worker reviews.** Admins rate a worker from 1 to 5 stars with an optional comment, from Admin → Workers (Review on a row) or `/admin/workers/reviews`. Only admins see them, and they do not change assessment, QA or leaderboard scores. Needs migration `0026`.

**Assessment builder.** `/admin/assessments/{id}` edits settings and questions together and saves them in one request. An assessment can be activated only when its marks total 100, and must be deactivated before it is edited.

**Compulsory assessments.** An admin can mark any assessment compulsory and set its pass mark. While it is active, a worker who has not passed it cannot claim, be assigned, start or open an unfinished task. Saving in an already open editor still works, so no text is lost. Onboarding (once) and pre-shift (every 12 hours) checks still apply as before. Needs migration `0028`.

**HTTP 431 on localhost.** Every project run on `localhost` shares one cookie jar, and Node refuses more than 16 KB of headers. `npm run dev` and `npm start` therefore allow 64 KB. If it still appears, clear the cookies for `localhost`.

The home page keeps its full hero with the "Court-ready legal transcripts for your firm" headline. Other public-page banners must not show marketing headlines, explanatory descriptions or breadcrumbs. Keep their navigation compact; content belongs in the page body.

### Deleting accounts

Super admins delete one or several accounts under **Settings → Accounts**. It is refused while the person has an unfinished task, an open claim, unsettled pay or an order that isn't finalised. An account nothing points to is removed. Otherwise the row stays with status `deleted`: past records keep the name, while sign-in and contact details are wiped and the email and username can be used again.

### Audit Logs page

The table shows the time, action and person; the eye button opens the rest. `services/audit_text.py` turns the stored codes into plain words, so give a new `audit.record` action a name there (an unknown one falls back to its code in words). The CSV export keeps the stored codes and record ids.

### Temporary passwords

**Add new account** asks for a temporary password (typed or generated, shown once to copy), or can email a setup link instead. While `users.must_change_password` is true the server answers every request except the session, the password change and signing out with `PASSWORD_CHANGE_REQUIRED`, and the site opens `/change-password`. The new password must differ from the temporary one. Everyone else can use the same page from My Profile.

### Staff roles and permissions

`users.role` picks the dashboard. What an admin can do there comes from the database: `user_access_roles` → `access_roles` → `access_role_permissions` → `permissions`. One person can have several roles and holds everything any of them grants, except that Read Only always wins. Super admins always have everything and are not a row in the roles table.

- **Settings → Roles & access** (super admins) assigns access in three steps: Account, Role, Access. The role library below it creates, edits and deletes roles, and its editor ticks which staff are on a role. Assigning in the three steps replaces all of someone's roles; the editor only adds or removes that one. Deleting a role takes its access away from whoever has it.
- Changing the ticks for one person saves a personal role (`base_role_id` set) and leaves the shared role alone.
- Read Only is built in: every page, no changes. Migration `0032_access_roles` also adds Admin, Operations Manager, QA Lead, Finance and Support Agent, and gives existing admins the Admin role. `0033_user_access_roles` allows several roles per person; the old `users.access_role_id` column is unused and can be dropped later.
- A new admin account opens nothing until a super admin gives it a role.
- Client prices and margins are left out (null) unless the role has `finance.view` or `orders.quote`.

Permissions are listed in `CATALOG` in `backend/app/services/access.py` and copied to the table when the API starts. Every `/admin/` route must name one with `require_permission(...)`; a test fails if one doesn't. In the frontend, `useCan()` and `<Can>` from `lib/auth/access.tsx` hide controls, and `needs` in `nav-config.ts` covers menu items and their pages. Hiding is only for clarity; the server checks each request.

## Client order entry

Finished transcripts, their other files (extra files, redacted copies, volumes, older versions) and revision requests are on **Delivered Transcripts**, a list like My Orders whose **Details** page is the order page plus those sections and without Track. An order leaves **My Orders** once its stage is Awaiting payment or Finalised and is listed under Delivered Transcripts instead; an unpaid one shows **Pending payment**, with **Pay now** under Details, until the balance is paid. Clients create orders from **My Orders → New order**. It and the admin **Add task** window share the same frame and three steps, Files, Details and Review (`components/ui/order-steps.tsx`). The modal keeps the intake fields and includes recordings, source transcripts and optional reference uploads, followed by delivery settings and review. The recording count comes from selected files. Uploads start after the order is saved and use the existing private storage and scanning workflow; progress and results stay inside the modal. Retrying an upload uses the saved order and skips files already checked. Rejected files can be replaced inside the modal before retrying. Files and quote cards are omitted from the order details page; invoices remain in the separate Invoices page.

The separate New Order navigation item has been removed. Existing `/client/new-order` bookmarks redirect to `/client/orders?new=1`, which opens the same modal. Closing an unfinished modal before saving discards its local draft; an order already saved remains in My Orders.

## Private support and notification forwarding

Clients and workers use `/client/support` and `/worker/support`. Each account has a private conversation per dashboard audience, so even a super admin previewing the two dashboards gets separate client and worker chats. Member endpoints enforce both owner and audience. Admin replies use separate `/admin/support/{thread_id}` endpoints and explicitly record that they came from support, including when the admin is replying to their own preview account. Admins use `/admin/support` to search conversations, reply, or start a conversation with a specific active client or worker. The chat refreshes every five seconds while the page is visible and supports older message history, unread counts and safe retries after a failed send.

Migration `0022` replaces the old per-account uniqueness with `(user_id, audience)` and records message direction independently of account identity. Existing client and worker history stays with its corresponding audience. Old admin preview history has no reliable audience marker, so it is retained as read-only admin history rather than copied into either member dashboard. The local database was backed up before applying this migration.

On a task's details page an admin changes its status from a dropdown (`PUT /admin/tasks/{id}/status`). Each choice runs the real step, including the worker's own checks before QA and the pay record on completion. Choices that are not possible yet are greyed out with the reason. Completed work cannot be changed there.

Public sign-up offers two account types, Client and Expert. An expert is a worker and waits as a transcriber until an admin approves the account and picks Transcriber or Proofreader; only admins change roles. The Certifier role is retired: existing accounts keep it, but it can no longer be chosen or assigned.

Notifications are separate pages: `/client/notifications`, `/worker/notifications` and `/admin/notification-inbox`. Each page, its bell and Mark all read cover only that dashboard's notifications, so an account that is both admin and worker keeps them apart. The page a notification opens decides where it belongs, then its kind. The existing `/admin/notifications` page still manages notification templates.

In **Admin → Settings → Notification emails**, add up to 20 recipient addresses and click **Save emails**. These addresses receive support messages/replies and forwarded admin alerts. Admin replies also email the person who owns the conversation. Support email copies contain the message text; only add authorized team addresses. Chat messages remain available in the dashboard if email is unavailable.

Migration `0019` adds support threads, messages and the persistent email outbox. Back up the database and run `alembic upgrade head` before deploying. The local database was backed up and migrated to `0019` on December 27, 2026. No live-server deployment is included in this change.

Email delivery uses `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `APP_BASE_URL` and Redis settings. Environment files load using absolute paths in this order: `backend/.env`, project-root `.env.local`, then `backend/.env.local`; later files override earlier ones, and process environment variables override files. Restart the API, Celery worker and scheduler after changing environment values. Keep credentials in ignored private environment files; no secrets are entered in the notification-recipient form. The Settings page shows whether the provider is configured and the number of queued emails. The local Resend key and sender domain have been verified, but queued delivery also requires a running Redis service, worker and scheduler. Provider verification does not confirm that an email reached an inbox.

Run the existing Celery worker and scheduler alongside the API. From `backend`, use separate terminals:

For Windows development, start Docker Desktop and run `backend/scripts/start-local-email.ps1` from the project root. This starts a persistent Redis container bound to localhost and one hidden worker and scheduler, with logs in ignored `tmp/email-*.log` files. Re-running the script keeps existing matching processes. The normal `backend/scripts/dev.ps1` launcher also runs this setup before starting the API. Redis restarts with Docker; use the launcher again after reboot to start the native Windows worker and scheduler. Set `LOGIN_MFA_REQUIRED=false` in `backend/.env.local` to keep local login OTP disabled independently of notification email delivery. Registration email verification remains separate.

```powershell
.\.venv\Scripts\python.exe -m celery -A app.workers.celery_app:celery_app worker --pool=solo --loglevel=info
.\.venv\Scripts\python.exe -m celery -A app.workers.celery_app:celery_app beat --loglevel=info
```

The scheduler retries saved emails every minute; provider failures use increasing retry delays up to one hour. A stopped worker or unavailable broker leaves emails in the database for the next run. Email delivery is at least once, so an interrupted worker may retry an email already accepted by the provider. Normal automatic file deletion remains disabled.

**Final copy by email and attachments.** On an order's Finished transcript card an admin can attach PDF, Word, Excel, JPG, PNG or text files (10 MB each, 20 MB in total). Files are virus-scanned, so `CLAMAV_HOST` must be set, and stored in the database beside the finished PDF and Word files. They can be removed until the transcript is pushed. When the client may open the transcript (pushed and fully paid), the PDF, Word file and attachments are emailed to the client's account address once; **Email again** resends. Copies over 25 MB are announced without files. Migration `0025` adds the table and the `emailed_at` time.

**Segment-first order of work.** The editor shows six steps: mark segments, set speakers, add the words, check against audio, independent review, client documents. AI refuses to run until the worker has marked segments and chosen every speaker (`SEGMENTS_REQUIRED`, `SPEAKERS_REQUIRED`). Stretches of 10 seconds or more without a segment must be confirmed by the transcriber and again by the reviewer (`COVERAGE_UNCONFIRMED`).

## Client resource library

The client dashboard Resources link opens `/client/resources`. Admin → Resources lists client and worker resources together, with filters for audience, category and status. **Add resource** opens a window for text, a related link and a file; choose there whether it is for clients or workers. Existing worker notes retain their audience; neither library is exposed through the public website.

Resource attachments support PDF, DOC, DOCX, PNG, JPEG and WebP up to 10 MB, and MP3, WAV, M4A and OGG audio up to 50 MB. Actual file uploads require the existing private R2 settings and `CLAMAV_HOST`/`CLAMAV_PORT`. Files remain hidden until server-side scanning succeeds; administrators can retry verification or upload a replacement. Notes and related links do not require file-storage configuration. File downloads require an authorized dashboard session before a short-lived private link is issued. Resource deletion removes the library entry; stored objects are retained while automatic deletion remains disabled.

Database migration `0016` adds the audience and attachment metadata, preserving existing resources as worker-only. It follows `0015`; run `alembic upgrade head` after a database backup when deploying.

### Windows private storage and scanning

Local development now uses a dedicated RustFS S3-compatible store and ClamAV containers. No cloud account is needed for this local setup. Cloudflare R2 production settings remain separate.

- Private bucket: `lexscribe-private`, with anonymous downloads denied.
- Storage API: `http://127.0.0.1:19000`; optional storage console: `http://127.0.0.1:19001`.
- Scanner: `127.0.0.1:13310`, accessible only from this computer.
- Browser uploads allow localhost and 127.0.0.1 on development ports 3000 and 3001.
- Credentials are generated in the ignored `.env.private-storage` file and copied into the ignored `backend/.env.local`. Do not commit or share these files.

With Docker Desktop running, start these services from the project root using:

```powershell
.\backend\scripts\start-local-storage.ps1
```

The script preserves existing generated credentials and bucket contents. Restart the backend after changing its environment settings. The backend runs on 8001; use the existing frontend on 3000 or an available development port 3001. Persisted Docker volumes retain local files and scanner signatures across container restarts. Automatic deletion remains disabled. This local disk is not an offsite backup.

To repeat the live local integration check from `backend`:

```powershell
$env:PYTHONPATH = (Get-Location).Path
.\.venv\Scripts\python.exe scripts/setup_local_storage.py check
.\.venv\Scripts\python.exe scripts/verify_local_resources.py
```

The check uses synthetic PDF bytes and isolated test accounts, exercises actual storage and ClamAV through the resource API, checks browser CORS, verifies anonymous rejection and matching download bytes, and checks detection with the harmless EICAR antivirus test string sent in memory. It creates only synthetic storage objects, without adding resources to real client accounts.

See the provider's [local container guide](https://docs.rustfs.com/en/developer/integration/database/duckdb), [browser origin controls](https://docs.rustfs.com/en/administration/cors), and [official ClamAV container instructions](https://docs.clamav.net/manual/Installing/Docker.html). These local containers are not a live-server deployment.

Local setup, repository structure, developer responsibilities, development plans, testing, deployment, and operations.

This is an internal project document. It preserves the original sections, including earlier plans and versions. Where earlier requirements conflict with later product decisions, follow the current decisions recorded in [Functional specification integration audit](Product_Requirements.md#docs-functional-specification-integration-audit).

AI and other internal implementation details must never be mentioned to clients, on the public site, or in the client dashboard.

## Documentation

- [LexScribe Product Requirements](Product_Requirements.md)
- [LexScribe System Design](System_Design.md)
- [LexScribe Development and Operations](Development_and_Operations.md)

### Formal documents

- [Formal Requirements and Operations](formal/Formal_Requirements_and_Operations.pdf)
- [Formal System Design](formal/Formal_System_Design.pdf)
- [Formal Transcript Templates and Examples](formal/Formal_Transcript_Templates_and_Examples.pdf)

## Contents

- [LexScribe Solutions](#readme)
- [Production workflow setup and acceptance](#docs-production-workflow-runbook)
- [Monorepo structure (charter-aligned)](#structure)
- [Contributing](#contributing)
- [LexScribe Developer Roles Engineering Charter v1.2](#docs-lexscribe-developer-roles-engineering-charter-v1-2)
- [Developer 2 (Kibiru) — Development Plan](#docs-developer-2-development-plan)
- [Deployment — Dev 2 (Kibiru)](#infrastructure-deployment-readme)
- [Alembic migrations — Dev 2 (Kibiru) only](#backend-alembic-readme)
- [Next.js Development Guidance](#frontend-agents)
- [features/intake — Owner: Dev 1 (Ndung'u)](#frontend-features-intake-readme)
- [features/editor — Owner: Dev 2 (Kibiru)](#frontend-features-editor-readme)
- [features/quote — Owner: Dev 1 (Ndung'u)](#frontend-features-quote-readme)
- [features/payments — Owner: Dev 1 (Ndung'u)](#frontend-features-payments-readme)
- [features/qa — Owner: Dev 2 (Kibiru)](#frontend-features-qa-readme)

---

<a id="readme"></a>

# LexScribe Solutions

*Previously: `README.md`*

A secure legal transcription and proofreading platform for Texas. It supports Texas UFM, Federal and Plain Verbatim formats, certified and uncertified delivery, AI-assisted drafts that a person always verifies, controlled redaction, QA, payments and payroll.

**Architecture:** one Next.js frontend (four role-based route groups) and one FastAPI backend (the Central Platform Core), plus PostgreSQL, Redis, Celery and Cloudflare R2. This is a modular monolith, not microservices. See [LexScribe Docs](System_Design.md#docs-readme).

### Repository layout

Charter monorepo shape (see [Monorepo structure (charter-aligned)](Development_and_Operations.md#structure) for the full tree):

```
frontend/                     ONE Next.js app — all 4 dashboards
  app/(public)/               marketing, samples, quote estimator
  app/(client)/               intake, uploads, payments, downloads
  app/(admin)/                order board, verification, approvals, payroll
  app/(worker)/               worker workspace + QA
  features/{intake,editor,quote,payments,qa}/
  components/                 shared shadcn/ui + layouts
  lib/{api,auth,schemas}/     typed client, session helpers, Zod
  proxy.ts                    role-aware route guards
backend/                      ONE FastAPI Central Platform Core
  app/core/                   orchestration, events, dispatch, adapters
  app/security/               auth, rbac, signing (R2), crypto
  app/api/                    routers by audience
  app/{services,rules,documents,redaction,validation,payroll,payments,ai,workers}/
  app/{models,schemas,repositories,audit}/
  alembic/                    PostgreSQL migrations
  tests/
infrastructure/               Docker, Nginx, VPS, R2, backups
docker-compose.yml
```

### Getting started

```bash
# Frontend: http://localhost:3000
cd frontend && npm install && npm run dev
#   /worker  Worker Dashboard   /admin  Admin   /client  Client

# Backend: http://localhost:8000/docs
cd backend && python -m venv .venv && . .venv/Scripts/activate   # macOS/Linux: .venv/bin/activate
pip install -e ".[dev]"
# Windows + local Postgres 18 (sets PSYCOPG_IMPL=python and libpq PATH):
.\scripts\dev.ps1 -Migrate
# Or manually:
#   $env:PSYCOPG_IMPL="python"; $env:PATH="C:\Program Files\PostgreSQL\18\bin;$env:PATH"
#   alembic upgrade head; uvicorn app.main:app --reload
pytest

# Full stack
docker compose up --build
```

### Team workflow

See [Contributing](Development_and_Operations.md#contributing). In short: owner-prefixed branches (`fe/…` Dev 1, `be/…` or `wk/…` Dev 2), PRs into `main`. Any change to `backend/app/schemas/` or `frontend/lib/` needs review from both developers.

---

<a id="docs-production-workflow-runbook"></a>

# Production workflow setup and acceptance

*Previously: `docs/Production_Workflow_Runbook.md`*

Companion to [the integration audit](Product_Requirements.md#docs-functional-specification-integration-audit). Keep secrets in `backend/.env.local`, which is ignored by Git. `backend/.env.example` lists names without credentials.

### Local development

Use PostgreSQL `lexscribe`, backend port 8001 and frontend port 3001. These avoid the other project using ports 8000/3000.

From the repository root in PowerShell, start the backend with `./backend/scripts/dev.ps1 -Port 8001`. Apply migrations deliberately using `-Migrate` after a database backup. In a separate terminal in `frontend`, run `npm run dev -- --port 3001`. This checkout currently uses `NEXT_PUBLIC_API_URL=/backend`, with Next forwarding to `BACKEND_INTERNAL_URL` (default `http://127.0.0.1:8001`). Keep that working same-origin setup. For an intentional direct-API setup instead, use `http://localhost:8001` and consistent `localhost` hostnames so local session cookies behave correctly.

The current local database was backed up under ignored `backups/pre-production-workflow-20261227-132847.dump` before migration 0014. Database backups contain confidential data and must stay private. Do not restore over current data without a separate recovery decision.

### Private upload services

Set `R2_ENDPOINT_URL`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`. Keep the bucket private with public access disabled and appropriately scoped service credentials. Confirm the provider's encryption and access policy for original objects and backups.

Allow browser PUT access only from the actual frontend origins in the bucket CORS configuration, for example:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3001", "https://YOUR-FRONTEND-DOMAIN"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Replace the example production hostname before use. Worker recordings use ordinary signed downloads rather than browser storage credentials. Upload URLs target quarantine keys, then verification reads the actual object, computes SHA256, scans its bytes and copies the verified ETag to a separate original key. Removing an upload from an unpaid order excludes it from production; the stored evidence is retained until an approved cleanup policy exists.

Set `CLAMAV_HOST` and `CLAMAV_PORT` to a private reachable clamd service. Do not expose the scanner publicly. Keep definitions updated and configure stream/file limits to accommodate the application's allowed upload size. Install `ffprobe` on the backend host and make it available on PATH. Failed scans, missing services and unverified duration block release of recordings from quarantine. Large synchronous scans require appropriate service/request timeouts and operational capacity; load-test the configured file limits before launch.

Official service behavior was checked against [Cloudflare R2 presigned URL documentation](https://developers.cloudflare.com/r2/api/s3/presigned-urls/). R2 supports presigned PUT; this implementation does not depend on HTML POST policies.

### Card payments

Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `APP_BASE_URL` to the real frontend origin. Register the backend endpoint `/api/v1/payments/stripe/webhook` and subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.payment_failed` and `charge.refunded`. Verify this exact route in the application's API docs if the reverse proxy adds a prefix. The endpoint verifies the raw request and signature. Never mark payment complete from a browser success URL.

After paying, Stripe returns the client to `/client/pay/done`. That page asks the backend, which asks Stripe directly whether the session is paid and applies the same checks as the webhook. Local payments therefore confirm without a webhook. A deployed site still needs one, for clients who close the page before returning. `APP_BASE_URL` must be the exact address clients use (`http://localhost:3000` locally), or they return signed out. Hosted Checkout needs only the secret key, not the publishable key. Setting `STRIPE_SECRET_KEY` turns off the pretend payment page (`PAYMENTS_SIMULATED`). Restart the backend after changing keys.

Use Stripe test mode for acceptance first. Every order is paid in two ordinary card payments: 50% (rounded up) before work starts and the rest once the finished transcript is pushed to the client. The transcript opens after the second payment.

For a pre-production unpaid re-quote, the admin action expires an open old checkout before replacing the price. A paid or processing transaction must be resolved through an agreed adjustment/refund with the payment provider. There is no automatic refund engine in this change.

Read [Stripe signed webhooks](https://docs.stripe.com/webhooks), [fulfillment](https://docs.stripe.com/checkout/fulfillment), [Checkout creation](https://docs.stripe.com/api/checkout/sessions/create) and [authorization/capture limits](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method) when configuring the account. Use HTTPS for production and keep the webhook secret separate from the API key.

### Business setup

1. Open Transcription Engine → Client price and configure a positive client base rate. Task pay is separately entered by the admin.
2. Open Admin → Resources and publish the business-approved confidentiality agreement with category `nda`. Workers read and sign its exact version on `/worker/agreement`.
3. Open Admin → Assessments → Generate format onboarding. Review the generated draft and publish it. Configure/publish the pre-shift assessment. Generation reuses the same bank for unchanged rule content.
4. Review workers' Texas jurisdiction, transcript formats, clearance, skills and verification status. NDA, onboarding and pre-shift requirements still apply after administrator qualification.
5. Clients are never shown or asked about AI, so every new order starts with it off. An admin turns it on per order in Tasks only when the client's permission is on file outside the app, and the change is audited. Missing model credentials do not permit bypassing authorization or verification.
6. Confirm legal/retention policy, document layouts, infrastructure encryption, backups, recovery and operational responsibility before uploading live case material. Do not enable automatic deletion without approved legal-hold behavior.

Admin → Settings shows configuration presence without exposing secrets. Its green indicators do not perform a live service connectivity test.

### Notifications, reminders, sign-in codes and scanning

- Apply migration `0015` before running this version: workflow actions write to the `notifications` table.
- The Celery worker runs with `--beat`. Run exactly one worker with that flag, or reminders are checked twice.
- Admins and workers need an emailed code to sign in. This is on by default and needs a working `RESEND_API_KEY`. While `ENVIRONMENT=development`, a code that could not be emailed is written to the API log instead (`docker compose -f docker-compose.prod.yml logs api`). `LOGIN_MFA_REQUIRED=false` turns the step off, for example on a local machine with made-up addresses.
- The worker moves a delivered order to settlement eligible once seven days pass with no open revision or disputed pay. Releasing the 5% and paying workers stay admin actions.
- The backend image includes `ffprobe` (recording length) and the Liberation fonts (PDF export).
- Virus scanning runs on the same 2 GB VPS: set `COMPOSE_PROFILES=scanner` and `CLAMAV_HOST=clamav` in `.env.production`. ClamAV recommends 3 to 4 GB, so ours keeps one copy of its signatures, is capped at 1.2 GB of memory plus swap, and is stopped before anything else if memory runs out. Keep the 2 GB swap file. Client uploads stay quarantined whenever it is down. Files over the 2 GB scan limit are never marked clean.
- `DEEPGRAM_API_KEY` or `SELF_HOSTED_ASR_URL` makes those transcription models available. The self-hosted contract is documented in `backend/app/ai/providers/self_hosted.py`.

### End-to-end acceptance

Use synthetic records and two different worker accounts.

1. Sign in as a client. Submit a Texas order, select service/type/privacy/output requirements and upload every declared recording. Verify actual scans and measured total duration. Confirm a wrong duration blocks checkout until a reviewed re-quote.
2. Pay through Stripe test Checkout. Confirm the signed webhook updates the saved quote. Confirm a return URL alone does not authorize work. Pay both halves: the first before work starts, the second after the transcript is pushed.
3. Admin approves intake, confirms protected-name mapping and redaction policy when applicable, then publishes or assigns a paid task. Test an open claim staying in Waiting approval until accepted by the admin.
4. A qualified worker accepts, sees all recordings and approved references, edits/aligns segments, tags selected sensitive spans and verifies against audio. Confirm unqualified or unrelated accounts cannot read the content.
5. Submit to independent proofreading. The proofreader edits/verifies and records scored QA. Test a failed QA/rework round and confirm a worker cannot review their own transcription.
6. For redacted work, request approval and have admin record the authorized party's decision on Redaction Approvals. Confirm sensitive words survive in the original and X masking affects only the derived copy. Change the source and confirm the old approval fails.
7. Admin opens the proofread submission and finalizes. Confirm frozen PDF/DOCX versions, hashes, affirmative index and payroll rows. For bespoke work confirm remaining balance capture precedes release.
8. Client downloads from the order. Test another client's attempt returning 404. Request a revision, approve it as admin, repeat review, release v2 and prove v1 bytes remain unchanged.
9. Inspect audit and QA history. Review internal wallet credit and retained-pay release without assuming this sends a bank payout.
10. Repeat format acceptance for UFM/federal/plain and standalone proofreading from a text-based PDF/DOCX. Image-only PDF, complex tables/layouts and volume numbering need explicit review rather than assuming imported text is final.

Automated checks run from `backend` with `.\.venv\Scripts\python.exe -m pytest -q` and from `frontend` with `npm run build`. Tests mock external payments, object storage, scanner and model calls. A successful automated run does not replace the service-backed acceptance above.

---

<a id="structure"></a>

# Monorepo structure (charter-aligned)

*Previously: `STRUCTURE.md`*

Engineers work in one monorepo. Directory ownership is strict. Databases stay isolated; schema changes go through Alembic.

Root product folder on disk is `LexScribe Solutions/` (charter name in docs: `legal-transcription-platform/`). Layout:

```text
legal-transcription-platform/
├── frontend/                          # ONE Next.js app — all 4 dashboards
│   ├── app/
│   │   ├── (public)/                  # marketing, samples, quote estimator
│   │   ├── (client)/                  # intake, uploads, payments, downloads
│   │   ├── (admin)/                   # order board, verification, approvals, payroll
│   │   └── (worker)/                  # worker workspace + QA
│   ├── features/
│   │   ├── intake/                    # intake wizard + pricing widgets
│   │   ├── editor/                    # Tiptap editor, audio player, tag UI
│   │   ├── quote/                     # quote estimator widgets
│   │   ├── payments/                  # payment UI modules
│   │   └── qa/                        # QA review UI
│   ├── components/                    # shared shadcn/ui + layouts
│   ├── lib/
│   │   ├── api/                       # typed API client
│   │   ├── auth/                      # session helpers (Cognito/Auth0 later)
│   │   └── schemas/                   # Zod schemas
│   └── proxy.ts                       # role-aware route guards
│
├── backend/                           # ONE FastAPI app — Central Platform Core
│   ├── app/
│   │   ├── core/                      # orchestration, events, dispatch, adapters
│   │   ├── security/                  # auth, rbac, signing (R2), crypto
│   │   ├── api/                       # routers by audience
│   │   ├── services/
│   │   ├── rules/
│   │   ├── documents/
│   │   ├── redaction/
│   │   ├── validation/
│   │   ├── payroll/
│   │   ├── payments/
│   │   ├── ai/
│   │   ├── workers/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── repositories/
│   │   ├── audit/
│   │   └── main.py
│   ├── alembic/                       # PostgreSQL migrations (Dev 2)
│   └── tests/
│
├── infrastructure/                    # Docker, Nginx, VPS, R2, backups
│   ├── docker/
│   ├── nginx/
│   └── deployment/
│
└── docker-compose.yml
```

See also [LexScribe Solutions](Development_and_Operations.md#readme) and [LexScribe Technology Stack and System Design v1.0](System_Design.md#docs-lexscribe-technology-stack-and-system-design-v1-0) §3.

---

<a id="contributing"></a>

# Contributing

*Previously: `CONTRIBUTING.md`*

Source: [Developer Roles & Engineering Charter v1.2](Development_and_Operations.md#docs-lexscribe-developer-roles-engineering-charter-v1-2).

| Developer | Owns |
|---|---|
| **Dev 1 (Ndung'u)**: Frontend, Client & Admin | `frontend/app/(public)`, `(client)`, `(admin)`, `features/intake`, leads `components/` and `lib/` |
| **Dev 2 (Kibiru)**: Backend, Engine & Worker | `backend/`, `infrastructure/`, `frontend/app/(worker)`, `features/editor` |

- Don't change files in the other developer's directories without a reviewed PR.
- Branch prefixes: `fe/…` (Dev 1), `be/…` / `wk/…` (Dev 2). Open PRs into `main`.
- Contract-first: PRs touching `backend/app/schemas/` or `frontend/lib/` need review from both developers.
- Only Dev 2 writes Alembic migrations. Dev 1 runs `alembic upgrade head` after pulling.
- Prices, deposits and payroll are calculated by the backend only, never in the browser.
- Every list, table or panel handles empty, loading and error states (see [Design System — Dashboard Development Guide](System_Design.md#docs-design-design-system) §5.1).

---

<a id="docs-lexscribe-developer-roles-engineering-charter-v1-2"></a>

# LexScribe Developer Roles Engineering Charter v1.2

*Previously: `docs/LexScribe_Developer_Roles_Engineering_Charter_v1.2.md`*

LEXSCRIBE SOLUTIONS

Legal Transcription & Proofreading Platform

DEVELOPER ROLES & ENGINEERING CHARTER

Version 1.2 -- Final

```text
Prepared by    SpectreTech Limited
Prepared for   Engineering Team -- 2 Developers
Developer 1    Ndung'u -- Frontend, Client & Admin Experience
Developer 2    Kibiru -- Backend, Core Transcription & Engine
Reference      Technology, Stack & System Design v1.0; SDD Final v1.0
```

Document date  26 November 2026

SPECTRETECH LIMITED · RELIABLE TECH SOLUTIONS

### 1 Executive Overview & Team Structure

The Legal Transcription Platform spans public marketing and quote estimation, four role-based experiences (Public Website, Client
Dashboard, Worker Dashboard and Admin Dashboard), structured transcript editing, Texas UFM/Federal/Plain Verbatim formatting,
controlled sensitive-data redaction, QA, Stripe payments and automated payroll -- all served by one centralised backend, the Central
Platform Core.

Responsibilities are divided by vertical domain and portal ownership so neither engineer blocks the other. The two engineers are:

```text
Engineer                       Primary codebase ownership            Core mandate

  DEV 1 · NDUNG'U              frontend/app/(public)/  lib/          Owns the public marketing site, interactive quote estimator, Client
Frontend, Client & Admin       frontend/app/(client)/                Dashboard, Admin Dashboard, the shared shadcn/ui design
Experience Engineer            frontend/app/(admin)/                 system, client-side auth/route guards and the typed FastAPI
                               frontend/components/ ·                client.
```

DEV 2 · KIBIRU
```text
Backend, Core Transcription &  backend/ & infrastructure/            Owns the Central Platform Core (FastAPI), PostgreSQL schema &
Engine Engineer                frontend/app/(worker)/                migrations, rule engines, DOCX/PDF rendering, redaction, the AI
                               frontend/features/editor/             model layer, Celery/Redis workers, Cloudflare R2 and VPS
```

deployment, plus the Worker Dashboard and Tiptap editor wired
to the engine.

Core governance rule: neither engineer modifies files inside the other's primary directories without a reviewed Pull Request. Shared
frontend utilities (frontend/components/, frontend/lib/) and backend contracts (backend/app/schemas/) follow a documented

interface so both build independently. The order of this charter follows the request: Developer 1 (Ndung'u) first, each engineer broken
down area by area with the folders they touch, the functionalities and the expected outcome.

### 2 DEV 1 · NDUNG'U Frontend, Client & Admin Experience

Ndung'u owns the public acquisition funnel, the client self-service lifecycle and the management dashboards in Next.js (App Router) +
TypeScript, plus the shared UI system every area reuses.

#### 2.1 Client Dashboard

Folders he touches: frontend/app/(client)/ · frontend/features/intake/ · frontend/components/ · frontend/lib/

Functionalities:
Multi-step dynamic intake wizard (React Hook Form + Zod) with mandatory gates and conditional configuration for transcript type,
case type, certification, audio and delivery.
Direct-to-Cloudflare R2 presigned chunked audio/video upload UI with progress tracking and client-side validation.
Per-order AI consent / opt-out toggle surfaced from the order configuration.
Quote review, acceptance, expiry and re-quote screens; Stripe Checkout/Elements payment and deposit/balance screens.
Order status timeline, revision request forms, invoices & payment history, and secure certified/uncertified and redacted download
views.

Expected outcome: a client can register, configure an order, upload confidential media securely, pay, track status and download approved
deliverables end-to-end -- with every price and payment confirmed by the backend, never computed in the browser.

#### 2.2 Admin / Management Dashboard

Folders he touches: frontend/app/(admin)/ · frontend/components/ · frontend/lib/

Functionalities:
Order lifecycle board across the full workflow; job assignment interface.
Worker qualification and Texas CSR licence verification screens.
Sensitive-data redaction approval queue UI and sensitive-index review modal.
QA analytics charts; pricing/margin view; payroll review tables; audit-log viewers.
Rate configuration and rule-spec administration screens (consuming the backend versioning service).

Expected outcome: management can run the whole operation -- assign work, verify workers, approve redactions, read QA analytics and review
payroll -- from one dashboard, with all authoritative actions executed by backend engines.

#### 2.3 Public Website

Folders he touches: frontend/app/(public)/ · frontend/components/

Functionalities:
Home, About and Services pages; Texas UFM vs Federal vs Plain Verbatim comparison; sample transcripts; confidentiality page.
Pricing page with the interactive quote estimator UI (service price only, driven by the backend estimator API).
Contact/enquiry entry points; registration and login entry with MFA enrolment screens.

Expected outcome: a visitor understands the service, gets an instant estimate that matches the real pricing engine, and can register and enrol in
MFA.

#### 2.4 Worker Dashboard -- shared shell (with Dev 2)

Folders he touches: frontend/components/ (shared primitives) · frontend/app/(worker)/ layout shell only

Role: Ndung'u provides the shared shadcn/ui design system, the navigation/app shell and the typed API client that the Worker Dashboard
reuses. He does not build the worker workspace or the Tiptap editor -- those are Kibiru's (Section 3.2). This is a standing collaboration
point (Section 5).

Expected outcome: the Worker Dashboard looks and behaves consistently with the rest of the app without Ndung'u building its core screens.

#### 2.5 Cross-area -- Shared UI System & App Shell

Folders he touches: frontend/components/ · frontend/lib/ · frontend/middleware.ts

Base Tailwind + shadcn/ui component library; global navigation shells; role-aware route guards; AWS Cognito / Auth0 login & MFA
screens; typed FastAPI client wrappers generated from the OpenAPI contract; loading, empty and error states.

What Dev 1 (Ndung'u) does NOT do
Does not build the Worker Dashboard workspace or the Tiptap/ProseMirror transcript editor.
Does not calculate authoritative prices, taxes, deposits or payroll splits in frontend code (calls backend endpoints).
Does not create or alter PostgreSQL tables or Alembic migrations.
Does not call AI transcription providers directly -- AI runs server-side behind the Core adapter.

### 3 DEV 2 · KIBIRU Backend, Core Transcription & Engine

Kibiru owns the entire data, API, document-processing, AI and infrastructure stack -- the one centralised backend (Central Platform Core)
-- paired with end-to-end ownership of the Worker Dashboard and Tiptap editor, so transcription workflows ship without waiting on
external UI. His role is shown per area (the backend each area depends on), then the cross-area Core and engines.

#### 3.1 Client Dashboard -- backend

Folders he touches: backend/app/api/ (client routes) · core/orchestration/ · services/ · payments/ · security/signing/ ·

workers/

Functionalities: order creation and state-machine entry; intake cascade rules; authoritative pricing and quote versioning/expiry APIs;
Cloudflare R2 presigned upload URLs; ClamAV scan and media-metadata tasks; Stripe payment intents with authoritative webhooks and
50/50 deposit/balance logic; invoice generation; signed delivery-package access.

Expected outcome: every client screen is backed by secure, authoritative endpoints -- pricing, payments and uploads are correct, confirmed
server-side and tamper-resistant.

#### 3.2 Worker Dashboard -- full frontend + backend

Folders he touches: frontend/app/(worker)/ · frontend/features/editor/ · backend/app/ai/ · workers/ · services/ ·

security/rbac/

Frontend functionalities: worker job queue and assignment acceptance; synchronized HTML5 audio/video player with keyboard
shortcuts (play/pause, rewind, speed); matter glossary sidebar; proofreader QA review panels; earnings tracker; Tiptap/ProseMirror editor
with speaker-turn blocks, timestamps, confidence highlighting, legal snippets and inline sensitive-data tags wired to autosave and tag-
harvester APIs.
Backend functionalities: AI ingestion pipeline (Celery) running the selected transcription model; structured segments with confidence
scoring and correction history; assignment router with eligibility/CSR checks; glossary service; editor autosave APIs.

Expected outcome: a worker receives a job, reviews the AI draft against the audio, corrects and tags it, and submits to QA -- the whole workspace
built and tested by one engineer with no cross-dependency.

#### 3.3 Admin / Management Dashboard -- backend

Folders he touches: backend/app/services/ · rules/ · payroll/ · redaction/ · audit/ · api/ (admin routes)

Functionalities: assignment routing engine; worker/CSR verification endpoints; redaction approval locks that trigger the derivative engine
(recording approver and rule-set version); rule-spec versioning service; management-only payroll engine (locked inputs, adjustment
history); QA aggregation; audit query and export.

Expected outcome: admin actions are backed by authoritative engines -- assignments, redaction approvals and payroll are correct, locked and fully
auditable.

#### 3.4 Public Website -- backend

Folders he touches: backend/app/api/ (public routes) · services/ · security/auth/

Functionalities: read-only quote-estimator API (same pricing service the admin/payroll use); enquiry capture routed to Resend;
registration via the identity provider with email verification; rate-limiting and anti-abuse on public forms.

Expected outcome: the public estimator returns the same numbers the real pricing engine uses, and registration is secure from the first touch.

#### 3.5 Cross-area -- Central Platform Core & engines

Central management system (core/orchestration/, events/, dispatch/, adapters/): the single order state machine, event bus,
Celery job dispatch and the provider registry that joins all parts (AI, Stripe, R2, Resend, identity).
Security Core (security/auth/, rbac/, signing/, crypto/; audit/): identity integration, JWT verification, MFA policy, assignment-
scoped RBAC, the R2 presigned-URL broker, encryption/secrets and the central audit trail.
Database & migrations (models/, repositories/, alembic/): the full PostgreSQL data model, SQLAlchemy 2.0 models, transactional
integrity, indexing and sequential Alembic migrations -- only Kibiru writes migrations.
Rule engine & document pipeline (rules/, documents/, validation/): versioned JSON rule specs for Texas UFM, Federal and Plain
Verbatim; generation via python-docx + docxtpl; PDF via PyMuPDF + pypdf; 25-line and layout linting.
Tagging & redaction engine (redaction/): harvesting inline tags into a page/line sensitive-data index (with affirmative empty result),
human approval gates, derivative DOCX/PDF generation without altering immutable originals, and masking verification.
AI model layer (ai/): adapters for the five transcription candidates -- AssemblyAI Universal-3.5 Pro, OpenAI GPT-4o Transcribe, Qwen3-
ASR 1.7B, NVIDIA Parakeet TDT 0.6B and Deepgram Nova-3 -- plus the benchmark harness and confidence triage. The candidates are
tested and the best is used for production; self-hosted open-weight models are preferred for confidential audio.
Async workers, billing & DevOps (workers/, payments/, payroll/, infrastructure/): Celery + Redis queues (ClamAV scanning,
media extraction, rendering, Resend emails), Stripe webhooks and 50/50 logic, payroll, Docker Compose, Nginx/HTTPS, Sentry,
Cloudflare R2 configuration and VPS backup/restore drills.

What Dev 2 (Kibiru) does NOT do
Does not build pages inside app/(public)/, app/(client)/ or app/(admin)/.
Does not make breaking changes to FastAPI response schemas consumed by the Client or Admin dashboards without updating
Pydantic contracts and notifying Ndung'u.

### 4 Module-by-Module Ownership Matrix

```text
Platform domain                   Lead owner       Dev 1 · Ndung'u deliverable              Dev 2 · Kibiru deliverable
Auth & App Shell                  Shared contract
Central Platform Core & Security  Dev 2            Login/MFA screens, route guards,         Identity config, JWT validation, backend
Public Site & Quote Estimator     Dev 1            shared shadcn/ui shell.                  RBAC guards.
Client Dashboard & Payments       Dev 1
                                                   Consumes the OpenAPI contract via        core/ orchestration, security/ RBAC, audit,
                                                   the typed client.                        provider registry.
```

Marketing pages, intake wizard, instant  Cascade config, authoritative pricing &
```text
                                                   quote UI.                                quote versioning API.

                                                   Uploader UI, order tracker, Stripe       R2 presigned URLs, ClamAV scan, Stripe
                                                   checkout, downloads.                     webhooks, 50/50 logic.

Platform domain                  Lead owner  Dev 1 · Ndung'u deliverable           Dev 2 · Kibiru deliverable
Admin Dashboard                  Dev 1
                                             Order board, CSR verification,        Assignment routing, redaction approval
Worker Dashboard                 Dev 2       redaction approval & payroll UI.      locks, payroll engine.

Transcript Editor & Rule Engine  Dev 2       Shared layout shell & base shadcn/ui  Full job queue, synced media player, QA
                                             primitives.                           review & earnings UI.
```

AI Transcription & Model Evaluation Dev 2
None (isolated in features/editor/).  Tiptap/ProseMirror editor + JSON rule specs
```text
Tagging, Redaction & Doc Output Dev 2                                              + autosave APIs.
```

Surfaces per-order AI consent in
```text
                                             intake.                               Five-model benchmark, adapters, segment
```

pipeline, confidence triage.
Admin redaction approval screen &
```text
                                             client download triggers.             Inline tag UI + harvester, redaction engine,
```

DOCX/PDF linter.

### 5 Collaboration & Shared Discussions

Ownership says who commits the files, not who may help. Either engineer may pair with or assist the other on any part that is blocking or
that crosses their boundary. The standing collaboration points are:

```text
Where they pair                  What Ndung'u & Kibiru discuss / assist on
```

API & schema contract
```text
Pricing & quotes                 Any change to backend/app/schemas/ (Pydantic) or frontend/lib/ (typed client) is agreed and cross-
Worker editor & design system    reviewed; the OpenAPI contract is the handshake between them.
```

Redaction approval
```text
AI model evaluation              Ndung'u's estimator/checkout UI and Kibiru's authoritative pricing engine agree the request/response shape
Data model                       together so the displayed and locked prices always match.
```

Auth & MFA
Kibiru builds the editor and worker workspace; Ndung'u advises on design-system consistency and shares
components so it matches the rest of the app.

Ndung'u's admin approval queue and Kibiru's redaction engine & approval locks agree the approval payload,
states and audit fields.

Both review the five-model benchmark results and jointly select the production transcription model.

Kibiru owns the schema but consults Ndung'u on what each dashboard needs to read and display before
migrations are written.

Ndung'u's login/MFA screens and Kibiru's identity config / JWT / RBAC agree the token and claims shape.

Branch & contract-first handshake: feature branches use owner prefixes (fe/... for Ndung'u; be/... or wk/... for Kibiru). Any PR modifying
backend/app/schemas/ or frontend/lib/ requires cross-review from both before merging.

### 6 Repository Structure & PostgreSQL Governance

Both engineers work inside one monorepo along strict directory boundaries, with isolated local PostgreSQL databases synchronized via
Git-committed Alembic migrations.

legal-transcription-platform/

frontend/

app/(public)/ # [NDUNG'U] marketing, samples, quote estimator

app/(client)/ # [NDUNG'U] intake, uploads, payments, downloads

app/(admin)/ # [NDUNG'U] order board, verification, approvals, payroll

app/(worker)/ # [KIBIRU] worker workspace + QA (shell: Ndung'u)

features/intake/ # [NDUNG'U] intake wizard & pricing widgets

features/editor/ # [KIBIRU] Tiptap editor, audio player, tag UI

components/ # [SHARED -- Ndung'u leads] shadcn/ui primitives, layouts

```text
  lib/                   # [SHARED -- Ndung'u leads] typed API client, auth, Zod
```

backend/app/ # [KIBIRU] Central Platform Core

```text
  core/                  # orchestration, events, dispatch, adapters
```

security/ # auth, rbac, signing (R2), crypto

api/ services/ rules/ documents/ redaction/ validation/ payroll/

payments/ ai/ workers/ models/ schemas/ repositories/ audit/
alembic/ tests/
infrastructure/ # [KIBIRU] Docker, Nginx, Cloudflare R2, VPS & backups

docker-compose.yml

Database migration protocol: only Kibiru generates Alembic revisions (alembic revision --autogenerate). When Ndung'u pulls
main, he runs alembic upgrade head to sync his local schema.

Contract-first handshake: any PR touching backend/app/schemas/ or frontend/lib/ requires cross-review from both engineers.

### 7 Parallel Execution Plan (Zero-Wait Workflow)

Because Kibiru owns the Worker Dashboard and editor end-to-end, both engineers run in parallel from Day 1.

```text
Phase                    Dev 1 · Ndung'u (Public, Client & Admin)               Dev 2 · Kibiru (Core, Engine & Worker)

1. Foundation            Next.js scaffold, shadcn/ui primitives, shared shell,  Docker, PostgreSQL, Alembic baseline, Central Core & Security,
                         Cognito/Auth0 login & MFA UI.                          FastAPI auth/RBAC, R2 presigned URLs, audit core.

2. Intake & Pricing      Public site, dynamic intake forms (RHF + Zod),         Intake cascade rules, pricing calculator, quote versioning &
                         interactive quote estimator UI.                        expiry endpoints.

3. Portals & Routing     Client order tracker, Admin assignment board, CSR      Order state machine, ClamAV scan, Worker Dashboard job queue
                         verification screens.                                  & profile/CSR screens.

4. Editor, Rules & AI    Admin glossary management & order detail views.        Tiptap editor, synced player, UFM/Federal/PV JSON rule specs;
```

five-model AI benchmark and selection.

```text
5. Tagging & Redaction Admin redaction approval queue & sensitive-index         Inline tag UI in Tiptap, tag harvester, derivative redaction engine.
```

review modal.

```text
6. QA & Doc Output       Client certified/uncertified download views &          Proofreader QA screen, python-docx/PDF rendering, 25-line
                         revision UI.                                           PyMuPDF linter, Celery.

7. Billing & Payroll     Stripe checkout/deposit screens, invoice history,      Stripe webhooks, 50/50 logic, transcriber/QA payroll engine,
                         Admin payroll & margin dashboard.                      Resend alerts.

8. Hardening & Launch    E2E UI testing across Public/Client/Admin,             Worker E2E tests, VPS Docker/Nginx deployment, TLS, Sentry,
                         responsiveness & accessibility polish.                 DB/R2 restore drills.
```

### 8 Definition of Done & Charter Sign-Off

Backend & Worker Dashboard (Kibiru): endpoints validate inputs via Pydantic, enforce assignment-scoped RBAC, log sensitive
actions to the audit trail, pass pytest suites, and deliver functional Worker Dashboard & Tiptap workflows with the selected AI model
wired in.
Public, Client & Admin (Ndung'u): pages build cleanly in TypeScript with zero errors, handle loading/empty/error states, validate
forms via Zod, and enforce role-based route visibility.
Document, redaction & migration integrity: exported Texas UFM and Federal DOCX/PDF pass automated 25-line and margin checks,
redacted derivatives never alter immutable originals, and alembic upgrade head applies cleanly on staging.

Reference baseline: Technology, Stack & System Design (v1.0) and Solution Design Document (Final v1.0). · Prepared by: SpectreTech
Limited -- Reliable Tech Solutions.

---

<a id="docs-developer-2-development-plan"></a>

# Developer 2 (Kibiru) — Development Plan

*Previously: `docs/Developer_2_Development_Plan.md`*

**Role:** Backend, Core Transcription & Engine Engineer  
**Reference:** [LexScribe Developer Roles Engineering Charter v1.2](Development_and_Operations.md#docs-lexscribe-developer-roles-engineering-charter-v1-2), [LexScribe Technology Stack and System Design v1.0](System_Design.md#docs-lexscribe-technology-stack-and-system-design-v1-0), [LexScribe Solutions SDD Final v1.0](System_Design.md#docs-lexscribe-solutions-sdd-final-v1-0)

---

### 1. Core Mandate & Codebase Ownership

Developer 2 owns the **Central Platform Core (FastAPI)**, PostgreSQL schema and Alembic migrations, rule engines, DOCX/PDF rendering, redaction, AI transcription layer, Celery/Redis workers, Cloudflare R2 and VPS deployment, plus end-to-end ownership of the **Worker Dashboard** and **Tiptap/ProseMirror transcript editor**.

#### Primary Owned Directories
- `backend/` — FastAPI Central Platform Core (`app/core/`, `app/security/`, `app/api/v1/`, `app/services/`, `app/rules/`, `app/documents/`, `app/redaction/`, `app/validation/`, `app/payroll/`, `app/payments/`, `app/ai/`, `app/workers/`, `app/models/`, `app/schemas/`, `app/repositories/`, `app/audit/`, `alembic/`, `tests/`)
- `infrastructure/` — Dockerfiles, Nginx, Cloudflare R2, VPS deployment & backup/restore
- `docker-compose.yml`
- `frontend/app/(worker)/` — Worker Dashboard pages (queue, workspace, QA feedback, glossary, earnings, profile, assessments, leaderboard, work history)
- `frontend/features/editor/` — Tiptap/ProseMirror editor, synchronized audio/video player, inline sensitive-data tag UI
- **Dev 2 admin additions (approved):** `frontend/app/(admin)/admin/assessments/`, `.../command/`, `.../leaderboard/`, `.../work-history/`, `.../wallets/` — assessment + finance modules ported from Workforce Allocation Platform. Leave unrelated Dev 1 admin/client/public work alone.

#### Boundaries & Governance
- **Do not** build or modify pages inside `frontend/app/(public)/` or `frontend/app/(client)/` without a reviewed PR with Dev 1 (Ndung'u).
- Admin pages outside the assessment/command/leaderboard/work-history set remain Dev 1–owned.
- **Database migrations:** Only Dev 2 generates Alembic revisions (`alembic revision --autogenerate`).
- **Contract-first handshake:** Any PR modifying `backend/app/schemas/` or `frontend/lib/` requires cross-review from both Dev 1 and Dev 2.
- **Branch naming:** Use `be/...` (backend/infra) or `wk/...` (worker dashboard/editor) prefixes, targeting `main`.

---

### 2. Responsibilities by Platform Area

#### 2.1 Central Platform Core & Security
- **Orchestration (`backend/app/core/`):** Single order state machine, event bus, Celery job dispatch, and provider registry (AI, Stripe, R2, Resend, identity).
- **Security & Audit (`backend/app/security/`, `backend/app/audit/`):** Identity integration, JWT verification, MFA policy enforcement, assignment-scoped RBAC, R2 presigned-URL broker, encryption/secrets handling, and central audit trail.
- **Database & Migrations (`backend/app/models/`, `backend/app/repositories/`, `backend/alembic/`):** Full PostgreSQL data model with SQLAlchemy 2.0, transactional integrity, indexing, and sequential Alembic migrations.

#### 2.2 Public & Client Backend APIs
- **Public (`backend/app/api/v1/public.py`):** Read-only quote-estimator API (backed by the authoritative pricing service), enquiry capture routed to Resend, registration with email verification, and rate-limiting/anti-abuse.
- **Client (`backend/app/api/v1/client.py`):** Order creation and state-machine entry, intake cascade rules, authoritative pricing and quote versioning/expiry APIs, Cloudflare R2 presigned upload URLs, ClamAV scan and media-metadata tasks, Stripe payment intents + webhooks with 50/50 deposit/balance logic, invoice generation, and signed delivery-package access.

#### 2.3 Worker Dashboard & Transcript Editor (Full-Stack)
- **Frontend (`frontend/app/(worker)/`, `frontend/features/editor/`):**
  - Worker job queue and assignment acceptance
  - Synchronized HTML5 audio/video player with keyboard shortcuts (play/pause, rewind, speed)
  - Tiptap/ProseMirror editor with speaker-turn blocks, timestamps, confidence highlighting, legal snippets, and inline sensitive-data tags wired to autosave and tag-harvester APIs
  - Matter glossary sidebar, proofreader QA review panels, earnings tracker, and profile/CSR screens (GS Deck–style profile on LexScribe tokens)
  - Assessments (onboarding / 15-minute pre-shift MCQ), leaderboard, transcription work history
- **Backend (`backend/app/api/v1/worker.py`, `backend/app/ai/`, `backend/app/workers/`):**
  - AI ingestion pipeline (Celery) running the selected transcription model
  - Structured segments with confidence scoring and correction history
  - Assignment router with eligibility/Texas CSR checks, glossary service, and editor autosave APIs
  - MCQ assessments wired to `last_assessment_passed_at` / onboarding gates; leaderboard (assessment 40% + QA index 60%)

#### 2.3b Auth email (Resend, Cognito/Auth0-compatible)
- `POST /api/v1/public/password-recovery` and `/password-reset` via Redis tokens + Resend (no Supabase)
- OTP challenge/verify for login MFA patterns; frontend `/reset-password` and SplitLoginCard forgot flow
- Sign-in is our own email and password, plus "Sign in with Google" when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set (a Google Cloud OAuth client, not the Gemini key). Register `<APP_BASE_URL>/login/google` there as a redirect address. Google only proves the email: approval, roles and the emailed code for staff still apply (`security/auth/google.py`, migration 0036)
- Wrong passwords are limited to 5 in 15 minutes for one address on one account, 30 per account and 100 per address (`security/auth/attempts.py`)
- A new password ends every other session. On a site whose `APP_BASE_URL` is not localhost, cookies are HTTPS-only and codes are never written to the log, whatever `ENVIRONMENT` says
- `ENVIRONMENT=production` also works with password sign-in. `JWT_SECRET` must then be 32 characters or more, and simulated payments stop

#### 2.3c Worker finance (WAP port — no RDP)
- Profile payout fields: country, phone, residence, payout_currency, mobile money
- Expert pay is set on each task. Pay tiers and their rate table were removed in migration 0049
- Wallets + ledger (`/worker/wallet`, `/admin/wallets`); push payable `payroll_records` → wallet credits

#### 2.4 Admin Backend & Engines
- **Admin (`backend/app/api/v1/admin.py`):** Assessment builder + score ledger, leaderboard, command intel snapshot, work history; plus planned assignment routing, worker/Texas CSR verification, redaction approval, payroll engine, QA aggregation, and audit query/export.

#### 2.5 Rule Engine, Document Pipeline, Redaction & AI Layer
- **Rule Engine & Document Output (`backend/app/rules/`, `backend/app/documents/`, `backend/app/validation/`):** Versioned JSON rule specs (`texas_ufm.json`, `federal.json`, `plain_verbatim.json`), DOCX generation (`python-docx` + `docxtpl`), PDF generation (`PyMuPDF` + `pypdf`), and automated 25-line/margin linting.
- **Tagging & Redaction (`backend/app/redaction/`):** Inline tag harvester into page/line sensitive-data index (with affirmative empty result), human approval gates, derivative DOCX/PDF generation without altering immutable originals, and masking verification.
- **AI Model Layer (`backend/app/ai/`):** Adapters and benchmark harness for the five transcription candidates (AssemblyAI Universal-3.5 Pro, OpenAI GPT-4o Transcribe, Qwen3-ASR 1.7B, NVIDIA Parakeet TDT 0.6B, Deepgram Nova-3) plus confidence triage.

---

### 3. Phased Development Roadmap

| Phase | Focus | Key Deliverables |
|---|---|---|
| **1. Foundation** | Core & Infra | Docker Compose, PostgreSQL, Alembic baseline, Central Core & Security, FastAPI auth/RBAC, R2 presigned URLs, audit core |
| **2. Intake & Pricing** | Pricing Engine | Intake cascade rules, authoritative pricing calculator, quote versioning & expiry endpoints |
| **3. Portals & Routing** | State Machine & Worker UI | Order state machine, ClamAV scan, Worker Dashboard job queue & profile/CSR screens |
| **4. Editor, Rules & AI** | Core Transcription | Tiptap editor, synced media player, UFM/Federal/Plain Verbatim JSON rule specs, 5-model AI benchmark & selection |
| **5. Tagging & Redaction** | Compliance | Inline tag UI in Tiptap, tag harvester, derivative redaction engine & approval locks |
| **6. QA & Doc Output** | Deliverables | Proofreader QA screen, `python-docx`/PDF rendering, 25-line PyMuPDF linter, Celery tasks |
| **7. Billing & Payroll** | Financials | Stripe webhooks, 50/50 deposit/balance logic, transcriber/QA payroll engine, Resend alerts |
| **8. Hardening & Launch** | Production | Worker E2E tests, VPS Docker/Nginx deployment, TLS, Sentry, DB/R2 backup & restore drills |

---

### 4. Standing Collaboration Points with Dev 1 (Ndung'u)

- **API & Schema Contract:** Agree and cross-review changes to `backend/app/schemas/` and `frontend/lib/`.
- **Pricing & Quotes:** Keep estimator/checkout UI and authoritative pricing engine request/response shapes aligned.
- **Worker Editor & Design System:** Reuse shared primitives from `frontend/components/` so the Worker Dashboard matches the rest of the app.
- **Redaction Approval:** Align admin approval queue UI with redaction engine approval payloads, states, and audit fields.
- **AI Model Selection:** Jointly review the 5-model benchmark results before selecting the production model.
- **Data Model & Auth/MFA:** Consult on dashboard read needs before writing migrations; align JWT claims and MFA flows.

---

### 5. Local Development Setup

```powershell
# Frontend (http://localhost:3000 — Worker Dashboard at /worker)
cd frontend
npm install
npm run dev

# Backend against local PostgreSQL 18 (http://localhost:8000/docs)
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
# Copy .env.example → .env and set DATABASE_URL (lexscribe_user / lexscribe).
# Windows: pure-Python psycopg + libpq on PATH (or use the script below).
$env:PSYCOPG_IMPL = "python"
$env:PATH = "C:\Program Files\PostgreSQL\18\bin;$env:PATH"
alembic upgrade head
uvicorn app.main:app --reload

# Preferred one-liner (sets PSYCOPG_IMPL + PATH, optional -Migrate):
.\scripts\dev.ps1
.\scripts\dev.ps1 -Migrate

# Run backend tests
pytest
```

Migrations in order: `0001` worker schema → `0002` assessments → `0003` pay tiers/wallets → `0004` wallets.worker_id unique-index align.

For the full containerized stack (PostgreSQL, Redis, FastAPI, Celery worker, Next.js, Nginx):

```powershell
docker compose up --build
```

---

### 6. Definition of Done

- All endpoints validate inputs via Pydantic, enforce assignment-scoped RBAC, and log sensitive actions to the audit trail.
- Backend `pytest` suites pass cleanly.
- Worker Dashboard and Tiptap editor workflows function end-to-end with the selected AI model wired in.
- Exported Texas UFM and Federal DOCX/PDF deliverables pass automated 25-line and margin checks.
- Redacted derivatives never alter immutable originals.
- `alembic upgrade head` applies cleanly on staging.

---

<a id="infrastructure-deployment-readme"></a>

# Deployment — Dev 2 (Kibiru)

*Previously: `infrastructure/deployment/README.md`*

Docker Compose on one VPS: Caddy (automatic HTTPS) → Next.js `web` + FastAPI `api`, Celery `worker`,
PostgreSQL 18 and Redis. Postgres/Redis are never exposed publicly. Stack file: `docker-compose.prod.yml`.

### First deploy

**0. DNS:** point an `A` record for your domain at the VPS IP. Caddy needs it to issue the certificate.

**1. VPS: install Docker (Ubuntu/Debian) and open the firewall**
```sh
curl -fsSL https://get.docker.com | sh
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable   # if ufw is used
```

**2. VPS: get the code**
```sh
git clone -b kibiru https://github.com/vouh/Lexscribe.git ~/transcribe_site
cd ~/transcribe_site
cp infrastructure/deployment/env.production.example .env.production
nano .env.production        # set DOMAIN, API_DOMAIN, CORS_ORIGINS, APP_BASE_URL, API_PUBLIC_URL, secrets
```
Generate secrets with `openssl rand -hex 32`.

**3. Local PC: dump the database and copy it up**
```powershell
.\infrastructure\deployment\dump-local-db.ps1          # writes backups\lexscribe.sql
scp backups\lexscribe.sql root@<vps-ip>:~/transcribe_site/backups/
```
(Create the folder first on the VPS: `mkdir -p ~/transcribe_site/backups`.)

**4. VPS: build, restore, start**
```sh
docker compose -f docker-compose.prod.yml --env-file .env.production build
sh infrastructure/deployment/restore-db.sh backups/lexscribe.sql
```
The API runs `alembic upgrade head` on every start, so the restored DB is brought to the latest schema.
If you skip step 3 for a fresh DB, run `docker compose -f docker-compose.prod.yml --env-file .env.production up -d`.

**5. Verify**
```sh
docker compose -f docker-compose.prod.yml ps
curl -fsS https://<domain>/health                       # {"status":"ok"}
docker compose -f docker-compose.prod.yml logs -f api caddy
```

### Redeploy
```sh
cd ~/transcribe_site && git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

### Backup
```sh
docker compose -f docker-compose.prod.yml exec -T db pg_dump -U lexscribe -d lexscribe --no-owner > backups/$(date +%F).sql
```

### Notes
- Use `ENVIRONMENT=production` on the live server. Password sign-in works there, and the API refuses to start with a weak
  `JWT_SECRET`. The deployment example lists every setting.
- `API_DOMAIN` is compiled into the frontend (`NEXT_PUBLIC_API_URL`). After changing it, rebuild `web`.
- Demo audio is served from `backend/fixtures/audio` via `/dev/media` until R2 is configured.

Scheduled backups: `COMPOSE_PROFILES=backups` starts the `backup` service. Once a day it sends an encrypted database dump and a copy of the private files to a separate restic repository. Create the repository once with `restic init`, and keep its password outside the server: without it the backups cannot be opened. To test a restore, set `RESTORE_CHECK_PGHOST` to a different PostgreSQL host and run `restore_check.py` in that container. It restores into a throwaway database and never touches the live one.

---

<a id="backend-alembic-readme"></a>

# Alembic migrations — Dev 2 (Kibiru) only

*Previously: `backend/alembic/README.md`*

Initialise with `alembic init` config pointing at `app.models.base.Base.metadata`, then:

    alembic revision --autogenerate -m "baseline"
    alembic upgrade head

Dev 1 only runs `alembic upgrade head` after pulling main.

---

<a id="frontend-agents"></a>

# Next.js Development Guidance

*Previously: `frontend/AGENTS.md`*

### This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

---

<a id="frontend-features-intake-readme"></a>

# features/intake — Owner: Dev 1 (Ndung'u)

*Previously: `frontend/features/intake/README.md`*

Multi-step intake wizard (React Hook Form + Zod) and pricing/quote widgets.

---

<a id="frontend-features-editor-readme"></a>

# features/editor — Owner: Dev 2 (Kibiru)

*Previously: `frontend/features/editor/README.md`*

Transcript editor workspace, opened at `/worker/workspace?assignment=<id>`.

- `editor-workspace.tsx` loads `GET /api/v1/worker/assignments/{id}/workspace` and lays out the page
- `segment-editor.tsx` is one Tiptap editor per speaker turn, with debounced autosave to
  `PATCH /api/v1/worker/segments/{id}` (optimistic `version`; the backend keeps correction history)
- `media-player.tsx` plays the recording from a short-lived R2 presigned URL and syncs the playing segment
- `sensitive-tags.ts` defines the `{{SENS:TYPE}}` markers and highlights them (codes match the backend enum)
- The workspace format profile supplies standard parentheticals and snippets from the backend rule loader
- `glossary-panel.tsx` lists the matter glossary; clicking a term inserts it

Worker API client and types: `lib/api/worker.ts`, `lib/api/worker-types.ts`. The proofreader rubric is in `features/qa/`.

The editor supports glossary suggestions, rule-driven snippets, page/line preview, multiple recording playback and PDF/DOCX downloads. Final delivery freezes separate versions in the client portal.

---

<a id="frontend-features-quote-readme"></a>

# features/quote — Owner: Dev 1 (Ndung'u)

*Previously: `frontend/features/quote/README.md`*

Quote review, acceptance, expiry and re-quote widgets. Prices come from the backend pricing service, never the browser.

---

<a id="frontend-features-payments-readme"></a>

# features/payments — Owner: Dev 1 (Ndung'u)

*Previously: `frontend/features/payments/README.md`*

Stripe Checkout/Elements for prepay and 50/50 deposit + balance. Payment state is authoritative only from the backend webhook.

---

<a id="frontend-features-qa-readme"></a>

# features/qa — Owner: Dev 2 (Kibiru)

*Previously: `frontend/features/qa/README.md`*

Proofreader QA review (G3 · Reviewed, ops plan v1.1 §06-07).

- `qa-review-panel.tsx` is the 100-point rubric (accuracy 40%, format 25%, verification 20%, first pass 15%),
  error counts by category and critical errors. It posts to `POST /api/v1/worker/assignments/{id}/qa-review`;
  the backend computes the score, and any critical error blocks release.

Shown inside the transcript editor for proofreader assignments. QA results for the worker are on `/worker/qa-feedback`.


### Analytics and expert skill levels

Analytics uses saved order, payment, delivery, task and review records. Its date selection applies to summary figures, graphs, findings and worker rows. Completed work uses completion dates; reviews use review dates; open/late task counts use tasks created in the chosen period. Collection alerts show orders created in the chosen period. Global wallet alerts stay in Finance rather than appearing in a historical Analytics report. Changing the period clears the old results while the selected report loads. Collections growth is cumulative within the selected period, with a previous-period comparison when available.

Expert-facing dashboards use Expert terminology; admin management screens retain Workers. The profile displays Skill level instead of Pay tier. Five badges are available: Provisional (under three scored reviews), Developing (under 80), Competent (80 to under 90), Advanced (90 to under 95), Expert (95 or above). Automatic skill uses the last ten scored reviews. Admins with workers.edit can assign a badge or restore Automatic from Workers. The assignment is stored independently and audited with the worker name; it never changes review scores, leaderboard rankings or pay. Payment tier settings remain separate in the admin transcription settings.


### Calendar working months and applied site month

Working months are now automatic calendar months: the first day through the last day, including leap years. Legacy custom working-month rows are retained in the database for audit compatibility but no longer control the calendar or reports. The create/edit/delete endpoints and calendar controls have been removed. Automatic month lists are derived from stored timestamps; existing orders, payments or tasks are not rewritten or assigned fabricated dates.

The Finance calendar previews a month independently. It marks its boundaries with green dots, keeps day cells fixed in size, shows two colour-coded activity rows plus an overflow count, and opens a day-activity modal. Actual order receipt, confirmed client payments, worker payouts, task creation/start/submission/completion, delivery and permitted audit activity use their event timestamps. Each calendar event includes its derived working_month (YYYY-MM); currencies are displayed individually. Calendar browsing does not apply a site selection.

Apply to site stores a month in this browser, not in global server settings. The current month is automatic and advances at a month boundary; a selected historical month persists until Current month is chosen. It is cleared on sign-out. Shared API reads and protected file fetches carry X-Working-Month and X-Working-Timezone. The shared resource loader invalidates old results, rejects late responses and clears the old month while loading. The applied-month bar appears across admin, client and expert dashboards. A past month is read-only: the backend refuses mutations with HISTORICAL_MONTH_READ_ONLY, including direct API calls.

Date reports use the applied month as their outer range. Task/order lists use creation or recorded activity timestamps within that month; associated older parents remain available. Other dated records have an end-of-month cutoff; notification, chat, enquiry, invoice, audit and assessment-result lists use their corresponding monthly timestamps. Current authentication, MFA, permissions and operational configuration remain live for access safety. A month selection never changes permissions, grants access to another person's records or changes the server clock. Calendar preview deliberately bypasses the applied scope, so it can show a different month without applying it.

Historical limitation: this feature is a view of dated records, not a reconstructed month-end database snapshot. Existing mutable rows such as an edited order status/name, pay agreement or account profile retain their currently stored values. Timestamps and audit events cannot recover overwritten content or hard-deleted rows. The historical banner explicitly says this. Exact past-state replay requires retained versioned snapshots/backups and a separate temporal-storage implementation; it must not be advertised as already available.


### Quotation acceptance and short billing references

The client Invoices page holds the entire billing cycle. An admin-reviewed unpaid price without accepted_at is a Quotation, with an explicit Accept quotation action. POST /client/orders/{order_id}/accept-quotation requires the exact quote_id, verifies ownership and the current quotation, rejects expired/replaced quotes, and locks the order/quote while recording acceptance. A successful retry returns the same acceptance and does not duplicate its audit event. Acceptance creates no payment, changes no production status and authorizes no charge. Current payment verification remains the prerequisite to production for commercially gated orders.

After acceptance, the same document is an Invoice with the configured payment plan (50% before work and 50% when ready by default). Checkout refuses an unaccepted quotation even if called directly. Opening checkout no longer records acceptance. Unaccepted quotations are proposals rather than billed debt in Finance. Deposit confirmation and final-balance confirmation continue through the existing verified payment paths; a confirmed final balance unlocks released work automatically. A paid document is a Receipt. The saved PDF design is preserved while its document label, terms and PDF metadata follow the billing state. Accepted unpaid invoices remain payable after their original quotation validity date.

Migration 0038 assigns every quotation a unique six-character billing_code, also backfilling existing records. The format is L plus five characters from 23456789ABCDEFGHJKLMNPQRSTUVWXYZ; a transactional database sequence allocates identifiers without random collisions or ambiguous 0/O and 1/I characters. The reference stays fixed across quotation, invoice and receipt; a replacement quotation has its own reference. Internal UUIDs/order references remain unchanged. This code identifies a record and is not a password or access token.

The short code is printed in billing PDFs and email, included in payment metadata, and searchable in Orders and Invoices. Invoice search recognizes a replaced quotation's code and returns the current billing record for the same order. Searches, order files and payment details retain existing ownership/role and applied-month controls. Existing tests exercise acceptance, stale/foreign/expired rejection, idempotence, no charge on acceptance, payment rounding, receipts, short-code lookup and the final-payment download gate.


### Core implementation phases, 2026-12-29

All eight phases of [Core_Implementation_Plan.md](Core_Implementation_Plan.md) are built (migrations 0039 to 0049). Where to find them:

| Feature | Screen |
|---|---|
| Monthly settlement | Finance, Payroll, Monthly settlement; experts see statements on Earnings |
| Leads, follow-up queue, duplicates, sign-up links | Leads |
| Content approval, research, rota, acquisition | Social operations; experts see their shifts on Overview |
| Court details, page cap, redaction, certification, countries | Production details on the admin order page |
| Processing terms, credentials, certificate wording, qualification, retention, legal holds | Production settings |
| Proofreading and redaction page rates | Transcription Engine, Client price |
| Incidents, appeals, handovers | Issues, in all three dashboards |

Not active until someone supplies it: certificate wording for each type, processing terms with permitted countries, a Sentry address, a backup repository, and a locked audit bucket. Production settings, Launch shows which are missing. Retention only lists what it would delete.

After deploying, run the migrations and restart the API, the worker and the scheduler together: 0049 removes a column that older code still reads.

`.github/workflows/ci.yml` runs the backend tests and lint, and the frontend lint and build, on each push.


### Windows backend auto-start

The Windows scheduled task `LexScribe Backend` runs `backend/scripts/backend_watchdog.py` at this user's sign-in. It runs hidden with ordinary user permissions and continues on battery power. The supervisor starts the API on 127.0.0.1:8001, retries after process exits, and restarts its own API after three failed health checks. A file lock prevents duplicate supervisors. It never kills another application's process on that port. Windows retries a failed supervisor after one minute.

To reinstall on this machine, run `backend/scripts/install-backend-autostart.ps1`. To disable automatic startup, disable the named task in Windows Task Scheduler. Logs are in `tmp/backend-watchdog.log` and `tmp/backend-service.log`. This local task starts after Windows sign-in; it is not a production service or an assurance that the API runs while the laptop is shut down or asleep. PostgreSQL, Redis/Docker and the frontend have their own lifecycles.
