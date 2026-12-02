"""Automatic graph publication and question approval (no manual review step).

Imports and builds finish in the engine, so Django finishes the job on the next read of the
course by anyone who can see it (instructor or student). Each step is:
- idempotent: it only acts on proposals that are still pending or approved;
- serialised per course: a second request that arrives meanwhile skips instead of waiting;
- isolated: it runs in a savepoint and never raises, so a read request cannot fail because of it.
The technical checks stay: a cycle or a concept without approved evidence is never published.
"""

import logging

from django.db import connection, transaction
from rest_framework.exceptions import APIException

from apps.accounts.services import audit
from apps.reference.managers import require_tenant_id
from apps.reference.models import RefRecord
from apps.staff.services import audit_id

from .ids import edge_id
from .services import PREREQUISITE_KIND, publish_release, review_proposal

logger = logging.getLogger(__name__)
FAILED = "The graph could not be published automatically."


def claim(course_id, step):
    """Per-course, per-step transaction lock; False when another request holds it."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_try_advisory_xact_lock(hashtext(%s))",
                       [f"{require_tenant_id()}:{course_id}:auto-{step}"])
        return cursor.fetchone()[0]


def reason(error):
    detail = getattr(error, "detail", None)
    if isinstance(detail, dict):
        detail = next(iter(detail.values()), None)
    if isinstance(detail, list):
        detail = detail[0] if detail else None
    return str(detail) if detail else FAILED


def accept_all(source):
    ids = dict.fromkeys(edge_id(e["from"], e["to"]) for e in source.get("edges", []))
    return [{"id": identity} for identity in ids]


def auto_publish_graph(course_id):
    """Accept every pending extraction, then publish all approved ones. Returns why the graph
    could not be published (shown to the instructor), or None."""
    try:
        with transaction.atomic():
            if not claim(course_id, "graph"):
                return None
            problem = None
            pending = (RefRecord.objects.select_for_update()
                       .filter(kind="knowledge_proposal", course_id=course_id,
                               data__kind=PREREQUISITE_KIND, data__status="pending")
                       .order_by("created_at", "id"))
            for row in pending:
                source = row.data.get("extracted")
                if not source:
                    continue
                try:
                    with transaction.atomic():
                        review_proposal(course_id, row, {"proposal_id": row.id, "accept": accept_all(source)}, None)
                        audit(None, "knowledge.edges_auto_accepted", "course",
                              audit_id(f"course:{course_id}:proposal:{row.id}"))
                except APIException as error:
                    problem = problem or reason(error)
            if not RefRecord.objects.filter(kind="knowledge_proposal", course_id=course_id,
                                            data__kind=PREREQUISITE_KIND, data__status="approved").exists():
                return problem
            try:
                with transaction.atomic():
                    release = publish_release(course_id, None)
                    audit(None, "knowledge.graph_auto_published", "graph_release", audit_id(release.id))
            except APIException as error:
                return reason(error)
            return problem
    except Exception as error:  # never fail the read that triggered this
        logger.warning("automatic graph publication failed for course %s: %s", course_id, type(error).__name__)
        return FAILED


def finalize_course(course_id):
    """Run every automatic step for a course; never raises. Returns the graph problem, if any."""
    from apps.staff.bank import auto_approve_drafts

    problem = auto_publish_graph(course_id)
    auto_approve_drafts(course_id)
    return problem
