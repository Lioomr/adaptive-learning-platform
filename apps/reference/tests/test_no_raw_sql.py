"""Static guard (D23): raw SQL, `.raw(` and `cursor()` may not appear in apps/ except in the
files listed below. Models cannot guard `connection.cursor()`, so this test does.

Add a file to ALLOWED only with a reason, after review.
"""

import re
from pathlib import Path

APPS = Path(__file__).resolve().parents[2]
ALLOWED = {
    # code that must touch the connection
    "core/middleware.py": "tenant_context sets and restores app.tenant_id",
    "reference/managers.py": "current_tenant_id reads app.tenant_id; docstring mentions cursor()",
    "reference/records.py": "qb_settings upsert by exact key; advisory lock for release publication",
    "reference/build_jobs.py": "advisory lock shared with the engine",
    # migrations are excluded by path; tests that play the engine or inspect the database
    "core/tests/test_foundations.py": "RLS and schema checks",
    "reference/tests/test_guards.py": "plays the engine, inspects information_schema",
    "reference/tests/test_more_kinds.py": "plays the engine",
    "reference/tests/test_records.py": "seeds evidence rows",
    "reference/tests/test_no_raw_sql.py": "this file names the patterns",
}
PATTERNS = [
    re.compile(r"\.raw\("),
    re.compile(r"cursor\(\)"),
    re.compile(r"""["']\s*(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s""", re.IGNORECASE),
]


def python_files():
    for path in APPS.rglob("*.py"):
        relative = path.relative_to(APPS)
        if "migrations" in relative.parts:
            continue
        yield relative.as_posix(), path


def test_raw_sql_stays_inside_the_allowlist():
    offenders = []
    for relative, path in python_files():
        if relative in ALLOWED:
            continue
        text = path.read_text(encoding="utf-8")
        offenders += [f"{relative}: {p.pattern}" for p in PATTERNS if p.search(text)]
    assert not offenders, offenders


def test_allowlist_has_no_stale_entries():
    existing = {relative for relative, _ in python_files()}
    assert set(ALLOWED) <= existing
