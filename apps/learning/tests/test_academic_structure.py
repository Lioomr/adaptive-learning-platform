"""Academic structure characterization (Person 2 handover, step 01).

Pins existing behaviour only, with no product change:
- two courses keep separate structures, and a course the student cannot access is a 404;
- practical sessions (labs, workshops, ...) are instructor material grouped by their own source and title;
- `part_of` (hierarchy) is not a prerequisite, and prerequisites are not hierarchy;
- a prerequisite cycle across two courses that share a concept identity is refused by the knowledge index;
- a release that is not published never reaches the student structure.
"""

import pytest
from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.accounts.services import accept_consent
from apps.core.middleware import tenant_context
from apps.learning.domain.prerequisites import prerequisite_walk, sub_concepts
from apps.learning.tests.test_learning_page import COURSE, ROOT, engine_rows, student  # noqa: F401
from apps.reference.models import RefCourseAccess, RefEvidenceChunk, RefMaterialVersion
from apps.reference.records import RecordRepository

pytestmark = pytest.mark.django_db
OTHER = "L13"
OTHER_ROOT = f"/api/v1/courses/{OTHER}/learning/"
BIL = {"ar": "ع", "en": "x"}


def graph(concepts, edges, published=True):
    data = {"graph": {
        "concepts": [{"id": cid, "label": {"ar": f"{cid}-ar", "en": cid}, "evidenceIds": evidence} for cid, evidence in concepts],
        "edges": [{"from": src, "to": dst, "type": kind, "reason": BIL} for src, dst, kind in edges],
    }}
    if published:
        data["publishedAt"] = "2026-12-01T00:00:00Z"
    return data


def top_nodes(structure):
    top = [node for lecture in structure["lectures"] for node in lecture["concepts"]] + structure["unassigned"]
    return {node["concept_id"]: node for node in top}


def concept_ids(structure):
    top = top_nodes(structure).values()
    return {node["concept_id"] for node in top} | {sub["concept_id"] for node in top for sub in node["sub_concepts"]}


@pytest.fixture
def other_course(student):  # noqa: F811
    """L13 shares concept identity T with L12 but has its own sub-concept, a lecture and a lab."""
    with tenant_context():
        repo = RecordRepository()
        repo.create_course(OTHER, {"code": OTHER, "title": {"ar": "Other", "en": "Other"}})
        repo.create_graph_release(OTHER, "release:13", graph(
            [("T", ["o-lec"]), ("Y", ["o-lab"]), ("W", ["o-lab"])],
            [("Y", "T", "part_of"), ("T", "W", "prerequisite")],
        ))
    engine_rows(
        (RefMaterialVersion, {"id": "mv-o-lec", "course_id": OTHER, "source_key": "O-LEC-1", "title": "Lecture 1", "role": "instructor", "hash": "o1", "created_at": timezone.now()}),
        (RefMaterialVersion, {"id": "mv-o-lab", "course_id": OTHER, "source_key": "O-LAB-1", "title": "Lab 1: Measurements", "role": "instructor", "hash": "o2", "created_at": timezone.now()}),
        (RefEvidenceChunk, {"id": "o-lec", "version_id": "mv-o-lec", "course_id": OTHER, "text_content": "x"}),
        (RefEvidenceChunk, {"id": "o-lab", "version_id": "mv-o-lab", "course_id": OTHER, "text_content": "x"}),
    )
    return student


def enroll_in_other(client):
    account = client.handler._force_user
    with tenant_context():
        RefCourseAccess.objects.create(tenant_id=settings.NOTCH_TENANT_ID, user_id=account.ref_user_id,
                                       course_id=OTHER, access_role="student", active=True)
    accept_consent(account, OTHER, settings.CONSENT_VERSION)


def test_two_courses_keep_separate_structures_and_unauthorized_course_is_404(other_course):
    assert other_course.get(OTHER_ROOT + "structure").status_code == 404
    own = other_course.get(ROOT + "structure").data
    assert own["release_id"] == "release:12"
    assert "Y" not in concept_ids(own) and "W" not in concept_ids(own)

    enroll_in_other(other_course)
    other = other_course.get(OTHER_ROOT + "structure")
    assert other.status_code == 200, other.data
    assert other.data["release_id"] == "release:13"
    assert concept_ids(other.data) == {"T", "Y", "W"}
    # The shared identity T keeps each course's own hierarchy: S under T in L12, Y under T in L13.
    assert [sub["concept_id"] for sub in top_nodes(other.data)["T"]["sub_concepts"]] == ["Y"]
    own = other_course.get(ROOT + "structure").data
    assert [sub["concept_id"] for sub in top_nodes(own)["T"]["sub_concepts"]] == ["S"]


def test_practical_session_material_is_grouped_by_its_own_source_and_title(other_course):
    enroll_in_other(other_course)
    data = other_course.get(OTHER_ROOT + "structure").data
    assert [(lecture["key"], lecture["title"]) for lecture in data["lectures"]] == [
        ("O-LAB-1", "Lab 1: Measurements"), ("O-LEC-1", "Lecture 1"),
    ]
    by_key = {lecture["key"]: [node["concept_id"] for node in lecture["concepts"]] for lecture in data["lectures"]}
    # Y cites the lab, but as a sub-concept of T it is shown under T's lecture, not as its own lab entry.
    assert by_key == {"O-LEC-1": ["T"], "O-LAB-1": ["W"]}


def test_hierarchy_and_prerequisites_are_separate_relations():
    edges = [("A", "T", "prerequisite"), ("S", "T", "part_of"), ("S2", "S", "part_of"), ("S", "U", "part_of"), ("P", "S", "prerequisite")]
    prerequisites = [(src, dst) for src, dst, kind in edges if kind == "prerequisite"]
    part_of = [(src, dst) for src, dst, kind in edges if kind == "part_of"]
    # A sub-concept is not a prerequisite of its parent, and a parent's prerequisite is not its child's.
    assert [step["concept_id"] for step in prerequisite_walk("T", prerequisites)] == ["A"]
    assert [step["concept_id"] for step in prerequisite_walk("S", prerequisites)] == ["P"]
    # Deeper chains flatten under the top-level ancestor; a second parent is ignored (first edge wins).
    assert sub_concepts(["T", "A", "S", "S2", "U", "P"], part_of) == {"T": ["S", "S2"], "A": [], "U": [], "P": []}
    # A part_of cycle has no top-level ancestor: each concept stays top level and appears once.
    assert sub_concepts(["X", "Y"], [("X", "Y"), ("Y", "X")]) == {"X": [], "Y": []}


def test_cross_course_prerequisite_cycle_is_refused_by_the_knowledge_index(student):  # noqa: F811
    with tenant_context():
        repo = RecordRepository()
        repo.create_course(OTHER, {"code": OTHER, "title": BIL})
        # A prerequisite on a concept identity shared with L12 is accepted when it closes no cycle.
        repo.create_graph_release(OTHER, "release:13", graph([("T", ["e1"]), ("W", ["e1"])], [("T", "W", "prerequisite")]))
        # L12 already publishes A -> T; T -> A in L13 closes a cycle through the shared identities.
        with pytest.raises(IntegrityError) as caught, transaction.atomic():
            repo.create_graph_release(OTHER, "release:13b", graph([("T", ["e1"]), ("A", ["e1"])], [("T", "A", "prerequisite")]))
        assert repo.latest_graph_release(OTHER).id == "release:13"
    assert caught.value.__cause__.diag.constraint_name == "km_prerequisite_acyclic"


def test_unpublished_release_never_reaches_the_structure(student):  # noqa: F811
    with tenant_context():
        RecordRepository().create_graph_release(COURSE, "release:draft", graph(
            [("T", ["e2"]), ("Hidden", ["e2"])], [("Hidden", "T", "part_of")], published=False,
        ))
    data = student.get(ROOT + "structure").data
    assert data["release_id"] == "release:12"
    assert "Hidden" not in concept_ids(data)
