"""Course question-bank coverage and server-planned engine requests."""

import logging
from collections import Counter

from django.db import connection, transaction
from django.http import Http404
from rest_framework.exceptions import APIException

from apps.accounts.services import audit
from apps.jobs.models import IN_FLIGHT, EngineJob
from apps.jobs.service import enqueue, question_draft_result
from apps.knowledge.ids import catalog_objective_ids, concept_id, is_catalog_objective
from apps.reference.managers import require_tenant_id
from apps.reference.models import RefEvidenceChunk, RefMaterialVersion
from apps.reference.records import RecordRepository
from apps.reference.schemas import to_json

from .services import audit_id, require_course

logger = logging.getLogger(__name__)

class BankConflict(APIException):
    status_code = 409
    default_code = "conflict"
    default_detail = "No uncovered objective with approved evidence is available."


def settings_for(repo, course_id):
    saved = repo.get_qb_settings(course_id)
    if saved:
        data = to_json(saved.data)
        settings = {
            key: data[key]
            for key in ("kinds", "difficulty", "perConcept", "styleNotes", "exemplars")
        }
        settings["kinds"] = {
            key: settings["kinds"][key]
            for key in ("choice", "critique", "open", "transfer")
        }
        settings["difficulty"] = {
            key: settings["difficulty"][key] for key in ("easy", "medium", "hard")
        }
        settings["kinds"]["open"] = 0  # D18 also applies to legacy settings.
        return settings
    return {
        "kinds": {"choice": 3, "critique": 1, "open": 0, "transfer": 0},
        "difficulty": {"easy": 1, "medium": 2, "hard": 1},
        "perConcept": 3,
        "styleNotes": "",
        "exemplars": [],
    }


def local_concepts(repo, course_id):
    release = repo.latest_graph_release(course_id)
    return (
        [c for c in release.data.graph.concepts if not c.extra.get("importedFrom")]
        if release
        else []
    )


def evidence_for(repo, course_id, concepts):
    course = repo.get_course(course_id)
    major = course.data.majorId if course else None
    siblings = (
        [row.course_id for row in repo.list_courses(major)] if major else [course_id]
    )
    versions = RefMaterialVersion.objects.filter(
        course_id__in=siblings,
        current_version=True,
        rights__sendToModel=True,
        rights__displayExcerpt=True,
    ).values("id", "course_id", "role")
    allowed = {
        (v["course_id"], v["id"]): v["role"]
        for v in versions
        if v["course_id"] == course_id or v["role"] == "umbrella"
    }
    cited = {eid for concept in concepts for eid in concept.evidenceIds}
    rows = RefEvidenceChunk.objects.filter(
        course_id__in=siblings,
        id__in=cited,
        status="approved",
    ).values("id", "course_id", "version_id", "page")
    rows = [r for r in rows if (r["course_id"], r["version_id"]) in allowed]
    rows.sort(
        key=lambda r: (
            allowed[(r["course_id"], r["version_id"])] != "instructor",
            r["page"] is None,
            r["page"] or 0,
            r["id"],
        )
    )
    return {
        c.id: [r["id"] for r in rows if r["id"] in c.evidenceIds][:4] for c in concepts
    }


def recheck_jobs(course_id):
    accepted, removed = set(), set()
    for job in EngineJob.objects.filter(
        course_id=course_id, kind="question_draft", status="completed"
    ):
        checked = question_draft_result(job)
        accepted.update(checked["accepted"])
        removed.update(row["id"] for row in checked["removed"])
    return accepted, removed


def unapproved_drafts(repo, course_id):
    items = {item.id for item in repo.list_items(course_id)}
    return [
        p.id
        for p in repo.list_knowledge_proposals(course_id, "pending")
        if p.data.kind == "question-bank" and f"item-{p.id}" not in items
    ]


def auto_approve_drafts(course_id):
    """No manual review: approve every draft that passes Django's checkItem re-run.
    Idempotent, skipped while another request runs it, and never raises."""
    try:
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT pg_try_advisory_xact_lock(hashtext(%s))",
                    [f"{require_tenant_id()}:{course_id}:auto-drafts"],
                )
                if not cursor.fetchone()[0]:
                    return 0
            repo = RecordRepository()
            waiting = unapproved_drafts(repo, course_id)
            if not waiting:
                return 0
            accepted, _ = recheck_jobs(course_id)  # D34: failing drafts are removed here
            approved = 0
            for record_id in waiting:
                if record_id not in accepted:
                    continue
                try:
                    with transaction.atomic():  # one bad draft does not block the others
                        if repo.approve_question_draft(course_id, record_id) is None:
                            continue
                        audit(
                            None,
                            "staff.question_draft_auto_approved",
                            "item",
                            audit_id(f"course:{course_id}:draft:{record_id}"),
                        )
                except Exception as error:
                    logger.warning(
                        "automatic approval of a question draft failed: %s",
                        type(error).__name__,
                    )
                    continue
                approved += 1
            return approved
    except Exception as error:  # never fail the read that triggered this
        logger.warning(
            "automatic question approval failed for course %s: %s",
            course_id,
            type(error).__name__,
        )
        return 0


def bank_summary(account, course_id):
    require_course(account, course_id)
    auto_approve_drafts(course_id)
    recheck_jobs(course_id)
    repo = RecordRepository()
    concepts = local_concepts(repo, course_id)
    items = repo.list_items(course_id)
    approved_ids = {i.id for i in items if i.data.approved}
    settings = settings_for(repo, course_id)
    return {
        "settings": {
            "kinds": settings["kinds"],
            "difficulty": settings["difficulty"],
            "per_concept": settings["perConcept"],
            "style_notes": settings["styleNotes"],
            "exemplars": settings["exemplars"],
        },
        "coverage": {
            "objectives_total": len(concepts),
            "objectives_measurable": len(
                {i.data.conceptId for i in items if i.data.approved}
                & {c.id for c in concepts}
            ),
            "drafts_pending": sum(
                p.data.kind == "question-bank" and f"item-{p.id}" not in approved_ids
                for p in repo.list_knowledge_proposals(course_id, "pending")
            ),
            "items_approved": sum(i.data.approved for i in items),
        },
    }


def draft_projection(record_id, raw, status):
    """Explicit reviewer response; never reuse this projection for students."""
    return {
        "id": record_id,
        "objective_id": raw["objectiveId"],
        "kind": raw["kind"],
        "difficulty": raw["difficulty"],
        "status": status,
        "stem": raw["stem"],
        "options": raw["options"],
        "key": raw["key"],
    }


def list_drafts(account, course_id, status=None):
    require_course(account, course_id, review=True)
    auto_approve_drafts(course_id)
    accepted, _ = recheck_jobs(course_id)
    repo = RecordRepository()
    items = {item.id: item for item in repo.list_items(course_id)}
    seen, rows = set(), []
    for proposal in repo.list_knowledge_proposals(course_id):
        if proposal.data.kind != "question-bank":
            continue
        item_id = f"item-{proposal.id}"
        item = items.get(item_id)
        if item is not None and item.data.approved:
            raw, state = to_json(item.data), "approved"
            seen.add(item_id)
        elif proposal.id in accepted and proposal.data.status in {
            "pending",
            "approved",
            "rejected",
        }:
            raw = proposal.data.item
            state = (
                "draft" if proposal.data.status == "pending" else proposal.data.status
            )
        else:
            continue
        if raw["kind"] in {"choice", "critique", "transfer"} and (
            status is None or state == status
        ):
            rows.append(
                (
                    proposal.created_at,
                    proposal.id,
                    draft_projection(proposal.id, raw, state),
                )
            )
    for item in items.values():
        if (
            item.id in seen
            or not item.data.approved
            or item.data.kind not in {"choice", "critique", "transfer"}
        ):
            continue
        if status is None or status == "approved":
            rows.append(
                (
                    item.created_at,
                    item.id,
                    draft_projection(item.id, to_json(item.data), "approved"),
                )
            )
    return [row for _, _, row in sorted(rows, key=lambda entry: (entry[0], entry[1]))]


def allocate(weights, total):
    """Reference largest-remainder allocation; ties keep declared key order."""
    positive = {key: value for key, value in weights.items() if value > 0}
    weight_sum = sum(positive.values())
    if not weight_sum:
        raise BankConflict("Question-bank weights must include a positive weight.")
    counts = {key: value * total // weight_sum for key, value in positive.items()}
    remainder = sorted(positive, key=lambda key: -(positive[key] * total % weight_sum))
    for key in remainder[: total - sum(counts.values())]:
        counts[key] += 1
    return [key for key, count in counts.items() for _ in range(count)]


def job_projection(job):
    return {
        "id": str(job.pk),
        "kind": job.kind,
        "status": job.status,
        "result": None,
        "error_code": job.error_code,
        "created_at": job.created_at,
        "completed_at": job.completed_at,
    }


@transaction.atomic
def start_drafts(account, course_id, data, idempotency_key):
    require_course(account, course_id, review=True)
    if idempotency_key:
        existing = EngineJob.objects.filter(
            course_id=course_id,
            idempotency_key=idempotency_key,
            status__in=IN_FLIGHT,
        ).first()
        if existing:
            if (
                existing.kind != "question_draft"
                or existing.requested_by != account.ref_user_id
            ):
                raise BankConflict("Idempotency key is already in use.")
            return job_projection(existing)
    repo = RecordRepository()
    # D38: requests name bank objectives `c:<concept_id>`; the engine gets concept ids, never a
    # catalog objective id (the hand-seeded demo graph uses those, so it cannot be drafted from).
    catalog = catalog_objective_ids(repo.list_objectives(course_id))
    concepts = [
        c
        for c in local_concepts(repo, course_id)
        if not is_catalog_objective(c.id, catalog)
    ]
    requested = list(
        dict.fromkeys(concept_id(o) for o in data.get("objective_ids", []))
    )
    known = {c.id for c in concepts}
    if None in requested or set(requested) - known:
        raise Http404
    items = repo.list_items(course_id)
    covered = {i.data.conceptId for i in items}
    for proposal in repo.list_knowledge_proposals(course_id):
        if proposal.data.kind == "question-bank" and proposal.data.status in {
            "pending",
            "approved",
        }:
            covered.add((proposal.data.item or {}).get("conceptId"))
    if requested:
        selected = [c for key in requested for c in concepts if c.id == key]
    else:
        selected = [
            c for c in concepts if c.id not in covered and c.id not in data["skip"]
        ][:1]
    evidence = evidence_for(repo, course_id, selected)
    if not selected or any(not evidence[c.id] for c in selected):
        raise BankConflict
    settings = settings_for(repo, course_id)
    kinds = allocate(settings["kinds"], settings["perConcept"])
    levels = allocate(settings["difficulty"], settings["perConcept"])
    offsets = Counter(i.data.conceptId for i in items)
    plan = [
        {
            "objective_id": c.id,
            "kind": kind,
            "difficulty": levels[(index + offsets[c.id]) % len(levels)],
        }
        for c in selected
        for index, kind in enumerate(kinds)
    ]
    # generateBank reads stored settings; pin D18 defaults before the engine sees them.
    repo.save_qb_settings(course_id, settings)
    job = enqueue(
        kind="question_draft",
        course_id=course_id,
        requested_by=account.ref_user_id,
        payload={
            "objective_ids": [c.id for c in selected],
            "settings": settings,
            "plan": plan,
            "evidence_ids": list(
                dict.fromkeys(eid for c in selected for eid in evidence[c.id])
            ),
        },
        idempotency_key=idempotency_key,
    )
    audit(account, "staff.question_drafts_started", "engine_job", audit_id(job.pk))
    return job_projection(job)


@transaction.atomic
def review_drafts(account, course_id, data):
    require_course(account, course_id, review=True)
    repo = RecordRepository()
    ids = list(dict.fromkeys(data["ids"]))
    proposals = {
        p.id: p
        for p in repo.list_knowledge_proposals(course_id)
        if p.data.kind == "question-bank"
    }
    if any(record_id not in proposals for record_id in ids):
        raise Http404
    accepted, removed = recheck_jobs(course_id)
    reviewed = 0
    for record_id in ids:
        if record_id in removed:
            audit(
                account,
                "staff.question_draft_invalid",
                "item",
                audit_id(f"course:{course_id}:draft:{record_id}"),
            )
            continue  # D34: failing drafts are removed, never approved.
        if record_id not in accepted:
            raise BankConflict("Draft has not passed validation.")
        if data["decision"] == "approve":
            if repo.approve_question_draft(course_id, record_id) is None:
                raise Http404
        else:
            if repo.get_item(course_id, f"item-{record_id}") is not None:
                raise BankConflict("Only unapproved drafts can be rejected.")
            if not repo.remove_question_draft(course_id, record_id):
                raise Http404
        action = "approved" if data["decision"] == "approve" else "rejected"
        audit(
            account,
            f"staff.question_draft_{action}",
            "item",
            audit_id(f"course:{course_id}:draft:{record_id}"),
        )
        reviewed += 1
    return {
        "approved": reviewed if data["decision"] == "approve" else 0,
        "rejected": reviewed if data["decision"] == "reject" else 0,
    }
