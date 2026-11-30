# T-05 Learning domain port

Goal: pure-Python port of `bkt`, `deriveObjective`, `targetDifficulty`, `qmsCounts`, `learningPath`, `learningGain`, `examReadiness` and `nextReviewInterval` in `apps/learning/domain/`. No Django imports. Inputs are limited to `(is_correct, objective_id, occurred_at, assisted, family_id)`; cohort functions (`learningGain`) additionally take an opaque pseudonymous `learner_id` used only as a grouping key (D9, D22). The domain itself applies the reference filters: assisted attempts are excluded and only the first unassisted attempt per `family_id` counts.

Do: write `tools/extract_vectors.ts` to run the reference functions on fixed inputs and emit `tests/vectors/*.json`; write Python tests that assert identical outputs; list every place the reference used answer text or `elapsedMs` and how the port avoids it.

Follow-up after the first review (D22): widen the inputs, move both filters into the domain, and add vectors for assisted attempts, repeated families, `Math.round` half-up boundaries and `learningGain` cohorts, taken from the reference's own tests where they exist.

Done when: all vectors match and any deviation is listed in the report.
