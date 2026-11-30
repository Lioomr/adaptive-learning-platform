from datetime import datetime, timedelta

from .bkt import bkt
from .rounding import js_round

PRIOR = 0.2
RECENT_WINDOW = timedelta(days=90)


def derive_objective(
    attempts: list[tuple[bool | None, datetime]], now: datetime
) -> dict:
    """Mastery state of one objective from (is_correct, occurred_at) pairs.

    Every attempt with a boolean outcome is evidence (D9: no assisted, speed, family or
    moderation inputs exist, so none can be filtered on).
    """
    evidence = sorted(
        ((ok, at) for ok, at in attempts if isinstance(ok, bool)), key=lambda e: e[1]
    )
    recent = [e for e in evidence if now - e[1] < RECENT_WINDOW]
    correct = sum(1 for ok, _ in recent if ok)
    probability = PRIOR
    for ok, _ in evidence:
        probability = bkt(probability, ok)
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
        "total_attempts": len(attempts),
        "last_evidence_at": evidence[-1][1] if evidence else None,
        "model": "independent-family-baseline-v1",
        "bkt_model": "BKT-comparator-v1",
        "bkt_probability": js_round(probability * 10000) / 10000,
        "needs_probe": not recent or any(not ok for ok, _ in recent),
    }


def target_difficulty(state: dict | None = None) -> str:
    """Difficulty to serve next, from correctness evidence only."""
    if not state or not state.get("independent_families"):
        return "easy"
    if state.get("status") == "secure":
        return "hard"
    return "medium" if (state.get("correct_families") or 0) > 0 else "easy"
