# Worker frontend API handoff for Dev 2

**Status:** Frontend integration proposal. Worker screen ownership is Dev 2's; the current `backend/app/api/v1/worker.py` contains endpoint notes but no route implementations. The frontend changes add client-side API flows only and change no database schema.

## Existing model mapping

Use the supplied models only: `assignments` and `orders` for the worker queue; `media_files` for authorized recording metadata and signed playback; `transcription_jobs`, `speakers`, `transcript_segments`, and `segment_corrections` for editor state; `sensitive_tags` and `sensitive_index` for sensitive-data review; `glossary_terms` for matter terms; `qa_reviews` for QA; `payroll_records`, `wallets`, and `wallet_transactions` for earnings and settlement; `worker_profiles` for skills and CSR status; `audit_log` for privileged or irreversible changes.

Do not add tables based on frontend needs. If a required lifecycle/version cannot be represented by the approved models, get a backend design decision before changing the schema.

## Suggested route contracts

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/worker/assignments` | Return only eligible assignments, with service, due date, audio duration, and CSR requirement. |
| `POST /api/v1/worker/assignments/{id}/accept` | Accept an eligible assignment using an idempotent state transition. |
| `GET /api/v1/worker/assignments/{assignment_id}/workspace` | Return authorized audio metadata/playback URL, transcript job, speakers, segments, matter glossary, and permitted sensitive-tag state. |
| `PATCH /api/v1/worker/jobs/{job_id}/segments/{segment_id}` | Save a transcript correction against the current segment version; reject stale revisions and preserve correction history. |
| `POST /api/v1/worker/jobs/{job_id}/sensitive-tags` | Add a typed sensitive-data tag with offsets; the browser sends offsets, not selected text. |
| `GET /api/v1/worker/assignments/{assignment_id}/glossary` | Return approved glossary terms visible to the assigned worker. |
| `POST /api/v1/worker/jobs/{job_id}/submit-qa` | Submit the completed work for QA, enforcing completeness and assignment ownership. |
| `GET /api/v1/worker/qa-reviews` | Return QA results and correction requests for that worker's jobs. |
| `GET /api/v1/worker/earnings` | Read authorized payroll/wallet projections, with period, amount, currency, and settlement status. |
| `GET /api/v1/worker/profile` | Return the authenticated worker's skills, certifications, CSR state, and availability. Credential verification remains admin-controlled. |

## Editor integration requirements

- The server grants access only to the worker assigned to that job and rechecks it on every save.
- Audio playback uses a short-lived signed URL and must not expose source object keys or credentials.
- Autosave sends segment identifiers, text, speaker, timestamps, and a version/ETag; the server returns the canonical updated segment.
- `segment_corrections` remains the history source; the client must not silently overwrite a stale segment.
- Sensitive tags use server-approved tag types and offsets. The UI must avoid logging transcript text or sensitive excerpts to analytics or browser console.
- QA submission and payroll status are service-owned transitions. The client displays returned status and does not calculate worker pay.
- All restricted actions are role/assignment checked server-side and audited where required.
