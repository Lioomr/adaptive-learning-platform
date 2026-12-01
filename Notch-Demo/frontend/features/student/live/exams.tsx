"use client";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/services/api-client";
import type { AttemptRequest, ExamPlan, Item, Path, Readiness, SurveyAnswers } from "@/services/api-types";
import { nextClientSequence } from "@/services/practice-session";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiFeedback, useLiveSession } from "./workspace";

type Kind = "readiness" | "mock" | "posttest" | "survey";
export function LiveExamScreen({ kind }: { kind: Kind }) {
  const { me } = useLiveSession();
  const courses = me.courses.filter(c => c.access_role === "student");
  const [courseId, setCourseId] = useState(courses[0]?.course_id ?? "");
  return <div className="space-y-5"><label>Course <select className="rounded border p-2" value={courseId} onChange={e => setCourseId(e.target.value)}>{courses.map(c => <option key={c.course_id} value={c.course_id}>{c.course_id}</option>)}</select></label>{courseId ? <ExamContent key={`${kind}:${courseId}`} kind={kind} courseId={courseId} /> : <p>No enrolled course.</p>}</div>;
}
function ExamContent({ kind, courseId }: { kind: Kind; courseId: string }) {
  if (kind === "readiness") return <ReadinessScreen courseId={courseId} />;
  if (kind === "survey") return <SurveyScreen courseId={courseId} />;
  return <AssessmentScreen courseId={courseId} kind={kind} />;
}
function ReadinessScreen({ courseId }: { courseId: string }) {
  const { t, text } = useLiveSession();
  const [plan, setPlan] = useState<ExamPlan>({ name: "", date: "", concepts: [] });
  const [path, setPath] = useState<Path | null>(null);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    api.path(courseId).then(v => { if (active) setPath(v); }).catch(e => { if (active) setError(e); });
    api.examPlan(courseId).then(v => { if (active) setPlan(v); }).catch(e => { if (active && !(e instanceof ApiError && e.status === 404)) setError(e); });
    api.readiness(courseId).then(v => { if (active) setReadiness(v); }).catch(e => { if (active && !(e instanceof ApiError && e.status === 404)) setError(e); });
    return () => { active = false; };
  }, [courseId]);
  async function save() {
    setBusy(true); setError(null); setMessage("");
    try { setPlan(await api.saveExamPlan(courseId, plan)); setReadiness(await api.readiness(courseId)); setMessage("Exam plan saved."); } catch (e) { setError(e); } finally { setBusy(false); }
  }
  return <div className="space-y-5"><h1 className="text-3xl font-semibold">{t("Exam readiness", "الاستعداد للامتحان")}</h1><ApiFeedback error={error} t={t} />{message && <p role="status">{message}</p>}
    {readiness && <Card><CardHeader><CardTitle>Readiness: {readiness.readiness === undefined ? "?" : `${Math.round(readiness.readiness * 100)}%`}</CardTitle></CardHeader><CardContent><p>Days left: {readiness.days_left ?? "—"}</p><ul>{readiness.by_objective?.map(row => <li key={row.objective_id}>{row.objective_id}: {Math.round(row.mastery * 100)}% · {row.band}</li>)}</ul></CardContent></Card>}
    <Card><CardHeader><CardTitle>Exam plan</CardTitle></CardHeader><CardContent><form className="space-y-4" onSubmit={e => { e.preventDefault(); void save(); }}>
      <label className="block">Name <input required maxLength={120} className="block rounded border p-2" value={plan.name} onChange={e => setPlan(v => ({ ...v, name: e.target.value }))} /></label>
      <label className="block">Date <input required type="date" className="block rounded border p-2" value={plan.date} onChange={e => setPlan(v => ({ ...v, date: e.target.value }))} /></label>
      <fieldset><legend>Concepts and weights</legend>{path?.objectives?.map(({ objective }) => { const row = plan.concepts.find(c => c.concept_id === objective.id); return <div key={objective.id} className="flex gap-3 py-1"><label><input type="checkbox" checked={!!row} onChange={e => setPlan(v => ({ ...v, concepts: e.target.checked ? [...v.concepts, { concept_id: objective.id, weight: 1 }] : v.concepts.filter(c => c.concept_id !== objective.id) }))} /> {(objective.title ? text(objective.title) : objective.id)}</label>{row && <select aria-label={`Weight: ${(objective.title ? text(objective.title) : objective.id)}`} value={row.weight} onChange={e => setPlan(v => ({ ...v, concepts: v.concepts.map(c => c.concept_id === objective.id ? { ...c, weight: Number(e.target.value) } : c) }))}>{[1,2,3,4,5].map(n => <option key={n}>{n}</option>)}</select>}</div>; })}</fieldset>
      <Button disabled={busy || !plan.concepts.length}>Save exam plan</Button>
    </form></CardContent></Card></div>;
}
function AssessmentScreen({ courseId, kind }: { courseId: string; kind: "mock" | "posttest" }) {
  const { t, text } = useLiveSession();
  const [items, setItems] = useState<Item[] | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [requests, setRequests] = useState<AttemptRequest[] | null>(null);
  const [completed, setCompleted] = useState(0);
  const [examId, setExamId] = useState("");
  const [result, setResult] = useState<Readiness | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function start() {
    setBusy(true); setError(null);
    try {
      if (kind === "mock") { const readiness = await api.readiness(courseId); if (!readiness.exam_id) throw new Error("Create an exam plan before starting a mock exam."); setExamId(readiness.exam_id); setItems(await api.startMock(courseId, readiness.exam_id)); }
      else setItems(await api.startPosttest(courseId));
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  async function finish() {
    if (!items || busy) return;
    const frozen = requests ?? items.map(item => ({ delivery_id: item.delivery_id, client_sequence: nextClientSequence(), ...(answers[item.delivery_id] ? { selected_option_id: answers[item.delivery_id] } : { unknown: true }), context: kind as "mock" | "posttest" }));
    setRequests(frozen); setBusy(true); setError(null);
    try { for (let i = completed; i < frozen.length; i++) { await api.attempt(courseId, frozen[i]); setCompleted(i + 1); } setResult(kind === "mock" ? await api.finishMock(courseId, examId) : await api.finishPosttest(courseId)); } catch (e) { setError(e); } finally { setBusy(false); }
  }
  return <div className="space-y-5"><h1 className="text-3xl font-semibold">{kind === "mock" ? "Mock exam" : "Post-test"}</h1>
    {error instanceof ApiError && error.status === 409 ? <p role="alert">{error.message}</p> : error instanceof Error && !(error instanceof ApiError) ? <p role="alert">{error.message}</p> : <ApiFeedback error={error} t={t} />}
    {result ? <p role="status">Finished. Readiness: {result.readiness === undefined ? "—" : `${Math.round(result.readiness * 100)}%`}</p> : !items ? <Button disabled={busy} onClick={start}>Start</Button> : <><p>Answers are submitted when you finish. Unanswered questions count as unknown.</p>{items.map((item, index) => <Card key={item.delivery_id}><CardHeader><CardTitle>{index + 1}. {text(item.prompt)}</CardTitle></CardHeader><CardContent><fieldset disabled={busy || !!requests} className="space-y-2">{(item.kind === "critique" ? item.steps : item.options)?.map(choice => <label className="block" key={choice.id}><input type="radio" name={item.delivery_id} checked={answers[item.delivery_id] === choice.id} onChange={() => setAnswers(v => ({ ...v, [item.delivery_id]: choice.id }))} /> {text(choice.text)}</label>)}</fieldset></CardContent></Card>)}<Button disabled={busy} onClick={finish}>{requests ? "Retry finish" : "Finish"}</Button></>}
  </div>;
}
const surveyKeys = ["usefulness", "trust", "language", "ease", "hints", "map", "pace", "recommend"] as const;
function SurveyScreen({ courseId }: { courseId: string }) {
  const { t } = useLiveSession();
  const [answers, setAnswers] = useState<Partial<SurveyAnswers>>({});
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit() { setBusy(true); setError(null); try { await api.survey(courseId, answers as SurveyAnswers); setDone(true); } catch (e) { setError(e); } finally { setBusy(false); } }
  return <div className="space-y-5"><h1 className="text-3xl font-semibold">Course survey</h1><ApiFeedback error={error} t={t} />{done ? <p role="status">Thank you for your feedback.</p> : <form className="space-y-4" onSubmit={e => { e.preventDefault(); void submit(); }}><p>Rate each item from 1 (low) to 5 (high).</p>{surveyKeys.map(key => <label className="block capitalize" key={key}>{key} <select required className="rounded border p-2" value={answers[key] ?? ""} onChange={e => setAnswers(v => ({ ...v, [key]: Number(e.target.value) }))}><option value="">Choose</option>{[1,2,3,4,5].map(n => <option key={n} value={n}>{n}</option>)}</select></label>)}<Button disabled={busy || surveyKeys.some(k => !answers[k])}>Submit survey</Button></form>}</div>;
}
