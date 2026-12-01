"use client";
import { useId, useMemo, useState } from "react";
import { ArrowRight, Ban, CheckCircle2, Crosshair, List, Maximize2, Network, RotateCcw, Search, Undo2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Bilingual, EdgeType } from "@/services/api-types";
import { GraphCanvas, type CanvasRequest, type Selection } from "./graph-canvas";
import { decisionKey, kindLabel, type T } from "./copy";
import { EDGE_TYPES, flowEdgeSpecs, layeredLayout, neighbourhood, pickLabel, searchConcepts, type Decision, type EdgeRow, type Lang } from "./model";

export type ExplorerConcept = { id: string; label: Bilingual; evidence_ids?: string[] };
export type ExplorerEdge = Omit<EdgeRow, "decision"> & { decision?: Decision };

/** Review callbacks: present only on the pre-publish proposal. */
export type ReviewHandlers = {
  decide: (edgeId: string, decision: Decision) => void;
  retype: (edgeId: string, type: EdgeType) => void;
  undo: (edgeId: string) => void;
  changed: (edgeId: string) => boolean;
  rejectConcept: (conceptId: string, rejected: boolean) => void;
  rejectedConcepts: string[];
  disabled: boolean;
};

const LARGE = 60;
const decisionTone: Record<Decision, "ai" | "success" | "danger"> = { proposed: "ai", accepted: "success", rejected: "danger" };

/** Directed arrow glyph drawn as an SVG icon (mirrors in RTL); the words are for screen readers. */
export function LinkArrow({ t }: { t: T }) {
  return (
    <>
      <ArrowRight aria-hidden="true" data-testid="link-arrow" className="mx-1 inline-block size-4 shrink-0 align-[-3px] text-muted-foreground rtl:rotate-180" />
      <span className="sr-only"> {t("prerequisiteFor")} </span>
    </>
  );
}

export function Legend({ t, mode }: { t: T; mode: "review" | "published" }) {
  const items = (mode === "review"
    ? [{ key: "proposed", decision: "proposed" as const }, { key: "accepted", decision: "accepted" as const }, { key: "rejected", decision: "rejected" as const }].map(i => ({ label: t(i.key as "proposed"), spec: flowEdgeSpecs([{ id: i.key, from: "a", to: "b", status: i.decision }])[0] }))
    : [{ label: t("kindPrerequisite"), kind: "prerequisite" }, { label: t("kindPartOf"), kind: "part_of" }, { label: t("kindOther"), kind: "related" }].map(i => ({ label: i.label, spec: flowEdgeSpecs([{ id: i.kind, from: "a", to: "b", kind: i.kind }])[0] })));
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" role="list" aria-label={t("legend")}>
      {items.map(i => (
        <li key={i.label} className="flex items-center gap-1.5">
          <svg width="34" height="10" viewBox="0 0 34 10" aria-hidden="true" className="rtl:-scale-x-100">
            <line x1="0" y1="5" x2="26" y2="5" stroke={i.spec.stroke} strokeWidth="2" strokeDasharray={i.spec.dash} opacity={i.spec.opacity} />
            {i.spec.marker === "arrowclosed"
              ? <path d="M 25 1 L 33 5 L 25 9 z" fill={i.spec.stroke} opacity={i.spec.opacity} />
              : <path d="M 25 1 L 33 5 L 25 9" fill="none" stroke={i.spec.stroke} strokeWidth="1.5" />}
          </svg>
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Graph + list explorer shared by the proposal review and the published graph. Both views read
 * the same rows and selection, so a decision made in one shows in the other.
 */
export function GraphExplorer({
  concepts,
  edges,
  layoutEdges,
  mode,
  review,
  lang,
  t,
}: {
  concepts: ExplorerConcept[];
  edges: ExplorerEdge[];
  layoutEdges: { from: string; to: string }[];
  mode: "review" | "published";
  review?: ReviewHandlers;
  lang: Lang;
  t: T;
}) {
  const uid = useId();
  const [view, setView] = useState<"graph" | "list">("graph");
  const [selection, setSelection] = useState<Selection>(null);
  const [query, setQuery] = useState("");
  const [focusOnly, setFocusOnly] = useState(false);
  const [hideRejected, setHideRejected] = useState(false);
  const [request, setRequest] = useState<{ n: number; value: CanvasRequest } | null>(null);
  const ask = (value: CanvasRequest) => setRequest(r => ({ n: (r?.n ?? 0) + 1, value }));

  const rtl = lang === "ar";
  const ids = useMemo(() => concepts.map(c => c.id), [concepts]);
  const positions = useMemo(() => layeredLayout(ids, layoutEdges, { rtl }), [ids, layoutEdges, rtl]);
  const rejected = useMemo(() => new Set(review?.rejectedConcepts ?? []), [review?.rejectedConcepts]);
  const labelOf = useMemo(() => new Map(concepts.map(c => [c.id, pickLabel(c.label, lang, c.id)])), [concepts, lang]);

  const anchor = selection?.kind === "node" ? selection.id : null;
  const selectedEdge = selection?.kind === "edge" ? edges.find(e => e.id === selection.id) ?? null : null;
  const anchorConcept = anchor ? concepts.find(c => c.id === anchor) ?? null : null;
  const hasDetail = !!(selectedEdge || anchorConcept);
  const near = useMemo(() => {
    if (selectedEdge) return new Set([selectedEdge.from, selectedEdge.to]);
    return anchor ? neighbourhood(anchor, edges) : new Set<string>();
  }, [anchor, selectedEdge, edges]);

  const visibleEdges = useMemo(() => edges.filter(e =>
    !(hideRejected && e.decision === "rejected")
    && !(focusOnly && anchor && e.from !== anchor && e.to !== anchor)), [edges, hideRejected, focusOnly, anchor]);
  const visibleNodes = useMemo(() => {
    const keep = focusOnly && anchor ? neighbourhood(anchor, edges) : null;
    return concepts.filter(c => !keep || keep.has(c.id)).map(c => ({ id: c.id, label: labelOf.get(c.id) ?? c.id, rejected: rejected.has(c.id) }));
  }, [concepts, focusOnly, anchor, edges, labelOf, rejected]);
  const specs = useMemo(() => flowEdgeSpecs(visibleEdges.map(e => ({ id: e.id, from: e.from, to: e.to, kind: e.type ?? e.kind, status: e.decision }))), [visibleEdges]);
  const matches = useMemo(() => searchConcepts(query, concepts, lang), [query, concepts, lang]);

  const choose = (id: string) => {
    setSelection({ kind: "node", id });
    setQuery("");
    if (view === "graph") ask({ kind: "focus", id });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("viewLabel")} className="inline-flex rounded-lg border border-border p-0.5">
          {(["graph", "list"] as const).map(v => (
            <Button key={v} size="sm" variant={view === v ? "secondary" : "ghost"} aria-pressed={view === v} onClick={() => setView(v)}>
              {v === "graph" ? <Network aria-hidden="true" /> : <List aria-hidden="true" />}
              {t(v === "graph" ? "viewGraph" : "viewList")}
            </Button>
          ))}
        </div>
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <Search aria-hidden="true" className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && matches[0]) { e.preventDefault(); choose(matches[0].id); } }}
            aria-label={t("search")}
            placeholder={t("search")}
            aria-controls={`${uid}-matches`}
            className="h-9 w-full rounded-lg border border-input bg-card ps-8 pe-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {query.trim() ? (
            <ul id={`${uid}-matches`} role="list" className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-border bg-card p-1 shadow-md">
              {matches.length ? matches.map(m => (
                <li key={m.id}>
                  <button type="button" onClick={() => choose(m.id)} className="w-full rounded-md px-2 py-1.5 text-start text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
                    {labelOf.get(m.id)}
                  </button>
                </li>
              )) : <li className="px-2 py-1.5 text-sm text-muted-foreground">{t("noMatch")}</li>}
            </ul>
          ) : null}
        </div>
        {view === "graph" ? (
          <Button size="sm" variant="outline" onClick={() => ask({ kind: "fit" })}>
            <Maximize2 aria-hidden="true" />
            {t("fit")}
          </Button>
        ) : null}
        <label className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <input type="checkbox" checked={focusOnly} disabled={!anchor} onChange={e => setFocusOnly(e.target.checked)} className="size-4 accent-[var(--ai)]" />
          <Crosshair aria-hidden="true" className="size-4" />
          {t("focus")}
        </label>
        {mode === "review" ? (
          <label className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <input type="checkbox" checked={hideRejected} onChange={e => setHideRejected(e.target.checked)} className="size-4 accent-[var(--ai)]" />
            {t("hideRejected")}
          </label>
        ) : null}
      </div>
      <Legend t={t} mode={mode} />
      {concepts.length > LARGE ? <p className="text-xs text-muted-foreground">{t("largeGraph")}</p> : null}

      {/* The drawing gets the full width; its details float over the canvas corner (md+) while
          something is selected, so fit-view has room for readable labels. */}
      <div className={view === "graph" ? "relative" : "grid gap-4 xl:grid-cols-12"}>
        <div className={cn("min-w-0", view === "list" && "xl:col-span-8")}>
          {view === "graph" ? (
            <GraphCanvas nodes={visibleNodes} edges={specs} positions={positions} selection={selection} near={near} onSelect={setSelection} request={request} lang={lang} label={t("graphLabel")} />
          ) : (
            <EdgeTable rows={visibleEdges} selection={selection} onSelect={setSelection} review={review} t={t} mode={mode} />
          )}
        </div>
        <aside
          className={cn("min-w-0", view === "list" ? "xl:col-span-4"
            : hasDetail ? "mt-3 md:absolute md:end-3 md:top-3 md:z-10 md:mt-0 md:max-h-[calc(100%-10rem)] md:w-80 md:overflow-y-auto md:rounded-lg md:shadow-lg"
              : "mt-2")}
          aria-live="polite"
        >
          <DetailPanel
            concept={anchorConcept}
            edge={selectedEdge}
            edges={edges}
            labelOf={labelOf}
            onSelect={setSelection}
            review={review}
            lang={lang}
            t={t}
          />
        </aside>
      </div>
    </div>
  );
}

function DecisionBadge({ decision, t }: { decision?: Decision; t: T }) {
  if (!decision) return <Badge tone="success">{t("published")}</Badge>;
  return <Badge tone={decisionTone[decision]} data-decision={decision}>{t(decisionKey[decision])}</Badge>;
}

function EdgeActions({ edge, review, t, compact = false }: { edge: ExplorerEdge; review: ReviewHandlers; t: T; compact?: boolean }) {
  const conceptOff = review.rejectedConcepts.includes(edge.from) || review.rejectedConcepts.includes(edge.to);
  const off = review.disabled || conceptOff;
  return (
    <div className={cn("flex gap-1.5", compact ? "flex-nowrap" : "flex-wrap")}>
      <Button size="sm" variant={edge.decision === "accepted" ? "default" : "outline"} aria-pressed={edge.decision === "accepted"} disabled={off} onClick={() => review.decide(edge.id, "accepted")}>
        <CheckCircle2 aria-hidden="true" />
        {t("accept")}
      </Button>
      <Button size="sm" variant={edge.decision === "rejected" && !conceptOff ? "destructive" : "outline"} aria-pressed={edge.decision === "rejected"} disabled={off} onClick={() => review.decide(edge.id, "rejected")}>
        <XCircle aria-hidden="true" />
        {t("reject")}
      </Button>
      {review.changed(edge.id) ? (
        <Button size="sm" variant="ghost" disabled={review.disabled} onClick={() => review.undo(edge.id)}>
          <Undo2 aria-hidden="true" />
          {t("undo")}
        </Button>
      ) : null}
    </div>
  );
}

function EdgeTable({ rows, selection, onSelect, review, t, mode }: { rows: ExplorerEdge[]; selection: Selection; onSelect: (s: Selection) => void; review?: ReviewHandlers; t: T; mode: "review" | "published" }) {
  return (
    <div className="max-h-[560px] overflow-auto rounded-lg border border-border">
      <table className="w-full text-sm" data-testid="edge-table">
        <caption className="sr-only">{t(mode === "review" ? "proposedLinks" : "publishedLinks")}</caption>
        <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="p-2 text-start">{t("link")}</th>
            <th scope="col" className="p-2 text-start">{t("relationType")}</th>
            <th scope="col" className="p-2 text-start">{t("status")}</th>
            {review ? <th scope="col" className="p-2 text-start">{t("actions")}</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const chosen = selection?.kind === "edge" && selection.id === r.id;
            return (
              <tr key={r.id} data-edge-id={r.id} className={cn("border-t border-border align-top", chosen && "bg-ai-soft/40")}>
                <td className="p-2">
                  <button type="button" aria-pressed={chosen} onClick={() => onSelect({ kind: "edge", id: r.id })} className="rounded text-start font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                    {r.fromLabel}
                    <LinkArrow t={t} />
                    {r.toLabel}
                  </button>
                </td>
                <td className="p-2 text-muted-foreground">{kindLabel(t, r.type ?? r.kind)}</td>
                <td className="p-2"><DecisionBadge decision={r.decision} t={t} /></td>
                {review ? <td className="p-2"><EdgeActions edge={r} review={review} t={t} compact /></td> : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Citations({ ids, t }: { ids: string[]; t: T }) {
  return (
    <div>
      <h4 className="text-xs font-semibold text-muted-foreground">{t("citations")}</h4>
      {ids.length ? (
        <ul className="mt-1 flex flex-wrap gap-1" role="list">
          {ids.map(id => <li key={id}><code className="rounded bg-muted px-1.5 py-0.5 text-[11px]" dir="ltr">{id}</code></li>)}
        </ul>
      ) : <p className="mt-1 text-sm text-muted-foreground">{t("noCitations")}</p>}
    </div>
  );
}

function DetailPanel({
  concept,
  edge,
  edges,
  labelOf,
  onSelect,
  review,
  lang,
  t,
}: {
  concept: ExplorerConcept | null;
  edge: ExplorerEdge | null;
  edges: ExplorerEdge[];
  labelOf: Map<string, string>;
  onSelect: (s: Selection) => void;
  review?: ReviewHandlers;
  lang: Lang;
  t: T;
}) {
  const box = "space-y-3 rounded-lg border border-border bg-card p-4";
  if (edge) {
    return (
      <section className={box} aria-label={t("link")} data-testid="detail-panel">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("link")}</p>
        <h3 className="font-semibold text-foreground">
          <button type="button" className="hover:underline" onClick={() => onSelect({ kind: "node", id: edge.from })}>{edge.fromLabel}</button>
          <LinkArrow t={t} />
          <button type="button" className="hover:underline" onClick={() => onSelect({ kind: "node", id: edge.to })}>{edge.toLabel}</button>
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <DecisionBadge decision={edge.decision} t={t} />
          {!review ? <Badge tone="outline">{kindLabel(t, edge.type ?? edge.kind)}</Badge> : null}
        </div>
        {review ? (
          <>
            <label className="block text-sm">
              <span className="text-xs font-semibold text-muted-foreground">{t("relationType")}</span>
              <select
                className="mt-1 block h-9 w-full rounded-lg border border-input bg-card px-2 text-sm"
                value={edge.type ?? ""}
                disabled={review.disabled}
                onChange={e => review.retype(edge.id, e.target.value as EdgeType)}
              >
                {edge.type ? null : <option value="">{edge.kind}</option>}
                {EDGE_TYPES.map(k => <option key={k} value={k}>{kindLabel(t, k)}</option>)}
              </select>
            </label>
            {review.rejectedConcepts.includes(edge.from) || review.rejectedConcepts.includes(edge.to) ? <p className="text-sm text-danger-ink">{t("conceptRejected")}</p> : null}
            <EdgeActions edge={edge} review={review} t={t} />
          </>
        ) : null}
        <Citations ids={edge.evidenceIds} t={t} />
      </section>
    );
  }
  if (concept) {
    const incoming = edges.filter(e => e.to === concept.id);
    const outgoing = edges.filter(e => e.from === concept.id);
    const other = lang === "ar" ? concept.label.en : concept.label.ar;
    const isRejected = review?.rejectedConcepts.includes(concept.id) ?? false;
    const list = (items: ExplorerEdge[], end: "from" | "to") => items.length ? (
      <ul className="mt-1 space-y-1" role="list">
        {items.map(e => (
          <li key={e.id} className="flex items-center justify-between gap-2">
            <button type="button" className="text-start text-sm hover:underline" onClick={() => onSelect({ kind: "edge", id: e.id })}>
              {labelOf.get(e[end]) ?? e[end]}
            </button>
            <DecisionBadge decision={e.decision} t={t} />
          </li>
        ))}
      </ul>
    ) : <p className="mt-1 text-sm text-muted-foreground">{t("none")}</p>;
    return (
      <section className={box} aria-label={t("concept")} data-testid="detail-panel">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("concept")}</p>
        <h3 className={cn("font-semibold text-foreground", isRejected && "line-through")}>{labelOf.get(concept.id)}</h3>
        {other ? <p className="text-sm text-muted-foreground" lang={lang === "ar" ? "en" : "ar"} dir={lang === "ar" ? "ltr" : "rtl"}>{other}</p> : null}
        {review ? (
          <div className="space-y-2">
            {isRejected ? <p className="text-sm text-danger-ink">{t("conceptRejected")}</p> : null}
            <Button size="sm" variant={isRejected ? "outline" : "destructive"} disabled={review.disabled} onClick={() => review.rejectConcept(concept.id, !isRejected)}>
              {isRejected ? <RotateCcw aria-hidden="true" /> : <Ban aria-hidden="true" />}
              {t(isRejected ? "restoreConcept" : "rejectConcept")}
            </Button>
          </div>
        ) : null}
        <Citations ids={concept.evidence_ids ?? []} t={t} />
        <div>
          <h4 className="text-xs font-semibold text-muted-foreground">{t("incoming")}</h4>
          {list(incoming, "from")}
        </div>
        <div>
          <h4 className="text-xs font-semibold text-muted-foreground">{t("outgoing")}</h4>
          {list(outgoing, "to")}
        </div>
      </section>
    );
  }
  return <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground" data-testid="detail-panel">{t("selectHint")}</p>;
}
