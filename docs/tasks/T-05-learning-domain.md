# T-05 Learning domain port

Goal: pure-Python port of `bkt`, `deriveObjective`, `targetDifficulty`, `qmsCounts`, `learningPath`, `learningGain`, `examReadiness` and `nextReviewInterval` in `apps/learning/domain/`. No Django imports. Inputs are limited to `(is_correct, objective_id, occurred_at)` (D9).

Do: write `tools/extract_vectors.ts` to run the reference functions on fixed inputs and emit `tests/vectors/*.json`; write Python tests that assert identical outputs; list every place the reference used answer text or `elapsedMs` and how the port avoids it.

Done when: all vectors match and any deviation is listed in the report.
