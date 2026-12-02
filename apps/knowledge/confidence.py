"""Course thresholds and review decisions for scored concept revisions."""

from django.db import transaction
from django.http import Http404

from apps.accounts.services import audit
from apps.reference.models import RefRecord
from apps.staff.models import CourseSetting
from apps.staff.services import audit_id, require_course

from .ids import edge_id
from .models import ConceptEvaluation
from .services import PREREQUISITE_KIND, KnowledgeConflict, publish_release


def threshold(course_id):
    value = CourseSetting.objects.filter(course_id=course_id).values_list("auto_approval_threshold", flat=True).first()
    return 80 if value is None else value


def extracted(proposal):
    return proposal.get("extracted") or proposal.get("graph") or {}


def score(evaluation, concept_id):
    value = evaluation.results.get(concept_id, {}).get("score") if evaluation else None
    return value if type(value) is int and 0 <= value <= 100 else None


def concept_state(evaluation, concept_id, minimum):
    value = score(evaluation, concept_id)
    failure = None
    if evaluation is None:
        state = "needs_approval"
        failure = "scoring_not_available"
    elif concept_id in evaluation.published_ids:
        state = "published"
    elif evaluation.decisions.get(concept_id) == "reject":
        state = "rejected"
    elif value is None and evaluation.status in ("queued", "processing"):
        state = "scoring"
    elif value is None:
        state = "needs_approval"
        failure = evaluation.results.get(concept_id, {}).get("error") or evaluation.error_code or "scoring_failed"
    elif value >= minimum or evaluation.decisions.get(concept_id) == "approve":
        state = "awaiting_publication"
    else:
        state = "needs_approval"
    return {"status": state, "confidence": value, "scoring_error": failure}


def proposals(course_id):
    return RefRecord.objects.filter(course_id=course_id, kind="knowledge_proposal", data__kind=PREREQUISITE_KIND)


def confidence_overview(account, course_id):
    require_course(account, course_id, review=True)
    from .auto import auto_publish_graph

    problem = auto_publish_graph(course_id)
    minimum = threshold(course_id)
    evaluations = {e.proposal_id: e for e in ConceptEvaluation.objects.filter(course_id=course_id)}
    concepts = []
    for proposal in proposals(course_id).filter(id__in=evaluations).order_by("-created_at", "-id"):
        evaluation = evaluations[proposal.id]
        concepts.extend(
            {
                "id": c["id"], "label": c["label"],
                "proposal_id": proposal.id,
                **concept_state(evaluation, c["id"], minimum),
            }
            for c in extracted(proposal.data).get("concepts", [])
        )
    return {"threshold": minimum, "concepts": concepts, "publish_error": problem}


def lock_course(course_id):
    from .auto import claim

    if not claim(course_id, "graph"):
        raise KnowledgeConflict("Publication is in progress. Try again shortly.")


@transaction.atomic
def save_threshold(account, course_id, value):
    require_course(account, course_id, review=True)
    lock_course(course_id)
    previous = threshold(course_id)
    CourseSetting.objects.update_or_create(course_id=course_id, defaults={"auto_approval_threshold": value})
    audit(account, "knowledge.confidence_threshold_saved", "course", audit_id(course_id))
    problem = None
    if value < previous:
        from .auto import auto_publish_graph

        problem = auto_publish_graph(course_id)
    return {"threshold": value, "publish_error": problem}


@transaction.atomic
def decide(account, course_id, proposal_id, concept_id, decision):
    require_course(account, course_id, review=True)
    lock_course(course_id)
    evaluation = ConceptEvaluation.objects.select_for_update().filter(course_id=course_id, proposal_id=proposal_id).first()
    proposal = proposals(course_id).filter(id=proposal_id).first()
    if proposal is None or concept_id not in {c["id"] for c in extracted(proposal.data).get("concepts", [])}:
        raise Http404
    if evaluation is None:
        raise KnowledgeConflict("This extraction has no confidence evaluation.")
    if concept_id in evaluation.published_ids:
        raise KnowledgeConflict("This concept revision is already published.")
    if evaluation.decisions.get(concept_id) == "reject" and decision != "reject":
        raise KnowledgeConflict("This concept revision was rejected.")
    if decision == "approve" and score(evaluation, concept_id) is None:
        raise KnowledgeConflict("A successful AI confidence score is required before approval.")
    evaluation.decisions[concept_id] = decision
    evaluation.save(update_fields=["decisions"])
    if decision == "approve":
        release = publish_release(course_id, account.ref_user_id, proposal_id=proposal_id)
        audit(account, "knowledge.graph_published", "graph_release", audit_id(release.id))
    audit(account, f"knowledge.concept_{decision}", "course", audit_id(course_id))
    evaluation.refresh_from_db()
    return {"id": concept_id, "proposal_id": proposal_id, **concept_state(evaluation, concept_id, threshold(course_id))}


def publication_candidates(course_id, proposal_id=None):
    evaluations = ConceptEvaluation.objects.select_for_update().filter(course_id=course_id).exclude(results={})
    if proposal_id is not None:
        evaluations = evaluations.filter(proposal_id=proposal_id)
    rows = {e.proposal_id: e for e in evaluations.order_by("proposal_id")}
    minimum = threshold(course_id)
    for proposal in proposals(course_id).filter(id__in=rows).order_by("created_at", "id"):
        evaluation = rows[proposal.id]
        if proposal.data.get("status") in ("rejected", "published"):
            continue
        source = extracted(proposal.data)
        concepts = source.get("concepts", [])
        current = set(evaluation.published_ids)
        ready = current | {c["id"] for c in concepts
                           if concept_state(evaluation, c["id"], minimum)["status"] == "awaiting_publication"}
        additions = ready - current
        if not additions:
            continue
        edges = (proposal.data.get("graph") or source).get("edges", [])
        concepts = [{k: v for k, v in c.items() if k != "identityCandidates"} for c in concepts]
        edges = [{**e, "proposalEdgeId": edge_id(e["from"], e["to"])} for e in edges]
        graph = {
            "concepts": [c for c in concepts if c["id"] in additions],
            "edges": [e for e in edges if {e["from"], e["to"]} <= ready and {e["from"], e["to"]} & additions],
        }
        yield proposal, evaluation, ready, concepts, edges, graph
