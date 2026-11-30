"""Material intake delegates all parsing to the D33 queue interface."""

import re
import uuid
from collections import defaultdict

from django.db import transaction

from apps.accounts.services import audit
from apps.reference.models import RefEvidenceChunk, RefMaterialVersion

from .serializers import MaterialImportResult
from .services import require_course
from .upload_storage import RightsUnconfirmed, store_upload


def enqueue_material(**kwargs):
    from apps.jobs.service import enqueue

    return enqueue(**kwargs)


def import_jobs(course_id):
    from apps.jobs.models import EngineJob

    return (
        EngineJob.objects.filter(kind="material_import", course_id=course_id)
        .only("payload", "status", "result", "error_code")
        .order_by("-created_at", "-id")
    )


def processing_material(payload):
    return {
        "id": payload["upload_id"],
        "upload_id": payload["upload_id"],
        "source_key": payload.get("source_key") or "",
        "title": payload["title"],
        "role": "umbrella" if payload["kind"] == "umbrella" else "instructor",
        "status": "processing",
        "error_code": None,
        "page_count": 0,
        "current_version": False,
        "pages": [],
    }


@transaction.atomic
def create_upload(account, course_id, data):
    require_course(account, course_id, review=True)
    if not data["rights_confirmed"]:
        raise RightsUnconfirmed()
    upload_id = str(uuid.uuid4())
    upload = data["file"]
    path, digest, size = store_upload(upload, upload_id)
    try:
        payload = {key: value for key, value in data.items() if key != "file"}
        payload.update(
            upload_id=upload_id,
            course_id=course_id,
            file_name=upload.name,
            content_type=upload.content_type,
            sha256=digest,
            size_bytes=size,
        )
        enqueue_material(
            kind="material_import",
            course_id=course_id,
            requested_by=account.ref_user_id,
            payload=payload,
            idempotency_key="material:" + upload_id,
        )
        audit(account, "staff.material_uploaded", "material", upload_id)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return processing_material(payload)


def material_versions(course_id):
    pages = defaultdict(list)
    for row in (
        RefEvidenceChunk.objects.filter(course_id=course_id, page__isnull=False)
        .order_by("page", "id")
        .values("version_id", "id", "page", "status")
    ):
        pages[row["version_id"]].append(
            {key: row[key] for key in ("id", "page", "status")}
        )
    result = []
    for row in RefMaterialVersion.objects.filter(course_id=course_id).values(
        "id",
        "source_key",
        "title",
        "role",
        "status",
        "page_count",
        "current_version",
        "metadata",
    ):
        metadata = row.pop("metadata") or {}
        upload_id = metadata.get("upload_id")
        result.append(
            {
                **row,
                "upload_id": upload_id if isinstance(upload_id, str) else None,
                "error_code": None,
                "page_count": row["page_count"] or 0,
                "pages": pages[row["id"]],
            }
        )
    return result


def _failure(row, code):
    return {
        **row,
        "status": "failed",
        "error_code": code
        if isinstance(code, str) and re.fullmatch(r"[a-z][a-z0-9_]{0,79}", code)
        else "invalid_engine_result",
    }


def list_materials(course_id):
    versions = {row["id"]: row for row in material_versions(course_id)}
    uploads, linked = {}, set()
    for job in import_jobs(course_id):
        payload = job.payload or {}
        upload_id = payload.get("upload_id")
        try:
            if str(uuid.UUID(upload_id)) != upload_id:
                continue
        except TypeError, ValueError, AttributeError:
            continue
        if upload_id in uploads or job.status == "cancelled":
            continue
        row = processing_material(payload)
        if job.status == "completed":
            validation = MaterialImportResult(data=job.result)
            if validation.is_valid():
                result = validation.validated_data
                version_id = result["material_version_id"] or result["duplicate_of"]
                if version_id in versions:
                    row = {**versions[version_id], "upload_id": upload_id}
                    linked.add(version_id)
                else:
                    row = _failure(row, "invalid_engine_result")
            else:
                row = _failure(row, "invalid_engine_result")
        elif job.status == "failed":
            row = _failure(row, job.error_code)
        uploads[upload_id] = row
    rows = list(uploads.values()) + [
        row
        for version_id, row in versions.items()
        if version_id not in linked and row["upload_id"] not in uploads
    ]
    return sorted(
        rows, key=lambda row: (row["source_key"], row["upload_id"] or row["id"])
    )
