# features/editor — Owner: Dev 2 (Kibiru)

Transcript editor workspace: Tiptap/ProseMirror editor, synced media player, confidence highlighting,
glossary autocomplete and inline sensitive-data tags (`{{SENS:TYPE}}`).

`editor-workspace.tsx` is the layout scaffold with demo data. Next steps:
1. Add `@tiptap/react` and build speaker-turn + timestamp nodes
2. Media player synced to `transcript_segments.start_ms`
3. Autosave + tag-harvester API wiring
