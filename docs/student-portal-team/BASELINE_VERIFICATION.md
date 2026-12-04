# Preparation baseline verification

Starting point was local `main` at P0 `19061fac827a85fc4fcb6a6974a62e811cf92b63` with the prior Student Portal increment uncommitted. That increment was checkpointed as `c2e84c6` on `integration/student-portal`. The preparation commit is the common branch point. Local `origin/main` was at `44133e3`. It was not fetched or merged. Unrelated audit and review files were excluded and preserved.

| Verification | Actual result |
|---|---|
| Fresh migrate | Passed on the new dedicated `notch_student_team_verify` database on PostgreSQL 18 at loopback port 55971. The disposable cluster's filesystem identity was checked before use. |
| Backend fixture, learning, publication and worker regression | **130 passed.** Ran `python -m pytest -q tests/test_student_portal_fixture.py apps/learning/tests/test_learning_page.py apps/learning/tests/test_d43_events.py apps/learning/domain/tests apps/knowledge/tests/test_auto.py apps/jobs/tests/test_engine_kinds.py`. The real TS worker used a source-identical scratch checkout with `LLM_PROVIDER=fake` and the restricted engine role. |
| TypeScript and frontend unit suite | `npm run typecheck` passed. `npm test` **88 passed**, including the graph label unit regression. |
| Guarded browser harness | `npx playwright test --config playwright.student-team.config.ts` **5 passed** against real Django and isolated PostgreSQL. This covered login, server grading, role separation, live instructor settings and review navigation. Ran on Windows with Webpack dev and a precompiled Tailwind stylesheet in the scratch copy. The guarded config rejected an invalid database name before launch. The database server was stopped after tests. |
| Intercepted Chromium workspace and rendered graph | **12 passed, 4 failed** in `live-course.spec.ts` and `live-graph.spec.ts` with Webpack dev and a scratch-compiled stylesheet. All 5 workspace cases and the 19-concept 12 px readability case passed. The failures below remain open. |
| Windows configured production build | `npm run build` **failed** with the known Turbopack drive-letter React and React DOM alias resolution failure. The preparation leaves production configuration untouched. Webpack CSS processing limitations remain. |
| Linux/container production and populated upgrade | Unverified in this environment. Docker was unavailable. No schema migration was added by preparation. Run the configured container build and the full populated acceptance matrix before release. |

Browser smoke uses real accounts and academic records seeded in an isolated database. The versioned planning fixture is separate. It represents future diagnosis outcomes, permission-aware sources and activity eligibility; those behaviors remain pending. No live AI provider calls or shared database writes occurred. The Windows dev server emitted known Next navigation/metadata diagnostics during successful tests.

### Broader instructor graph smoke failures

The following failures occurred with unchanged instructor graph code and tests. Report these separately from the passing readability check. The run does not establish whether each failure reproduces on the canonical Linux build.

- Keyboard list navigation reached the table, but the expected phrase “is a prerequisite for” was absent. The displayed relation was “Prerequisite.”
- Published graph test expected three graph nodes and received seven. Its later search and RTL assertions were not reached.
- The 225-node graph rendered in 1,862 ms and then timed out waiting for the exact “Concept 0” node text selector. The interaction latency gate was not reached.
- Theme test timed out waiting for the React Flow controls button before comparing its background and minimap styles.
