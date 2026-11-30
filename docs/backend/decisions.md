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

## Resolved on 2026-11-30

| # | Decision | Consequence |
|---|---|---|
| D13 | Tutor is **stateless** in v1 (was open item 1) | No `tutor_memory` records are written or read. Tutor input = course evidence + current mastery numbers only. The reference `tutor/memory` route is not ported |
| D14 | Withdrawal: **de-link, keep events** (was open item 2) | On withdrawal, `nb_learner.account_id` is nulled and the account-to-learner mapping is destroyed; events stay. Behaviour is selected by setting `WITHDRAWAL_POLICY=delink` (also `delete`, `retain`) so an ethics ruling can change it without a rewrite |
| D15 | SIS adapter **deferred** (was open item 3) | `demo_sis.*` is not mapped; no inbox endpoint in v1 |
| D16 | Protected exams **included** (was open item 4) | `exam_sessions` mapped; tutor returns 423 while an active protected session exists |
| D17 | Local development database is **Postgres 18** to match Neon; CI uses the same | `compose.yaml` and CI use `postgres:18`. Neon `backend-dev` branch (copy of production, never auto-deleted) is used only for data-parity checks, with the direct non-pooling URL from `.env` |
| D18 | v1 scope: **free-text learner features deferred** (open-answer items, assignment submissions, portfolio, career target, instructor scoring of open answers). Items are `choice`, `transfer`, `critique` (student picks an option or step id) | No learner text is stored anywhere; `bankSettings.kinds.open` must be 0 |
| D19 | v1 scope **includes** mock exams, instructor interventions/overrides/announcements, course settings (tutor strictness) and learner preferences, enrollment, and the course-end flow (consent, post-test, Likert survey, pseudonymised research export, student-initiated erase). Not included: dashboard actions `gap-status`, `audit`, `nudge`, `help-resolved`, `flag-clear`; `concept-mapping`; assignments/feedback; portfolio; tutor memory | Endpoints in `openapi.yaml` v0.2.0 are the complete v1 list |
| D20 | Student-initiated "delete my data" is allowed through the privileged function `nb_erase_learner` only (the append-only trigger blocks every other delete); it is audited. Withdrawal uses `WITHDRAWAL_POLICY` (D14) | See `event-schema.md` |
| D21 | `tutor_answer` jobs hold student question text, so they are purged 24 h after completion (`retain_until`) | See `engine-payloads.md` |
| D22 | Domain input widening (ruling on T-05 change request): mastery functions take `(is_correct, objective_id, occurred_at, assisted, family_id)`; cohort functions (`learningGain`) also take an opaque pseudonymous `learner_id` as a grouping key only. The **domain applies the reference filters itself** (drop assisted attempts; keep only the first unassisted attempt per `family_id`) so parity logic lives in one tested place. **Scope of the family dedup:** it applies to the mastery functions (`deriveObjective` and its callers). `learningGain` keeps reference parity (drops assisted and non-boolean attempts, no family dedup, compares each learner's first and latest attempt); this is an accepted deviation from D22's wording, pinned by a vector test | `assisted` and `family_id` come from the server-side delivery (`nb_delivery`), never from the client. `learner_id` is never a user id, name or email |

## Open items (need an owner decision before the related task starts)

2. **Material import has no owner yet.** The reference parses uploads (PDF text, page split, fingerprint, evidence chunks, OCR trigger) in TypeScript (`sources.ts`, partly in the teacher's browser for large PDFs). Our contracts list the upload endpoint and the `slide_ocr` job but no job for the import itself. Proposed: a new engine job kind `material_import` (payload: material version id; the engine writes `material_versions`/`evidence_chunks`/`material_fingerprints`). To be designed by the CEO before T-07/T-08 start; do not implement import in Django.

1. **Gemini key ownership and budgets** (`STAFF_DAILY_TOKEN_BUDGET`): set per environment, never committed. Who owns the key and the budget?
