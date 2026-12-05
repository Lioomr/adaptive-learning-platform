"""A33: nb_engine_job_consent answers yes only for a live claim on a tutor job whose student
still has an active learner record and active consent of the recorded form version."""

import uuid
from datetime import timedelta

import pytest
from django.conf import settings
from django.db import connection
from django.utils import timezone

from apps.accounts.models import Account, Learner
from apps.accounts.services import accept_consent, withdraw_consent
from apps.core.middleware import tenant_context
from apps.jobs.models import EngineJob
from apps.reference.models import RefCourseAccess, RefMembership, RefUser

pytestmark = pytest.mark.django_db

COURSE, OTHER_COURSE = "CCONS", "CCONS2"
STUDENT = "consent-student"
TOKEN = "lease-token-1"


@pytest.fixture
def account():
    with tenant_context():
        RefUser.objects.create(tenant_id=settings.NOTCH_TENANT_ID, id=STUDENT, name={})
        RefMembership.objects.create(tenant_id=settings.NOTCH_TENANT_ID, user_id=STUDENT, role="student", active=True)
        for course in (COURSE, OTHER_COURSE):
            RefCourseAccess.objects.create(tenant_id=settings.NOTCH_TENANT_ID, user_id=STUDENT, course_id=course,
                                           access_role="student", active=True)
    account = Account.objects.create_user(university_email="consent@example.test", ref_user_id=STUDENT)
    accept_consent(account, COURSE, settings.CONSENT_VERSION)
    return account


def claimed_job(course=COURSE, kind="tutor_answer", version=None, **fields):
    payload = {"locale": "en", "question": "q", "strictness": "hints-only", "course_ids": [course],
               "mastery_context": [], "preferences": {"presentation": "short"},
               "consent_form_version": version or settings.CONSENT_VERSION}
    job = EngineJob.objects.create(kind=kind, course_id=course, requested_by=STUDENT, payload=payload,
                                   idempotency_key=uuid.uuid4().hex)
    claim = {"status": "processing", "lease_token": TOKEN, "lease_until": timezone.now() + timedelta(minutes=5)}
    EngineJob.objects.filter(pk=job.pk).update(**{**claim, **fields})
    return job.pk


def consent(job_id, token=TOKEN):
    with connection.cursor() as cursor:
        cursor.execute("SELECT nb_engine_job_consent(%s, %s)", [job_id, token])
        return cursor.fetchone()[0]


def test_live_claim_with_active_consent_is_allowed(account):
    assert consent(claimed_job()) is True


@pytest.mark.parametrize("token", ["another-token", None])
def test_only_the_worker_holding_the_claim_gets_an_answer(account, token):
    assert consent(claimed_job(), token) is False


@pytest.mark.parametrize("fields", [
    {"status": "queued"},
    {"status": "completed"},
    {"lease_until": timezone.now() - timedelta(seconds=1)},
])
def test_no_answer_without_a_live_processing_claim(account, fields):
    assert consent(claimed_job(**fields)) is False


def test_only_tutor_jobs_are_answered(account):
    assert consent(claimed_job(kind="build_request")) is False


def test_consent_for_another_course_does_not_count(account):
    assert consent(claimed_job(course=OTHER_COURSE)) is False


def test_consent_of_another_form_version_does_not_count(account):
    assert consent(claimed_job(version="1999-01")) is False


def test_missing_form_version_in_the_payload_fails_closed(account):
    job_id = claimed_job()
    job = EngineJob.objects.get(pk=job_id)
    EngineJob.objects.filter(pk=job_id).update(payload={k: v for k, v in job.payload.items() if k != "consent_form_version"})
    assert consent(job_id) is False


@pytest.mark.parametrize("policy", ["delink", "retain"])
def test_withdrawn_consent_is_refused_under_every_withdrawal_policy(account, settings, policy):
    settings.WITHDRAWAL_POLICY = policy
    job_id = claimed_job()
    withdraw_consent(account, COURSE, settings.CONSENT_VERSION)
    assert consent(job_id) is False


def test_inactive_learner_or_account_is_refused(account):
    job_id = claimed_job()
    Learner.objects.filter(account=account, course_id=COURSE).update(status="withdrawn")
    assert consent(job_id) is False
    Learner.objects.filter(account=account, course_id=COURSE).update(status="active")
    assert consent(job_id) is True
    Account.objects.filter(pk=account.pk).update(is_active=False)
    assert consent(job_id) is False


def test_the_function_runs_with_a_fixed_search_path_and_is_not_public():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT p.prosecdef, p.proconfig, has_function_privilege('public', p.oid, 'EXECUTE') "
            "FROM pg_proc p WHERE p.oid = 'nb_engine_job_consent(uuid,text)'::regprocedure"
        )
        definer, config, public = cursor.fetchone()
    assert definer is True
    assert config == ["search_path=pg_catalog, public"]
    assert public is False
