# features/qa — Owner: Dev 2 (Kibiru)

Proofreader QA review (G3 · Reviewed, ops plan v1.1 §06-07).

- `qa-review-panel.tsx` is the 100-point rubric (accuracy 40%, format 25%, verification 20%, first pass 15%),
  error counts by category and critical errors. It posts to `POST /api/v1/worker/assignments/{id}/qa-review`;
  the backend computes the score, and any critical error blocks release.

Shown inside the transcript editor for proofreader assignments. QA results for the worker are on `/worker/qa-feedback`.
