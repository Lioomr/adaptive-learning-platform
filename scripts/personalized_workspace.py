"""Person 2's synthetic workspace state, isolated from production routes and databases."""

from dataclasses import dataclass, field, replace
from uuid import uuid4

from apps.learning.activity_runtime import Activity, mock_checkpoint
from apps.learning.content_generation import (
    ContentRequest,
    DeterministicRecallGenerator,
    FixtureContentService,
)
from apps.learning.learning_blocks import BlockKind
from apps.learning.learning_content import (
    Consent,
    InMemoryContentRepository,
    Level,
    PresentationSpec,
    Strategy,
)
from apps.learning.learning_sequence import (
    EventTrigger,
    LearningPlan,
    ReplanEvent,
    record_block_completion,
    replan_fixture_experience,
)
from apps.learning.personalization import Presentation
from scripts.activity_lab import (
    CHECKPOINT,
    OBJECTIVE,
    POLICY,
    SOURCE,
    catalog,
    catalog_data,
)

VERSION = 1
PREREQUISITE = replace(OBJECTIVE, objective_id="actual-positives.identify")
# These controls map to the existing presentation and content-strategy identifiers.
CHOICES = {
    "automatic": (None, None),
    "simple": ("short", "lab-explanation-v1"),
    "detailed": ("detailed", "lab-explanation-v1"),
    "steps": ("steps", "lab-visual-v1"),
    "visual": ("steps", "lab-visual-v1"),
    "example": ("example", "lab-example-v1"),
    "interactive": ("example", "lab-recall-v1"),
}
ALTERNATIVES = {
    "simple": Strategy.DIRECT,
    "steps": Strategy.STEPS,
    "visual": Strategy.VISUAL,
    "example": Strategy.WORKED_EXAMPLE,
    "interactive": Strategy.RECALL,
}


@dataclass
class Workspace:
    profile: int
    plan: LearningPlan
    scenario: str = "ready"
    choice: str = "automatic"
    choice_target: str | None = None
    changed: bool = False
    notice: str = ""
    pending: str | None = None
    checkpoint: str | None = None
    saved_plan: LearningPlan | None = None
    saved_choice: tuple[str, str | None] | None = None
    saved_checkpoint: str | None = None
    activity_states: dict = field(default_factory=dict)
    modes: dict = field(default_factory=dict)

    def projection(self, library=None):
        temporary: Presentation | None = CHOICES[self.choice][0]
        return catalog(
            self.profile,
            self.scenario,
            objective=self.plan.objective,
            temporary=temporary,
            target=self.choice_target,
            changed=self.changed,
            library=library,
        )

    def replan(self, trigger, *, replace_active=False):
        _, _, ranking, _ = self.projection()
        event = ReplanEvent(
            uuid4().hex,
            self.plan.experience_id,
            self.plan.revision,
            trigger,
            replace_active,
        )
        self.plan = replan_fixture_experience(self.plan, event, ranking).plan
        self.remove_invalid_states()

    def remove_invalid_states(self):
        _, eligible, _, _ = self.projection()
        retired = {ref.content_revision for ref in self.plan.invalidated}
        self.activity_states = {
            key: value
            for key, value in self.activity_states.items()
            if key[0] != self.plan.objective
            or (key[1] in eligible and key[1] not in retired)
        }

    def runtime(self, revision):
        scope, eligible, _, _ = self.projection()
        if revision not in eligible:
            raise ValueError("This activity is no longer available.")
        key = self.plan.objective, revision
        mode = self.modes.get(key, "guided")
        return Activity(eligible[revision], scope, mode), key + (mode,)

    def view(self, token, review=None):
        projection = self.projection()
        scope, _, ranking, _ = projection
        eligible_refs = {block.reference for block in ranking.blocks}
        if any(block.reference not in eligible_refs for block in self.plan.blocks):
            self.replan(EventTrigger.AUTHORIZATION_CHANGED)
            projection = self.projection()
        active = self.plan.active.content_revision if self.plan.active else None
        if review is not None and review not in [
            item.reference.content_revision
            for item in self.plan.blocks
            if item.completed
        ]:
            raise ValueError("Only completed blocks can be reviewed.")
        displayed = review or active
        data = catalog_data(projection, self.scenario)
        block = next(
            (block for block in data["blocks"] if block["id"] == displayed), None
        )
        state = None
        mode = "guided"
        if block and displayed != CHECKPOINT:
            runtime, key = self.runtime(displayed)
            state = runtime.run(self.activity_states.get(key))
            mode = runtime.mode
        return {
            "version": VERSION,
            "token": token,
            "fixtureOnly": True,
            "profiles": data["profiles"],
            "profile": self.profile,
            "scenario": self.scenario,
            "objective": self.plan.objective.objective_id,
            "release": self.plan.objective.release_id,
            "revision": self.plan.revision,
            "rankingVersion": self.plan.ranking_version,
            "sequenceVersion": self.plan.orchestration_version,
            "status": self.plan.status,
            "active": active,
            "sequence": [
                {
                    "id": row.reference.content_revision,
                    "kind": row.reference.kind,
                    "version": row.reference.template_version,
                    "completed": row.completed,
                }
                for row in self.plan.blocks
            ],
            "block": block,
            "activity": state,
            "mode": mode,
            "review": review is not None,
            "choice": self.choice,
            "pending": self.pending is not None,
            "notice": self.notice,
            "checkpointOutcome": self.checkpoint,
            "remediation": self.saved_plan is not None,
            "canStartRemediation": self.profile == 4
            and self.saved_plan is None
            and self.scenario == "ready",
            "canReturn": self.saved_plan is not None and self.plan.status == "complete",
            "savedPreference": scope.context.preferences.presentation,
        }

    def presentation(self, choice, regenerate=False):
        if choice not in CHOICES:
            raise ValueError("That presentation is unavailable.")
        old_choice = self.choice
        self.choice = choice
        _, self.choice_target = CHOICES[choice]
        if regenerate and self.pending and old_choice == choice:
            return
        self.pending = None
        self.notice = "Presentation updated for this experience."
        strategy = ALTERNATIVES.get(choice, Strategy.DIRECT)
        kind = {
            Strategy.VISUAL: BlockKind.VISUAL_EXPLANATION,
            Strategy.WORKED_EXAMPLE: BlockKind.WORKED_EXAMPLE,
            Strategy.RECALL: BlockKind.SIMULATION,
        }.get(strategy, BlockKind.EXPLANATION)
        library = InMemoryContentRepository()
        scope, eligible, _, _ = self.projection(library)
        scope = replace(
            scope, model_sources=scope.display_sources, consent=Consent.ACTIVE
        )
        service = FixtureContentService(library, POLICY)
        request = ContentRequest(
            kind,
            PresentationSpec(
                strategy, detail=Level.HIGH if choice == "detailed" else Level.STANDARD
            ),
        )
        lookup = service.resolve(request, lambda: scope)
        if regenerate or choice in ("steps", "detailed"):
            if regenerate or lookup.status.value != "exact":
                predecessor = (
                    lookup.selected.revision.revision_id if lookup.selected else None
                )
                lookup = service.resolve(
                    request,
                    lambda: scope,
                    sources=(SOURCE,),
                    generator=DeterministicRecallGenerator(),
                    after_revision=predecessor,
                )
        if lookup.selected and lookup.selected.revision.revision_id in eligible:
            self.choice_target = lookup.selected.revision.revision_id
        self.pending = lookup.pending_revision
        if self.pending:
            self.notice = "An alternative is awaiting review. You can continue with the available content."
        elif regenerate and lookup.status.value != "exact":
            self.notice = "A new alternative is unavailable. You can continue with the available content."
        self.replan(EventTrigger.PRESENTATION_REQUEST, replace_active=True)

    def apply(self, body):
        operation = body["operation"]
        active = self.plan.active
        if operation == "activity" and active and active.content_revision != CHECKPOINT:
            runtime, key = self.runtime(active.content_revision)
            result = runtime.run(self.activity_states.get(key), body["action"])
            self.activity_states[key] = result["snapshot"]
        elif operation == "mode" and active and active.kind == BlockKind.SIMULATION:
            key = self.plan.objective, active.content_revision
            previous = self.modes.get(key, "guided")
            self.modes[key] = body["mode"]
            try:
                self.runtime(active.content_revision)[0].run()
            except ValueError:
                self.modes[key] = previous
                raise
        elif (
            operation == "continue" and active and active.content_revision != CHECKPOINT
        ):
            runtime, key = self.runtime(active.content_revision)
            if not runtime.run(self.activity_states.get(key))["completed"]:
                raise ValueError("Complete the activity before continuing.")
            self.plan = record_block_completion(
                self.plan, active, expected_revision=self.plan.revision
            )
        elif (
            operation == "checkpoint"
            and active
            and active.content_revision == CHECKPOINT
        ):
            self.checkpoint = mock_checkpoint(body["outcome"])["outcome"]
            if self.checkpoint in ("correct_independent", "completed"):
                self.plan = record_block_completion(
                    self.plan, active, expected_revision=self.plan.revision
                )
            elif self.checkpoint == "incorrect_independent":
                self.changed = True
                self.replan(EventTrigger.DIFFICULTY_EVIDENCE)
        elif operation in ("presentation", "regenerate"):
            self.presentation(
                body.get("choice", self.choice), regenerate=operation == "regenerate"
            )
        elif operation in ("academic", "difficulty"):
            self.changed = True
            self.replan(
                EventTrigger.ACADEMIC_CONTEXT_CHANGED
                if operation == "academic"
                else EventTrigger.DIFFICULTY_EVIDENCE
            )
            self.notice = (
                "Your learning plan was checked against the updated practice context."
            )
        elif operation == "authorization":
            previous = self.plan
            previous_scenario = self.scenario
            self.scenario = body["scenario"]
            objective = (
                replace(previous.objective, release_id="lab-release-v2")
                if body.get("newRelease")
                else previous.objective
            )
            try:
                # Phase 2 needs the old release to invalidate the previous plan.
                _, _, ranked, _ = catalog(
                    self.profile, self.scenario, objective=objective
                )
                event = ReplanEvent(
                    uuid4().hex,
                    previous.experience_id,
                    previous.revision,
                    EventTrigger.AUTHORIZATION_CHANGED,
                )
                self.plan = replan_fixture_experience(previous, event, ranked).plan
            except ValueError:
                self.scenario = previous_scenario
                raise
            if objective != previous.objective:
                self.activity_states.clear()
            self.pending = None
            self.notice = "Content access was checked again."
            self.remove_invalid_states()
        elif (
            operation == "remediation"
            and self.profile == 4
            and self.saved_plan is None
            and self.scenario == "ready"
        ):
            self.saved_plan = self.plan
            self.saved_choice = self.choice, self.choice_target
            self.saved_checkpoint, self.checkpoint = self.checkpoint, None
            self.pending = None
            _, _, _, self.plan = catalog(
                self.profile,
                self.scenario,
                objective=replace(
                    PREREQUISITE, release_id=self.plan.objective.release_id
                ),
            )
            self.choice, self.choice_target = "automatic", None
            self.notice = "Mock academic support opened a prerequisite review."
        elif (
            operation == "return"
            and self.saved_plan is not None
            and self.plan.status == "complete"
        ):
            release = self.plan.objective.release_id
            self.plan, self.saved_plan = self.saved_plan, None
            self.choice, self.choice_target = self.saved_choice
            self.saved_choice = None
            self.checkpoint, self.saved_checkpoint = self.saved_checkpoint, None
            self.pending = None
            if release != self.plan.objective.release_id:
                self.apply(
                    {
                        "operation": "authorization",
                        "scenario": self.scenario,
                        "newRelease": True,
                    }
                )
            else:
                self.replan(EventTrigger.REMEDIATION_RETURN)
            self.notice = "Mock academic support cleared the return to recall."
        else:
            raise ValueError("That action is unavailable at this step.")


class WorkspaceStore:
    """Process-local synthetic repository. Browser storage holds only a versioned handle."""

    def __init__(self):
        self.records = {}

    def handle(self, body):
        operation = body["operation"]
        if operation == "start":
            profile = body["profile"]
            _, _, _, plan = catalog(profile, "ready")
            if len(self.records) >= 128:
                self.records.pop(next(iter(self.records)))
            token = uuid4().hex
            workspace = self.records[token] = Workspace(profile, plan)
        else:
            token = body.get("token")
            if (
                type(body.get("version")) is not int
                or body["version"] != VERSION
                or token not in self.records
            ):
                raise ValueError(
                    "This saved experience is obsolete or unavailable. Start a new fixture."
                )
            workspace = self.records[token]
            if operation not in ("resume", "review"):
                if body.get("revision") != workspace.plan.revision:
                    raise ValueError(
                        "The experience changed. Refresh before trying again."
                    )
                workspace.apply(body)
        return workspace.view(token, body["review"] if operation == "review" else None)
