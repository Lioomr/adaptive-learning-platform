-- Grants of the engine role `notch_engine` (D10, docs/backend/engine-jobs.md "Who writes what").
-- Applied in every database by the apps/jobs migration (run by the table owner). It first revokes
-- everything, so re-running it resets the role to exactly this list. Skipped with a NOTICE when the
-- cluster has no notch_engine role yet (create it with engine-role.sql, then re-apply this file).
-- Not granted: nb_* tables except the engine queue and concept evaluations, auth_sessions, demo_workspaces, demo_sis.*,
-- audit_events, advisor_assignments, users.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'notch_engine') THEN
    RAISE NOTICE 'role notch_engine does not exist; engine grants skipped';
    RETURN;
  END IF;
  REVOKE ALL ON ALL TABLES IN SCHEMA public FROM notch_engine;
  REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM notch_engine;
  GRANT USAGE ON SCHEMA public TO notch_engine;
  -- Read: course access and policy (the engine re-authorises every job), exams, the KM index.
  GRANT SELECT ON memberships, course_access, policy_versions, exam_sessions,
    km_identities, km_memberships, km_citations, km_edges TO notch_engine;
  -- Engine-written reference tables (proposals and extraction checkpoints live in records).
  GRANT SELECT, INSERT, UPDATE ON records, material_versions, evidence_chunks, chunk_embeddings,
    model_traces, material_fingerprints, km_build_jobs, km_build_results TO notch_engine;
  -- The reference deletes its own extraction checkpoints (records kind extraction_job).
  GRANT DELETE ON records TO notch_engine;
  -- nb_engine_job: claim and finish only. kind, course_id, requested_by, payload and
  -- idempotency_key stay Django's; no INSERT or DELETE.
  GRANT SELECT ON nb_engine_job TO notch_engine;
  GRANT UPDATE (status, lease_token, lease_until, next_attempt, failures, result, error_code, error_message, tokens)
    ON nb_engine_job TO notch_engine;
  -- Yes/no consent check for a tutor job the engine holds a live claim on (A33); no row access.
  IF to_regprocedure('public.nb_engine_job_consent(uuid,text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION nb_engine_job_consent(uuid, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION nb_engine_job_consent(uuid, text) TO notch_engine;
  END IF;
  IF to_regclass('public.nb_concept_evaluation') IS NOT NULL THEN
    GRANT SELECT ON nb_concept_evaluation TO notch_engine;
    GRANT INSERT (tenant_id, course_id, proposal_id, owner_id) ON nb_concept_evaluation TO notch_engine;
    GRANT UPDATE (status, results, error_code, updated_at) ON nb_concept_evaluation TO notch_engine;
  END IF;
END $$;
