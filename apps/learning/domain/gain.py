from datetime import datetime


def learning_gain(
    attempts: list[tuple[str, str, bool | None, datetime]], minimum_group: int = 5
) -> list[dict]:
    """First-vs-latest correctness per objective.

    Attempts are (learner_id, objective_id, is_correct, occurred_at). Objectives with fewer
    than `minimum_group` learners holding two or more attempts are suppressed.
    """
    groups: dict[str, dict[str, list[tuple[bool, datetime]]]] = {}
    for learner, objective, ok, at in attempts:
        if not isinstance(ok, bool):
            continue
        groups.setdefault(objective, {}).setdefault(learner, []).append((ok, at))
    result = []
    for objective, learners in groups.items():
        pairs = [sorted(rows, key=lambda r: r[1]) for rows in learners.values()]
        pairs = [rows for rows in pairs if len(rows) >= 2]
        if len(pairs) < minimum_group:
            result.append(
                {
                    "objective_id": objective,
                    "suppressed": True,
                    "minimum_group_size": minimum_group,
                }
            )
            continue
        first = sum(1 for rows in pairs if rows[0][0])
        latest = sum(1 for rows in pairs if rows[-1][0])
        result.append(
            {
                "objective_id": objective,
                "suppressed": False,
                "learners": len(pairs),
                "first_correct": first,
                "latest_correct": latest,
                "first_rate": 100 * first / len(pairs),
                "latest_rate": 100 * latest / len(pairs),
            }
        )
    return result
