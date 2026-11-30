# T-01 Foundations

Goal: a Django project that applies the reference SQL schema unchanged, sets the single tenant per transaction, and has CI.

Do:
1. Split settings (`base/dev/prod`), configuration from environment; `NOTCH_TENANT_ID` default `notch`; `ATOMIC_REQUESTS=True`.
2. `apps/core/middleware.py`: `SET LOCAL app.tenant_id` for each request transaction. Also a context manager for management commands and tests.
3. `db/sql/` loader: migration `core.0001_reference_schema` runs `reference/tilwa/migrations/*.sql` in order exactly once and records the applied names in `schema_migrations`, so the engine's runner skips them. Insert the single `tenants` row (id from env).
4. Dockerfile and compose: `postgres:18` (no extensions needed; the reference stores embeddings as jsonb). The developer machine already runs other Postgres containers on host ports 5432 and 5433, so publish ours on host port `${POSTGRES_PORT:-5440}`, set the compose project name to `notch`, and prefix container and volume names with `notch_` so nothing clashes. Provide `scripts/make_db.ps1 <name>` (and a `.sh` twin) that creates an extra database such as `notch_t01` in that container.
5. CI workflow `.github/workflows/backend.yml`: ruff, `manage.py check`, `pytest` against a Postgres service.
6. `pytest-django`, `ruff`, fixture `tenant_ctx`.

Done when: a fresh DB plus `migrate` creates all reference tables; a test proves rows are invisible without `app.tenant_id` and visible with it; CI is green.

Do not: edit `reference/`, add models for their tables (T-02), add demo seed data.
