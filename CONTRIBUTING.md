# Contributing

Source: [Developer Roles & Engineering Charter v1.2](docs/LexScribe_Developer_Roles_Engineering_Charter_v1.2.md).

| Developer | Owns |
|---|---|
| **Dev 1 (Ndung'u)**: Frontend, Client & Admin | `frontend/app/(public)`, `(client)`, `(admin)`, `features/intake`, leads `components/` and `lib/` |
| **Dev 2 (Kibiru)**: Backend, Engine & Worker | `backend/`, `infrastructure/`, `frontend/app/(worker)`, `features/editor` |

- Don't change files in the other developer's directories without a reviewed PR.
- Branch prefixes: `fe/…` (Dev 1), `be/…` / `wk/…` (Dev 2). Open PRs into `main`.
- Contract-first: PRs touching `backend/app/schemas/` or `frontend/lib/` need review from both developers.
- Only Dev 2 writes Alembic migrations. Dev 1 runs `alembic upgrade head` after pulling.
- Prices, deposits and payroll are calculated by the backend only, never in the browser.
- Every list, table or panel handles empty, loading and error states (see `docs/design/design-system.md` §5.1).
