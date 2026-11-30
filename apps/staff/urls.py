from django.urls import path

from .views import (
    AdvisorCaseloadView,
    AdvisorNotesView,
    AdvisorStudentView,
    AnnouncementsView,
    CourseSettingsView,
    EvidencePageReviewView,
    InterventionsView,
    MaterialsView,
    OverridesView,
    OverrideView,
)

urlpatterns = [
    path(
        "courses/<str:courseId>/materials/<str:materialId>/pages/<str:pageId>/review",
        EvidencePageReviewView.as_view(),
        name="staff-evidence-page-review",
    ),
    path(
        "courses/<str:courseId>/materials",
        MaterialsView.as_view(),
        name="staff-materials",
    ),
    path(
        "advisor/students/<str:studentId>",
        AdvisorStudentView.as_view(),
        name="staff-advisor-student",
    ),
    path(
        "advisor/caseload", AdvisorCaseloadView.as_view(), name="staff-advisor-caseload"
    ),
    path(
        "courses/<str:courseId>/settings",
        CourseSettingsView.as_view(),
        name="staff-settings",
    ),
    path(
        "courses/<str:courseId>/announcements",
        AnnouncementsView.as_view(),
        name="staff-announcements",
    ),
    path(
        "courses/<str:courseId>/interventions",
        InterventionsView.as_view(),
        name="staff-interventions",
    ),
    path(
        "courses/<str:courseId>/overrides",
        OverridesView.as_view(),
        name="staff-overrides",
    ),
    path(
        "courses/<str:courseId>/overrides/<str:overrideId>",
        OverrideView.as_view(),
        name="staff-override",
    ),
    path(
        "advisor/students/<str:studentId>/notes",
        AdvisorNotesView.as_view(),
        name="staff-advisor-notes",
    ),
]
