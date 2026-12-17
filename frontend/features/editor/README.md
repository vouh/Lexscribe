# features/editor — Owner: Dev 2 (Kibiru)

Transcript editor workspace for the assigned job: secure audio playback, segment text and speaker correction,
low-confidence highlighting, seek-to-segment, versioned save, sensitive-tag offsets, and submit-to-QA.

The frontend uses plain controlled text areas and a native audio player; it adds no editor dependency. Live behavior requires the worker endpoints described in `docs/Worker_Frontend_API_Handoff_Draft.md`.
