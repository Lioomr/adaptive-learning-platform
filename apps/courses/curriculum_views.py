"""Admin curriculum endpoints (/api/v1/admin/curricula...). Staff or superuser accounts only.

Anyone else gets the same generic 404 as an unknown resource. Writes require CSRF (AccountAPIView).
Instructor concept confidence and auto-publication rules play no part here: a curriculum version
is published only by an explicit admin request naming the reviewed revision.
"""

from django.http import Http404
from rest_framework import serializers
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from apps.accounts.serializers import StrictSerializer
from apps.accounts.services import audit

from . import curriculum
from .views import CatalogAPIView, _audit_reference, _validated


class IsCurriculumAdmin(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated and user.is_active and (user.is_staff or user.is_superuser)):
            raise Http404
        return True


class DraftCreateRequest(StrictSerializer):
    curriculum = serializers.JSONField()


class DraftReviseRequest(StrictSerializer):
    base_revision = serializers.IntegerField(min_value=1)
    curriculum = serializers.JSONField()


class PublishRequest(StrictSerializer):
    revision = serializers.IntegerField(min_value=1)
    acknowledge_warnings = serializers.BooleanField(default=False)


class ListQuery(StrictSerializer):
    major_id = serializers.CharField(max_length=160, required=False)


class CurriculumAdminView(CatalogAPIView):
    permission_classes = [*CatalogAPIView.permission_classes, IsCurriculumAdmin]

    def audit_hook(self, request):
        def hook(action, major_id):
            audit(request.user, action, "major", _audit_reference(major_id))
        return hook


class CurriculaView(CurriculumAdminView):
    def get(self, request):
        query = _validated(ListQuery, request.query_params)
        return Response(curriculum.list_curricula(query.get("major_id")))


class DraftsView(CurriculumAdminView):
    def post(self, request):
        data = _validated(DraftCreateRequest, request.data)
        return Response(curriculum.create_draft(data["curriculum"], audit=self.audit_hook(request)), status=201)


class DraftView(CurriculumAdminView):
    def get(self, request, draftId):
        return Response(curriculum.get_draft(draftId))

    def put(self, request, draftId):
        data = _validated(DraftReviseRequest, request.data)
        return Response(curriculum.revise_draft(
            draftId, data["base_revision"], data["curriculum"], audit=self.audit_hook(request)
        ))


class DraftPublishView(CurriculumAdminView):
    def post(self, request, draftId):
        data = _validated(PublishRequest, request.data)
        return Response(curriculum.publish_draft(
            draftId, data["revision"], data["acknowledge_warnings"], audit=self.audit_hook(request)
        ), status=201)


class ReleaseView(CurriculumAdminView):
    def get(self, request, majorId, version):
        if not version.isdigit() or len(version) > 6:
            raise Http404
        return Response(curriculum.get_release(majorId, int(version)))
