# T-02 Unmanaged models and typed `records` accessors

Goal: Django can read and write their tables safely. See `docs/backend/data-model.md`, section L1.

Do:
1. Hand-written `managed=False` models with `CompositePrimaryKey` for every row of the L1 table (not `demo_sis`).
2. `RecordRepository` with typed accessors per kind (`course`, `objective`, `item`, `graph_release`, and so on). It validates `data` with pydantic or dataclasses that mirror the zod schemas in `reference/tilwa/src`.
3. `TenantManager` that refuses queries outside a tenant context.
4. Tests against the real reference SQL from T-01, including a `graph_release` insert that fires `km_on_release` and indexes `km_*`, and the cycle rejection `km_prerequisite_acyclic`.

Done when: tests are green, no raw `inspectdb` output is committed, and every model documents which process may write it.
