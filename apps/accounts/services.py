"""Account services own identity writes; reference access always uses tenant_context."""

import re

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured, ValidationError
from django.db import transaction
from django.http import Http404
from django.utils import timezone

from apps.core.middleware import tenant_context
from apps.reference.managers import require_tenant_id
from apps.reference.models import RefCourseAccess, RefMembership, RefUser
from apps.reference.records import RecordRepository

from .models import Account, AuditEvent, ConsentRecord, Learner, Preference

ROLES = {"student", "instructor", "advisor"}


def audit(actor, action, entity, entity_id):
    """No arbitrary payload or human text: identifiers and machine action codes only."""
    if not re.fullmatch(r"[a-z][a-z0-9_.]{0,79}", action):
        raise ValueError("Audit action must be a machine code.")
    if not re.fullmatch(r"[a-z][a-z0-9_]{0,79}", entity):
        raise ValueError("Audit entity must be a machine code.")
    # Reference IDs are opaque strings; L2 IDs are UUIDs. Callers supply IDs only.
    entity_id = str(entity_id)
    if not entity_id or len(entity_id) > 160:
        raise ValueError("Audit entity identifier must contain 1 to 160 characters.")
    return AuditEvent.objects.create(actor=actor, action=action, entity=entity, entity_id=entity_id)


def course_access(account, course_id, role=None):
    with tenant_context():
        membership = RefMembership.objects.filter(user_id=account.ref_user_id, active=True).first()
        if membership is None:
            raise Http404
        query = RefCourseAccess.objects.filter(user_id=account.ref_user_id, course_id=course_id, active=True)
        if role:
            query = query.filter(access_role=role)
        access = query.first()
        if access is None:
            raise Http404
        return access


def _reference_identity(ref_user_id, courses):
    reference = RefUser.objects.filter(id=ref_user_id).first()
    if reference is None:
        raise ValidationError({"ref_user_id": ["Unknown reference user."]})
    for course in courses:
        if RecordRepository().get_course(course) is None:
            raise ValidationError({"course": ["Unknown reference course."]})
    return reference


@transaction.atomic
def provision_account(*, email, role, ref_user_id, password, courses=()):
    if role not in ROLES:
        raise ValidationError({"role": ["Invalid role."]})
    with tenant_context():
        reference = _reference_identity(ref_user_id, courses)
        account = Account.objects.create_user(
            university_email=email, password=password, ref_user_id=ref_user_id,
            display_name_ar=reference.name.get("ar", ""), display_name_en=reference.name.get("en", ""),
        )
        tenant_id = require_tenant_id()
        RefMembership.objects.update_or_create(
            tenant_id=tenant_id, user_id=ref_user_id, defaults={"role": role, "active": True},
        )
        for course in courses:
            RefCourseAccess.objects.update_or_create(
                tenant_id=tenant_id, user_id=ref_user_id, course_id=course,
                defaults={"access_role": role, "active": True, "can_review": False, "can_publish": False},
            )
            if role == "student":
                get_or_create_learner(account, course)
        audit(account, "account.create", "account", account.pk)
        return account


@transaction.atomic
def get_or_create_learner(account, course):
    course_id = course if isinstance(course, str) else course.id
    course_access(account, course_id, "student")
    Account.objects.select_for_update().get(pk=account.pk)
    learner, _ = Learner.objects.get_or_create(account=account, course_id=course_id)
    return learner


def _validate_version(form_version):
    if form_version != settings.CONSENT_VERSION:
        raise ValidationError({"form_version": ["Must equal CONSENT_VERSION."]})


@transaction.atomic
def accept_consent(account, course_id, form_version):
    _validate_version(form_version)
    learner = get_or_create_learner(account, course_id)
    # Serializes accept, withdraw and erase for this identity.
    record, created = ConsentRecord.objects.get_or_create(
        learner=learner, course_id=course_id, status="active", defaults={"form_version": form_version},
    )
    if not created and record.form_version != form_version:
        record.form_version = form_version
        record.consented_at = timezone.now()
        record.save(update_fields=["form_version", "consented_at"])
    if created:
        # Audit must not recreate the account-to-learner mapping after delinking.
        audit(account, "consent.accept", "course", course_id)
    return record


def _delink(learner):
    learner.account_id = None
    learner.status = "withdrawn"
    learner.save(update_fields=["account", "status"])


def withdrawal_policy():
    """Single dispatch point; only the CEO-defined D14 delink policy is active."""
    policy = settings.WITHDRAWAL_POLICY
    if policy != "delink":
        raise ImproperlyConfigured(f"WITHDRAWAL_POLICY {policy!r} is not yet defined.")
    return _delink


@transaction.atomic
def withdraw_consent(account, course_id, form_version):
    _validate_version(form_version)
    apply_policy = withdrawal_policy()
    course_access(account, course_id, "student")
    Account.objects.select_for_update().get(pk=account.pk)
    learner = Learner.objects.select_for_update().filter(account=account, course_id=course_id).first()
    if learner is None:
        return
    ConsentRecord.objects.filter(learner=learner, course_id=course_id, status="active").update(
        status="withdrawn", withdrawn_at=timezone.now(),
    )
    audit(account, "consent.withdraw", "course", course_id)
    apply_policy(learner)


def nb_erase_learner(learner):
    """T-03 hook over existing tables. T-06 plugs the privileged DB function here.

    No learning/event table exists in T-03; never delete events through the ORM.
    Delinking makes this learner unreachable from the account after the transaction.
    """
    apply_policy = withdrawal_policy()
    ConsentRecord.objects.filter(learner=learner).delete()
    apply_policy(learner)


@transaction.atomic
def erase_my_data(account):
    withdrawal_policy()  # Fail before any mutation, even for an account with no learners.
    Account.objects.select_for_update().get(pk=account.pk)
    for learner in Learner.objects.select_for_update().filter(account=account):
        nb_erase_learner(learner)
    Preference.objects.filter(account=account).delete()
    audit(account, "data.erase", "account", account.pk)
