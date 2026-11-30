"""Test the isolated staff app until the manager registers it in shared settings."""

from config.settings.dev import *  # noqa: F403

if "apps.staff" not in INSTALLED_APPS:  # noqa: F405
    INSTALLED_APPS = [*INSTALLED_APPS, "apps.staff"]  # noqa: F405
