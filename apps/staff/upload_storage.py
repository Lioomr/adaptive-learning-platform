"""Opaque shared-volume storage. This module never interprets file content."""

import hashlib
import os
import time
import uuid
from pathlib import Path

from django.conf import settings
from rest_framework.exceptions import APIException


class FileTooLarge(APIException):
    status_code = 413
    default_code = "file_too_large"
    default_detail = "Upload exceeds the size limit."


class RightsUnconfirmed(APIException):
    status_code = 422
    default_code = "rights_unconfirmed"
    default_detail = "Upload rights must be confirmed."


def store_upload(upload, upload_id):
    limit = settings.MAX_UPLOAD_BYTES
    if upload.size > limit:
        raise FileTooLarge()
    root = Path(settings.MATERIAL_UPLOAD_DIR)
    root.mkdir(mode=0o750, parents=True, exist_ok=True)
    path = root / str(upload_id)
    digest, size = hashlib.sha256(), 0
    # Exclusive creation prevents a retry/collision from overwriting another upload.
    descriptor = os.open(
        path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0), 0o640
    )
    try:
        with os.fdopen(descriptor, "wb") as target:
            for chunk in upload.chunks():
                size += len(chunk)
                if size > limit:
                    raise FileTooLarge()
                digest.update(chunk)
                target.write(chunk)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return path, digest.hexdigest(), size


def cleanup_uploads(jobs):
    """Remove terminal-job files and 24h orphans; never remove an in-flight file."""
    terminal, live = set(), set()
    for job in jobs:
        value = (job.payload or {}).get("upload_id")
        try:
            upload_id = str(uuid.UUID(value))
        except ValueError, TypeError, AttributeError:
            continue
        if value != upload_id:
            continue
        (terminal if job.status in {"completed", "failed", "cancelled"} else live).add(
            upload_id
        )
    root = Path(settings.MATERIAL_UPLOAD_DIR)
    if not root.exists():
        return 0
    count, cutoff = 0, time.time() - 24 * 3600
    for path in root.iterdir():
        try:
            if str(uuid.UUID(path.name)) != path.name or not path.is_file():
                continue
            if path.name in live:
                continue
            if path.name in terminal or path.stat().st_mtime < cutoff:
                path.unlink(missing_ok=True)
                count += 1
        except ValueError, FileNotFoundError:
            continue
    return count
