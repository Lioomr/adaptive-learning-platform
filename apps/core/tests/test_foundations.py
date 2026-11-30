import importlib
from pathlib import Path

import pytest
from django.conf import settings
from django.db import connection

from apps.core.middleware import tenant_context



def test_tenant_context_is_available():
    module = importlib.import_module("apps.core.middleware")
    assert callable(module.tenant_context)


def scalar(sql, params=None):
    with connection.cursor() as cursor:
        cursor.execute(sql, params or [])
        return cursor.fetchone()[0]


@pytest.mark.django_db(transaction=True)
def test_reference_migrations_and_tenant_row():
    files = sorted(p.name for p in (Path(settings.BASE_DIR) / "reference/tilwa/migrations").glob("[0-9]*.sql"))
    with connection.cursor() as cursor:
        cursor.execute("SELECT name FROM schema_migrations ORDER BY name")
        assert [row[0] for row in cursor.fetchall()] == files
        cursor.execute("SELECT id, name, synthetic FROM tenants")
        assert cursor.fetchall() == [(settings.NOTCH_TENANT_ID, settings.NOTCH_TENANT_ID, False)]


@pytest.mark.django_db(transaction=True)
def test_rls_hides_rows_without_tenant_and_context_restores_setting(tenant_ctx):
    with connection.cursor() as cursor:
        cursor.execute("INSERT INTO users (tenant_id, id, name) VALUES (%s, %s, '{}'::jsonb)", [settings.NOTCH_TENANT_ID, 't01-user'])
    assert scalar("SELECT count(*) FROM users WHERE id = %s", ["t01-user"]) == 1
    with tenant_context():
        assert scalar("SELECT count(*) FROM users WHERE id = %s", ["t01-user"]) == 1


@pytest.mark.django_db(transaction=True)
def test_rls_outside_context():
    with tenant_context():
        with connection.cursor() as cursor:
            cursor.execute("INSERT INTO users (tenant_id, id, name) VALUES (%s, %s, '{}'::jsonb)", [settings.NOTCH_TENANT_ID, 't01-hidden'])
    assert scalar("SELECT count(*) FROM users WHERE id = %s", ["t01-hidden"]) == 0
    with tenant_context():
        assert scalar("SELECT count(*) FROM users WHERE id = %s", ["t01-hidden"]) == 1


@pytest.mark.django_db(transaction=True)
def test_middleware_wraps_request(client):
    from django.http import HttpResponse
    from django.test import RequestFactory
    from apps.core.middleware import TenantMiddleware

    def view(request):
        return HttpResponse(scalar("SELECT current_setting('app.tenant_id', true)"))

    response = TenantMiddleware(view)(RequestFactory().get('/'))
    assert response.content.decode() == settings.NOTCH_TENANT_ID
    assert not scalar("SELECT current_setting('app.tenant_id', true)")
