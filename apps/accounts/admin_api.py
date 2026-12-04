"""Admin-only session endpoints for read-only directory access."""

from django.contrib.auth import authenticate, login, logout
from django.core.exceptions import PermissionDenied
from django.utils.decorators import method_decorator
from django.views.decorators.debug import sensitive_post_parameters, sensitive_variables
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.middleware import tenant_context
from apps.reference.models import RefCourseAccess, RefMembership, RefUser

from .api import validated
from .drf import AccountSessionAuthentication, exception_handler
from .models import Account
from .parsers import BoundedJSONParser
from .serializers import LoginRequest
from .throttling import client_ip, login_attempt


class AdminAPIView(APIView):
    authentication_classes = [AccountSessionAuthentication]
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if not (request.user.is_staff or request.user.is_superuser):
            raise PermissionDenied("Administrator access is required.")
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            AccountSessionAuthentication().enforce_csrf(request)

    def get_exception_handler(self):
        return exception_handler


@method_decorator(sensitive_post_parameters("password"), name="dispatch")
class AdminLoginView(APIView):
    authentication_classes = [AccountSessionAuthentication]
    permission_classes = [AllowAny]
    parser_classes = [BoundedJSONParser]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            AccountSessionAuthentication().enforce_csrf(request)

    def get_exception_handler(self):
        return exception_handler

    @sensitive_variables()
    def post(self, request):
        data = validated(LoginRequest, request)
        email = data["email"].strip().casefold()
        with login_attempt(email, client_ip(request)) as attempt:
            account = authenticate(request=request._request, university_email=email, password=data["password"])
            if account is None or not (account.is_staff or account.is_superuser) or not account.is_active:
                return Response({"error": {"code": "invalid_credentials", "message": "Invalid administrator credentials.", "details": {}}}, status=401)
            login(request._request, account)
            attempt.succeeded = True
            return Response({"id": str(account.pk), "email": account.university_email,
                             "name": {"ar": account.display_name_ar, "en": account.display_name_en}})


class AdminLogoutView(AdminAPIView):
    def post(self, request):
        logout(request._request)
        return Response(status=204)


class AdminMeView(AdminAPIView):
    def get(self, request):
        account = request.user
        return Response({"id": str(account.pk), "email": account.university_email,
                         "name": {"ar": account.display_name_ar, "en": account.display_name_en}})


class AdminDirectoryView(AdminAPIView):
    """Paginated, read-only directory built from tenant-scoped reference records."""

    directory_role = None

    def get(self, request):
        try:
            limit = min(max(int(request.query_params.get("limit", 50)), 1), 100)
            offset = max(int(request.query_params.get("offset", 0)), 0)
        except (TypeError, ValueError):
            return Response({"error": {"code": "validation_error", "message": "Invalid pagination.", "details": {}}}, status=400)

        with tenant_context():
            memberships = RefMembership.objects.filter(role=self.directory_role).order_by("user_id")
            total = memberships.count()
            rows = list(memberships[offset:offset + limit])
            user_ids = [row.user_id for row in rows]
            users = {row.id: row for row in RefUser.objects.filter(id__in=user_ids)}
            accounts = {row.ref_user_id: row for row in Account.objects.filter(ref_user_id__in=user_ids)}
            access = {}
            for row in RefCourseAccess.objects.filter(user_id__in=user_ids).order_by("course_id"):
                access.setdefault(row.user_id, []).append(row.course_id)
            items = []
            for membership in rows:
                user = users.get(membership.user_id)
                account = accounts.get(membership.user_id)
                name = user.name if user and isinstance(user.name, dict) else {}
                items.append({
                    "id": membership.user_id,
                    "name": {"ar": name.get("ar", ""), "en": name.get("en", "")},
                    "email": account.university_email if account else None,
                    "status": "active" if membership.active else "inactive",
                    "courses": sorted(set(access.get(membership.user_id, []))),
                })
        return Response({"items": items, "total": total, "limit": limit, "offset": offset,
                         "next_offset": offset + limit if offset + limit < total else None})


class AdminStudentsView(AdminDirectoryView):
    directory_role = "student"


class AdminInstructorsView(AdminDirectoryView):
    directory_role = "instructor"
