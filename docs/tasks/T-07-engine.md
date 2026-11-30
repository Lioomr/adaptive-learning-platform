# T-07 Engine and job table

Goal: run the reference TypeScript as the engine against the shared DB. See `engine-jobs.md`.

Do: an `engine/` package that builds from the reference server modules without copying them; a worker entry that claims `km_build_jobs` and `nb_engine_job`; the `notch_engine` role grants (SQL goes in `db/sql/`, coordinate with the manager); JSON Schema files for each job payload/result derived from the (already written, read-only) `docs/backend/engine-payloads.md`; Django `apps/jobs` (enqueue, poll, NOTIFY).

Also implement the `build_request` job kind (D24, `engine-payloads.md`): the engine owns request_key hashing and recheck expansion.

Done when: with a fake model provider, a queued `prerequisite_extract` job completes and Django reads the result; a test shows the engine role cannot read `nb_interaction_event`.
