# T-06 Learning API

Goal: `/courses/{id}/practice/next`, `/attempts`, `/hints`, `/reviews/*`, `/exam-plan`, `/readiness`, `/path`. Writes append-only `nb_interaction_event` (a trigger blocks UPDATE and DELETE), mastery snapshots and routing decisions. Idempotent by (`learner_id`, `client_sequence`).

Delivery rules (D22): `nb_delivery` stores `family_id` from the item and `assisted=false`; the hint endpoint sets `assisted=true`; when calling the domain, pass `assisted` and `family_id` from the delivery, never from the request. Cohort calls pass `learner_id` as an opaque grouping key.

Done when: a duplicate submit returns `duplicate: true` with no new rows; a payload containing `answer`, `elapsed_ms` or `email` keys is rejected with 400; consent gating works; the privacy-invariant test (no forbidden columns) passes.
