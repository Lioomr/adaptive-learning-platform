"""Failure throttling. Configure a shared Django cache for multiple API workers.

Keys contain only an HMAC, never the email or IP. Counters use atomic add/incr.
"""

import math
import time

from django.conf import settings
from django.core.cache import cache
from django.utils.crypto import salted_hmac
from rest_framework.exceptions import Throttled


def _keys(email, ip):
    digest = salted_hmac("accounts.login", f"{email.casefold()}\0{ip}", algorithm="sha256").hexdigest()
    return f"accounts:login:{digest}", f"accounts:login:{digest}:until"


def _state(email, ip):
    count_key, until_key = _keys(email, ip)
    until = cache.get(until_key)
    if until is not None and until <= time.time():
        cache.delete_many([count_key, until_key])
        until = None
    return count_key, until_key, until


def check_login_limit(email, ip):
    count_key, _, until = _state(email, ip)
    if until is not None and cache.get(count_key, 0) >= settings.LOGIN_MAX_FAILURES:
        raise Throttled(wait=max(1, math.ceil(until - time.time())), detail="Login failure limit reached.")


def record_login_failure(email, ip):
    count_key, until_key, _ = _state(email, ip)
    timeout = settings.LOGIN_FAILURE_WINDOW_SECONDS
    cache.add(until_key, time.time() + timeout, timeout)
    if not cache.add(count_key, 1, timeout):
        try:
            cache.incr(count_key)
        except ValueError:  # The failure window expired between add and increment.
            cache.add(count_key, 1, timeout)


def clear_login_failures(email, ip):
    cache.delete_many(_keys(email, ip))
