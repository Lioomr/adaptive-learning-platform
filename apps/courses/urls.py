from django.urls import path

from .views import (
    CatalogCoursesView,
    CourseMajorView,
    CoursePrerequisitesView,
    CoursesView,
    EnrollView,
    FacultiesView,
    MajorsView,
    StudyMapView,
)

urlpatterns = [
    path("catalog/faculties", FacultiesView.as_view(), name="catalog-faculties"),
    path("catalog/majors", MajorsView.as_view(), name="catalog-majors"),
    path("catalog/majors/<str:majorId>/study-map", StudyMapView.as_view(), name="catalog-study-map"),
    path("catalog/courses", CatalogCoursesView.as_view(), name="catalog-courses"),
    path("courses", CoursesView.as_view(), name="courses"),
    path("courses/<str:courseId>/major", CourseMajorView.as_view(), name="course-major"),
    path(
        "courses/<str:courseId>/prerequisites",
        CoursePrerequisitesView.as_view(),
        name="course-prerequisites",
    ),
    path("courses/<str:courseId>/enroll", EnrollView.as_view(), name="course-enroll"),
]
