from django.urls import path

from .api import AttemptView, GraphView, HintView, PathView, PracticeView

urlpatterns = [
    path("courses/<str:course_id>/path", PathView.as_view(), name="learning-path"),
    path("courses/<str:course_id>/graph", GraphView.as_view(), name="learning-graph"),
    path("courses/<str:course_id>/practice/next", PracticeView.as_view(), name="learning-practice"),
    path("courses/<str:course_id>/attempts", AttemptView.as_view(), name="learning-attempt"),
    path("courses/<str:course_id>/hints", HintView.as_view(), name="learning-hint"),
]
