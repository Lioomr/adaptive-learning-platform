from django.conf import settings
from django.db import transaction
from django.http import Http404
from rest_framework.exceptions import APIException, NotAuthenticated
from rest_framework.permissions import BasePermission

from apps.core.middleware import tenant_context
from apps.reference.models import RefAdvisorAssignment, RefCourseAccess, RefMembership

from .models import Account, ConsentRecord
from .services import course_access


class ConsentRequired(APIException):
    status_code = 409
    default_code = "consent_required"
    default_detail = "Active consent is required."


@transaction.atomic
def require_active_consent(account, course_id):
    """Call inside the transaction that writes events; lock until that write commits."""
    if not account or not account.is_authenticated:
        raise NotAuthenticated()
    course_access(account, course_id, "student")
    Account.objects.select_for_update().get(pk=account.pk)
    active = ConsentRecord.objects.filter(
        learner__account=account, learner__status="active", learner__course_id=course_id,
        course_id=course_id, status="active", form_version=settings.CONSENT_VERSION,
    ).exists()
    if not active:
        raise ConsentRequired()


class IsCourseStudent(BasePermission):
    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            raise NotAuthenticated()
        course_access(request.user, view.kwargs["course_id"], "student")
        return True


class IsCourseInstructor(BasePermission):
    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            raise NotAuthenticated()
        access = course_access(request.user, view.kwargs["course_id"], "instructor")
        capability = getattr(view, "required_course_capability", None)
        if capability is not None:
            if capability not in {"can_review", "can_publish"} or not getattr(access, capability):
                raise Http404
        return True


class IsAssignedAdvisor(BasePermission):
    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            raise NotAuthenticated()
        with tenant_context():
            advisor_id = request.user.ref_user_id
            student_id = view.kwargs["student_id"]
            course_id = view.kwargs["course_id"]
            member = RefMembership.objects.filter(user_id=advisor_id, role="advisor", active=True).exists()
            assigned = RefAdvisorAssignment.objects.filter(
                advisor_id=advisor_id, student_id=student_id, active=True,
            ).exists()
            student_course = RefCourseAccess.objects.filter(
                user_id=student_id, course_id=course_id, access_role="student", active=True,
            ).exists()
            student_active = RefMembership.objects.filter(user_id=student_id, active=True).exists()
            if not member or not assigned or not student_course or not student_active:
                raise Http404
        return True
