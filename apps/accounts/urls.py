from django.urls import path

from .admin_api import AdminInstructorsView, AdminLoginView, AdminLogoutView, AdminMeView, AdminStudentsView
from .api import (
    ConsentView,
    CsrfView,
    LoginView,
    LogoutView,
    MeView,
    MyDataView,
    PreferencesView,
)

urlpatterns = [
    path("admin/auth/login", AdminLoginView.as_view(), name="admin-auth-login"),
    path("admin/auth/logout", AdminLogoutView.as_view(), name="admin-auth-logout"),
    path("admin/me", AdminMeView.as_view(), name="admin-me"),
    path("admin/students", AdminStudentsView.as_view(), name="admin-students"),
    path("admin/instructors", AdminInstructorsView.as_view(), name="admin-instructors"),
    path("auth/csrf", CsrfView.as_view(), name="auth-csrf"),
    path("auth/login", LoginView.as_view(), name="auth-login"),
    path("auth/logout", LogoutView.as_view(), name="auth-logout"),
    path("me", MeView.as_view(), name="me"),
    path("me/preferences", PreferencesView.as_view(), name="me-preferences"),
    path("me/data", MyDataView.as_view(), name="me-data"),
    path("consent", ConsentView.as_view(), name="consent"),
]
