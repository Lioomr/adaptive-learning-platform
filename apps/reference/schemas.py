"""Typed shapes for `records.data`, mirroring the reference zod schemas with dataclasses.

Sources: reference/tilwa/src/server/catalog.ts (faculty, major, course),
knowledge.ts (concept, edge, graph, release, objective), question-bank.ts (draftItem).
Unknown keys are kept in `extra` and written back, so a read-modify-write never drops
fields the TypeScript engine added.
"""

import dataclasses
import types
import typing
from dataclasses import dataclass, field
from typing import Any, Literal, Optional

SEMANTIC_EDGE_TYPES = ("prerequisite", "related", "optional_bridge", "is_a", "part_of", "used_in", "solves")
ITEM_KINDS = ("choice", "critique", "open", "transfer")
DIFFICULTIES = ("easy", "medium", "hard")


class RecordValidationError(ValueError):
    pass


def _fail(path, message):
    raise RecordValidationError(f"{path or 'data'}: {message}")


def _json_name(f):
    return f.metadata.get("json", f.name)


def _build(tp, raw, path):
    origin = typing.get_origin(tp)
    if origin in (typing.Union, types.UnionType):
        args = [a for a in typing.get_args(tp) if a is not type(None)]
        return None if raw is None else _build(args[0], raw, path)
    if origin is Literal:
        if raw not in typing.get_args(tp):
            _fail(path, f"must be one of {typing.get_args(tp)}")
        return raw
    if origin is list:
        if not isinstance(raw, list):
            _fail(path, "must be a list")
        return [_build(typing.get_args(tp)[0], v, f"{path}[{i}]") for i, v in enumerate(raw)]
    if tp is Any:
        return raw
    if dataclasses.is_dataclass(tp):
        return build(tp, raw, path)
    if tp is bool or tp is str:
        if not isinstance(raw, tp):
            _fail(path, f"must be {tp.__name__}")
    elif tp is int:
        if isinstance(raw, bool) or not isinstance(raw, int):
            _fail(path, "must be int")
    return raw


def build(cls, raw, path=""):
    if not isinstance(raw, dict):
        _fail(path, "must be an object")
    hints = typing.get_type_hints(cls)
    values, known = {}, set()
    for f in dataclasses.fields(cls):
        if f.name == "extra":
            continue
        name = _json_name(f)
        known.add(name)
        if name in raw:
            values[f.name] = _build(hints[f.name], raw[name], f"{path}.{name}".lstrip("."))
        elif f.default is dataclasses.MISSING and f.default_factory is dataclasses.MISSING:
            _fail(f"{path}.{name}".lstrip("."), "is required")
    obj = cls(**values)
    if any(f.name == "extra" for f in dataclasses.fields(cls)):
        obj.extra = {k: v for k, v in raw.items() if k not in known}
    return obj


def to_json(obj):
    if dataclasses.is_dataclass(obj):
        out = {}
        for f in dataclasses.fields(obj):
            if f.name == "extra":
                continue
            value = getattr(obj, f.name)
            if value is not None or f.default is dataclasses.MISSING:
                out[_json_name(f)] = to_json(value)
        out.update(getattr(obj, "extra", {}))
        return out
    if isinstance(obj, list):
        return [to_json(v) for v in obj]
    return obj


def _nonblank(path, value):
    if not value.strip():
        _fail(path, "must not be blank")


@dataclass
class Bilingual:
    ar: str
    en: str

    def __post_init__(self):
        _nonblank("ar", self.ar)
        _nonblank("en", self.en)


@dataclass
class FacultyData:
    name: Bilingual
    extra: dict = field(default_factory=dict)


@dataclass
class MajorData:
    name: Bilingual
    facultyId: str
    extra: dict = field(default_factory=dict)


@dataclass
class CourseData:
    code: str
    title: Bilingual
    majorId: str
    openEnrollment: bool = True
    prerequisites: list[str] = field(default_factory=list)
    relatedCourses: list[str] = field(default_factory=list)
    extra: dict = field(default_factory=dict)


@dataclass
class ObjectiveData:
    objectiveId: str
    title: Bilingual
    conceptId: Optional[str] = None
    fixture: bool = False
    extra: dict = field(default_factory=dict)


@dataclass
class ItemOption:
    id: str
    label: Bilingual


@dataclass
class ItemData:
    kind: Literal["choice", "critique", "open", "transfer"]
    difficulty: Literal["easy", "medium", "hard"]
    stem: Bilingual
    options: list[ItemOption]
    key: str
    feedback: Bilingual
    rubric: Bilingual
    evidenceIds: list[str]
    objectiveId: str
    steps: Optional[list[Bilingual]] = None
    hints: list[Bilingual] = field(default_factory=list)
    conceptId: Optional[str] = None
    familyId: Optional[str] = None
    approved: bool = False
    protected: bool = False
    version: int = 1
    status: Optional[str] = None
    extra: dict = field(default_factory=dict)


@dataclass
class GraphConcept:
    id: str
    label: Bilingual
    evidenceIds: list[str]
    aliases: list[str] = field(default_factory=list)
    summary: Optional[Bilingual] = None
    extra: dict = field(default_factory=dict)


@dataclass
class GraphEdge:
    from_: str = field(metadata={"json": "from"})
    to: str
    type: Literal["prerequisite", "related", "optional_bridge", "is_a", "part_of", "used_in", "solves"]
    reason: Bilingual
    evidenceIds: list[str] = field(default_factory=list)
    origin: Optional[str] = None
    extra: dict = field(default_factory=dict)


@dataclass
class Graph:
    concepts: list[GraphConcept]
    edges: list[GraphEdge]

    def __post_init__(self):
        ids = [c.id for c in self.concepts]
        if len(set(ids)) != len(ids):
            _fail("graph.concepts", "concept ids must be unique")
        known = set(ids)
        for edge in self.edges:
            if edge.from_ == edge.to:
                _fail("graph.edges", "an edge cannot point at itself")
            if edge.from_ not in known or edge.to not in known:
                _fail("graph.edges", f"edge {edge.from_}->{edge.to} references an unknown concept")


@dataclass
class GraphReleaseData:
    graph: Graph
    publishedBy: Optional[str] = None
    publishedAt: Optional[str] = None
    proposalIds: list[str] = field(default_factory=list)
    fixture: bool = False
    extra: dict = field(default_factory=dict)
