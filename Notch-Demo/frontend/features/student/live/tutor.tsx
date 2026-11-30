"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/services/api-client";
import { pollJob } from "@/services/job-poll";
import type { TutorAnswer } from "@/services/api-types";
import { useLiveSession } from "./workspace";

type Turn = { question: string; answer?: TutorAnswer; error?: string };

/** Stateless tutor (D13). Turns live only in component memory: nothing is written to localStorage. */
export function LiveTutor() {
  const { me, t, language } = useLiveSession();
  const courses = me.courses.filter(course => course.access_role === "student");
  const [courseId, setCourseId] = useState(courses[0]?.course_id ?? "");
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const budget = () => t("The daily tutor budget is used up. Try again tomorrow.", "استُهلكت ميزانية المدرّس اليومية. حاول غداً.");
  const protectedExam = () => t("The tutor is paused during a protected exam.", "المدرّس الذكي متوقف أثناء الاختبار المحمي.");
  const failure = (e: unknown): string => {
    if (e instanceof ApiError) {
      if (e.status === 423 || e.code === "exam_protected") return protectedExam();
      if (e.code === "budget_exceeded") return budget();
      if (e.status === 429) return t("Too many questions. Wait a moment and try again.", "أسئلة كثيرة. انتظر قليلاً وحاول مجدداً.");
      if (e.status === 502 || e.status === 503) return t("The tutor is unavailable right now. Please retry.", "المدرّس غير متاح حالياً. حاول مجدداً.");
      if (e.status === 401) return t("Your session has expired. Sign in to continue.", "انتهت جلستك. سجل الدخول للمتابعة.");
      return e.message;
    }
    return t("The request could not be completed. Check your connection and retry.", "تعذر إكمال الطلب. تحقق من اتصالك وحاول مجدداً.");
  };

  async function ask() {
    const value = question.trim();
    if (!value || !courseId || busy) return;
    setBusy(true); setQuestion("");
    abort.current = new AbortController();
    const index = turns.length;
    setTurns(current => [...current, { question: value }]);
    const settle = (patch: Partial<Turn>) => setTurns(current => current.map((turn, i) => i === index ? { ...turn, ...patch } : turn));
    try {
      const result = await api.tutor(courseId, { question: value, locale: language });
      if ("answer" in result) settle({ answer: result.answer });
      else {
        const job = await pollJob(api.job, result.job, { signal: abort.current.signal });
        if (job.status === "completed" && job.result) settle({ answer: job.result as TutorAnswer });
        else if (job.status === "failed" || job.status === "cancelled" || job.status === "completed") settle({ error: job.error_code === "budget_exceeded" ? budget() : t("The tutor could not answer. Please retry.", "تعذر على المدرّس الإجابة. حاول مجدداً.") });
        else settle({ error: t("The tutor is taking longer than usual. Ask again in a moment.", "المدرّس يستغرق وقتاً أطول من المعتاد. اسأل مجدداً بعد قليل.") });
      }
    } catch (e) { settle({ error: failure(e) }); } finally { setBusy(false); }
  }

  const reason: Record<string, [string, string]> = {
    out_of_scope: ["This question is outside the course material.", "هذا السؤال خارج مادة المقرر."],
    injection: ["That request cannot be answered.", "لا يمكن الإجابة عن هذا الطلب."],
    exam_protected: ["The tutor is paused during a protected exam.", "المدرّس الذكي متوقف أثناء الاختبار المحمي."],
    no_evidence: ["There is not enough approved course evidence to answer.", "لا توجد أدلة معتمدة كافية من المقرر للإجابة."],
  };
  if (!courses.length) return <p role="status">{t("Enroll in a course to use the tutor.", "سجّل في مقرر لاستخدام المدرّس الذكي.")}</p>;
  return <div className="mx-auto max-w-3xl space-y-6">
    <h1 className="text-3xl font-semibold">{t("Tutor", "المدرّس الذكي")}</h1>
    <p className="text-sm text-muted-foreground">{t("Answers come from approved course material. Conversations are not saved.", "تأتي الإجابات من مواد المقرر المعتمدة. لا تُحفظ المحادثات.")}</p>
    <div className="space-y-2"><label htmlFor="tutor-course" className="block text-sm font-medium">{t("Course", "المقرر")}</label>
      <select id="tutor-course" className="min-h-11 rounded-lg border bg-card px-3" value={courseId} onChange={e => { setCourseId(e.target.value); setTurns([]); }}>{courses.map(course => <option key={course.course_id} value={course.course_id}>{course.course_id}</option>)}</select></div>
    <ul className="space-y-4" aria-live="polite">{turns.map((turn, i) => <li key={i}><Card>
      <CardHeader><CardTitle className="text-base">{turn.question}</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        {!turn.answer && !turn.error && <p role="status">{t("The tutor is thinking…", "المدرّس يفكر…")}</p>}
        {turn.error && <p role="alert" className="text-danger-ink">{turn.error}</p>}
        {turn.answer?.refused && <p role="status">{t(...(reason[turn.answer.refused.reason] ?? reason.out_of_scope))}</p>}
        {turn.answer?.answer?.text && <p dir={turn.answer.answer.locale === "ar" ? "rtl" : "ltr"}>{turn.answer.answer.text}</p>}
        {!!turn.answer?.citations?.length && <p className="text-sm text-muted-foreground">{t("Sources", "المصادر")}: {turn.answer.citations.join(", ")}</p>}
      </CardContent></Card></li>)}</ul>
    <form className="flex flex-wrap gap-3" onSubmit={e => { e.preventDefault(); void ask(); }}>
      <label className="min-w-0 flex-1 basis-64"><span className="sr-only">{t("Your question", "سؤالك")}</span><input value={question} maxLength={2000} onChange={e => setQuestion(e.target.value)} className="min-h-11 w-full rounded-lg border bg-background px-3" placeholder={t("Ask about the course…", "اسأل عن المقرر…")} /></label>
      <Button type="submit" className="min-h-11" disabled={busy || !question.trim()}>{busy ? t("Waiting…", "جارٍ الانتظار…") : t("Ask", "اسأل")}</Button>
    </form>
  </div>;
}
