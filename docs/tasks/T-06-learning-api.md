# T-06 Learning API

Goal: `/courses/{id}/practice/next`, `/attempts`, `/hints`, `/reviews/*`, `/exam-plan`, `/readiness`, `/path`. Writes append-only `nb_interaction_event` (a trigger blocks UPDATE and DELETE), mastery snapshots and routing decisions. Idempotent by (`learner_id`, `client_sequence`).

Delivery rules (D22): `nb_delivery` stores `family_id` from the item and `assisted=false`; the hint endpoint sets `assisted=true`; when calling the domain, pass `assisted` and `family_id` from the delivery, never from the request. Cohort calls pass `learner_id` as an opaque grouping key.

Caller rules for the T-05 domain (from the P1 report): pass attempts ordered by `received_at`; exclude `posttest` context events from mastery inputs. Pending-moderation attempts do not exist in v1 (open items are deferred, D18).

Also: implement `nb_erase_learner(learner_id)` and register it as T-03's `erase_learner` hook (`event-schema.md`, D14a). It must clear every learner-linked table listed there and write an audit record without personal data; test it with a learner who has events in every table.

Done when: a duplicate submit returns `duplicate: true` with no new rows; a payload containing `answer`, `elapsed_ms` or `email` keys is rejected with 400; consent gating works; the privacy-invariant test (no forbidden columns) passes.
