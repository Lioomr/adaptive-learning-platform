"""A33: a tutor answer is read only while the student still has consent and course access."""

import uuid

import pytest
from django.conf import settings
from rest_framework.test import APIClient

from apps.accounts.models import Account
from apps.accounts.services import accept_consent, withdraw_consent
from apps.core.middleware import tenant_context
from apps.jobs.models import EngineJob
from apps.reference.models import RefCourseAccess, RefMembership, RefUser

pytestmark = pytest.mark.django_db
COURSE = "TC33"
ANSWER = {"answer": {"text": "secret answer text", "locale": "en"}, "citations": ["e1"], "refused": None, "tokens": 3}


@pytest.fixture
def student(settings):
    settings.ALLOWED_HOSTS = ["testserver"]
    with tenant_context():
        RefUser.objects.create(tenant_id=settings.NOTCH_TENANT_ID, id="tc33-student", name={})
        RefMembership.objects.create(tenant_id=settings.NOTCH_TENANT_ID, user_id="tc33-student", role="student", active=True)
        RefCourseAccess.objects.create(tenant_id=settings.NOTCH_TENANT_ID, user_id="tc33-student", course_id=COURSE,
                                       access_role="student", active=True)
    account = Account.objects.create_user(university_email="tc33@example.test", ref_user_id="tc33-student")
    accept_consent(account, COURSE, settings.CONSENT_VERSION)
    client = APIClient()
    client.force_authenticate(account)
    return client


def completed_job(client):
    account = client.handler._force_user
    payload = {"locale": "en", "question": "q", "strictness": "hints-only", "course_ids": [COURSE],
               "mastery_context": [], "preferences": {"presentation": "short"},
               "consent_form_version": settings.CONSENT_VERSION}
    job = EngineJob.objects.create(kind="tutor_answer", course_id=COURSE, requested_by=account.ref_user_id,
                                   payload=payload, idempotency_key=uuid.uuid4().hex)
    EngineJob.objects.filter(pk=job.pk).update(status="completed", result=ANSWER)
    return f"/api/v1/jobs/{job.pk}"


def test_own_answer_is_readable_with_consent(student):
    response = student.get(completed_job(student))
    assert response.status_code == 200
    assert response.data["result"]["answer"]["text"] == "secret answer text"


@pytest.mark.parametrize("policy", ["delink", "retain"])
def test_answer_is_withheld_after_consent_is_withdrawn(student, settings, policy):
    settings.WITHDRAWAL_POLICY = policy
    url = completed_job(student)
    withdraw_consent(student.handler._force_user, COURSE, settings.CONSENT_VERSION)
    response = student.get(url)
    assert response.status_code == 409
    assert response.data["error"]["code"] == "consent_required"
    assert "secret answer text" not in response.content.decode()


def test_answer_is_withheld_when_consent_is_for_an_older_form_version(student, settings):
    url = completed_job(student)
    settings.CONSENT_VERSION = "2099-01"
    response = student.get(url)
    assert response.status_code == 409
    assert "secret answer text" not in response.content.decode()


def test_answer_is_hidden_after_course_access_ends(student):
    url = completed_job(student)
    with tenant_context():
        RefCourseAccess.objects.filter(user_id="tc33-student", course_id=COURSE).update(active=False)
    response = student.get(url)
    assert response.status_code == 404
    assert "secret answer text" not in response.content.decode()


def test_other_job_kinds_are_not_affected(student):
    """Staff job reads keep their own rules; only tutor answers carry student text."""
    account = student.handler._force_user
    job = EngineJob.objects.create(kind="build_request", course_id=COURSE, requested_by=account.ref_user_id,
                                   payload={"action": "create", "lecture_id": "l1", "locale": "en"},
                                   idempotency_key=uuid.uuid4().hex)
    withdraw_consent(account, COURSE, settings.CONSENT_VERSION)
    assert student.get(f"/api/v1/jobs/{job.pk}").status_code == 200
