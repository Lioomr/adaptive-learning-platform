"""Durable login admission shared by workers using the application database.

Pair and IP keys are HMACs; no email or IP is stored. Row locks serialize attempts
through password verification. A reservation counts before verification and is
released on success. Failed requests return normally so ATOMIC_REQUESTS commits
their counters. Cache eviction and process restarts cannot clear these rows.
"""

import math
import time
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime

from django.conf import settings
from django.db import transaction
from django.db.models import F
from django.utils.crypto import salted_hmac
from rest_framework.exceptions import Throttled

from .models import LoginThrottle


def _key(scope, value):
    return salted_hmac(f"accounts.login.{scope}", value, algorithm="sha256").hexdigest()


def _reserve(key, limit, now):
    row, _ = LoginThrottle.objects.select_for_update().get_or_create(key=key)
    window = settings.LOGIN_FAILURE_WINDOW_SECONDS
    until = row.window_started_at.timestamp() + window
    if now >= until:
        row.failures = 0
        row.window_started_at = datetime.fromtimestamp(now, UTC)
        row.save(update_fields=["failures", "window_started_at"])
        until = now + window
    if row.failures >= limit:
        raise Throttled(wait=max(1, math.ceil(until - now)), detail="Login failure limit reached.")
    LoginThrottle.objects.filter(pk=row.pk).update(failures=F("failures") + 1)
    return row


@dataclass
class LoginAttempt:
    succeeded: bool = False


@contextmanager
def login_attempt(email, ip):
    """Hold IP then pair locks in stable order until the verification outcome commits."""
    with transaction.atomic():
        now = time.time()
        ip_row = _reserve(_key("ip", ip), getattr(settings, "LOGIN_IP_MAX_FAILURES", 50), now)
        pair_row = _reserve(_key("pair", f"{email.strip().casefold()}\0{ip}"), settings.LOGIN_MAX_FAILURES, now)
        attempt = LoginAttempt()
        yield attempt
        if attempt.succeeded:
            LoginThrottle.objects.filter(pk=pair_row.pk).update(failures=0)
            LoginThrottle.objects.filter(pk=ip_row.pk).update(failures=F("failures") - 1)
