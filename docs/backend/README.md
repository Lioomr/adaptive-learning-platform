# Backend contracts

Branch: `integration/backend`. Orchestrator: Claude (manager). Contracts here are the source of truth; workers implement them and do not change them without the manager.

| File | What it fixes |
|---|---|
| [decisions.md](decisions.md) | Decisions already made by the product owner, with consequences |
| [data-model.md](data-model.md) | Django apps, models, constraints, and the map from their tables/`records` kinds |
| [permissions.md](permissions.md) | Roles, course scope, per-endpoint rules |
| [engine-jobs.md](engine-jobs.md) | Django ↔ TypeScript engine contract (shared Postgres job table) |
| [openapi.yaml](openapi.yaml) | HTTP API under `/api/v1/` |
| [../tasks/](../tasks/) | Worker task files, one per PR |

Reference implementation (read-only, pinned): `reference/tilwa/` = `youssefelshazly2005/notch` @ `750aaa2`. Never edit it. To update: `git subtree pull --prefix=reference/tilwa <url> main --squash`.

## Legend

- **Ported**: behavior must match the reference; golden tests are derived from `reference/tilwa/tests/`.
- **Wrapped**: reference TypeScript runs unchanged as the engine; Django never reimplements it yet.
- **Dropped**: deliberately not carried over.
