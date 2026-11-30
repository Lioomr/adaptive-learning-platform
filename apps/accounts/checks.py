from django.conf import settings
from django.core.checks import Error, register
from django.core.exceptions import ImproperlyConfigured

from .services import withdrawal_policy


@register()
def check_withdrawal_policy(app_configs, **kwargs):
    try:
        withdrawal_policy()
    except ImproperlyConfigured as exc:
        code = "accounts.E002" if settings.WITHDRAWAL_POLICY == "delete" else "accounts.E001"
        return [Error(str(exc), id=code)]
    return []
