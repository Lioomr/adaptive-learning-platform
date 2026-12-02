"""No manual review: graph publication and question approval run on reads, students included.
Every automatic step is idempotent, skips while another request runs it, and never fails a read."""

import json

import psycopg
import pytest
from django.db import connection

from apps.accounts.models import Account, AuditEvent
from apps.core.middleware import tenant_context
from apps.courses.tests.conftest import create_ref_actor
from apps.jobs.models import EngineJob
from apps.knowledge import auto
from apps.knowledge.ids import edge_id
from apps.learning.tests.test_api import seed_learning, student  # noqa: F401
from apps.reference.models import RefRecord
from apps.reference.records import RecordRepository
from apps.staff.tests.test_api import client

pytestmark = pytest.mark.django_db
COURSE = "L06"
BIL = {"ar": "ع", "en": "Concept"}
REASON = {"ar": "سبب", "en": "Reason"}


def sql(statement, params=()):
    with tenant_context(), connection.cursor() as cursor:
        cursor.execute(statement, params)


@pytest.fixture
def course(student):  # noqa: F811
    seed_learning(student)
    sql("INSERT INTO material_versions (tenant_id, id, course_id, source_key, title, role, hash, rights, status) "
        "VALUES ('notch', 'mv-auto', %s, 'LECTURE-AUTOAUTOAUTO', 'Lecture', 'instructor', 'h-auto', %s, 'published')",
        [COURSE, json.dumps({"sendToModel": True, "displayExcerpt": True})])
    for chunk, page in (("ev-a", 1), ("ev-b", 2), ("e1", 3)):
        sql("INSERT INTO evidence_chunks (tenant_id, id, version_id, course_id, page, text_content, status) "
            "VALUES ('notch', %s, 'mv-auto', %s, %s, 'Evidence text long enough.', 'approved')", [chunk, COURSE, page])
    with tenant_context():
        create_ref_actor("auto-instructor", "instructor", course_id=COURSE, can_review=True, can_publish=True)
    instructor = Account.objects.create_user("auto-instructor@example.test", ref_user_id="auto-instructor")
    return student, client(instructor)


def concept(cid, evidence):
    return {"id": cid, "label": BIL, "evidenceIds": evidence}


def edge(src, dst, evidence=("ev-a",)):
    return {"from": src, "to": dst, "type": "prerequisite", "reason": REASON, "evidenceIds": list(evidence)}


def extraction(record_id, concepts, edges):
    extracted = {"concepts": concepts, "edges": edges}
    data = {"kind": "prerequisite-extraction", "status": "pending", "graph": extracted, "extracted": extracted,
            "evidenceIds": ["ev-a", "ev-b"], "lectureConceptIds": [c["id"] for c in concepts]}
    sql("INSERT INTO records (tenant_id, id, kind, course_id, data) VALUES ('notch', %s, 'knowledge_proposal', %s, %s::jsonb)",
        [record_id, COURSE, json.dumps(data)])


def proposal(record_id):
    with tenant_context():
        return RefRecord.objects.get(kind="knowledge_proposal", course_id=COURSE, id=record_id).data


def releases():
    with tenant_context():
        return RefRecord.objects.filter(kind="graph_release", course_id=COURSE).count()


def test_student_graph_read_accepts_and_publishes_the_extraction_once(course):
    learner, _ = course
    extraction("p-ok", [concept("A", ["ev-a"]), concept("B", ["ev-b"])], [edge("A", "B")])
    before = releases()
    response = learner.get(f"/api/v1/courses/{COURSE}/graph")
    assert response.status_code == 200, response.data
    assert {c["id"] for c in response.data["concepts"]} == {"A", "B"}
    assert [(e["from"], e["to"], e["type"]) for e in response.data["edges"]] == [("A", "B", "prerequisite")]
    stored = proposal("p-ok")
    assert stored["status"] == "published" and stored["autoAccepted"] is True and stored["reviewedBy"] is None
    assert [e["proposalEdgeId"] for e in stored["graph"]["edges"]] == [edge_id("A", "B")]
    assert releases() == before + 1
    # Idempotent: further reads, by anyone, publish nothing new.
    assert learner.get(f"/api/v1/courses/{COURSE}/graph").status_code == 200
    assert learner.get(f"/api/v1/courses/{COURSE}/path").status_code == 200
    assert releases() == before + 1
    actions = set(AuditEvent.objects.filter(actor=None).values_list("action", flat=True))
    assert {"knowledge.edges_auto_accepted", "knowledge.graph_auto_published"} <= actions


@pytest.mark.parametrize("edges,concepts,reason", [
    ([edge("A", "B"), edge("B", "A")], [concept("A", ["ev-a"]), concept("B", ["ev-b"])], "cycle"),
    ([edge("A", "B")], [concept("A", ["ev-a"]), concept("B", [])], "needs evidence"),
])
def test_graph_that_fails_a_check_is_not_published_and_the_instructor_sees_why(course, edges, concepts, reason):
    learner, instructor = course
    extraction("p-bad", concepts, edges)
    before = releases()
    response = learner.get(f"/api/v1/courses/{COURSE}/graph")
    assert response.status_code == 200  # the earlier release is still served
    assert {c["id"] for c in response.data["concepts"]} == {"c1"}
    assert releases() == before
    assert proposal("p-bad")["status"] != "published"
    shown = instructor.get(f"/api/v1/courses/{COURSE}/knowledge/proposal")
    assert shown.status_code == 200
    assert shown.data["proposal_id"] == "p-bad" and reason in shown.data["publish_error"]


def test_a_failing_automatic_step_never_fails_the_read(course, monkeypatch):
    learner, instructor = course
    extraction("p-ok", [concept("A", ["ev-a"]), concept("B", ["ev-b"])], [edge("A", "B")])

    def broken(*args, **kwargs):
        raise RuntimeError("database went away")

    monkeypatch.setattr(auto, "publish_release", broken)
    monkeypatch.setattr("apps.staff.bank.recheck_jobs", broken)
    assert learner.get(f"/api/v1/courses/{COURSE}/graph").status_code == 200
    assert learner.post(f"/api/v1/courses/{COURSE}/practice/next", {}, format="json").status_code == 200
    shown = instructor.get(f"/api/v1/courses/{COURSE}/knowledge/proposal")
    assert shown.status_code == 200 and shown.data["publish_error"] == auto.FAILED
    assert proposal("p-ok")["status"] == "pending"  # the savepoint rolled the acceptance back


def test_a_request_that_finds_the_step_running_skips_it(course):
    extraction("p-ok", [concept("A", ["ev-a"]), concept("B", ["ev-b"])], [edge("A", "B")])
    params = connection.get_connection_params()
    other = psycopg.connect(host=params.get("host"), port=params.get("port"), dbname=params["dbname"],
                            user=params["user"], password=params.get("password"), autocommit=True)
    try:
        with tenant_context(), connection.cursor() as cursor:
            cursor.execute("SELECT current_setting('app.tenant_id')")
            key = f"{cursor.fetchone()[0]}:{COURSE}:auto-graph"
        other.execute("SELECT pg_advisory_lock(hashtext(%s))", [key])
        with tenant_context():
            assert auto.auto_publish_graph(COURSE) is None
        assert proposal("p-ok")["status"] == "pending"
    finally:
        other.close()
    with tenant_context():
        assert auto.auto_publish_graph(COURSE) is None
    assert proposal("p-ok")["status"] == "published"


def draft(record_id, **item):
    item = {"kind": "choice", "difficulty": "easy", "stem": BIL, "options": [{"id": "a", "label": BIL}, {"id": "b", "label": BIL}],
            "key": "a", "feedback": BIL, "rubric": BIL, "evidenceIds": ["e1"], "objectiveId": "obj:1", "conceptId": "c1",
            "familyId": f"family:{record_id}", "hints": [BIL], "approved": False, **item}
    data = {"kind": "question-bank", "status": "pending", "item": item,
            "settings": {"kind": item["kind"], "difficulty": item["difficulty"]}}
    sql("INSERT INTO records (tenant_id, id, kind, course_id, data) VALUES ('notch', %s, 'knowledge_proposal', %s, %s::jsonb)",
        [record_id, COURSE, json.dumps(data)])
    return {"id": record_id, "objective_id": "c1", "kind": "choice", "difficulty": "easy"}


def test_student_practice_read_approves_checked_drafts_and_drops_failing_ones(course):
    learner, _ = course
    good, bad = draft("qd-good"), draft("qd-bad", evidenceIds=["not-approved"])
    EngineJob.objects.create(kind="question_draft", course_id=COURSE, requested_by="auto-instructor",
                             payload={}, status="completed", idempotency_key="auto-drafts-test",
                             result={"items": [good, bad], "dropped": [], "tokens": 0})
    assert learner.post(f"/api/v1/courses/{COURSE}/practice/next", {}, format="json").status_code == 200
    with tenant_context():
        repo = RecordRepository()
        item = repo.get_item(COURSE, "item-qd-good")
        assert item is not None and item.data.approved is True
        assert repo.get_item(COURSE, "item-qd-bad") is None
        assert not RefRecord.objects.filter(kind="knowledge_proposal", id="qd-bad").exists()
    assert AuditEvent.objects.filter(actor=None, action="staff.question_draft_auto_approved").count() == 1
    # Idempotent on the next read.
    assert learner.post(f"/api/v1/courses/{COURSE}/practice/next", {}, format="json").status_code == 200
    assert AuditEvent.objects.filter(actor=None, action="staff.question_draft_auto_approved").count() == 1


def test_backfill_command_approves_pending_pages_once_and_keeps_unreadable_pages_out(course):
    from io import StringIO

    from django.core.management import call_command

    sql("INSERT INTO material_versions (tenant_id, id, course_id, source_key, title, role, hash, rights, status) "
        "VALUES ('notch', 'mv-old', %s, 'LECTURE-OLDOLDOLDOLD', 'Old', 'instructor', 'h-old', %s, 'pending')",
        [COURSE, json.dumps({"sendToModel": False, "displayExcerpt": False})])
    for chunk, status in (("old-1", "pending"), ("old-2", "pending"), ("old-3", "quarantined")):
        sql("INSERT INTO evidence_chunks (tenant_id, id, version_id, course_id, page, text_content, status) "
            "VALUES ('notch', %s, 'mv-old', %s, 1, 'Old page text.', %s)", [chunk, COURSE, status])
    out = StringIO()
    call_command("approve_pending_materials", stdout=out)
    assert "Approved 2 pages in 1 materials." in out.getvalue()
    with tenant_context(), connection.cursor() as cursor:
        cursor.execute("SELECT id, status FROM evidence_chunks WHERE version_id = 'mv-old' ORDER BY id")
        assert cursor.fetchall() == [("old-1", "approved"), ("old-2", "approved"), ("old-3", "quarantined")]
        cursor.execute("SELECT status, rights FROM material_versions WHERE id = 'mv-old'")
        status, rights = cursor.fetchone()
        rights = json.loads(rights) if isinstance(rights, str) else rights
        assert status == "published" and rights["sendToModel"] is True and rights["displayExcerpt"] is True
    again = StringIO()
    call_command("approve_pending_materials", stdout=again)
    assert "Approved 0 pages in 0 materials." in again.getvalue()
