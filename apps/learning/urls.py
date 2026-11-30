from django.urls import path

from .api import (
    AttemptView,
    ExamPlanView,
    GraphView,
    HintView,
    PathView,
    PracticeView,
    ResearchExportView,
    SessionCompleteView,
    SurveyView,
)

urlpatterns = [
    path("courses/<str:course_id>/exam-plan", ExamPlanView.as_view()),
    path("courses/<str:course_id>/survey", SurveyView.as_view()),
    path("courses/<str:course_id>/sessions/<uuid:session_id>/complete", SessionCompleteView.as_view()),
    path("courses/<str:course_id>/research-export", ResearchExportView.as_view()),
    path("courses/<str:course_id>/path", PathView.as_view(), name="learning-path"),
    path("courses/<str:course_id>/graph", GraphView.as_view(), name="learning-graph"),
    path("courses/<str:course_id>/practice/next", PracticeView.as_view(), name="learning-practice"),
    path("courses/<str:course_id>/attempts", AttemptView.as_view(), name="learning-attempt"),
    path("courses/<str:course_id>/hints", HintView.as_view(), name="learning-hint"),
]



