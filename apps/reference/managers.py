from django.db import connection, models


class TenantContextError(RuntimeError):
    """Raised when a tenant-scoped table is queried outside a tenant context."""


class ReadOnlyError(NotImplementedError):
    """Raised when Django tries a write that the table's owner (engine, trigger, repository) reserves."""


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
    """Refuses to build a queryset outside a tenant context and pins it to that tenant.

    Every model sets Meta.base_manager_name = "objects", so Django's internal
    `_base_manager` is this guarded manager too, not an unguarded default.
    """

    def get_queryset(self):
        return super().get_queryset().filter(tenant_id=require_tenant_id())

    def raw(self, *args, **kwargs):
        # RawQuerySet cannot carry the tenant filter; row-level security still applies.
        require_tenant_id()
        return super().raw(*args, **kwargs)


def _refuse(self, *args, **kwargs):
    raise ReadOnlyError(f"{self.model.__name__}: this write is not allowed from Django")


def refusing(*names):
    """Class decorator: the named queryset methods raise ReadOnlyError."""

    def decorate(cls):
        for name in names:
            setattr(cls, name, _refuse)
        return cls

    return decorate


WRITES = ("create", "get_or_create", "update_or_create", "bulk_create", "bulk_update",
          "update", "delete", "_insert", "_update")
WRITES_BUT_INSERT = tuple(name for name in WRITES if name != "_insert")


@refusing(*WRITES)
class ReadOnlyQuerySet(models.QuerySet):
    """Rows are written by the engine or a trigger."""


@refusing(*WRITES_BUT_INSERT)
class InsertOnlyQuerySet(models.QuerySet):
    """Rows can be added with Model.save(force_insert=True) only (through a repository)."""


@refusing(*(name for name in WRITES_BUT_INSERT if name != "update"))
class BuildJobQuerySet(models.QuerySet):
    """Django may add queued jobs (Model.save) and set status to cancelled. Nothing else."""

    def update(self, **kwargs):
        if kwargs != {"status": "cancelled"}:
            raise ReadOnlyError("RefBuildJob: Django may only set status='cancelled'")
        return super().update(**kwargs)


class ReadOnlyTenantManager(TenantManager.from_queryset(ReadOnlyQuerySet)):
    def raw(self, *args, **kwargs):
        raise ReadOnlyError(f"{self.model.__name__} is read only for Django")


class InsertOnlyTenantManager(TenantManager.from_queryset(InsertOnlyQuerySet)):
    def raw(self, *args, **kwargs):
        raise ReadOnlyError(f"{self.model.__name__} is insert only for Django")


class BuildJobManager(TenantManager.from_queryset(BuildJobQuerySet)):
    def raw(self, *args, **kwargs):
        raise ReadOnlyError("RefBuildJob: raw SQL is not allowed from Django")
