from django.db import connection, models


class TenantContextError(RuntimeError):
    """Raised when a tenant-scoped table is queried outside a tenant context."""


class ReadOnlyError(NotImplementedError):
    """Raised when Django tries to write a table the engine or a trigger owns."""


def current_tenant_id() -> str:
    """The tenant bound to the open transaction, or an empty string when none is bound."""
    if not connection.in_atomic_block:
        return ""
    with connection.cursor() as cursor:
        cursor.execute("SELECT current_setting('app.tenant_id', true)")
        return cursor.fetchone()[0] or ""


def require_tenant_id() -> str:
    tenant_id = current_tenant_id()
    if not tenant_id:
        raise TenantContextError(
            "Reference tables need a tenant context: use apps.core.middleware.tenant_context()."
        )
    return tenant_id


class TenantManager(models.Manager):
    """Refuses to build a queryset outside a tenant context and pins it to that tenant."""

    def get_queryset(self):
        return super().get_queryset().filter(tenant_id=require_tenant_id())


class ReadOnlyQuerySet(models.QuerySet):
    def _refuse(self, *args, **kwargs):
        raise ReadOnlyError(f"{self.model.__name__} is read only for Django")

    create = bulk_create = bulk_update = update = delete = get_or_create = update_or_create = _refuse


class ReadOnlyTenantManager(TenantManager.from_queryset(ReadOnlyQuerySet)):
    pass
