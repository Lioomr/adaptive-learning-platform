# Task status ledger (manager-owned)

Tier mapping (stable): H = `claude` (strongest model), M = `codex`, L = `agy` (`gemini` not installed). QA = `claude`, different instance from the author.

| Task | Agent (name) | Tier | Branch | Worktree | DB | Status | PR | Test result |
|---|---|---|---|---|---|---|---|---|
| T-01 | codex (`t01-core`) | M (loader H) | backend/T-01-foundations | D:\notch-wt\T-01 | notch_t01 | merged | local merge | 24 on integration; QA agy PASS |
| T-05 (+T-05b) | claude (`t05-domain`), agy (`t05b-gainpin`) | H / L | backend/T-05-learning-domain, backend/T-05b-gain-pin | D:\notch-wt\T-05, T-05b | - | merged | local merge | 18 on integration; QA claude PASS (mutation tests) |
| T-02 | claude (`t02-models`) | H | backend/T-02-reference-models | D:\notch-wt\T-02 | notch_t02 | merged | local merge | 269 on integration (Django 5.2.19); QA codex PASS after 6 rounds |

## Log
- 2026-11-30: P1 launched. T-01 and T-05 started in parallel, disjoint paths.
- 2026-11-30: T-01 blocked on tenants.name; CEO ruled B (name=NOTCH_TENANT_ID, synthetic=false); resumed.
- 2026-11-30: T-05 first report verified (10 passed, paths ok). CEO D22 (1025f276): inputs widened, filters in domain. Merge HELD; t05-domain sent follow-up; QA must confirm new vectors fail without the filters.
- 2026-11-30: T-01 first report verified by manager (5 passed, ruff clean, paths in Owns, only pytest/pytest-django/ruff added). Commit 45db0143 on backend/T-01-foundations. Gaps sent back: fresh-volume init test, test row cleanup. Hosted CI not observed (no push). QA pending.
- 2026-11-30: QA pass both (qa-t01, qa-t05). Merged T-01, T-05 into integration/backend; added apps/learning/__init__.py; pytest.ini testpaths widened to apps tests. Full suite 17 passed, ruff clean.
- 2026-11-30: T-02 launched (claude t02-models, worktree D:\notch-wt\T-02, db notch_t02); manager registered apps.reference in settings on that branch.
- 2026-11-30: CEO provider-balance rules applied; idle Claude panes closed. T-02 report verified (30 passed), status partial (kind-name questions). T-01 hardening running on codex t01-core. T-05b gain-pin on agy BLOCKED at folder-trust prompt (CEO must answer). qa-t02 codex failed to start (codex CLI 'no complete local package'); QA pending.
- 2026-11-30: CEO rulings 9153041c/1753b8dc applied. .venv (git-ignored) created with Django 5.2.19 / Python 3.14.3; T-01 hardening 20 passed, T-02 30 passed on it. Found ruff version drift (0.17.6 venv vs 0.15.11 host): t01-core given T-01c (ruff.toml + pin). t02-models given follow-up (qb_settings, knowledge_proposal, knowledge_review, RefMaterialFingerprint, km_build_jobs test). QA T-02 -> t01-core after follow-up; QA of T-01 hardening -> agy after calibration.
- 2026-11-30: T-05b (agy t05b-gainpin, tier L) verified and merged: gain.py unchanged, mutation proves test; suite on 5.2 venv green. agy calibration good for L; assigned as QA for T-01 hardening + T-01c when t01-core finishes.
- 2026-11-30: T-01c (ruff.toml, pin >=0.15,<0.18) verified: 20 passed, ruff . clean on venv; agy QA running. T-02 follow-up verified: 50 passed on 5.2 venv. QA T-02 running on t01-core (codex).
- 2026-11-30: QA results: T-01 (agy) BLOCKED: middleware exc_info edge case + missing tests; T-02 (codex qa) BLOCKED: manager bypasses, RefRecord queryset update/delete, cancel over-writes, missing bytes column, missing zod constraints, nested unknown keys dropped. Fix lists sent to t01-core and t02-models.
- 2026-11-30: T-01 hardening+ruff QA PASS (agy re-review), merged into integration/backend; suite on venv + ruff . checked. T-02 re-review (codex): 3 blockers left (raw(), RefRecord force_insert/_insert, D9 unknown keys needing CEO ruling); round 2 sent to t02-models.
- 2026-11-30: CEO D23 (e05cb570): kind allowlist, key denylist, static raw/cursor test. t02-models implementing; codex re-review loop follows. Review of 3d703121 by t01-core in flight (will be superseded).
- 2026-11-30: codex re-review #2 on 3d703121 found 2 more blockers (queryset.raw, BuildJobQuerySet._insert); forwarded to t02-models with D23.
- 2026-11-30: re-review #3 (codex t01-core) on e3710fa5: 2 blockers (queryset _insert skips D23 check; static test allowlists whole files). Sent to t02-models.
- 2026-11-30: T-02 merged (ad3114ae) after codex QA PASS on aad0e3c6 (D23). Full suite on integration/backend in 5.2 venv: 269 passed, ruff . clean, manage.py check clean. P1 complete pending CEO review; hosted CI unrun (no push).

## P2 (models recorded per task; policy: docs/backend/orchestration.md "Model policy")
| Task | Author (provider/model/effort) | Reviewer (provider/model/effort) | Branch | Worktree | DB | Status |
|---|---|---|---|---|---|---|
| T-03 accounts | codex gpt-6.1-sol / high | agy gemini-4-neon-xhigh / xhigh | backend/T-03-accounts | D:\notch-wt\T-03 (not yet created) | notch_t03 | held: contract change request sent (role location, learner creation, /me/data scope, throttle values) |
| T-04 catalog | agy gemini-4-carbon-medium / medium | codex gpt-6.1-terra / medium | backend/T-04-catalog | D:\notch-wt\T-04 | notch_t04 | see log |
| T-01d compose smoke (ledger-only, scope per CEO: build image, compose run app migrate + full suite on Django 5.2 in container; edits only Dockerfile, compose.yaml, scripts/) | agy gemini-4-argon-medium (see note) / medium | codex gpt-6.1-terra / medium | backend/T-01d-compose-smoke | D:\notch-wt\T-01d | notch_t01d | see log |

- 2026-11-30 P2: codex gpt-6.1-sol and gpt-6.1-terra verified by a one-word `codex exec` each; agy models verified with `agy models`.
- 2026-11-30 P2: CEO accepted manager recommendations on the T-03 contract request: role derived from memberships/course_access; get_or_create_learner service (called by create_account --course and T-04 enroll); /me/data GET full, DELETE audited via an erase hook with real nb_erase_learner in T-06; require_active_consent proved on a stub view; login throttle 5 failures / 15 min per email+IP. T-03 launched: codex gpt-6.1-sol/high (t03-accounts, pane w2:pB), worktree D:\notch-wt\T-03, db notch_t03; settings commit ccc7a129 on branch. 
- 2026-11-30 P2: agy started with '--model gemini-4-argon-high --effort medium' silently fell back to Gemini 4 Neon (Medium) (footer showed it). Worker closed (no work lost, was mid docker build) and restarted with '--model gemini-4-argon-medium' (footer: Gemini 4 Argon, medium). Note: agy model ids carry the effort; --effort with a -high id is not honoured. t04-catalog verified on Gemini 4 Carbon (Medium).
- 2026-11-30 P2: T-03 (gpt-6.1-sol) stopped correctly: WITHDRAWAL_POLICY delete/retain behaviours undefined (D14, event-schema.md:29). CCR sent to CEO; worker continues with delink only. Herdr 0.9.5 rules applied (detection read before input; reports to D:/notch-wt/_reports/*.md; agy idle != done).
- 2026-11-30 P2: T-01d merged (Dockerfile copies ruff.toml + tests/): author agy Gemini 4 Argon (Medium), reviewer codex gpt-6.1-terra medium PASS (note: no .dockerignore, build context includes .env/.git; needs authorised follow-up). Container: build ok, migrate ok, Django 5.2.19, 269 passed in container. Integration suite 269 passed on venv.
- 2026-11-30 P2: T-04 (agy Gemini 4 Carbon Medium) BLOCKED, no code written: report D:/notch-wt/_reports/T-04.md (7 contract/shared-module items). CCR sent to CEO.
- 2026-11-30 P2: CEO accepted T-04 recommendations (import course+objectives only; six catalogAction ops out of v1; caller-supplied standing maps; creator-only course_access; plain-string study-map title; whole-graph cycle check; audit callback; 404 for scope; openapi 404 additions need a CEO contract commit at openapi.yaml:537 and :557). New task T-02b (shared apps/reference accessors + CourseData.majorId optional): author codex gpt-6.1-terra/high (t02b-accessors, pane w2:pE, worktree D:\notch-wt\T-02b, db notch_t02b), reviewer agy gemini-4-argon-high (id only). T-04 restarts after T-02b merges (prompt prepared). .dockerignore not yet approved by CEO.
- 2026-11-30 P2: T-02b author codex gpt-6.1-terra/high done (3f15f770, 273 passed on 5.2 venv, verified by manager); reviewer agy gemini-4-argon-high (qa-argon) running. T-03 author codex gpt-6.1-sol/high done (HEAD 582a6ede, 389 passed on venv, verified by manager; scope apps/accounts + manager commits ccc7a129, e17f357d). T-03 security reviewer agy gemini-4-neon-xhigh (qa-neon, pane w2:pG) running. Pending risks from T-03: shared cache backend for login throttle before multi-worker; T-06 must register erase_learner hook.
- 2026-11-30 P2: T-02b merged (reviewer agy Gemini 4 Argon (High) PASS; banner confirmed in its report). Integration: 273 passed on venv. T-04 restarted with CEO rulings (agy Gemini 4 Carbon Medium).
