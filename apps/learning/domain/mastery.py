from datetime import datetime, timedelta

from .attempt import Attempt
from .bkt import bkt
from .rounding import js_round

PRIOR = 0.2
RECENT_WINDOW = timedelta(days=90)


def _independent_evidence(attempts: list[Attempt]) -> list[Attempt]:
    """Unassisted attempts with a known outcome; the first per family (input order), by time."""
    first_per_family: dict[str, Attempt] = {}
    for a in attempts:
        if not a.assisted and isinstance(a.is_correct, bool):
            first_per_family.setdefault(a.family_id, a)
    return sorted(first_per_family.values(), key=lambda a: a.occurred_at)


def derive_objective(attempts: list[Attempt], objective_id: str, now: datetime) -> dict:
    """Mastery state of one objective. Other objectives' attempts are ignored.

    Assisted attempts never count, and only the first unassisted attempt of each question
    family does. Attempts must be passed in the order they were recorded.
    """
    own = [a for a in attempts if a.objective_id == objective_id]
    evidence = _independent_evidence(own)
    recent = [a for a in evidence if now - a.occurred_at < RECENT_WINDOW]
    correct = sum(1 for a in recent if a.is_correct)
    probability = PRIOR
    for a in evidence:
        probability = bkt(probability, a.is_correct)
    if not recent:
        status = "unassessed"
    elif len(recent) < 2:
        status = "developing"
    elif correct == len(recent):
        status = "secure"
    else:
        status = "developing"
    return {
        "status": status,
        "independent_families": len(recent),
        "correct_families": correct,
        "total_attempts": len(own),
        "assisted_attempts": sum(1 for a in own if a.assisted),
        "last_evidence_at": evidence[-1].occurred_at if evidence else None,
        "model": "independent-family-baseline-v1",
        "bkt_model": "BKT-comparator-v1",
        "bkt_probability": js_round(probability * 10000) / 10000,
        "needs_probe": not recent or any(not a.is_correct for a in recent),
        "evidence_type": "first-unassisted-per-family",
    }


def target_difficulty(state: dict | None = None) -> str:
    """Difficulty to serve next, from independent evidence only."""
    if not state or not state.get("independent_families"):
        return "easy"
    if state.get("status") == "secure":
        return "hard"
    return "medium" if (state.get("correct_families") or 0) > 0 else "easy"
