"""Published-graph walks for the learning page (D43(5)). Pure.

edges are (from, to) pairs: for `prerequisite`, `from` is needed before `to`; for `part_of`,
`from` is a sub-concept of `to`.
"""

from .evidence import MAX_PREREQ_DEPTH


def prerequisite_walk(target: str, edges: list[tuple[str, str]], max_depth: int = MAX_PREREQ_DEPTH) -> list[dict]:
    """Prerequisites of `target` up to `max_depth`, breadth first in edge order.

    Each concept appears once at its shallowest depth; `via` is the depth-1 prerequisite a
    deeper one was reached through (None at depth 1).
    """
    seen = {target}
    found = []
    frontier = [(target, None)]
    for depth in range(1, max_depth + 1):
        following = []
        for concept, via in frontier:
            for src, dst in edges:
                if dst == concept and src not in seen:
                    seen.add(src)
                    found.append({"concept_id": src, "depth": depth, "via": via})
                    following.append((src, via or src))
        frontier = following
    return found


def _root(concept: str, parent_of: dict[str, str]) -> str:
    seen = {concept}
    current = concept
    while current in parent_of:
        current = parent_of[current]
        if current in seen:
            return concept  # part_of cycle: the concept stays top level
        seen.add(current)
    return current


def sub_concepts(concepts: list[str], part_of: list[tuple[str, str]]) -> dict[str, list[str]]:
    """Top-level concept -> its sub-concepts (all descendants), each concept exactly once.

    A sub-concept with several parents stays under its first parent in edge order; deeper
    part_of chains are flattened under the top-level ancestor.
    """
    parent_of: dict[str, str] = {}
    for child, parent in part_of:
        parent_of.setdefault(child, parent)
    roots = {concept: _root(concept, parent_of) for concept in concepts}
    nested: dict[str, list[str]] = {concept: [] for concept in concepts if roots[concept] == concept}
    for concept in concepts:
        if roots[concept] != concept:
            nested[roots[concept]].append(concept)
    return nested
