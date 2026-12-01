"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, GitBranch, RotateCcw, Send, WifiOff } from "lucide-react";
import { api } from "@/services/api-client";
import type { GraphProposal } from "@/services/api-types";
import { apiErrorText } from "@/features/instructor/live/instructor-api";
import type { LiveCourse } from "@/features/instructor/live/session";
import { EmptyState, ErrorState } from "@/components/feedback/states";
import { Button } from "@/components/ui/button";
import { GraphExplorer, type ReviewHandlers } from "./knowledge-graph/explorer";
import { useGraphCopy } from "./knowledge-graph/copy";
import { dirtyCount, edgeRows, initialReview, reviewPayload, setConceptRejected, setEdgeDecision, undecidedCount, type ReviewState } from "./knowledge-graph/model";
import { useOnline } from "./knowledge-graph/use-online";

/**
 * Pre-publish review of the latest knowledge proposal, drawn as a graph (IN4, D41, D42).
 * The screen keeps decisions locally and submits the complete keep set; the backend validates
 * (cycles, evidence, published state) and its messages are shown as sent.
 */
export function ProposalReview({ course }: { course: LiveCourse }) {
  const { lang, t } = useGraphCopy();
  const online = useOnline();
  const [proposal, setProposal] = useState<GraphProposal | null>(null);
  const [initial, setInitial] = useState<ReviewState | null>(null);
  const [state, setState] = useState<ReviewState | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [loading, setLoading] = useState(course.can_review);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!course.can_review) return;
    let active = true;
    api.proposal(course.id).then(value => {
      if (!active) return;
      const clean = { ...value, concepts: value.concepts ?? [], edges: value.edges ?? [] };
      const start = initialReview(clean);
      setProposal(clean); setInitial(start); setState(start); setLoadError(null);
    }).catch(e => { if (active) setLoadError(e); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [course.id, course.can_review, version]);

  const dirty = initial && state ? dirtyCount(initial, state) : 0;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const rows = useMemo(() => (proposal && state ? edgeRows(proposal, state, lang) : []), [proposal, state, lang]);
  const layoutEdges = useMemo(() => (proposal?.edges ?? []).map(e => ({ from: e.from_concept, to: e.to_concept })), [proposal]);

  if (!course.can_review) return <p className="text-sm text-muted-foreground">{t("reviewersOnly")}</p>;
  if (loading) return <p role="status" className="text-sm text-muted-foreground">{t("loadingProposal")}</p>;
  if (loadError) {
    return <ErrorState title={t("proposalError")} description={apiErrorText(loadError)} action={<Button size="sm" variant="outline" onClick={() => { setLoading(true); setVersion(v => v + 1); }}><RotateCcw aria-hidden="true" />{t("retry")}</Button>} />;
  }
  if (!proposal?.proposal_id || !state || !initial || (!proposal.concepts.length && !proposal.edges.length)) {
    return <EmptyState icon={GitBranch} title={t("emptyProposal")} description={t("emptyProposalWhy")} />;
  }

  const update = (next: (s: ReviewState) => ReviewState) => { setState(s => (s ? next(s) : s)); setMessage(""); setSubmitError(null); };
  const handlers: ReviewHandlers = {
    decide: (id, decision) => update(s => setEdgeDecision(s, id, decision)),
    retype: (id, type) => update(s => setEdgeDecision(s, id, s.edges[id]?.decision ?? "proposed", type)),
    undo: id => update(s => ({ ...s, edges: { ...s.edges, [id]: initial.edges[id] } })),
    changed: id => initial.edges[id]?.decision !== state.edges[id]?.decision || initial.edges[id]?.type !== state.edges[id]?.type,
    rejectConcept: (id, rejected) => update(s => setConceptRejected(s, id, rejected)),
    rejectedConcepts: state.rejectedConcepts,
    disabled: busy,
  };
  const undecided = undecidedCount(proposal, state);

  async function submit() {
    if (!proposal || !state || busy || undecided || !online) return;
    setBusy(true); setSubmitError(null); setMessage("");
    try {
      await api.reviewEdges(course.id, reviewPayload(proposal, state));
      setMessage(t("saved"));
      setVersion(v => v + 1);
    } catch (e) { setSubmitError(e); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      {!online ? <p role="status" className="flex items-center gap-2 rounded-lg bg-warning-soft p-3 text-sm text-warning-ink"><WifiOff aria-hidden="true" className="size-4" />{t("offline")}</p> : null}
      {message ? <p role="status" className="rounded-lg bg-success-soft p-3 text-sm text-success-ink">{message}</p> : null}
      <GraphExplorer concepts={proposal.concepts} edges={rows} layoutEdges={layoutEdges} mode="review" review={handlers} lang={lang} t={t} />
      {dirty || submitError ? (
        <div role="region" aria-label={t("submit")} className="sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-ai bg-card p-3 shadow-lg">
          <p className="text-sm font-semibold text-foreground" data-testid="unsaved-count">{dirty} {t("unsaved")}</p>
          {undecided ? <p className="text-sm text-muted-foreground">{undecided} {t("undecided")}</p> : null}
          {submitError ? <p role="alert" className="flex basis-full items-start gap-2 text-sm text-danger-ink"><AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span>{apiErrorText(submitError)}</span></p> : null}
          <div className="ms-auto flex gap-2">
            <Button size="sm" variant="ghost" disabled={busy || !dirty} onClick={() => { setState(initial); setSubmitError(null); }}>
              <RotateCcw aria-hidden="true" />
              {t("discard")}
            </Button>
            <Button size="sm" disabled={busy || !!undecided || !online} onClick={submit}>
              <Send aria-hidden="true" />
              {busy ? t("submitting") : t("submit")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
