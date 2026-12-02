"""Lectures of a course, ported from reference `lectureConcepts` (src/server/learning.ts:202-237).

A concept belongs to the lecture whose current instructor material page it cites first;
`foundation` concepts are skipped. Lectures are ordered by title, numbers compared as numbers.
"""

import re

from apps.reference.models import RefEvidenceChunk, RefMaterialVersion


def lecture_pages(course_id):
    """Evidence chunk id -> (source_key, title) of current instructor material. Needs tenant_context()."""
    versions = {
        version_id: (source_key, title)
        for version_id, source_key, title in RefMaterialVersion.objects.filter(
            course_id=course_id, role="instructor", current_version=True,
        ).values_list("id", "source_key", "title")
    }
    chunks = RefEvidenceChunk.objects.filter(course_id=course_id, version_id__in=list(versions)).values_list("id", "version_id")
    return {chunk_id: versions[version_id] for chunk_id, version_id in chunks}


def _title_key(title):
    return [(0, int(part), "") if part.isdigit() else (1, 0, part) for part in re.split(r"(\d+)", title.casefold())]


def lecture_concepts(concepts, pages):
    """[{key, title, concept_ids}] for graph concepts (in graph order), given lecture_pages()."""
    lectures = {}
    for concept in concepts:
        if concept.scope == "foundation":
            continue
        page = next((pages[evidence] for evidence in concept.evidenceIds if evidence in pages), None)
        if page is None:
            continue
        key, title = page
        lectures.setdefault(key, {"key": key, "title": title, "concept_ids": []})["concept_ids"].append(concept.id)
    return sorted(lectures.values(), key=lambda lecture: _title_key(lecture["title"]))
