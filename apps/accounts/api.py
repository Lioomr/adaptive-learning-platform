from django.contrib.auth import authenticate, login, logout
from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import Http404
from django.middleware.csrf import get_token
from django.utils.decorators import method_decorator
from django.views.decorators.debug import sensitive_post_parameters, sensitive_variables
from rest_framework import exceptions
from rest_framework.authentication import SessionAuthentication
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.views import exception_handler as drf_exception_handler

from apps.core.middleware import tenant_context
from apps.reference.models import RefCourseAccess, RefMembership

from .models import AuditEvent, ConsentRecord, Learner, Preference
from .serializers import (
    ConsentRequest,
    EraseRequest,
    ForbiddenField,
    LoginRequest,
    PreferencesRequest,
)
from .services import ROLES, accept_consent, erase_my_data, withdraw_consent
from .throttling import login_attempt


def exception_handler(exc, context):
    """Project DRF error envelope; preserves rollback, auth headers and Retry-After."""
    if isinstance(exc, DjangoValidationError):
        codes = {key: [error.code or "invalid" for error in values]
                 for key, values in exc.error_dict.items()} if hasattr(exc, "error_dict") else {}
        exc = exceptions.ValidationError(codes)
    response = drf_exception_handler(exc, context)
    if response is None:
        return None
    details = {}
    if isinstance(exc, ForbiddenField):
        code, message, details = "forbidden_field", "Forbidden request field.", exc.get_codes()
    elif isinstance(exc, exceptions.ValidationError):
        code, message, details = "validation_error", "Invalid request.", exc.get_codes()
    elif isinstance(exc, (exceptions.NotAuthenticated, exceptions.AuthenticationFailed)):
        code, message = "unauthenticated", "A valid session is required."
    elif isinstance(exc, (Http404, exceptions.NotFound)):
        code, message = "not_found", "Resource not found."
    elif isinstance(exc, exceptions.Throttled):
        code, message = "rate_limited", "Login failure limit reached."
    elif isinstance(exc, exceptions.ParseError):
        code, message = "validation_error", "Invalid JSON request."
    else:
        code = getattr(exc, "get_codes", lambda: "error")()
        message = str(getattr(exc, "detail", "Request failed."))
    response.data = {"error": {"code": code, "message": message, "details": details}}
    return response


class AccountSessionAuthentication(SessionAuthentication):
    def authenticate_header(self, request):
        return "Session"

    def enforce_csrf(self, request):
        try:
            super().enforce_csrf(request)
        except exceptions.PermissionDenied:
            raise exceptions.PermissionDenied("CSRF verification failed.", code="csrf_failed") from None


class AccountAPIView(APIView):
    authentication_classes = [AccountSessionAuthentication]
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            AccountSessionAuthentication().enforce_csrf(request)

    def get_exception_handler(self):
        return exception_handler


def preferences_for(account):
    row = Preference.objects.filter(account=account).first()
    if row is None:
        return {}
    return {key: getattr(row, key) for key in PreferencesRequest().fields if getattr(row, key) is not None}


def me_for(account):
    with tenant_context():
        member = RefMembership.objects.filter(user_id=account.ref_user_id, active=True).first()
        if member is None or member.role not in ROLES:
            raise Http404
        access = list(RefCourseAccess.objects.filter(user_id=account.ref_user_id, active=True).order_by("course_id"))
    # Course-only audit records retain the withdrawal state without identifying a learner.
    decisions = {}
    for row in AuditEvent.objects.filter(
        actor=account, entity="course", action__in=["consent.accept", "consent.withdraw"],
    ).order_by("occurred_at", "pk"):
        decisions[row.entity_id] = row.action
    consents = {course_id: "withdrawn" for course_id, action in decisions.items() if action == "consent.withdraw"}
    for row in ConsentRecord.objects.filter(learner__account=account).order_by("consented_at", "pk"):
        consents[row.course_id] = row.status
    return {
        "id": str(account.pk), "role": member.role,
        "name": {"ar": account.display_name_ar, "en": account.display_name_en},
        "courses": [{"course_id": row.course_id, "access_role": row.access_role,
                     "can_review": row.can_review, "can_publish": row.can_publish,
                     "consent": consents.get(row.course_id, "none")} for row in access],
        "preferences": preferences_for(account),
    }


def validated(serializer_cls, request):
    serializer = serializer_cls(data=request.data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


class CsrfView(AccountAPIView):
    permission_classes = [AllowAny]

    def get(self, request):
        get_token(request)
        return Response(status=204)


@method_decorator(sensitive_post_parameters("password"), name="dispatch")
class LoginView(AccountAPIView):
    permission_classes = [AllowAny]

    @sensitive_variables()
    def post(self, request):
        data = validated(LoginRequest, request)
        email = data["email"].strip().casefold()
        ip = request.META.get("REMOTE_ADDR", "")  # Never trust client forwarding headers.
        with login_attempt(email, ip) as attempt:
            account = authenticate(request=request._request, university_email=email, password=data["password"])
            if account is not None:
                try:
                    profile = me_for(account)
                except Http404:
                    account = None
            if account is None:
                # A normal response commits the durable failure reservation. Raising
                # an APIException would roll it back under ATOMIC_REQUESTS.
                return Response({"error": {"code": "invalid_credentials", "message": "Invalid email or password.", "details": {}}}, status=401)
            login(request._request, account)
            attempt.succeeded = True
            return Response(profile)


class LogoutView(AccountAPIView):
    def post(self, request):
        logout(request._request)
        return Response(status=204)


class MeView(AccountAPIView):
    def get(self, request):
        return Response(me_for(request.user))


class PreferencesView(AccountAPIView):
    def put(self, request):
        data = validated(PreferencesRequest, request)
        Preference.objects.update_or_create(account=request.user, defaults={
            key: data.get(key) for key in PreferencesRequest().fields
        })
        return Response(preferences_for(request.user))


def _timestamp(value):
    return value.isoformat().replace("+00:00", "Z") if value else None


class MyDataView(AccountAPIView):
    def get(self, request):
        account = request.user
        learners = list(Learner.objects.filter(account=account).order_by("course_id", "pk"))
        consents = ConsentRecord.objects.filter(learner__in=learners).order_by("consented_at", "pk")
        return Response({
            "account": {"university_email": account.university_email,
                        "display_name": {"ar": account.display_name_ar, "en": account.display_name_en}},
            "preferences": preferences_for(account),
            "learners": [{"learner_id": str(row.pk), "course_id": row.course_id, "status": row.status} for row in learners],
            "consents": [{"course_id": row.course_id, "status": row.status, "form_version": row.form_version,
                          "consented_at": _timestamp(row.consented_at), "withdrawn_at": _timestamp(row.withdrawn_at)} for row in consents],
            "event_counts": {}, "mastery": [],  # T-06 adds learning-table aggregates.
        })

    def delete(self, request):
        validated(EraseRequest, request)
        erase_my_data(request.user)
        return Response(status=204)


class ConsentView(AccountAPIView):
    def post(self, request):
        data = validated(ConsentRequest, request)
        service = accept_consent if data["action"] == "accept" else withdraw_consent
        service(request.user, data["course_id"], data["form_version"])
        return Response(me_for(request.user))
