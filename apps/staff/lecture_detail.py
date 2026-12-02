"""Read a lecture and concepts with evidence on that exact material version."""

from django.http import Http404

from apps.accounts.services import course_access
from apps.reference.models import RefRecord
from apps.reference.records import RecordRepository
from apps.reference.schemas import to_json

from . import uploads


def _concepts_on_pages(graph, pages, status):
    return [
        {
            "id": concept["id"],
            "label": concept["label"],
            "summary": concept.get("summary"),
            "pages": source_pages,
            "status": status,
        }
        for concept in graph.get("concepts", [])
        if (source_pages := sorted({pages[i] for i in concept.get("evidenceIds", []) if i in pages}))
    ]


def _latest_extraction(course_id, source_key, pages):
    proposals = RefRecord.objects.filter(
        course_id=course_id,
        kind="knowledge_proposal",
        data__kind="prerequisite-extraction",
        data__scope__lectureSourceKey=source_key,
    ).order_by("-created_at", "-id").values_list("data", flat=True)
    for proposal in proposals.iterator():
        if pages.keys() & set(proposal.get("evidenceIds", [])):
            return proposal
    return None


def get_lecture(account, course_id, material_id):
    access = course_access(account, course_id, "instructor")
    row = next(
        (
            row for row in uploads.list_materials(course_id)
            if row["role"] == "instructor" and material_id in (row["id"], row["upload_id"])
        ),
        None,
    )
    if row is None:
        raise Http404
    material = uploads.serialize_material(row, include_source=access.can_review)
    pages = {page["id"]: page["page"] for page in row["pages"]}
    if not pages:
        return {"material": material, "concepts": [], "extraction_complete": False}

    proposal = _latest_extraction(course_id, row["source_key"], pages) if access.can_review else None
    if proposal and proposal.get("status") in {"pending", "approved"}:
        concepts = _concepts_on_pages(proposal.get("graph") or proposal.get("extracted") or {}, pages, "extracted")
    else:
        release = RecordRepository().latest_graph_release(course_id)
        concepts = _concepts_on_pages(to_json(release.data.graph), pages, "published") if release else []
        if not concepts and proposal and proposal.get("status") == "published":
            concepts = _concepts_on_pages(proposal.get("graph") or {}, pages, "published")
    return {"material": material, "concepts": concepts, "extraction_complete": bool(proposal or concepts)}
