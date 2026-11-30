"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createPracticeSession } from "@/services/practice-session";
import type { AttemptResult, HintResult, Item } from "@/services/api-types";
import { ApiFeedback, useLiveSession } from "./workspace";

export function LivePractice({ courseId, objectiveId: requested }: { courseId?: string; objectiveId?: string }) {
  const { me, t } = useLiveSession();
  const fromQuery = useSearchParams().get("objective") ?? undefined;
  const objectiveId = requested ?? fromQuery;
  if (!courseId) return <div className="space-y-4"><h1 className="text-3xl font-semibold">{t("Choose a course to practise", "اختر مقرراً للتدريب")}</h1><Button asChild><Link href="/student/courses">{t("Courses", "المقررات")}</Link></Button></div>;
  if (!me.courses.some(course => course.course_id === courseId && course.access_role === "student")) return <div className="space-y-4"><p>{t("Enroll in this course before starting practice.", "سجّل في هذا المقرر قبل بدء التدريب.")}</p><Button asChild><Link href="/student/courses">{t("Courses", "المقررات")}</Link></Button></div>;
  return <PracticeSession key={`${me.id}:${courseId}:${objectiveId ?? ""}`} courseId={courseId} objectiveId={objectiveId} />;
}

function PracticeSession({ courseId, objectiveId }: { courseId: string; objectiveId?: string }) {
  const { t, text } = useLiveSession();
  const [session] = useState(() => createPracticeSession(courseId));
  const [item, setItem] = useState<Item | null>(null);
  const [selected, setSelected] = useState("");
  const [hint, setHint] = useState<HintResult | null>(null);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function action(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(null);
    try { await operation(); } catch (e) { setError(e); } finally { setBusy(false); }
  }
  async function next() {
    await action(async () => {
      const nextItem = await session.next(objectiveId ? { objective_id: objectiveId } : {});
      setItem(nextItem); setSelected(""); setHint(null); setResult(null);
    });
  }
  const pendingAnswer = session.hasPendingAttempt();
  const pendingHint = session.hasPendingHint();
  const choices = item?.kind === "critique" ? item.steps : item?.options;
  return <div className="mx-auto max-w-3xl space-y-6">
    <Link href="/student/courses" className="inline-block text-sm underline">{t("Back to courses", "العودة للمقررات")}</Link>
    <div><p className="text-sm text-muted-foreground">{courseId}</p><h1 className="mt-2 text-3xl font-semibold">{t("Practice", "التدريب")}</h1></div>
    <ApiFeedback error={error} t={t} />
    {busy && <p role="status">{t("Please wait…", "يرجى الانتظار…")}</p>}
    {!item ? <Button disabled={busy} onClick={next}>{t("Start practice", "بدء التدريب")}</Button> : <Card>
      <CardHeader><CardTitle>{text(item.prompt)}</CardTitle>{item.kind === "critique" && <p className="text-sm text-muted-foreground">{t("Choose the first wrong step.", "اختر أول خطوة خاطئة.")}</p>}</CardHeader>
      <CardContent className="space-y-5">
        <fieldset disabled={busy || !!result || pendingAnswer || pendingHint} className="space-y-3">
          <legend className="sr-only">{t("Choose one answer", "اختر إجابة واحدة")}</legend>
          {choices?.map(choice => <label key={choice.id} className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-4 ${selected === choice.id ? "border-primary bg-primary/5" : "bg-background"}`}>
            <input type="radio" name="practice-choice" value={choice.id} checked={selected === choice.id} onChange={() => setSelected(choice.id)} className="mt-1 size-4 accent-primary" />
            <span>{text(choice.text)}</span>
          </label>)}
        </fieldset>
        {!!hint?.hint && <p role="status" className="rounded-xl bg-info-soft p-4 text-info-ink">{text(hint.hint)}</p>}
        {!result && <div className="flex flex-wrap gap-3">
          <Button disabled={busy || pendingHint || (!selected && !pendingAnswer)} onClick={() => action(async () => { setResult(await session.answer(selected || null)); })}>{pendingAnswer ? t("Retry answer", "إعادة إرسال الإجابة") : t("Check answer", "تحقق من الإجابة")}</Button>
          {!pendingAnswer && <>
            <Button variant="outline" disabled={busy || pendingHint} onClick={() => action(async () => { setResult(await session.answer(null)); })}>{t("I don’t know", "لا أعرف")}</Button>
            <Button variant="outline" disabled={busy} onClick={() => action(async () => { setHint(await session.hint()); })}>{pendingHint ? t("Retry hint", "إعادة طلب التلميح") : t("Hint", "تلميح")}</Button>
          </>}
        </div>}
        {result && <div role="status" className="space-y-3 rounded-xl border p-4">
          <h2 className="font-semibold">{result.is_correct ? t("Correct!", "إجابة صحيحة!") : t("Keep practising", "واصل التدريب")}</h2>
          {result.feedback && <p>{text(result.feedback)}</p>}
          {result.correct_option_id && <p>{t("Correct answer", "الإجابة الصحيحة")}: {choices?.find(choice => choice.id === result.correct_option_id) ? text(choices.find(choice => choice.id === result.correct_option_id)!.text) : result.correct_option_id}</p>}
          {result.mastery !== undefined && <p>{t("Mastery", "الإتقان")}: <span>{Math.round(result.mastery * 100)}%</span></p>}
          <Button disabled={busy} onClick={next}>{t("Next question", "السؤال التالي")}</Button>
        </div>}
      </CardContent>
    </Card>}
  </div>;
}
