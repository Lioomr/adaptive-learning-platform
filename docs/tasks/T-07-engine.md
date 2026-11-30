# T-07 Engine and job table

Goal: run the reference TypeScript as the engine against the shared DB. See `engine-jobs.md`.

Do: an `engine/` package that builds from the reference server modules without copying them; a worker entry that claims `km_build_jobs` and `nb_engine_job`; the `notch_engine` role grants (SQL goes in `db/sql/`, coordinate with the manager); `docs/backend/engine-payloads.md` with a JSON schema per job kind; Django `apps/jobs` (enqueue, poll, NOTIFY).

Done when: with a fake model provider, a queued `prerequisite_extract` job completes and Django reads the result; a test shows the engine role cannot read `nb_interaction_event`.
