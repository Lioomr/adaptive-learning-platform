"""Tests for management command import_reference_course CET351 (D6, D18, D23)."""

from io import StringIO

import pytest
from django.core.management import CommandError, call_command

from apps.reference.models import RefEvidenceChunk, RefMaterialVersion, RefRecord
from apps.reference.records import RecordRepository

pytestmark = pytest.mark.django_db

EXPECTED_OBJECTIVES = [
    ("recall.calculate", "حساب الاستدعاء", "Calculate recall", "recall"),
    ("metric.choose", "اختيار المقياس", "Choose a metric", "recall"),
    ("metric.justify", "تبرير الاختيار", "Justify the metric", "recall"),
    ("solution.review", "مراجعة خطوات الحل", "Review a solution", "recall"),
    ("gradient.transfer", "نقل فهم المشتقة", "Transfer derivative knowledge", "gradient"),
]


def test_import_reference_course_cet351_loads_only_course_and_objectives_idempotently(tenant_ctx):
    repo = RecordRepository()
    out = StringIO()

    call_command("import_reference_course", "CET351", stdout=out)
    first_output = out.getvalue()

    course = repo.get_course("CET351")
    assert course is not None
    assert course.data.code == "CET351"
    assert course.data.majorId is None
    assert course.data.openEnrollment is True
    assert course.data.title.ar == "تعلّم الآلة"
    assert course.data.title.en == "Machine Learning"
    assert course.data.extra["fixture"] is True

    objectives = repo.list_objectives("CET351")
    assert len(objectives) == 5
    actual = [
        (o.data.objectiveId, o.data.title.ar, o.data.title.en, o.data.conceptId)
        for o in objectives
    ]
    assert actual == EXPECTED_OBJECTIVES
    assert all(o.data.fixture is True for o in objectives)

    # Ruling 2: no invented faculty/major, no items/sessions/assignments, no pilot materials.
    assert repo.list_faculties() == []
    assert repo.list_majors() == []
    assert repo.list_items("CET351") == []
    assert set(RefRecord.objects.values_list("kind", flat=True)) == {"course", "objective"}
    assert RefMaterialVersion.objects.count() == 0
    assert RefEvidenceChunk.objects.count() == 0

    # Output clearly explains what was skipped and why.
    assert "CET351" in first_output
    assert "item" in first_output.lower()
    assert "pilot" in first_output.lower()

    # Idempotency: assigning CET351 to a major and re-running keeps majorId and creates no duplicates.
    repo.create_faculty("faculty:real", {"name": {"ar": "هندسة", "en": "Engineering"}})
    repo.create_major(
        "major:real", {"name": {"ar": "حاسبات", "en": "Computing"}, "facultyId": "faculty:real"}
    )
    repo.update_course(
        "CET351",
        {
            "code": "CET351",
            "title": {"ar": "تعلّم الآلة", "en": "Machine Learning"},
            "majorId": "major:real",
            "openEnrollment": True,
        },
    )

    out2 = StringIO()
    call_command("import_reference_course", "CET351", stdout=out2)
    assert repo.get_course("CET351").data.majorId == "major:real"
    assert len(repo.list_objectives("CET351")) == 5
    assert len(repo.list_courses()) == 1


def test_import_reference_course_rejects_unknown_course_code(tenant_ctx):
    with pytest.raises(CommandError, match="Unsupported reference course"):
        call_command("import_reference_course", "UNKNOWN999")
