"use client";

import { CheckCircle2, Circle, TriangleAlert } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { ConceptNodeState, LearningStructure, StructureNode, SubConcept } from "@/services/api-types";
import { BAND, NODE_STATE } from "./strings";
import { PanelStatus } from "./panel-status";
import { useLearningSession as useLiveSession } from "./session";

const STATE_ICON: Record<ConceptNodeState, typeof Circle> = { completed: CheckCircle2, available: Circle, locked: TriangleAlert };
const STATE_TONE: Record<ConceptNodeState, string> = { completed: "text-success", available: "text-muted-foreground", locked: "text-warning" };

/** Counts backend `completed` states (concepts and sub-concepts); no thresholds are applied here. */
export function structureProgress(structure: LearningStructure) {
  const nodes = [...structure.lectures.flatMap(lecture => lecture.concepts), ...structure.unassigned].flatMap(node => [node, ...node.sub_concepts]);
  return { done: nodes.filter(node => node.state === "completed").length, total: nodes.length };
}

export function LearningNav({ courseTitle, structure, loading, error, onRetry, selectedId, onSelect }: {
  courseTitle: string; structure: LearningStructure | null; loading: boolean; error: unknown; onRetry: () => void;
  selectedId: string | null; onSelect: (conceptId: string) => void;
}) {
  const { t, tp, text } = useLiveSession();
  const progress = structure ? structureProgress(structure) : null;
  const empty = !!structure && !structure.lectures.some(lecture => lecture.concepts.length) && !structure.unassigned.length;

  const item = (node: StructureNode | SubConcept, nested = false) => {
    const Icon = STATE_ICON[node.state];
    const selected = node.concept_id === selectedId;
    return <button type="button" onClick={() => onSelect(node.concept_id)} aria-current={selected ? "true" : undefined}
      data-testid="nav-concept" data-state={node.state}
      className={cn("flex w-full items-start gap-2 rounded-lg px-2 py-2 text-start text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring", nested && "ps-7", selected && "bg-secondary font-semibold text-primary")}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", STATE_TONE[node.state])} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block">{text(node.label)}</span>
        <span className="block text-xs font-normal text-muted-foreground">{tp(NODE_STATE[node.state])} · {tp(BAND[node.evidence_band])}</span>
      </span>
    </button>;
  };
  const list = (nodes: StructureNode[]) => <ul className="space-y-0.5">{nodes.map(node => <li key={node.concept_id}>
    {item(node)}
    {!!node.sub_concepts.length && <ul className="space-y-0.5">{node.sub_concepts.map(sub => <li key={sub.concept_id}>{item(sub, true)}</li>)}</ul>}
  </li>)}</ul>;

  return <nav aria-label={t("Course navigation", "التنقل في المقرر")} className="space-y-4">
    <div className="space-y-2">
      <p className="text-sm font-medium text-primary">{t("Course", "المقرر")}</p>
      <h2 className="text-lg font-semibold leading-tight">{courseTitle}</h2>
      {progress && <div className="space-y-1">
        <div className="flex justify-between text-xs text-muted-foreground"><span>{t("Course progress", "تقدم المقرر")}</span><span className="tabular-nums">{progress.done} / {progress.total}</span></div>
        <Progress value={progress.total ? (progress.done / progress.total) * 100 : 0} tone="success" aria-label={t("Course progress", "تقدم المقرر")} />
      </div>}
    </div>
    <PanelStatus loading={loading && !structure} error={error} onRetry={onRetry} empty={empty} emptyText={t("No learning path is published for this course yet.", "لا يوجد مسار تعلم منشور لهذا المقرر بعد.")} />
    {structure && <div className="space-y-4">
      {structure.lectures.filter(lecture => lecture.concepts.length).map(lecture => <section key={lecture.key} aria-label={lecture.title} className="space-y-1">
        <h3 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{lecture.title}</h3>
        {list(lecture.concepts)}
      </section>)}
      {!!structure.unassigned.length && <section aria-label={t("Concepts", "المفاهيم")} className="space-y-1">
        <h3 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("Concepts", "المفاهيم")}</h3>
        {list(structure.unassigned)}
      </section>}
    </div>}
  </nav>;
}
