"""Consent check the engine runs before each model or embedding call of a tutor job (A33).

The engine role cannot read accounts, learners or consent records. This SECURITY DEFINER function
answers one yes/no question for a job the caller holds a live claim on (matching lease token,
status 'processing', lease not expired): does the student who asked have an active learner record
and an active consent, for the job's course, of the form version Django recorded in the payload?
It returns nothing else. EXECUTE is granted to notch_engine in db/sql/engine-grants.sql.
"""

from django.conf import settings
from django.db import migrations

CONSENT_FUNCTION = """
CREATE OR REPLACE FUNCTION nb_engine_job_consent(job_id uuid, claim_token text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM nb_engine_job job
    JOIN nb_account account ON account.ref_user_id = job.requested_by AND account.is_active
    JOIN nb_learner learner ON learner.account_id = account.id AND learner.course_id = job.course_id
                           AND learner.status = 'active'
    JOIN nb_consent_record consent ON consent.learner_id = learner.learner_id
                                  AND consent.course_id = job.course_id AND consent.status = 'active'
                                  AND consent.form_version = job.payload->>'consent_form_version'
    WHERE job.id = job_id AND job.kind = 'tutor_answer' AND job.status = 'processing'
      AND claim_token IS NOT NULL AND job.lease_token = claim_token AND job.lease_until > now()
  )
$$;
REVOKE ALL ON FUNCTION nb_engine_job_consent(uuid, text) FROM PUBLIC;
"""
DROP_FUNCTION = "DROP FUNCTION IF EXISTS nb_engine_job_consent(uuid, text);"


def apply_engine_grants(apps, schema_editor):
    sql = (settings.BASE_DIR / "db" / "sql" / "engine-grants.sql").read_text(encoding="utf-8")
    schema_editor.execute(sql)


class Migration(migrations.Migration):
    dependencies = [
        ("jobs", "0002_trigger_and_engine_grants"),
        ("accounts", "0006_loginfailureguard_auditevent_policy_and_more"),
    ]
    operations = [
        migrations.RunSQL(CONSENT_FUNCTION, DROP_FUNCTION),
        migrations.RunPython(apply_engine_grants, migrations.RunPython.noop),
    ]
