"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/services/api-client";
import type { Dashboard, ConceptDetailData } from "@/services/api-types";
import { useRequiredLive } from "./session";
import { apiErrorText } from "./instructor-api";
import { useInstructor } from "@/features/instructor/portal/context";

export function LiveDashboard({ conceptId }: { conceptId?: string }) {
  const { course } = useRequiredLive();
  if (!course) return <p>No course assigned.</p>;
  return <DashboardContent key={`${course.id}:${conceptId ?? ""}`} courseId={course.id} conceptId={conceptId} />;
}

function DashboardContent({ courseId, conceptId }: { courseId: string; conceptId?: string }) {
  const { language } = useInstructor();
  const [data, setData] = useState<Dashboard | ConceptDetailData | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let active = true;
    (conceptId ? api.conceptDetail(courseId, conceptId) : api.dashboard(courseId)).then(value => { if (active) setData(value); }).catch(e => { if (active) setError(e); });
    return () => { active = false; };
  }, [courseId, conceptId]);
  if (error) return <p role="alert">{apiErrorText(error)}</p>;
  if (!data) return <p role="status">Loading?</p>;
  if ("objective" in data) return <div className="space-y-5"><h1 className="text-3xl font-semibold">{data.objective.title?.[language] ?? data.objective.id}</h1><h2 className="text-xl font-semibold">Mastery bands</h2><ul>{Object.entries(data.bands ?? {}).map(([band, count]) => <li key={band}>{band}: {count}</li>)}</ul><h2 className="text-xl font-semibold">Common wrong options</h2><ul>{(data.common_wrong_options ?? []).map((row, i) => <li key={i}>{row.item_id} ? {row.option_id}: {row.count}</li>)}</ul></div>;
  return <div className="space-y-5"><h1 className="text-3xl font-semibold">Course dashboard</h1><p>Students: {data.students}</p><h2 className="text-xl font-semibold">Objectives</h2><ul className="space-y-2">{(data.objectives ?? []).map(o => <li key={o.objective_id}><Link className="underline" href={`/instructor/concepts/${encodeURIComponent(o.objective_id)}`}>{o.title?.[language] ?? o.objective_id}</Link> ? {o.mean_mastery}</li>)}</ul><h2 className="text-xl font-semibold">At risk</h2><ul>{(data.at_risk ?? []).map(s => <li key={s.student_id}>{s.name?.[language] ?? s.student_id} ? {s.reason_code}</li>)}</ul></div>;
}
