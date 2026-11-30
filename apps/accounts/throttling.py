"""Durable login admission shared by workers using the application database.

Only a pair row is locked through hashing. Different emails share no locked row:
the IP cap counts committed failure/reservation rows in a sliding window. Concurrent
requests can overshoot that soft cap while their inserts remain uncommitted. A
success deletes only its own reservation. Failures return normally to commit under
ATOMIC_REQUESTS. HMAC keys store no email/IP. Cache eviction cannot clear this state.
Run purge_login_throttles periodically to remove expired state.
"""

import math
import time
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from ipaddress import ip_address, ip_network

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.db import transaction
from django.db.models import Count, F, Min
from django.utils.crypto import salted_hmac
from rest_framework.exceptions import Throttled

from .models import LoginReservation, LoginThrottle


def _key(scope, value):
    return salted_hmac(f"accounts.login.{scope}", value, algorithm="sha256").hexdigest()


def validate_login_settings():
    for name, default in [("LOGIN_MAX_FAILURES", 5), ("LOGIN_IP_MAX_FAILURES", 50), ("LOGIN_FAILURE_WINDOW_SECONDS", 900)]:
        value = getattr(settings, name, default)
        if not isinstance(value, int) or isinstance(value, bool) or value <= 0:
            raise ImproperlyConfigured(f"{name} must be a positive integer.")


def throttle_network(ip):
    try:
        address = ip_address(ip)
    except ValueError:
        return ip
    if address.version == 4:
        return ip
    if address.ipv4_mapped:
        return str(address.ipv4_mapped)
    return str(ip_network(f"{address}/64", strict=False))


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
    """Serialize the pair only; IP accounting never locks a row shared by users."""
    validate_login_settings()
    ip = throttle_network(ip)
    with transaction.atomic():
        now = time.time()
        ip_key = _key("ip", ip)
        timestamp = datetime.fromtimestamp(now, UTC)
        cutoff = timestamp - timedelta(seconds=settings.LOGIN_FAILURE_WINDOW_SECONDS)
        failures = LoginReservation.objects.filter(ip_key=ip_key, created_at__gt=cutoff).aggregate(
            total=Count("id"), oldest=Min("created_at"),
        )
        if failures["total"] >= getattr(settings, "LOGIN_IP_MAX_FAILURES", 50):
            until = failures["oldest"].timestamp() + settings.LOGIN_FAILURE_WINDOW_SECONDS
            raise Throttled(wait=max(1, math.ceil(until - now)), detail="Login failure limit reached.")
        pair_row = _reserve(_key("pair", f"{email.strip().casefold()}\0{ip}"), settings.LOGIN_MAX_FAILURES, now)
        reservation = LoginReservation.objects.create(ip_key=ip_key, created_at=timestamp)
        attempt = LoginAttempt()
        yield attempt
        if attempt.succeeded:
            LoginThrottle.objects.filter(pk=pair_row.pk).update(failures=0)
            reservation.delete()
