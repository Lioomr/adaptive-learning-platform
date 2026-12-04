"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/services/api-client";
import { pollJob } from "@/services/job-poll";
import { nextClientSequence } from "@/services/practice-session";
import type { ConceptState, TutorAnswer, TutorStyle } from "@/services/api-types";
import { TUTOR_REFUSAL, UI } from "./strings";
import { StylePicker, tutorBudget, tutorConsent, tutorFailure } from "./tutor-shared";
import { useLearningSession as useLiveSession } from "./session";

/**
 * Cited tutor explanation for one objective. Each completed, non-refused explanation is reported once
 * (POST learning/explanations); later ones for the same objective are marked `regenerated`.
 * Answers live in component memory only (D13).
 */
export function ConceptExplanation({ courseId, concept, disabled }: { courseId: string; concept: ConceptState; disabled?: boolean }) {
  const { t, tp, text, language } = useLiveSession();
  const [style, setStyle] = useState<TutorStyle>("default");
  const [answer, setAnswer] = useState<TutorAnswer | null>(null);
  const [shown, setShown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  async function explain() {
    if (busy) return;
    setBusy(true); setError("");
    abort.current = new AbortController();
    try {
      const started = await api.tutor(courseId, { purpose: "official", question: text(concept.label), locale: language, style, objective_id: concept.objective_id });
      if ("answer" in started) { setAnswer(started.answer); return; }
      const job = await pollJob(api.job, started.job, { signal: abort.current.signal });
      if (abort.current.signal.aborted) return;
      if (job.status !== "completed" || !job.result) {
        setError(job.error_code === "consent_required" ? tutorConsent(t)
          : job.error_code === "budget_exceeded" ? tutorBudget(t)
          : job.status === "failed" || job.status === "cancelled" ? t("The tutor could not answer. Please retry.", "تعذر على المدرّس الإجابة. حاول مجدداً.")
            : t("The tutor is taking longer than usual. Ask again in a moment.", "المدرّس يستغرق وقتاً أطول من المعتاد. اسأل مجدداً بعد قليل."));
        return;
      }
      const result = job.result as TutorAnswer;
      setAnswer(result);
      if (!result.refused) {
        const regenerated = shown > 0;
        setShown(n => n + 1);
        // Event only: a failure here must not hide the explanation from the learner.
        await api.explanationShown(courseId, { job_id: job.id, objective_id: concept.objective_id, style, regenerated, client_sequence: nextClientSequence() }).catch(() => undefined);
      }
    } catch (e) { setError(tutorFailure(e, t)); } finally { setBusy(false); }
  }

  return <Card as="section" aria-labelledby="explanation-title" className="space-y-4 p-4 sm:p-5">
    <h2 id="explanation-title" className="text-xl font-semibold">{tp(UI.explanation)}</h2>
    <div className="flex flex-wrap items-end gap-3">
      <StylePicker id="explanation-style" value={style} onChange={setStyle} tp={tp} disabled={busy} />
      <Button onClick={explain} disabled={busy || disabled} variant={answer ? "outline" : "default"}>
        {answer ? <RefreshCw aria-hidden="true" /> : <Sparkles aria-hidden="true" />}{answer ? tp(UI.another) : tp(UI.explain)}
      </Button>
    </div>
    {busy && <p role="status" className="text-base text-muted-foreground">{t("The tutor is thinking…", "المدرّس يفكر…")}</p>}
    {error && <p role="alert" className="text-danger-ink">{error}</p>}
    {answer?.refused && <p role="status">{t(...(TUTOR_REFUSAL[answer.refused.reason] ?? TUTOR_REFUSAL.out_of_scope))}</p>}
    {answer?.answer?.text && <p className="whitespace-pre-line" dir={answer.answer.locale === "ar" ? "rtl" : "ltr"}>{answer.answer.text}</p>}
    {!!answer?.citations?.length && <p className="text-base text-muted-foreground">{t("Sources", "المصادر")}: {answer.citations.join(", ")}</p>}
  </Card>;
}
