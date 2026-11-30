# Worker tasks

Manager: Claude. One file per task = one PR into `integration/backend`. A worker reads its task file, `docs/backend/*`, and only edits the paths it owns. Shared files (`config/settings.py`, `config/urls.py`, `requirements.txt`, `docs/backend/*`) are changed by the manager only; ask via the report.

Report format (last message): files changed, tests run with result, deviations from contract, open questions. Never merge; never answer approval prompts for another agent.

| Task | Name | Agent | Needs | Owns |
|---|---|---|---|---|
| T-01 | Foundations: settings, CI, tenant middleware, reference schema loader | Codex | none | `config/`, `apps/core/`, `.github/`, `db/` |
| T-02 | L1 unmanaged models + typed `records` accessors | Codex | T-01 | `apps/reference/` |
| T-03 | Accounts, auth, consent, roles/permissions | Codex | T-01, T-02 | `apps/accounts/` |
| T-04 | Catalog: faculty/major/course/study map | Codex | T-02 | `apps/courses/` |
| T-05 | Learning domain port + golden vectors | Claude | none | `apps/learning/domain/`, `tools/`, `tests/vectors/` |
| T-06 | Learning API: deliveries, attempts, events, mastery, path, diagnostic/diagnosis, reviews, exam plan, mock exams, post-test, survey, erase | Codex | T-03, T-04, T-05 | `apps/learning/` |
| T-07 | Engine contract, job table, engine runner | Antigravity | T-01 | `engine/`, `apps/jobs/` |
| T-08 | Instructor (dashboard, concepts, interventions, overrides, announcements, settings, materials, question bank) + advisor endpoints | Codex | T-06 | `apps/instructor/`, `apps/advisor/` |
| T-09 | Frontend API client and store cut-over | Antigravity | T-03, T-06 | `Notch-Demo/frontend/services`, `store` |
| T-10 | QA: role matrix, privacy invariants, acceptance scenarios | Claude (reviewer) | all | `tests/` |

Parallel start: T-01, T-05 and the design half of T-07 have no dependencies. After T-01: T-02. After T-02: T-03 and T-04 in parallel.
