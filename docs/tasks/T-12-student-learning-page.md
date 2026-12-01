# T-12 Student Learning Page (adaptive, on the existing system)

Goal: turn the existing student screens into one coherent adaptive learning page on the **real** backend. Not a new app, not new pages: improve the existing Notch Demo student portal (Notch-Demo/frontend) and extend the existing Django contracts. Contracts: `docs/backend/decisions.md` (D1-D43), `openapi.yaml`, `data-model.md`, `event-schema.md`, `permissions.md`. D43 is the ruling set for this task.

## What already exists (reuse, do not rebuild)
- Knowledge model: Youssef's engine; published graph via `GET /courses/{id}/graph`; concept ids `c:<concept_id>` (D38); sub-concepts are `part_of` links (D43).
- Tracer: BKT in `apps/learning/domain` (`derive_objective`), snapshots in `nb_mastery_snapshot`.
- Routing: `GET /courses/{id}/path`, `POST /courses/{id}/practice/next` (reason enum incl. `review_prerequisite`, `diagnostic`), decisions in `nb_routing_decision`.
- Diagnosis: `/diagnostic`, `/diagnoses`, `/diagnoses/{episodeId}/outcome` (`nb_diagnosis_episode`).
- Practice: `/attempts`, `/hints`; reviews, exam plan, readiness, mock exam, posttest, survey endpoints exist.
- Tutor: `POST /courses/{id}/tutor` (always 202, poll `GET /jobs/{id}`, cited approved evidence, locale ar/en/mixed, stateless D13).
- Question bank: approved items only (`approved=true`); never generate scored questions live.
- Frontend: student routes under `Notch-Demo/frontend/app/student` with live-data hooks and the API client from T-09a/T-09d/T-09g. Banners: green "Real data", purple "Simulated".

## Hard rules (tests enforce them)
1. Privacy (D9, D13, D18): never store answer text, response time or durations, names, emails or learner question text. Log only correctness, hints used, language, numeric probabilities, ids. Out-of-scope tutor questions are COUNTED, never stored (D43 point 4).
2. Do not edit `docs/backend/`, `reference/`, `AGENTS.md`, `docs/tasks/`. A contract gap is a request to the CEO with exact lines and a recommendation.
3. No new pages for the sake of it: improve existing routes and demo components, keep the demo design system, spacing, typography and navigation. Add one new route only if no existing student route can host it, and say why.
4. The frontend never contains adaptive logic: the backend decides next activity, warnings, remediation, with a reason string.
5. Reuse existing endpoints. New endpoints only for gaps listed in this file, and only after the design report is written.
6. No pushes, no PRs, never print `.env` values, no Neon writes.

## What to build (gaps from the system inspection)
A. **Learning structure endpoint** (only if `/graph` + `/courses` cannot serve it): lectures -> concepts -> sub-concepts (`part_of`), each with mastery band, `n_evidence`, locked/available/completed state. Discover how lectures relate to concepts in the real graph and the catalog; report it.
B. **Prerequisite readiness** per concept: direct and indirect prerequisites from the published graph with `p_mastery`, `n_evidence`, band, and a warning level (`significant`, `minor`, `low_confidence`, or none) by the D43 rule. Response includes a human-readable reason. Learning is never blocked; low confidence never forces remediation.
C. **Warning, override and remediation flow** (cases A to E of the original spec): significant gap -> offer a diagnostic first; low confidence -> let the student learn and collect evidence; minor -> learn with support; confirmed gap -> targeted remediation of the weakest relevant prerequisite, bounded depth 2, never the whole chain, always show the original target and why; resolved -> return to the target. Student override is always possible and is recorded as a `prerequisite_warning` event with `decision=overridden` (D43). Reuse `nb_diagnosis_episode` for episodes.
D. **Reactive detection**: after repeated wrong answers (use the evidence rule already in the domain, do not treat every miss as a prerequisite problem), re-check the prerequisite chain and suggest targeted practice, with a reason.
E. **Explanation styles**: tutor request gains `style` and `objective_id` (D43). Presentation only, never changes mastery, always cited, "another explanation" and "regenerate" supported, record an `explanation_shown` event (numeric/enum only). Language can be switched without losing progress.
F. **Out-of-scope counter**: table `nb_scope_miss_counter` incremented when a tutor job ends with `no_evidence`; the instructor dashboard attention area shows the number (reuse the existing instructor Dashboard component, no new page).
G. **Events**: implement the D43 event types and `p_predicted` (tracer probability before the answer) in the validator, the database CHECK and the export whitelist; update tests that pin the whitelist. Keep append-only and consent gating.
H. **Next-activity** response: recommended concept/activity, reason, `needs_prerequisite_check`, `remediation_required`, `can_proceed`. Transparent rules, no new AI agent.

## Frontend (improve existing student screens, same design)
- Layout: left course navigation (course, progress, lectures, concepts, sub-concepts, state indicators; weak-prerequisite concept selection shows a warning, not a block), main learning workspace (concept intro, objectives, sub-concepts, cited explanation, examples, practice, prerequisite info), right assistance panel (mastery with confidence band, prerequisite readiness, progress, suggested next activity with its reason, tutor access, knowledge gaps). Collapsible drawers on tablet and mobile.
- Reuse and rework the existing student routes (home, path, practice, chatbot, exam plan, readiness) so they read as one page; remove duplicated or inconsistent bits instead of adding screens.
- Bands shown: not yet assessed, insufficient evidence, developing, mastered; never "mastered" on insufficient evidence.
- Bilingual: English and Arabic, RTL and LTR, language switch keeps state; paired strings only (D11). Missing Arabic strings are listed in the report, not guessed.
- States: loading, empty, error, offline for every panel. Light, no heavy assets.
- UX questions the page must always answer: what am I learning, why, what next, how well do I understand it, why is the system recommending this.

## Tests (keep it focused)
Backend: warning-level rule and band thresholds (unit), the eight scenarios of the original spec as API-level tests on a seeded learner (strong prerequisites; confirmed gap and remediation; insufficient evidence not blocked; override logged; struggle -> reactive detection; gap resolved; bilingual tutor request with `style`; KM integration with no duplicate concepts), privacy invariant still green, role matrix for any new endpoint. Frontend: typecheck, lint, existing tests, and a browser check of each changed screen as `student@notch.test`.

## Report
Write to `D:/notch-wt/_reports/T-12.md`: inspection table (area, what exists, what is missing), integration diagram (text), endpoints added, schema changes, files changed, screens changed (route, before, after, live or simulated), tests and results, open contract questions.
