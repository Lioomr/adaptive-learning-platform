"""Read-only parser for reference CET351 course and objective definitions (D6, D18, D23)."""

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

SUPPORTED_REFERENCE_COURSE = "CET351"

_COURSE_BLOCK_RE = re.compile(
    r'add\(\s*"course:(?P<cid>[^"]+)"\s*,\s*"course"\s*,\s*\{(?P<body>.*?)\}\s*\);',
    re.DOTALL,
)
_BI_PROP_RE = re.compile(
    r'(?P<key>[A-Za-z_][A-Za-z0-9_]*)\s*:\s*bi\(\s*"(?P<ar>[^"]+)"\s*,\s*"(?P<en>[^"]+)"\s*\)'
)
_STR_PROP_RE = re.compile(r'(?P<key>[A-Za-z_][A-Za-z0-9_]*)\s*:\s*"(?P<val>[^"]+)"')
_BOOL_PROP_RE = re.compile(r"(?P<key>[A-Za-z_][A-Za-z0-9_]*)\s*:\s*(?P<val>true|false)")

_OBJECTIVES_BLOCK_RE = re.compile(
    r"const\s+objectives\s*=\s*\[(?P<rows>.*?)\];",
    re.DOTALL,
)
_OBJ_ROW_RE = re.compile(r'\[\s*"(?P<id>[^"]+)"\s*,\s*"(?P<ar>[^"]+)"\s*,\s*"(?P<en>[^"]+)"\s*\]')
_CONCEPT_RULE_RE = re.compile(
    r'conceptId\s*:\s*id\s*===\s*"(?P<match_id>[^"]+)"\s*\?\s*"(?P<when_true>[^"]+)"\s*:\s*"(?P<when_false>[^"]+)"'
)
_ADD_CALL_RE = re.compile(
    r'add\(\s*(?P<id>"[^"]+"|`[^`]+`)\s*,\s*"(?P<kind>[^"]+)"',
    re.DOTALL,
)


@dataclass(frozen=True)
class SkippedGroup:
    category: str
    identifiers: list[str]
    reason: str


@dataclass(frozen=True)
class ReferenceCourseSeed:
    course_id: str
    course_data: dict[str, Any]
    objectives: list[tuple[str, dict[str, Any]]]
    skipped: list[SkippedGroup]


def load_reference_course_seed(course_code: str, base_dir: Path) -> ReferenceCourseSeed:
    normalized = course_code.strip()
    if normalized != SUPPORTED_REFERENCE_COURSE:
        raise ValueError(
            f"Unsupported reference course {course_code!r}; only {SUPPORTED_REFERENCE_COURSE!r} is defined in reference/tilwa."
        )

    tilwa_root = base_dir / "reference" / "tilwa"
    domain_seed_path = tilwa_root / "src" / "server" / "domain-seed.ts"
    manifest_path = tilwa_root / "pilot" / "source-manifest.json"

    source = domain_seed_path.read_text(encoding="utf-8")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    course_match = _COURSE_BLOCK_RE.search(source)
    if not course_match or course_match.group("cid") != SUPPORTED_REFERENCE_COURSE:
        raise RuntimeError(f"Could not locate course:{SUPPORTED_REFERENCE_COURSE} in {domain_seed_path}")

    body = course_match.group("body")
    course_data: dict[str, Any] = {"majorId": None}
    for m in _STR_PROP_RE.finditer(body):
        course_data[m.group("key")] = m.group("val")
    for m in _BOOL_PROP_RE.finditer(body):
        course_data[m.group("key")] = m.group("val") == "true"
    for m in _BI_PROP_RE.finditer(body):
        course_data[m.group("key")] = {"ar": m.group("ar"), "en": m.group("en")}

    obj_block = _OBJECTIVES_BLOCK_RE.search(source)
    concept_rule = _CONCEPT_RULE_RE.search(source)
    if not obj_block or not concept_rule:
        raise RuntimeError(f"Could not locate objectives definition in {domain_seed_path}")

    match_id = concept_rule.group("match_id")
    when_true = concept_rule.group("when_true")
    when_false = concept_rule.group("when_false")

    objectives: list[tuple[str, dict[str, Any]]] = []
    for row_match in _OBJ_ROW_RE.finditer(obj_block.group("rows")):
        obj_id = row_match.group("id")
        concept_id = when_true if obj_id == match_id else when_false
        objectives.append(
            (
                f"objective:{obj_id}",
                {
                    "objectiveId": obj_id,
                    "title": {"ar": row_match.group("ar"), "en": row_match.group("en")},
                    "conceptId": concept_id,
                    "fixture": True,
                },
            )
        )

    if not objectives:
        raise RuntimeError(f"No objectives extracted from {domain_seed_path}")

    skipped_items: list[str] = []
    skipped_other_records: list[str] = []
    for m in _ADD_CALL_RE.finditer(source):
        raw_id = m.group("id").strip("\"`")
        kind = m.group("kind")
        if kind in ("course", "objective"):
            continue
        if kind == "item":
            skipped_items.append(raw_id)
        else:
            skipped_other_records.append(f"{kind}:{raw_id}")

    pilot_sources = [str(entry.get("source_key", "")) for entry in manifest.get("sources", [])]
    skipped = [
        SkippedGroup(
            category="domain-seed items",
            identifiers=skipped_items,
            reason=(
                "CEO ruling 2 / D18: seed items omit required ItemData fields "
                "(difficulty, evidenceIds, rubric) and include deferred open item justify-a."
            ),
        ),
        SkippedGroup(
            category="domain-seed non-catalog records",
            identifiers=skipped_other_records,
            reason=(
                "CEO ruling 2 / D18 / D19 / D23: session, assignment, announcement, calendar, "
                "quality, preferences, and historical event kinds are outside WRITABLE_KINDS."
            ),
        ),
        SkippedGroup(
            category="pilot material sources",
            identifiers=pilot_sources,
            reason=(
                "CEO ruling 2 / Open item 2 / data-model.md L1: material_versions and "
                "evidence_chunks are engine-owned read-only tables in Django."
            ),
        ),
    ]
    return ReferenceCourseSeed(
        course_id=SUPPORTED_REFERENCE_COURSE,
        course_data=course_data,
        objectives=objectives,
        skipped=skipped,
    )
