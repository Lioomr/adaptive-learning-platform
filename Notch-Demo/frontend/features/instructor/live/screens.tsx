"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/services/api-client";
import type { Material, PageReview, TutorStrictness } from "@/services/api-types";
import { courseAccess, reviewQueue } from "@/services/live-views";
import { ApiFeedback, useLiveSession } from "@/features/student/live/workspace";

function useInstructorCourse() {
  const { me } = useLiveSession();
  const courses = courseAccess(me, "instructor");
  const [courseId, setCourseId] = useState(courses[0]?.course_id ?? "");
  return { courses, access: courses.find(course => course.course_id === courseId), courseId, setCourseId };
}

function CoursePicker({ ctx }: { ctx: ReturnType<typeof useInstructorCourse> }) {
  const { t } = useLiveSession();
  if (!ctx.courses.length) return <p role="status">{t("You do not teach any course yet.", "لا تدرّس أي مقرر بعد.")}</p>;
  return <div className="space-y-2"><label htmlFor="live-course" className="block text-sm font-medium">{t("Course", "المقرر")}</label>
    <select id="live-course" className="min-h-11 rounded-lg border bg-card px-3" value={ctx.courseId} onChange={e => ctx.setCourseId(e.target.value)}>{ctx.courses.map(course => <option key={course.course_id} value={course.course_id}>{course.course_id}</option>)}</select></div>;
}

/** A 404 from these endpoints means the backend has not built them yet. */
function Unavailable({ error }: { error: unknown }) {
  const { t } = useLiveSession();
  if (!(error instanceof ApiError) || error.status !== 404) return <ApiFeedback error={error} t={t} />;
  return <p role="status" className="rounded-xl border bg-card p-4">{t("This feature is not available yet for your course.", "هذه الميزة غير متاحة لمقررك بعد.")}</p>;
}

function useMaterials(courseId: string) {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!courseId);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!courseId) return;
    let active = true;
    api.materials(courseId).then(page => { if (active) { setMaterials(page.items); setCursor(page.next_cursor); setError(null); } })
      .catch(e => { if (active) { setMaterials([]); setCursor(null); setError(e); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [courseId, reload]);
  return {
    materials, cursor, loading, error, setError,
    refresh: () => { setLoading(true); setReload(n => n + 1); },
    more: async () => { const page = await api.materials(courseId, cursor ?? undefined); setMaterials(current => [...current, ...page.items]); setCursor(page.next_cursor); },
  };
}

const STATUS_LABEL: Record<string, [string, string]> = { pending: ["Pending", "قيد المراجعة"], approved: ["Approved", "معتمدة"], quarantined: ["Quarantined", "محجورة"], rejected: ["Rejected", "مرفوضة"] };

function PageActions({ materialId, pageId, canReview, onDone }: { materialId: string; pageId: string; canReview: boolean; onDone: () => void }) {
  const { t } = useLiveSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!canReview) return null;
  const decide = async (status: PageReview["status"]) => {
    if (busy) return;
    setBusy(true); setError(null);
    try { await api.reviewPage(materialId, pageId, { status }); onDone(); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return <div className="space-y-2"><div className="flex flex-wrap gap-2">
    <Button size="sm" disabled={busy} onClick={() => decide("approved")}>{t("Approve", "اعتماد")}</Button>
    <Button size="sm" variant="outline" disabled={busy} onClick={() => decide("quarantined")}>{t("Quarantine", "حجر")}</Button>
    <Button size="sm" variant="outline" disabled={busy} onClick={() => decide("rejected")}>{t("Reject", "رفض")}</Button>
  </div><ApiFeedback error={error} t={t} /></div>;
}

function MoreButton({ state }: { state: ReturnType<typeof useMaterials> }) {
  const { t } = useLiveSession();
  const [busy, setBusy] = useState(false);
  if (state.cursor === null) return null;
  return <Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { await state.more(); } catch (e) { state.setError(e); } finally { setBusy(false); } }}>{t("Load more", "تحميل المزيد")}</Button>;
}

export function LiveMaterials() {
  const { t } = useLiveSession();
  const ctx = useInstructorCourse();
  const state = useMaterials(ctx.courseId);
  const canReview = !!ctx.access?.can_review;
  return <div className="space-y-6">
    <h1 className="text-3xl font-semibold">{t("Course materials", "مواد المقرر")}</h1>
    <CoursePicker ctx={ctx} />
    <Unavailable error={state.error} />
    {state.loading && <p role="status">{t("Loading materials…", "جارٍ تحميل المواد…")}</p>}
    {!state.loading && !state.error && !!ctx.courseId && !state.materials.length && <p role="status">{t("No materials uploaded yet.", "لم تُرفع مواد بعد.")}</p>}
    <ul className="grid gap-4">{state.materials.map(material => <li key={material.id}><Card>
      <CardHeader><CardTitle>{material.title}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{material.status ?? ""}{material.error_code && ` (${material.error_code})`} {material.page_count !== undefined && `· ${material.page_count} ${t("pages", "صفحة")}`}</p>
        <ul className="space-y-3">{material.pages?.map(page => <li key={page.id} className="flex flex-wrap items-center justify-between gap-3">
          <span>{t("Page", "صفحة")} {page.page}: {t(...STATUS_LABEL[page.status])}</span>
          {page.status === "pending" && <PageActions materialId={material.id} pageId={page.id} canReview={canReview} onDone={state.refresh} />}
        </li>)}</ul>
      </CardContent></Card></li>)}</ul>
    <MoreButton state={state} />
  </div>;
}

export function LiveReviewQueue() {
  const { t } = useLiveSession();
  const ctx = useInstructorCourse();
  const state = useMaterials(ctx.courseId);
  const queue = reviewQueue(state.materials);
  const canReview = !!ctx.access?.can_review;
  return <div className="space-y-6">
    <h1 className="text-3xl font-semibold">{t("Review queue", "قائمة المراجعة")}</h1>
    <CoursePicker ctx={ctx} />
    {!!ctx.courseId && !canReview && <p role="status">{t("You can view this queue, but only reviewers can decide on pages.", "يمكنك عرض القائمة، لكن المراجعين فقط يقررون بشأن الصفحات.")}</p>}
    <Unavailable error={state.error} />
    {state.loading && <p role="status">{t("Loading the queue…", "جارٍ تحميل القائمة…")}</p>}
    {!state.loading && !state.error && !!ctx.courseId && !queue.length && <p role="status">{t("Nothing is waiting for review.", "لا شيء بانتظار المراجعة.")}</p>}
    <ul className="grid gap-4">{queue.map(({ material, page }) => <li key={page.id}><Card>
      <CardHeader><CardTitle>{material.title} · {t("Page", "صفحة")} {page.page}</CardTitle></CardHeader>
      <CardContent><PageActions materialId={material.id} pageId={page.id} canReview={canReview} onDone={state.refresh} /></CardContent></Card></li>)}</ul>
    <MoreButton state={state} />
  </div>;
}

const STRICTNESS: { value: TutorStrictness; en: string; ar: string }[] = [
  { value: "hints-only", en: "Hints only", ar: "تلميحات فقط" },
  { value: "hints-then-answer", en: "Hints, then the answer", ar: "تلميحات ثم الإجابة" },
  { value: "answer-allowed", en: "Answers allowed", ar: "الإجابة مسموحة" },
];

export function LiveSettings() {
  const { t } = useLiveSession();
  const ctx = useInstructorCourse();
  const [value, setValue] = useState<TutorStrictness | "">("");
  const [loading, setLoading] = useState(!!ctx.courseId);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!ctx.courseId) return;
    let active = true;
    api.settings(ctx.courseId).then(s => { if (active) { setValue(s.tutor_strictness); setError(null); } })
      .catch(e => { if (active) { setValue(""); setError(e); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [ctx.courseId]);
  const canPublish = !!ctx.access?.can_publish;
  return <div className="space-y-6">
    <h1 className="text-3xl font-semibold">{t("Course settings", "إعدادات المقرر")}</h1>
    <CoursePicker ctx={ctx} />
    <Unavailable error={error} />
    {loading && <p role="status">{t("Loading settings…", "جارٍ تحميل الإعدادات…")}</p>}
    {value && <form className="space-y-4" onSubmit={async event => {
      event.preventDefault();
      if (saving || !value || !canPublish) return;
      setSaving(true); setSaved(false); setError(null);
      try { setValue((await api.saveSettings(ctx.courseId, { tutor_strictness: value })).tutor_strictness); setSaved(true); } catch (e) { setError(e); } finally { setSaving(false); }
    }}>
      <fieldset className="space-y-2" disabled={!canPublish || saving}><legend className="font-medium">{t("Tutor strictness", "صرامة المدرّس الذكي")}</legend>
        {STRICTNESS.map(option => <label key={option.value} className="flex items-center gap-3"><input type="radio" name="strictness" checked={value === option.value} onChange={() => { setValue(option.value); setSaved(false); }} />{t(option.en, option.ar)}</label>)}</fieldset>
      {canPublish ? <Button type="submit" disabled={saving}>{saving ? t("Saving…", "جارٍ الحفظ…") : t("Save", "حفظ")}</Button> : <p role="status">{t("Only course publishers can change settings.", "فقط ناشرو المقرر يمكنهم تغيير الإعدادات.")}</p>}
      {saved && <p role="status">{t("Settings saved.", "تم حفظ الإعدادات.")}</p>}
    </form>}
  </div>;
}
