"""RecordRepository: the only writer of the generic `records` table (D12, L1).

Typed accessors per kind. Every write validates `data` against apps.reference.schemas
first, so malformed JSON never reaches the table the TypeScript engine also reads.
Call inside `apps.core.middleware.tenant_context()` (the managers refuse otherwise).
"""

import json
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, Generic, TypeVar

from django.db import connection
from django.utils import timezone

from .managers import repository_insert, require_tenant_id
from .models import RefRecord
from .schemas import (
    BankSettingsData,
    CourseData,
    FacultyData,
    GraphReleaseData,
    ItemData,
    MajorData,
    ObjectiveData,
    ProposalData,
    RecordValidationError,
    ReviewData,
    build,
    to_json,
    validate_record,
)

__all__ = ["RecordRepository", "RecordValidationError", "TypedRecord"]

T = TypeVar("T")
QB_SETTINGS_ID = "qb-settings"


@dataclass
class TypedRecord(Generic[T]):
    id: str
    course_id: str | None
    data: T
    created_at: datetime


class RecordRepository:
    def publish_material_version(self, course, material):
        """D36 exception: publish only status and the two rights flags."""
        with connection.cursor() as cursor:
            cursor.execute(
                "UPDATE material_versions SET status = 'published', "
                "rights = jsonb_set(jsonb_set(rights, '{sendToModel}', 'true'::jsonb), "
                "'{displayExcerpt}', 'true'::jsonb) "
                "WHERE tenant_id = %s AND course_id = %s AND id = %s "
                "AND EXISTS (SELECT 1 FROM evidence_chunks c "
                "WHERE c.tenant_id = material_versions.tenant_id "
                "AND c.course_id = material_versions.course_id "
                "AND c.version_id = material_versions.id "
                "AND c.page IS NOT NULL AND c.status = 'approved')",
                [require_tenant_id(), course, material],
            )
            return cursor.rowcount

    def review_evidence_page(self, course, material, page, status, note):
        """D35 exception: only review status/note, under all four scope keys."""
        if status not in {"approved", "quarantined", "rejected"}:
            raise ValueError("Invalid evidence review status.")
        if note is not None and (not isinstance(note, str) or len(note) > 1000):
            raise ValueError("Invalid evidence review note.")
        with connection.cursor() as cursor:
            cursor.execute(
                "UPDATE evidence_chunks SET status = %s, review_note = %s "
                "WHERE tenant_id = %s AND course_id = %s AND version_id = %s AND id = %s",
                [status, note, require_tenant_id(), course, material, page],
            )
            return cursor.rowcount

    def _wrap(self, row: RefRecord, cls) -> TypedRecord:
        return TypedRecord(row.id, row.course_id, build(cls, row.data), row.created_at)

    def _rows(self, kind: str, course_id: str | None):
        rows = RefRecord.objects.filter(kind=kind)
        return rows.filter(course_id=course_id) if course_id else rows.filter(course_id__isnull=True)

    def _list(self, kind, course_id, cls, **data_filters):
        rows = self._rows(kind, course_id) if course_id is not False else RefRecord.objects.filter(kind=kind)
        return [
            self._wrap(r, cls)
            for r in rows.filter(**data_filters).order_by("created_at", "id")
        ]

    def _get(self, kind, course_id, record_id, cls) -> TypedRecord | None:
        row = self._rows(kind, course_id).filter(id=record_id).first()
        return self._wrap(row, cls) if row else None

    def _insert(self, kind, course_id, record_id, cls, raw: Any, created_at=None, owner_id=None) -> TypedRecord:
        data = validate_record(kind, raw)
        row = RefRecord(
            tenant_id=require_tenant_id(),
            id=record_id,
            kind=kind,
            course_id=course_id,
            owner_id=owner_id,
            data=to_json(data),
            created_at=created_at or timezone.now(),
        )
        with repository_insert("records"):
            row.save(force_insert=True)
        return self._wrap(row, cls)

    # faculty / major / course (workspace-level, except the course record itself)
    def create_faculty(self, record_id, raw):
        return self._insert("faculty", None, record_id, FacultyData, raw)

    def get_faculty(self, record_id):
        return self._get("faculty", None, record_id, FacultyData)

    def list_faculties(self):
        return self._list("faculty", None, FacultyData)

    def create_major(self, record_id, raw):
        return self._insert("major", None, record_id, MajorData, raw)

    def get_major(self, record_id):
        return self._get("major", None, record_id, MajorData)

    def list_majors(self, faculty_id=None):
        filters = {"data__facultyId": faculty_id} if faculty_id is not None else {}
        return self._list("major", None, MajorData, **filters)

    def create_course(self, course_id, raw):
        return self._insert("course", course_id, f"course:{course_id}", CourseData, raw)

    def get_course(self, course_id):
        return self._get("course", course_id, f"course:{course_id}", CourseData)

    def update_course(self, course_id, raw):
        data = validate_record("course", raw)
        with connection.cursor() as cursor:
            cursor.execute(
                "UPDATE records SET data = %s::jsonb, updated_at = now() "
                "WHERE tenant_id = %s AND course_id = %s AND id = %s AND kind = 'course'",
                [json.dumps(to_json(data)), require_tenant_id(), course_id, f"course:{course_id}"],
            )
            updated = cursor.rowcount
        return self.get_course(course_id) if updated else None

    def get_tree_layout(self, record_id):
        row = self._rows("tree_layout", None).filter(id=record_id).first()
        return row.data if row else None

    def lock_catalog(self):
        tenant_id = require_tenant_id()
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(hashtext(%s || ':academic-catalog'))", [tenant_id])

    def list_courses(self, major_id=None):
        filters = {"data__majorId": major_id} if major_id else {}
        return self._list("course", False, CourseData, **filters)

    # objective / item (course scoped, ids may repeat across courses)
    def create_objective(self, course_id, record_id, raw):
        return self._insert("objective", course_id, record_id, ObjectiveData, raw)

    def list_objectives(self, course_id):
        return self._list("objective", course_id, ObjectiveData)

    def create_item(self, course_id, record_id, raw):
        return self._insert("item", course_id, record_id, ItemData, raw)

    def get_item(self, course_id, record_id):
        return self._get("item", course_id, record_id, ItemData)

    def list_items(self, course_id):
        return self._list("item", course_id, ItemData)

    # graph_release: inserting fires the km_release trigger, which indexes km_* and
    # rejects prerequisite cycles (constraint km_prerequisite_acyclic).
    def create_graph_release(self, course_id, record_id, raw):
        data = validate_record("graph_release", raw)
        tenant_id = require_tenant_id()
        with connection.cursor() as cursor:
            # Same lock the trigger takes: serialises publications of one tenant.
            cursor.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", [f"{tenant_id}:km-publication"])
        prior = self._rows("graph_release", course_id).order_by("-created_at", "-id").first()
        created_at = timezone.now()
        if prior and created_at <= prior.created_at:
            # A release is strictly later than the one before it, so "latest" is never a tie.
            created_at = prior.created_at + timedelta(milliseconds=1)
        return self._insert("graph_release", course_id, record_id, GraphReleaseData, to_json(data), created_at)

    def latest_graph_release(self, course_id) -> TypedRecord | None:
        row = self._rows("graph_release", course_id).order_by("-created_at", "-id").first()
        return self._wrap(row, GraphReleaseData) if row else None

    # qb_settings: one row per course, id "qb-settings". Django writes it.
    def get_qb_settings(self, course_id):
        return self._get("qb_settings", course_id, QB_SETTINGS_ID, BankSettingsData)

    def save_qb_settings(self, course_id, raw):
        settings = validate_record("qb_settings", raw)
        with connection.cursor() as cursor:
            # Exact key (tenant, scope, id) through SQL: the ORM queryset cannot update records.
            cursor.execute(
                "UPDATE records SET data = %s::jsonb, updated_at = now() "
                "WHERE tenant_id = %s AND scope = %s AND id = %s AND kind = 'qb_settings'",
                [json.dumps(to_json(settings)), require_tenant_id(), course_id, QB_SETTINGS_ID],
            )
            updated = cursor.rowcount
        if not updated:
            self._insert("qb_settings", course_id, QB_SETTINGS_ID, BankSettingsData, raw)
        return self.get_qb_settings(course_id)

    # knowledge_proposal: the engine writes it, so there is deliberately no create method.
    def get_knowledge_proposal(self, course_id, record_id):
        return self._get("knowledge_proposal", course_id, record_id, ProposalData)

    def remove_question_draft(self, course_id, record_id) -> bool:
        """D34: drop an engine-written question draft that failed Django's checkItem re-run.
        Only a pending, unapproved question-bank proposal can be removed; returns whether it was."""
        with connection.cursor() as cursor:
            # Exact key through SQL: the ORM queryset cannot delete records.
            cursor.execute(
                "DELETE FROM records WHERE tenant_id = %s AND scope = %s AND id = %s AND kind = 'knowledge_proposal' "
                "AND data->>'kind' = 'question-bank' AND data->>'status' = 'pending' "
                "AND COALESCE(data->'item'->>'approved', 'false') = 'false'",
                [require_tenant_id(), course_id, record_id],
            )
            return cursor.rowcount == 1

    def list_knowledge_proposals(self, course_id, status=None):
        filters = {"data__status": status} if status else {}
        return self._list("knowledge_proposal", course_id, ProposalData, **filters)

    # knowledge_review: audit row written by the review flow (owner = reviewer).
    def create_knowledge_review(self, course_id, record_id, owner_id, raw):
        return self._insert("knowledge_review", course_id, record_id, ReviewData, raw, owner_id=owner_id)

    def list_knowledge_reviews(self, course_id, proposal_id=None):
        filters = {"data__proposalId": proposal_id} if proposal_id else {}
        return self._list("knowledge_review", course_id, ReviewData, **filters)
