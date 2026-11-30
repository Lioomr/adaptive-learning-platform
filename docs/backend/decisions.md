# Decisions

| # | Decision | Source | Consequence |
|---|---|---|---|
| D1 | Django 5.2 + DRF + Postgres 16 is the only system of record | product owner | The reference's Next.js API routes are not deployed; their logic is ported or wrapped |
| D2 | Reference repo is pinned as a git subtree at `reference/tilwa/` | product owner | Read-only spec and test oracle |
| D3 | Reference TypeScript (knowledge graph, Gemini tutor, question drafting, OCR) stays TypeScript as an internal engine | product owner (may revisit) | See `engine-jobs.md`; keep engine behind one interface so it can be swapped for Python |
| D4 | Auth: Django session cookie + CSRF | product owner | Frontend must share a site with the API (same domain or proxy). No JWT |
| D5 | Single institution, **on their existing schema** | product owner | Their `tenant_id` column and RLS stay untouched. Django runs with one fixed tenant (`NOTCH_TENANT_ID`, default `notch`) and sets `app.tenant_id` per transaction. Our new tables carry no tenant column |
| D12 | **Shared database, layered.** Their migrations `001`–`010` are applied unchanged and stay authoritative for their tables. Django maps them with unmanaged models and adds its own tables on top. Optimisation (typed tables replacing `records` kinds) happens later, one kind at a time | product owner | The TypeScript engine keeps working against the same DB with no changes. See `data-model.md` |
| D6 | Real content only: courses come from the reference (CET351 Machine Learning and the Faculty→Major→Course structure). No demo seed data, no Notch-Demo personas | product owner | Loader command imports the reference's course and map; no `seed_demo` |
| D7 | Full hierarchy: Faculty → Major → Course, term study maps, course prerequisites | product owner | Ported from `catalog.ts` |
| D8 | Mastery/adaptivity: port the reference's diagnostic, selection and learning-path logic | product owner | Ported from `learning.ts` (`bkt`, `deriveObjective`, `targetDifficulty`, `learningPath`, `nextReviewInterval`, `examReadiness`). Replaces the Notch-Demo 6/4 blend |
| D9 | Privacy model: ours. Consent-gated, pseudonymous, append-only events; no answer text, no durations | product owner | Reference stores `answer`, `explanation`, `elapsedMs`; these are **Dropped**. Mastery is computed from correctness only |
| D10 | Django ↔ engine through a shared Postgres job table | product owner | Dedicated `engine` schema and DB role; see `engine-jobs.md` for the guardrails this needs |
| D11 | Bilingual content: paired `*_ar` / `*_en` columns | product owner | No JSON translation blobs |

## Open items (need an owner decision before the related task starts)

1. **Tutor memory** (`tutor_memory` records in the reference) stores learner-specific content. It conflicts with D9. Default until decided: not implemented (tutor is stateless per request).
2. **Withdrawal and retention** (from `docs/database-schema.md`): delete, retain, or de-link events on withdrawal.
3. **SIS adapter** (reference `sis.ts`, signed inbox): in scope for v1 or later? Default: later; keep the `integration_inbox` out of the first migration set.
4. **Protected exams** (`exam_sessions`, tutor denied during exam): default in v1, since it is a small, safe port.
5. **Gemini key ownership and budgets** (`STAFF_DAILY_TOKEN_BUDGET`): set per environment, never committed.
