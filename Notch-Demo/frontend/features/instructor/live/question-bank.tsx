"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/services/api-client";
import { pollJob } from "@/services/job-poll";
import type { BankCoverage, BankDraft, BankDraftStatus } from "@/services/api-types";
import { SessionContext, useLiveSession } from "@/features/student/live/workspace";
import { ApiProblem, TaughtCoursePicker, useTaughtCourse } from "./course";
import { useRequiredLive } from "./session";
import { useInstructor } from "@/features/instructor/portal/context";

/** Question-bank drafts: list by status, start a draft job, approve or reject (can_review). Keys are shown to reviewers only. */
export function LiveQuestionBank() {
  const { me } = useRequiredLive();
  const { language, t } = useInstructor();
  return <SessionContext.Provider value={{ me, setMe: () => {}, language, t, text: value => value[language] }}><Screen /></SessionContext.Provider>;
}

function Screen() {
  const { t, text } = useLiveSession();
  const ctx = useTaughtCourse();
  const canReview = !!ctx.access?.can_review;
  const [status, setStatus] = useState<BankDraftStatus>("draft");
  const [drafts, setDrafts] = useState<BankDraft[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [coverage, setCoverage] = useState<BankCoverage | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(!!ctx.courseId);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const refresh = useCallback(() => { setLoading(true); setReload(n => n + 1); }, []);

  useEffect(() => {
    if (!ctx.courseId) return;
    let active = true;
    Promise.all([api.bankDrafts(ctx.courseId, { status }), api.bank(ctx.courseId)]).then(([page, bank]) => {
      if (!active) return;
      setDrafts(page.items); setCursor(page.next_cursor); setCoverage(bank.coverage); setSelected([]); setError(null);
    }).catch(e => { if (active) { setDrafts([]); setCursor(null); setError(e); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [ctx.courseId, status, reload]);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(null); setNotice("");
    try { await work(); } catch (e) { setError(e); } finally { setBusy(false); }
  }
  const startDraft = () => run(async () => {
    abort.current = new AbortController();
    const job = await pollJob(api.job, await api.startBankDrafts(ctx.courseId), { signal: abort.current.signal });
    setNotice(job.status === "completed" ? t("New drafts are ready for review.", "المسودات الجديدة جاهزة للمراجعة.") : job.status === "failed" || job.status === "cancelled" ? t("Drafting failed. Please retry.", "فشلت كتابة المسودات. حاول مجدداً.") : t("Drafting is still running. Refresh in a moment.", "كتابة المسودات ما زالت جارية. حدّث بعد قليل."));
    refresh();
  });
  const review = (decision: "approve" | "reject") => run(async () => {
    await api.reviewBankDrafts(ctx.courseId, { ids: selected, decision });
    setNotice(decision === "approve" ? t("Selected questions approved.", "تم اعتماد الأسئلة المحددة.") : t("Selected drafts rejected.", "تم رفض المسودات المحددة."));
    refresh();
  });
  const toggle = (id: string) => setSelected(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id]);
  const labels: Record<BankDraftStatus, [string, string]> = { draft: ["Drafts", "مسودات"], approved: ["Approved", "معتمدة"], rejected: ["Rejected", "مرفوضة"] };

  return <div className="space-y-6">
    <h1 className="text-3xl font-semibold">{t("Question bank", "بنك الأسئلة")}</h1>
    <TaughtCoursePicker ctx={ctx} />
    {coverage && <p className="text-sm text-muted-foreground">{t("Approved questions", "أسئلة معتمدة")}: {coverage.items_approved ?? 0} · {t("Pending drafts", "مسودات معلقة")}: {coverage.drafts_pending ?? 0} · {t("Measurable objectives", "أهداف قابلة للقياس")}: {coverage.objectives_measurable ?? 0}/{coverage.objectives_total ?? 0}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <div role="group" aria-label={t("Status", "الحالة")} className="flex gap-2">{(Object.keys(labels) as BankDraftStatus[]).map(value => <Button key={value} variant={status === value ? "default" : "outline"} aria-pressed={status === value} onClick={() => { setStatus(value); setLoading(true); }}>{t(...labels[value])}</Button>)}</div>
      {canReview && <Button variant="outline" disabled={busy || !ctx.courseId} onClick={startDraft}>{busy ? t("Working…", "جارٍ العمل…") : t("Draft new questions", "اكتب أسئلة جديدة")}</Button>}
    </div>
    {!!ctx.courseId && !canReview && <p role="status">{t("Only reviewers can draft, approve or reject questions.", "المراجعون فقط يمكنهم كتابة الأسئلة أو اعتمادها أو رفضها.")}</p>}
    {notice && <p role="status">{notice}</p>}
    <ApiProblem error={error} />
    {loading && <p role="status">{t("Loading questions…", "جارٍ تحميل الأسئلة…")}</p>}
    {!loading && !error && !!ctx.courseId && !drafts.length && <p role="status">{t("No questions in this list.", "لا أسئلة في هذه القائمة.")}</p>}
    {canReview && status === "draft" && !!drafts.length && <div className="flex flex-wrap gap-3">
      <Button disabled={busy || !selected.length} onClick={() => review("approve")}>{t("Approve selected", "اعتماد المحدد")}</Button>
      <Button variant="outline" disabled={busy || !selected.length} onClick={() => review("reject")}>{t("Reject selected", "رفض المحدد")}</Button>
    </div>}
    <ul className="grid gap-4">{drafts.map(draft => <li key={draft.id}><Card>
      <CardHeader><CardTitle className="text-base">{canReview && status === "draft" && <label className="flex items-start gap-3"><input type="checkbox" className="mt-1" checked={selected.includes(draft.id)} onChange={() => toggle(draft.id)} /><span>{text(draft.stem)}</span></label>}{!(canReview && status === "draft") && text(draft.stem)}</CardTitle></CardHeader>
      <CardContent className="space-y-1 text-sm text-muted-foreground">
        <p>{draft.kind}{draft.difficulty && ` · ${draft.difficulty}`} · {draft.objective_id}</p>
        {canReview && draft.key && <p>{t("Key", "المفتاح")}: {draft.key}</p>}
      </CardContent></Card></li>)}</ul>
    {cursor !== null && <Button variant="outline" disabled={busy} onClick={() => run(async () => { const page = await api.bankDrafts(ctx.courseId, { status, cursor }); setDrafts(current => [...current, ...page.items]); setCursor(page.next_cursor); })}>{t("Load more", "تحميل المزيد")}</Button>}
  </div>;
}
