"use client";
import { useEffect, useState } from "react";
import { api } from "@/services/api-client";
import type { EdgeType, GraphProposal } from "@/services/api-types";
import { apiErrorText } from "@/features/instructor/live/instructor-api";
import type { LiveCourse } from "@/features/instructor/live/session";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const kinds: EdgeType[] = ["prerequisite", "related", "optional_bridge", "is_a", "part_of", "used_in", "solves"];
type Choice = { keep: boolean | null; type: EdgeType | "" };
export function ProposalReview({ course }: { course: LiveCourse }) {
  const [proposal, setProposal] = useState<GraphProposal | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!course.can_review) return;
    let active = true;
    api.proposal(course.id).then(value => {
      if (!active) return;
      setProposal({ ...value, concepts: value.concepts ?? [], edges: value.edges ?? [] });
      setChoices(Object.fromEntries((value.edges ?? []).map(edge => [edge.id, { keep: edge.status === "proposed" ? null : edge.status === "kept", type: kinds.includes(edge.kind as EdgeType) ? edge.kind as EdgeType : "" }])));
      setError(null);
    }).catch(e => { if (active) setError(e); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [course.id, course.can_review, version]);
  if (!course.can_review) return <p>Only course reviewers can view and review proposed links.</p>;
  const labels = Object.fromEntries((proposal?.concepts ?? []).map(c => [c.id, c.label?.en ?? c.id]));
  async function save() {
    if (!proposal?.proposal_id || busy || proposal.edges.some(e => choices[e.id]?.keep === null || (choices[e.id]?.keep && !choices[e.id]?.type))) return;
    setBusy(true); setError(null); setMessage("");
    try {
      await api.reviewEdges(course.id, { proposal_id: proposal.proposal_id, accept: proposal.edges.filter(e => choices[e.id]?.keep).map(e => ({ from: e.from_concept, to: e.to_concept, type: choices[e.id].type as EdgeType })) });
      setMessage("Review saved."); setVersion(v => v + 1);
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  return <Card><CardHeader><CardTitle>Proposed links</CardTitle></CardHeader><CardContent className="space-y-4">
    {error ? <p role="alert">{apiErrorText(error)}</p> : null}{message && <p role="status">{message}</p>}
    {loading && <p role="status">Loading proposal?</p>}
    {!loading && !error && !proposal?.edges.length && <p>No proposed links to review.</p>}
    <ul className="space-y-3">{proposal?.edges.map(edge => <li key={edge.id} className="rounded-lg border p-3 space-y-2">
      <p>{labels[edge.from_concept] ?? edge.from_concept} ? {labels[edge.to_concept] ?? edge.to_concept} ? {edge.status}</p>
      <label className="mr-4">Decision <select className="rounded border p-2" value={choices[edge.id]?.keep === null ? "" : choices[edge.id]?.keep ? "keep" : "drop"} disabled={busy} onChange={e => setChoices(c => ({ ...c, [edge.id]: { ...c[edge.id], keep: e.target.value === "" ? null : e.target.value === "keep" } }))}><option value="">Choose</option><option value="keep">Keep</option><option value="drop">Drop</option></select></label>
      <label>Type <select className="rounded border p-2" value={choices[edge.id]?.type ?? ""} disabled={busy || !choices[edge.id]?.keep} onChange={e => setChoices(c => ({ ...c, [edge.id]: { ...c[edge.id], type: e.target.value as EdgeType } }))}><option value="">Choose type</option>{kinds.map(kind => <option key={kind} value={kind}>{kind}</option>)}</select></label>
    </li>)}</ul>
    {!!proposal?.edges.length && <Button disabled={busy || !proposal.proposal_id || proposal.edges.some(e => choices[e.id]?.keep == null || (choices[e.id]?.keep && !choices[e.id]?.type))} onClick={save}>Save link review</Button>}
  </CardContent></Card>;
}
