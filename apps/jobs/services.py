"""Enqueue, read, wait for, cancel and purge engine jobs (engine-jobs.md, D10, D21).

Permissions are checked by the caller before `enqueue`; the engine trusts no payload for
authorisation and re-checks course access itself. Engine output is untrusted, so results are
read only through `job_result`, which validates them against the kind's JSON Schema.
"""

import time

import psycopg
from django.db import IntegrityError, connection, transaction
from django.db.models.functions import Now

from . import schema
from .models import IN_FLIGHT, TERMINAL, EngineJob

WAKE_CHANNEL = "engine_jobs"  # Django -> engine, payload: job id
DONE_CHANNEL = "engine_job_done"  # engine -> Django, payload: job id
POLL_SECONDS = 1.0


class PayloadInvalid(ValueError):
    pass


class ResultInvalid(ValueError):
    pass


class JobConflict(Exception):
    pass


def enqueue(*, kind: str, course_id: str, requested_by: str, payload: dict, idempotency_key: str) -> EngineJob:
    """Insert a queued job, or return the in-flight job with the same key in this course.
    The engine is woken with NOTIFY after commit (it also polls every 5 s)."""
    try:
        schema.check_payload(kind, payload)
    except schema.SchemaError as error:
        raise PayloadInvalid(str(error)) from None
    in_flight = EngineJob.objects.filter(course_id=course_id, idempotency_key=idempotency_key, status__in=IN_FLIGHT)
    with transaction.atomic():
        existing = in_flight.first()
        if existing is not None:
            return existing
        try:
            with transaction.atomic():
                job = EngineJob.objects.create(kind=kind, course_id=course_id, requested_by=requested_by,
                                               payload=payload, idempotency_key=idempotency_key)
        except IntegrityError:
            # A concurrent request inserted the same key first.
            return in_flight.get()
        transaction.on_commit(lambda: _notify(job.pk))
    return job


def _notify(job_id) -> None:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_notify(%s, %s)", [WAKE_CHANNEL, str(job_id)])


def job_result(job: EngineJob) -> dict | None:
    """The validated result of a completed job, else None. Raises ResultInvalid."""
    if job.status != "completed":
        return None
    try:
        schema.check_result(job.kind, job.result)
    except schema.SchemaError as error:
        raise ResultInvalid(str(error)) from None
    return job.result


def cancel(job_id) -> EngineJob:
    """Cooperative cancel: the engine checks the status between steps and stops."""
    with transaction.atomic():
        job = EngineJob.objects.select_for_update().get(pk=job_id)
        if job.status not in IN_FLIGHT:
            raise JobConflict(job.status)
        job.status = "cancelled"
        job.save(update_fields=["status"])
    job.refresh_from_db()
    return job


def wait_for_job(job_id, timeout: float = 25.0) -> EngineJob:
    """Wait until the job is finished or `timeout` seconds pass, then return its current row.
    Wakes on `NOTIFY engine_job_done` from a separate autocommit connection (a LISTEN inside
    the request transaction would only start at commit) and polls as a fallback."""
    deadline = time.monotonic() + timeout
    job = EngineJob.objects.get(pk=job_id)
    if job.status in TERMINAL:
        return job
    with _listener() as listener:
        while True:
            job.refresh_from_db()
            remaining = deadline - time.monotonic()
            if job.status in TERMINAL or remaining <= 0:
                return job
            for note in listener.notifies(timeout=min(POLL_SECONDS, remaining), stop_after=1):
                if note.payload == str(job_id):
                    break


def _listener():
    db = connection.settings_dict
    conn = psycopg.connect(host=db["HOST"], port=db["PORT"], dbname=db["NAME"], user=db["USER"],
                           password=db["PASSWORD"], autocommit=True, **db.get("OPTIONS", {}))
    conn.execute(f"LISTEN {DONE_CHANNEL}")
    return conn


def purge_expired() -> int:
    """D21: blank the payload and result of tutor_answer jobs past retain_until. Kind, status,
    timestamps and tokens stay. Returns the number of jobs purged."""
    return (
        EngineJob.objects.filter(kind="tutor_answer", retain_until__lt=Now())
        .exclude(payload={}, result={})
        .update(payload={}, result={})
    )
