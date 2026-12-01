"""D43(4): the instructor dashboard shows out-of-scope tutor questions as numbers only."""

from datetime import timedelta

import pytest
from django.utils import timezone

from apps.learning.models import ScopeMissCounter

from .test_api import ROOT, actors, client  # noqa: F401  (pytest fixture)

pytestmark = pytest.mark.django_db


def test_dashboard_reports_scope_misses_for_the_course_only(actors):  # noqa: F811
    today = timezone.now().date()
    ScopeMissCounter.objects.create(course_id="C1", objective_id=None, day=today, count=2)
    ScopeMissCounter.objects.create(course_id="C1", objective_id="obj:1", day=today - timedelta(days=6), count=3)
    ScopeMissCounter.objects.create(course_id="C1", objective_id=None, day=today - timedelta(days=7), count=5)
    ScopeMissCounter.objects.create(course_id="C2", objective_id=None, day=today, count=11)
    response = client(actors["instructor"]).get(ROOT + "courses/C1/dashboard")
    assert response.status_code == 200
    assert response.data["scope_misses"] == {"total": 10, "last_7_days": 5}


def test_dashboard_scope_misses_are_zero_without_rows(actors):  # noqa: F811
    response = client(actors["instructor"]).get(ROOT + "courses/C1/dashboard")
    assert response.data["scope_misses"] == {"total": 0, "last_7_days": 0}


def test_scope_misses_are_hidden_from_other_roles(actors):  # noqa: F811
    for role in ("assigned", "advisor", "other_instructor"):
        assert client(actors[role]).get(ROOT + "courses/C1/dashboard").status_code in (403, 404)
