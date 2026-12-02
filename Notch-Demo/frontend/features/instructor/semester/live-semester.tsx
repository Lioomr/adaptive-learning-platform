"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ExternalLink, FileText, GitBranch, Loader2, Merge, Pencil, Play, RotateCcw, Split, UploadCloud, WifiOff } from "lucide-react";
import { Tabs } from "radix-ui";
import { EmptyState, ErrorState } from "@/components/feedback/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { api } from "@/services/api-client";
import { pollJob } from "@/services/job-poll";
import type { GraphProposal, Job, Material } from "@/services/api-types";
import { useInstructor } from "@/features/instructor/portal/context";
import { fieldClass } from "@/features/instructor/portal/forms";
import { PageTitle, SectionTitle } from "@/features/instructor/portal/ui";
import { instructorApi } from "@/features/instructor/live/instructor-api";
import { useKnowledgeActions } from "@/features/instructor/live/knowledge";
import { useRequiredLive, type LiveCourse } from "@/features/instructor/live/session";
import { DataChip, LiveCoursePicker } from "@/features/instructor/live/topbar";
import { PublishedKnowledgeTree } from "@/features/instructor/approvals/published-knowledge";
import { ProposalReview } from "@/features/instructor/approvals/proposal-review";
import { indexEvidencePages, type EvidencePages } from "@/features/instructor/approvals/knowledge-graph/evidence";
import { useOnline } from "@/features/instructor/approvals/knowledge-graph/use-online";
import { buildDocumentIds, errorText, failureText, fileState, lectureProcess, loadSemester, materialKey, pendingPages, proposalKey, splitMaterials, type Copy, type FileState, type LectureProcess } from "./live-model";

type Kind = "lecture" | "umbrella";

function useCopy() {
  const { t, num, language } = useInstructor();
  return { t, num, language, say: (copy: Copy) => t(copy.en, copy.ar) };
}

/** Semester Preparation in live mode (D46): one course, saved lectures and references, real builds and proposal review. */
export function LiveSemesterPrep({ courseId }: { courseId?: string } = {}) {
  const { t } = useInstructor();
  const { course: selectedCourse, courses } = useRequiredLive();
  const course = courseId ? courses.find((item) => item.id === courseId) : selectedCourse;
  return (
    <div className="space-y-8 animate-fade-in">
      <PageTitle
        eyebrow={t("SEMESTER PREPARATION", "تحضير الفصل الدراسي")}
        title={t("Prepare your course.", "حضّر مقررك.")}
        description={t(
          "Upload lectures and references, number your lectures, run the concept extraction and review what it found. Everything here is saved for the selected course.",
          "ارفع المحاضرات والمراجع، ورقّم محاضراتك، وشغّل استخراج المفاهيم ثم راجع النتائج. يُحفظ كل ما هنا للمقرر المحدد.",
        )}
      />
      {!courseId && <Card className="grid gap-3 p-5 sm:grid-cols-[minmax(0,20rem)_1fr] sm:items-end">
        <label className="block text-sm font-medium">
          {t("Course", "المقرر")}
          <LiveCoursePicker className="mt-1.5 h-10 w-full" />
        </label>
        <p className="text-xs text-muted-foreground">
          {t("Work is saved per course. Terms in the degree study map are not calendar semesters, so there is no semester to choose.", "يُحفظ العمل لكل مقرر. الفصول في الخطة الدراسية ليست فصولًا تقويمية، لذا لا يوجد فصل دراسي للاختيار.")}
        </p>
      </Card>}
      {course ? <SemesterContent key={course.id} course={course} /> : <EmptyState icon={FileText} title={t("No course assigned", "لا يوجد مقرر مسند")} description={t("An administrator assigns the courses you teach.", "يسند المسؤول المقررات التي تدرّسها.")} />}
    </div>
  );
}

function SemesterContent({ course }: { course: LiveCourse }) {
  const { t, num, say, language } = useCopy();
  const online = useOnline();
  const [materials, setMaterials] = useState<Material[]>([]);
  const [proposal, setProposal] = useState<GraphProposal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState("");
  const [step, setStep] = useState("materials");
  const latestLoad = useRef(0);
  const load = useCallback(async () => {
    const request = ++latestLoad.current;
    try {
      const value = await loadSemester(api, course.id);
      if (request !== latestLoad.current) return;
      setMaterials(value.materials);
      setProposal(value.proposal);
      setError(null);
    } catch (cause) {
      if (request === latestLoad.current) setError(cause);
    } finally {
      if (request === latestLoad.current) setLoading(false);
    }
  }, [course.id]);
  useEffect(() => {
    if (course.can_review) void load();
    return () => { latestLoad.current += 1; };
  }, [course.can_review, load]);
  // Imports run in the engine; the list is the only source of upload and processing state.
  const processing = materials.some(m => fileState(m) === "processing");
  useEffect(() => {
    if (!processing || !online) return;
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [processing, online, load]);

  const { lectures, references } = useMemo(() => splitMaterials(materials), [materials]);
  const evidencePages = useMemo(() => indexEvidencePages(course.id, materials), [course.id, materials]);
  const done = (message: string) => { setNotice(message); void load(); };

  if (!course.can_review) return <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">{t("Only course reviewers can prepare course materials.", "يمكن لمراجعي المقرر فقط تحضير مواد المقرر.")}</p>;
  if (loading) return <div role="status" aria-label={t("Loading course materials", "جارٍ تحميل مواد المقرر")} className="space-y-4"><Skeleton className="h-28" /><Skeleton className="h-64" /></div>;
  if (error) return <ErrorState title={t("Course materials could not be loaded", "تعذّر تحميل مواد المقرر")} description={say(errorText(error))}
    action={<Button size="sm" variant="outline" onClick={() => { setLoading(true); void load(); }}><RotateCcw aria-hidden="true" />{t("Retry", "إعادة المحاولة")}</Button>} />;

  return (
    <div className="space-y-8">
      {!online && <p role="status" className="flex items-center gap-2 rounded-lg bg-warning-soft p-3 text-sm text-warning-ink"><WifiOff className="size-4" aria-hidden="true" />{t("You are offline. Changes cannot be saved until the connection returns.", "أنت غير متصل. لا يمكن حفظ التغييرات حتى يعود الاتصال.")}</p>}
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-success">{notice}</p>

      <div className="mb-2"><DataChip kind="real" /></div>

      <Tabs.Root value={step} onValueChange={setStep} dir={language === "ar" ? "rtl" : "ltr"} className="space-y-6">
        <Tabs.List aria-label={t("Semester preparation steps", "خطوات تحضير الفصل الدراسي")} className="grid gap-1 rounded-xl border bg-muted/30 p-1 sm:grid-cols-2">
          <Tabs.Trigger value="materials" className={stepTabClass}><FileText className="size-4" aria-hidden="true" />{t("Course Materials", "مواد المقرر")}</Tabs.Trigger>
          <Tabs.Trigger value="concepts" className={stepTabClass}><GitBranch className="size-4" aria-hidden="true" />{t("Concept Management", "إدارة المفاهيم")}</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="materials" forceMount hidden={step !== "materials"} className="space-y-8">
          <section className="grid gap-6 lg:grid-cols-2" aria-label={t("Uploads", "الرفع")}>
            <MaterialPanel course={course} kind="lecture" items={lectures} online={online} onChanged={done} />
            <MaterialPanel course={course} kind="umbrella" items={references} online={online} onChanged={done} />
          </section>
          <Extraction course={course} materials={materials} online={online} onBuilt={done} />
          <LectureCards lectures={lectures} />
        </Tabs.Content>
        <Tabs.Content value="concepts" forceMount hidden={step !== "concepts"}>
          <KnowledgeModel course={course} proposal={proposal} evidencePages={evidencePages} onRefresh={load} />
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}

const stepTabClass = "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-start text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs";

const FILE_TONE: Record<FileState, "progress" | "danger" | "success"> = { processing: "progress", failed: "danger", ready: "success", published: "success" };

function FileBadge({ m }: { m: Material }) {
  const { t } = useInstructor();
  const state = fileState(m);
  const label = { processing: t("Processing", "قيد المعالجة"), failed: t("Failed", "تعذّرت المعالجة"), ready: t("Uploaded", "تم الرفع"), published: t("Published", "منشور") }[state];
  return <Badge tone={FILE_TONE[state]}>{state === "processing" && <Loader2 className="size-3 motion-safe:animate-spin" aria-hidden="true" />}{label}</Badge>;
}

function MaterialPanel({ course, kind, items, online, onChanged }: { course: LiveCourse; kind: Kind; items: Material[]; online: boolean; onChanged: (message: string) => void }) {
  const { t, num, say } = useCopy();
  const { setCourseId } = useRequiredLive();
  const lecture = kind === "lecture";
  const manageMaterials = () => setCourseId(course.id);
  return (
    <Card className="p-5 sm:p-6">
      <SectionTitle
        title={lecture ? t("Lecture Materials", "مواد المحاضرات") : t("Reference Materials", "المواد المرجعية")}
        description={lecture
          ? t("Lecture PDFs, in teaching order. Number a lecture once it has been processed.", "ملفات PDF للمحاضرات بترتيب التدريس. رقّم المحاضرة بعد اكتمال معالجتها.")
          : t("Textbooks and reference files (PDF, text or Markdown). Used as context; they never produce graph proposals.", "كتب وملفات مرجعية (PDF أو نص أو Markdown). تُستخدم سياقًا ولا تنتج مقترحات للخريطة.")}
      >
        <DataChip kind="real" />
      </SectionTitle>
      <UploadLink course={course} kind={kind} disabled={!online} />
      <ul className="mt-4 space-y-3">
        {items.map(m => {
          const state = fileState(m);
          const imported = state === "ready" || state === "published";
          return (
            <li key={materialKey(m)} className="rounded-xl border p-3" data-testid={`${kind}-row`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 text-sm font-medium"><FileText className="size-4 shrink-0 text-primary" aria-hidden="true" /><span className="truncate">{m.title}</span></span>
                <FileBadge m={m} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {state === "failed" ? say(failureText(m.error_code)) : state === "processing" ? t("The server is reading this file. This list refreshes on its own.", "يقرأ الخادم هذا الملف. تتحدّث هذه القائمة تلقائيًا.") : t(`${num(m.page_count ?? 0)} pages · ${num(pendingPages(m))} to review`, `الصفحات: ${num(m.page_count ?? 0)} · للمراجعة: ${num(pendingPages(m))}`)}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {lecture && state !== "failed" && <LectureNumber course={course} m={m} disabled={!online} onSaved={onChanged} />}
                {imported && pendingPages(m) > 0 && <Button asChild size="sm" variant="outline"><Link href="/instructor/materials" onClick={manageMaterials}><ExternalLink aria-hidden="true" />{t("Review pages", "مراجعة الصفحات")}</Link></Button>}
                {imported && <Button asChild size="sm" variant="ghost" disabled={!online}><Link href="/instructor/materials" onClick={manageMaterials}>{t("Replace", "استبدال")}</Link></Button>}
              </div>
            </li>
          );
        })}
      </ul>
      {!items.length && <p className="mt-4 text-sm text-muted-foreground">{lecture ? t("No lectures uploaded yet.", "لم تُرفع أي محاضرة بعد.") : t("No reference files yet.", "لا توجد ملفات مرجعية بعد.")}</p>}
    </Card>
  );
}

/** Uploads use the shared Materials page so permission and review details stay in one place. */
function UploadLink({ course, kind, disabled }: { course: LiveCourse; kind: Kind; disabled: boolean }) {
  const { t } = useCopy();
  const { setCourseId } = useRequiredLive();
  const lecture = kind === "lecture";
  return (
    <div className="rounded-xl border-2 border-dashed bg-muted/30 p-5 text-center">
      <UploadCloud className="mx-auto mb-2 size-8 text-primary" aria-hidden="true" />
      <Button asChild variant="outline" disabled={disabled}>
        <Link href="/instructor/materials" onClick={() => setCourseId(course.id)}>
          {lecture ? t("Choose lecture files", "اختيار ملفات المحاضرات") : t("Choose reference files", "اختيار ملفات المراجع")}
        </Link>
      </Button>
      <p className="mt-2 text-xs text-muted-foreground">
        {lecture ? t("PDF only", "PDF فقط") : t("PDF, text or Markdown", "PDF أو نص أو Markdown")}
        {" · "}{t("Continue on the Materials page to upload.", "تابع الرفع من صفحة المواد.")}
      </p>
    </div>
  );
}

/** Lecture number editor: PATCH /courses/{id}/materials/{materialId} (D46). */
function LectureNumber({ course, m, disabled, onSaved }: { course: LiveCourse; m: Material; disabled: boolean; onSaved: (message: string) => void }) {
  const { t, num, say } = useCopy();
  const [value, setValue] = useState(m.lecture_number != null ? String(m.lecture_number) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const state = fileState(m);
  const waiting = state === "processing";
  const parsed = value.trim() === "" ? null : Number(value);
  const valid = parsed === null || (Number.isInteger(parsed) && parsed >= 1 && parsed <= 200);
  const changed = parsed !== (m.lecture_number ?? null);
  async function save() {
    if (!valid || !changed || busy) return;
    setBusy(true); setError("");
    try {
      await instructorApi.setLectureNumber(course.id, m.id, parsed);
      onSaved(parsed === null ? t(`Removed the number of “${m.title}”.`, `أُزيل رقم «${m.title}».`) : t(`“${m.title}” is lecture ${num(parsed)}.`, `«${m.title}» هي المحاضرة ${num(parsed)}.`));
    } catch (e) { setError(say(errorText(e))); } finally { setBusy(false); }
  }
  const inputId = `number-${materialKey(m)}`;
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); void save(); }}>
      <label htmlFor={inputId} className="text-xs font-semibold text-muted-foreground">{t("Lecture number", "رقم المحاضرة")}</label>
      <input id={inputId} type="number" min={1} max={200} inputMode="numeric" className={cn(fieldClass, "h-9 w-20 text-center")} value={value} disabled={waiting || disabled || busy}
        aria-invalid={!valid || !!error} onChange={e => { setValue(e.target.value); setError(""); }} />
      <Button type="submit" size="sm" variant="secondary" disabled={waiting || disabled || busy || !valid || !changed}>{busy ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}{t("Save", "حفظ")}</Button>
      {waiting && <span className="text-xs text-muted-foreground">{t("Can be numbered after processing.", "يمكن ترقيمها بعد المعالجة.")}</span>}
      {!valid && <span role="alert" className="text-xs text-danger">{t("Use a whole number from 1 to 200.", "استخدم عددًا صحيحًا من ١ إلى ٢٠٠.")}</span>}
      {error && <span role="alert" className="basis-full text-xs text-danger">{error}</span>}
    </form>
  );
}

type TrackedBuild = Pick<Job, "id" | "status"> & { documents?: { error_code?: string | null }[] };

async function trackBuild(courseId: string, id: string, signal: AbortSignal) {
  const queued: Job = { id, kind: "build_request", status: "queued" };
  return pollJob(async () => {
    const history = await api.builds(courseId) as { items: TrackedBuild[] };
    const build = history.items.find(item => item.id === id);
    return build ? { ...queued, status: build.status, error_code: build.documents?.find(d => d.error_code)?.error_code } : queued;
  }, queued, { intervalMs: 4000, signal });
}

/** The request job creates a separate extraction build; the proposal is ready after that build completes. */
function Extraction({ course, materials, online, onBuilt }: { course: LiveCourse; materials: Material[]; online: boolean; onBuilt: (message: string) => void }) {
  const { t, num, say, language } = useCopy();
  const actions = useKnowledgeActions(course.id);
  const [job, setJob] = useState<{ status: Job["status"]; extraction: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [threshold, setThreshold] = useState(80);
  const runAbort = useRef<AbortController | null>(null);
  useEffect(() => () => runAbort.current?.abort(), []);
  const eligibleLectures = buildDocumentIds(materials.filter(material => material.role === "instructor"));
  const documents = eligibleLectures.length > 0 ? buildDocumentIds(materials) : [];
  const processing = materials.some(m => fileState(m) === "processing");
  async function run() {
    if (busy || !online || !documents.length) return;
    const controller = new AbortController();
    runAbort.current = controller;
    setBusy(true); setError(""); setJob(null);
    try {
      let result = await actions.startBuild({ document_ids: documents, locale: language === "ar" ? "ar" : "en" });
      if (controller.signal.aborted) return;
      let extraction = false;
      if (result.status === "completed" && typeof result.result?.build_job_id === "string") {
        result = await trackBuild(course.id, result.result.build_job_id, controller.signal);
        extraction = true;
      }
      if (controller.signal.aborted) return;
      setJob({ status: result.status, extraction });
      if (result.status === "completed" && extraction) onBuilt(t("Extraction complete. Open Concept Management to review the proposal.", "اكتمل الاستخراج. افتح إدارة المفاهيم لمراجعة المقترح."));
      else if (result.status === "failed") setError(t(`The build failed (${result.error_code ?? "unknown"}).`, `تعذّر البناء (${result.error_code ?? "unknown"}).`));
      else if (result.status !== "cancelled") onBuilt(t("The build was requested. Refresh the proposal from Concept Management to check for results.", "طُلب البناء. حدّث المقترح من إدارة المفاهيم للتحقق من النتائج."));
    } catch (e) { if (!controller.signal.aborted) setError(say(errorText(e))); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  const status = job ? { queued: t("Queued", "في الانتظار"), processing: t("Processing", "قيد المعالجة"), completed: job.extraction ? t("Complete", "اكتمل") : t("Requested", "تم الطلب"), failed: t("Failed", "فشل"), cancelled: t("Cancelled", "أُلغي") }[job.status] : null;
  return (
    <Card className="p-5 sm:p-6" aria-live="polite">
      <SectionTitle title={t("Concept extraction", "استخراج المفاهيم")} description={t("Runs a knowledge build over the processed lectures and references of this course.", "يشغّل بناء المعرفة على المحاضرات والمراجع المعالجة لهذا المقرر.")}>
        <div className="flex flex-wrap items-center gap-2">
          <DataChip kind="real" />
          <Button onClick={run} disabled={busy || !online || !documents.length}>{busy ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : <Play aria-hidden="true" />}{busy ? t("Extracting…", "جارٍ الاستخراج…") : t("Start Concept Extraction", "بدء استخراج المفاهيم")}</Button>
        </div>
      </SectionTitle>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-2 text-sm">
          <p className="flex flex-wrap items-center gap-2">
            {status ? <Badge tone={job?.status === "failed" ? "danger" : job?.status === "completed" ? "success" : "progress"}>{status}</Badge> : <Badge tone="neutral">{t("Not started", "لم يبدأ")}</Badge>}
            <span className="text-muted-foreground">{t(`${num(documents.length)} files with approved pages will be used.`, `سيُستخدم ${num(documents.length)} من الملفات ذات الصفحات المعتمدة.`)}</span>
          </p>
          {!documents.length && <p className="text-muted-foreground">{t("Approve at least one page of a processed lecture before starting extraction.", "اعتمد صفحة واحدة على الأقل من محاضرة معالجة قبل بدء الاستخراج.")}</p>}
          {processing && <p className="text-muted-foreground">{t("Some files are still processing; they join the next run.", "ما زالت بعض الملفات قيد المعالجة وستدخل في التشغيل التالي.")}</p>}
          {error && <p role="alert" className="text-danger">{error}</p>}
          <p className="text-xs text-muted-foreground">{t("Reference (umbrella) files never produce graph proposals; only lectures do.", "الملفات المرجعية لا تنتج مقترحات للخريطة أبدًا؛ المحاضرات فقط تفعل ذلك.")}</p>
        </div>
        <div className="rounded-xl border border-ai/25 bg-ai-soft/40 p-3">
          <div className="mb-1 flex items-center justify-between gap-2 text-sm font-medium">
            <label htmlFor="threshold">{t("Auto-approval threshold", "حد الاعتماد التلقائي")}</label>
            <DataChip kind="simulated" />
          </div>
          <div className="flex items-center gap-3">
            <input id="threshold" type="range" min={0} max={100} step={5} value={threshold} onChange={e => setThreshold(Number(e.target.value))} className="w-full accent-[var(--color-ai)]" aria-describedby="threshold-hint" />
            <span className="tabular-nums text-sm">{num(threshold)}%</span>
          </div>
          <p id="threshold-hint" className="mt-1 text-xs text-muted-foreground">{t("Not part of the backend yet: this setting is not saved and does not change the real review.", "ليس جزءًا من الخادم بعد: لا يُحفظ هذا الإعداد ولا يغيّر المراجعة الحقيقية.")}</p>
        </div>
      </div>
    </Card>
  );
}

const PROCESS_TONE: Record<LectureProcess, "progress" | "danger" | "warning" | "brand" | "success"> = { processing: "progress", failed: "danger", "needs-review": "warning", reviewed: "brand", published: "success" };

export function ProcessBadge({ m }: { m: Material }) {
  const { t } = useInstructor();
  const state = lectureProcess(m);
  const label = { processing: t("Processing", "قيد المعالجة"), failed: t("Failed", "تعذّرت المعالجة"), "needs-review": t("Pages to review", "صفحات للمراجعة"), reviewed: t("Reviewed, not published", "تمت المراجعة ولم تُنشر"), published: t("Published", "منشورة") }[state];
  return <Badge tone={PROCESS_TONE[state]}>{label}</Badge>;
}

function LectureCards({ lectures }: { lectures: Material[] }) {
  const { t, num } = useInstructor();
  return (
    <section aria-labelledby="lectures-h">
      <SectionTitle title={t("Lectures", "المحاضرات")} description={t("Each lecture is processed once its pages are reviewed and it is published on the Materials page.", "تكتمل معالجة المحاضرة بعد مراجعة صفحاتها ونشرها في صفحة المواد.")}>
        <DataChip kind="real" />
      </SectionTitle>
      <h2 id="lectures-h" className="sr-only">{t("Lectures", "المحاضرات")}</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {lectures.map(l => (
          <Link key={materialKey(l)} href="/instructor/materials" className="group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="h-full p-5 transition-colors group-hover:border-primary/50">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-primary">{l.lecture_number != null ? t(`Lecture ${num(l.lecture_number)}`, `المحاضرة ${num(l.lecture_number)}`) : t("Not numbered", "بلا رقم")}</span>
                <ProcessBadge m={l} />
              </div>
              <h3 className="font-semibold group-hover:text-primary">{l.title}</h3>
              <div className="mt-4 flex gap-6 border-t pt-3 text-sm">
                <span><strong className="tabular-nums">{num(l.page_count ?? 0)}</strong> <span className="text-muted-foreground">{t("pages", "صفحات")}</span></span>
                <span><strong className={cn("tabular-nums", pendingPages(l) && "text-warning")}>{num(pendingPages(l))}</strong> <span className="text-muted-foreground">{t("to review", "للمراجعة")}</span></span>
              </div>
            </Card>
          </Link>
        ))}
      </div>
      {!lectures.length && <p className="rounded-xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">{t("Uploaded lectures appear here as clickable cards.", "تظهر المحاضرات المرفوعة هنا كبطاقات قابلة للنقر.")}</p>}
    </section>
  );
}

function KnowledgeModel({ course, proposal, evidencePages, onRefresh }: {
  course: LiveCourse;
  proposal: GraphProposal | null;
  evidencePages: EvidencePages;
  onRefresh: () => Promise<void>;
}) {
  const { t, language } = useCopy();
  const [view, setView] = useState("proposal");
  const [refreshing, setRefreshing] = useState(false);
  const online = useOnline();

  async function refreshProposal() {
    setRefreshing(true);
    try { await onRefresh(); } finally { setRefreshing(false); }
  }

  return (
    <section>
      <SectionTitle title={t("Knowledge Model", "نموذج المعرفة")} description={t(course.title.en, course.title.ar)}>
        {view === "proposal" && (
          <Button size="sm" variant="outline" disabled={refreshing || !online} onClick={refreshProposal}>
            <RotateCcw aria-hidden="true" />{refreshing ? t("Refreshing…", "جارٍ التحديث…") : t("Refresh proposal", "تحديث المقترح")}
          </Button>
        )}
      </SectionTitle>
      <Tabs.Root value={view} onValueChange={setView} dir={language === "ar" ? "rtl" : "ltr"} className="space-y-4">
        <Tabs.List aria-label={t("Knowledge Model sections", "أقسام نموذج المعرفة")} className="inline-flex flex-wrap gap-1 rounded-xl border bg-muted/30 p-1">
          <Tabs.Trigger value="proposal" className={stepTabClass}>{t("Review proposal", "مراجعة المقترح")}</Tabs.Trigger>
          <Tabs.Trigger value="published" className={stepTabClass}>{t("Published tree", "الشجرة المنشورة")}</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="proposal" forceMount hidden={view !== "proposal"} className="space-y-4">
          <ProposalReview key={proposalKey(proposal)} course={course} proposal={proposal} evidencePages={evidencePages} />
          {proposal?.concepts.length ? (
            <div className="flex flex-wrap items-center gap-1" aria-label={t("Simulated tools", "أدوات محاكاة")}>
              <DataChip kind="simulated" />
              <Button size="sm" variant="ghost" disabled><Pencil aria-hidden="true" />{t("Edit", "تعديل")}</Button>
              <Button size="sm" variant="ghost" disabled><Merge aria-hidden="true" />{t("Merge", "دمج")}</Button>
              <Button size="sm" variant="ghost" disabled><Split aria-hidden="true" />{t("Split", "تقسيم")}</Button>
            </div>
          ) : null}
        </Tabs.Content>
        <Tabs.Content value="published">
          <PublishedKnowledgeTree course={course} evidencePages={evidencePages} />
        </Tabs.Content>
      </Tabs.Root>
    </section>
  );
}
