# features/editor — Owner: Dev 2 (Kibiru)

Transcript editor workspace, opened at `/worker/workspace?assignment=<id>`.

- `editor-workspace.tsx` loads `GET /api/v1/worker/assignments/{id}/workspace` and lays out the page
- `segment-editor.tsx` is one Tiptap editor per speaker turn, with debounced autosave to
  `PATCH /api/v1/worker/segments/{id}` (optimistic `version`; the backend keeps correction history)
- `media-player.tsx` plays the recording from a short-lived R2 presigned URL and syncs the playing segment
- `sensitive-tags.ts` defines the `{{SENS:TYPE}}` markers and highlights them (codes match the backend enum)
- `snippets.ts` has the standard parentheticals (to be driven by the versioned rule spec)
- `glossary-panel.tsx` lists the matter glossary; clicking a term inserts it

Worker API client and types: `lib/api/worker.ts`, `lib/api/worker-types.ts`. The proofreader rubric is in `features/qa/`.

Next: glossary autocomplete inside the editor, rule-spec-driven snippets, page/line preview from the renderer.
