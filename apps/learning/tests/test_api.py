import pytest
from django.conf import settings
from rest_framework.test import APIClient

from apps.accounts.models import Account
from apps.core.middleware import tenant_context
from apps.reference.models import RefCourseAccess, RefMembership, RefUser
from apps.reference.records import RecordRepository

pytestmark = pytest.mark.django_db


@pytest.fixture
def student(settings):
    settings.ALLOWED_HOSTS = ["testserver"]
    with tenant_context():
        tenant = settings.NOTCH_TENANT_ID
        RefUser.objects.create(tenant_id=tenant, id="learn-student", name={})
        RefMembership.objects.create(tenant_id=tenant, user_id="learn-student", role="student", active=True)
        RefCourseAccess.objects.create(tenant_id=tenant, user_id="learn-student", course_id="L06", access_role="student", active=True)
        repo = RecordRepository()
        repo.create_course("L06", {"code": "L06", "title": {"ar": "Course", "en": "Course"}})
    account = Account.objects.create_user(university_email="learn@example.test", ref_user_id="learn-student")
    client = APIClient()
    client.force_authenticate(account)
    return client


def test_graph_requires_access_and_published_release(student):
    response = student.get("/api/v1/courses/L06/graph")
    assert response.status_code == 409
    assert response.data["error"]["code"] == "not_published"
    assert student.get("/api/v1/courses/other/graph").status_code == 404


def test_graph_returns_only_published_graph(student):
    with tenant_context():
        RecordRepository().create_graph_release("L06", "release:1", {
            "graph": {"concepts": [{"id": "c1", "label": {"ar": "Concept", "en": "Concept"}, "evidenceIds": []}], "edges": []},
            "publishedAt": "2026-11-30T00:00:00Z",
        })
    response = student.get("/api/v1/courses/L06/graph")
    assert response.status_code == 200
    assert response.data["release_id"] == "release:1"
    assert response.data["concepts"] == [{"id": "c1", "label": {"ar": "Concept", "en": "Concept"}, "evidence_ids": []}]
    assert response.data["edges"] == []


def seed_learning(student):
    from apps.accounts.services import accept_consent

    accept_consent(student.handler._force_user, "L06", settings.CONSENT_VERSION)
    with tenant_context():
        repo = RecordRepository()
        repo.create_objective("L06", "obj:1", {"objectiveId": "obj:1", "title": {"ar": "Objective", "en": "Objective"}, "conceptId": "c1"})
        repo.create_graph_release("L06", "release:1", {"graph": {"concepts": [{"id": "c1", "label": {"ar": "Concept", "en": "Concept"}, "evidenceIds": []}], "edges": []}})
        for item_id, approved in (("item:1", True), ("item:hidden", False)):
            repo.create_item("L06", item_id, {"kind": "choice", "difficulty": "easy", "stem": {"ar": "Prompt", "en": "Prompt"}, "options": [{"id": "a", "label": {"ar": "A", "en": "A"}}, {"id": "b", "label": {"ar": "B", "en": "B"}}], "key": "a", "feedback": {"ar": "Feedback", "en": "Feedback"}, "rubric": {"ar": "Rubric", "en": "Rubric"}, "evidenceIds": ["e1"], "objectiveId": "obj:1", "familyId": "family:1", "approved": approved, "hints": [{"ar": "Hint", "en": "Hint"}]})


def test_practice_attempt_idempotency_and_privacy(student):
    from apps.learning.models import Delivery, InteractionEvent, MasterySnapshot

    seed_learning(student)
    response = student.post("/api/v1/courses/L06/practice/next", {}, format="json")
    assert response.status_code == 200
    item = response.data
    assert item["item_id"] == "item:1"
    assert not {"key", "feedback", "is_correct", "hints"} & item.keys()
    data = {"delivery_id": item["delivery_id"], "client_sequence": 1, "selected_option_id": "a"}
    result = student.post("/api/v1/courses/L06/attempts", data, format="json")
    assert result.status_code == 200
    assert result.data["is_correct"] is True and result.data["duplicate"] is False
    repeat = student.post("/api/v1/courses/L06/attempts", data, format="json")
    assert repeat.status_code == 200 and repeat.data["duplicate"] is True
    assert repeat.data["event_id"] == result.data["event_id"]
    assert (Delivery.objects.count(), InteractionEvent.objects.count(), MasterySnapshot.objects.count()) == (1, 1, 1)
    assert student.post("/api/v1/courses/L06/attempts", {**data, "answer": "x"}, format="json").data["error"]["code"] == "forbidden_field"
    assert student.post("/api/v1/courses/L06/attempts", {**data, "selected_option_id": "b"}, format="json").data["error"]["code"] == "sequence_conflict"


def test_hint_sets_assisted_and_consent_is_required(student):
    assert student.post("/api/v1/courses/L06/hints", {"delivery_id": "00000000-0000-0000-0000-000000000000", "client_sequence": 1}, format="json").status_code == 409
    seed_learning(student)
    item = student.post("/api/v1/courses/L06/practice/next", {}, format="json").data
    hint = {"delivery_id": item["delivery_id"], "client_sequence": 1}
    response = student.post("/api/v1/courses/L06/hints", hint, format="json")
    assert response.status_code == 200
    from apps.learning.models import Delivery, InteractionEvent
    assert Delivery.objects.get(pk=item["delivery_id"]).assisted
    assert InteractionEvent.objects.get().event_type == "hint_requested"
    assert student.post("/api/v1/courses/L06/hints", hint, format="json").data["duplicate"] is True


def test_path_uses_published_graph_and_does_not_disclose_keys(student):
    seed_learning(student)
    response = student.get("/api/v1/courses/L06/path")
    assert response.status_code == 200
    assert response.data["next"]["next_objective_id"] == "obj:1"
    assert response.data["objectives"][0]["objective"]["id"] == "obj:1"
    assert "key" not in str(response.data)


def test_assisted_answers_do_not_increase_mastery(student):
    from apps.learning.models import MasterySnapshot

    seed_learning(student)
    item = student.post("/api/v1/courses/L06/practice/next", {}, format="json").data
    student.post("/api/v1/courses/L06/hints", {"delivery_id": item["delivery_id"], "client_sequence": 1}, format="json")
    result = student.post("/api/v1/courses/L06/attempts", {"delivery_id": item["delivery_id"], "client_sequence": 2, "selected_option_id": "a"}, format="json")
    assert result.status_code == 200
    assert MasterySnapshot.objects.get().mastery == 0.2


def test_hint_duplicate_returns_original_result(student):
    seed_learning(student)
    item = student.post("/api/v1/courses/L06/practice/next", {}, format="json").data
    payload = {"delivery_id": item["delivery_id"], "client_sequence": 1}
    first = student.post("/api/v1/courses/L06/hints", payload, format="json").data
    duplicate = student.post("/api/v1/courses/L06/hints", payload, format="json").data
    assert duplicate["hint"] == first["hint"]
    assert duplicate["hint_level"] == first["hint_level"]


def test_events_are_attached_to_open_learning_session(student):
    from apps.learning.models import InteractionEvent

    seed_learning(student)
    item = student.post("/api/v1/courses/L06/practice/next", {}, format="json").data
    student.post("/api/v1/courses/L06/hints", {"delivery_id": item["delivery_id"], "client_sequence": 1}, format="json")
    student.post("/api/v1/courses/L06/attempts", {"delivery_id": item["delivery_id"], "client_sequence": 2, "selected_option_id": "a"}, format="json")
    events = list(InteractionEvent.objects.order_by("client_sequence"))
    assert events[0].session_id and events[0].session_id == events[1].session_id


def test_instructor_can_read_taught_course_graph(student):
    with tenant_context():
        tenant = settings.NOTCH_TENANT_ID
        RefUser.objects.create(tenant_id=tenant, id="learn-instructor", name={})
        RefMembership.objects.create(tenant_id=tenant, user_id="learn-instructor", role="instructor", active=True)
        RefCourseAccess.objects.create(tenant_id=tenant, user_id="learn-instructor", course_id="L06", access_role="instructor", active=True)
        RecordRepository().create_graph_release("L06", "release:1", {"graph": {"concepts": [{"id": "c1", "label": {"ar": "Concept", "en": "Concept"}, "evidenceIds": []}], "edges": []}})
    instructor = Account.objects.create_user(university_email="instructor@example.test", ref_user_id="learn-instructor")
    client = APIClient()
    client.force_authenticate(instructor)
    assert client.get("/api/v1/courses/L06/graph").status_code == 200


def test_practice_does_not_serve_already_answered_family(student):
    seed_learning(student)
    item = student.post("/api/v1/courses/L06/practice/next", {}, format="json").data
    student.post("/api/v1/courses/L06/attempts", {"delivery_id": item["delivery_id"], "client_sequence": 1, "selected_option_id": "a"}, format="json")
    assert student.post("/api/v1/courses/L06/practice/next", {}, format="json").status_code == 404


def test_attempt_extra_fields_use_openapi_forbidden_field(student):
    seed_learning(student)
    item = student.post("/api/v1/courses/L06/practice/next", {}, format="json").data
    response = student.post("/api/v1/courses/L06/attempts", {"delivery_id": item["delivery_id"], "client_sequence": 1, "selected_option_id": "a", "extra": 1}, format="json")
    assert response.status_code == 400
    assert response.data["error"]["code"] == "forbidden_field"


def test_posttest_attempt_is_excluded_from_mastery(student):
    from apps.accounts.models import Learner
    from apps.learning.models import Delivery, MasterySnapshot

    seed_learning(student)
    learner = Learner.objects.get(account=student.handler._force_user, course_id="L06")
    delivery = Delivery.objects.create(learner=learner, item_id="item:1", family_id="family:1", objective_id="obj:1", difficulty="easy", context="posttest")
    response = student.post("/api/v1/courses/L06/attempts", {"delivery_id": str(delivery.pk), "client_sequence": 1, "selected_option_id": "a", "context": "posttest"}, format="json")
    assert response.status_code == 200
    assert MasterySnapshot.objects.get().mastery == 0.2


def test_me_data_erases_through_registered_hook(student):
    from apps.accounts.models import ConsentRecord, Learner
    from apps.learning.models import Delivery, InteractionEvent

    seed_learning(student)
    account = student.handler._force_user
    learner = Learner.objects.get(account=account, course_id="L06")
    item = student.post("/api/v1/courses/L06/practice/next", {}, format="json").data
    student.post("/api/v1/courses/L06/attempts", {"delivery_id": item["delivery_id"], "client_sequence": 1, "selected_option_id": "a"}, format="json")
    response = student.delete("/api/v1/me/data", {"confirm": True}, format="json")
    assert response.status_code == 204
    learner.refresh_from_db()
    assert learner.status == "erased" and learner.account_id is None
    assert ConsentRecord.objects.filter(learner=learner, status="withdrawn").exists()
    assert not Delivery.objects.filter(learner=learner).exists()
    assert not InteractionEvent.objects.filter(learner=learner).exists()


def test_unknown_option_is_a_validation_error_and_writes_nothing(student):
    from apps.learning.models import InteractionEvent

    seed_learning(student)
    item = student.post("/api/v1/courses/L06/practice/next", {}, format="json").data
    response = student.post("/api/v1/courses/L06/attempts", {"delivery_id": item["delivery_id"], "client_sequence": 1, "selected_option_id": "z"}, format="json")
    assert response.status_code == 400
    assert response.data["error"]["code"] == "validation_error"
    assert not InteractionEvent.objects.exists()


def test_practice_picks_closest_available_difficulty(student):
    seed_learning(student)
    with tenant_context():
        repo = RecordRepository()
        for item_id, difficulty in (("a-hard", "hard"), ("z-medium", "medium")):
            repo.create_item("L06", item_id, {"kind": "choice", "difficulty": difficulty, "stem": {"ar": "Prompt", "en": "Prompt"}, "options": [{"id": "a", "label": {"ar": "A", "en": "A"}}], "key": "a", "feedback": {"ar": "Feedback", "en": "Feedback"}, "rubric": {"ar": "Rubric", "en": "Rubric"}, "evidenceIds": ["e1"], "objectiveId": "obj:2", "familyId": item_id, "approved": True})
    response = student.post("/api/v1/courses/L06/practice/next", {"objective_id": "obj:2"}, format="json")
    assert response.status_code == 200
    assert response.data["item_id"] == "z-medium"


def test_practice_falls_back_to_fresh_item_when_routed_objective_exhausted(student):
    seed_learning(student)
    with tenant_context():
        RecordRepository().create_item("L06", "item:other", {"kind": "choice", "difficulty": "easy", "stem": {"ar": "Prompt", "en": "Prompt"}, "options": [{"id": "a", "label": {"ar": "A", "en": "A"}}], "key": "a", "feedback": {"ar": "Feedback", "en": "Feedback"}, "rubric": {"ar": "Rubric", "en": "Rubric"}, "evidenceIds": ["e1"], "objectiveId": "obj:2", "familyId": "family:2", "approved": True})
    item = student.post("/api/v1/courses/L06/practice/next", {}, format="json").data
    student.post("/api/v1/courses/L06/attempts", {"delivery_id": item["delivery_id"], "client_sequence": 1, "selected_option_id": "a"}, format="json")
    response = student.post("/api/v1/courses/L06/practice/next", {}, format="json")
    assert response.status_code == 200
    assert response.data["item_id"] == "item:other"
