"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, ExternalLink, FileText, FlaskConical, GitBranch, Layers, Loader2, Merge, Pencil, Play, Replace, RotateCcw, Send, Split, UploadCloud, WifiOff, XCircle } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/feedback/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { api } from "@/services/api-client";
import type { GraphProposal, Job, Material } from "@/services/api-types";
import { useInstructor } from "@/features/instructor/portal/context";
import { fieldClass } from "@/features/instructor/portal/forms";
import { Metric, PageTitle, SectionTitle } from "@/features/instructor/portal/ui";
import { instructorApi } from "@/features/instructor/live/instructor-api";
import { useKnowledgeActions } from "@/features/instructor/live/knowledge";
import { useRequiredLive, type LiveCourse } from "@/features/instructor/live/session";
import { DataChip, LiveCoursePicker } from "@/features/instructor/live/topbar";
import { dirtyCount, initialReview, pickLabel, reviewPayload, setConceptRejected, undecidedCount, type ReviewState } from "@/features/instructor/approvals/knowledge-graph/model";
import { useOnline } from "@/features/instructor/approvals/knowledge-graph/use-online";
import { rightsReady } from "@/features/instructor/materials/rights";
import { RightsFields } from "@/features/instructor/materials/rights-fields";
import { ACCEPT, acceptsFile, buildDocumentIds, errorText, failureText, fileState, lectureProcess, loadSemester, materialKey, pendingPages, proposalCounts, proposalKey, splitMaterials, type Copy, type FileState, type LectureProcess } from "./live-model";

type Kind = "lecture" | "umbrella";

function useCopy() {
  const { t, num, language } = useInstructor();
  return { t, num, language, say: (copy: Copy) => t(copy.en, copy.ar) };
}

/** Semester Preparation in live mode (D46): one course, saved lectures and references, real builds and proposal review. */
export function LiveSemesterPrep() {
  const { t } = useInstructor();
  const { course } = useRequiredLive();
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
      <Card className="grid gap-3 p-5 sm:grid-cols-[minmax(0,20rem)_1fr] sm:items-end">
        <label className="block text-sm font-medium">
          {t("Course", "المقرر")}
          <LiveCoursePicker className="mt-1.5 h-10 w-full" />
        </label>
        <p className="text-xs text-muted-foreground">
          {t("Work is saved per course. Terms in the degree study map are not calendar semesters, so there is no semester to choose.", "يُحفظ العمل لكل مقرر. الفصول في الخطة الدراسية ليست فصولًا تقويمية، لذا لا يوجد فصل دراسي للاختيار.")}
        </p>
      </Card>
      {course ? <SemesterContent key={course.id} course={course} /> : <EmptyState icon={FileText} title={t("No course assigned", "لا يوجد مقرر مسند")} description={t("An administrator assigns the courses you teach.", "يسند المسؤول المقررات التي تدرّسها.")} />}
    </div>
  );
}

function SemesterContent({ course }: { course: LiveCourse }) {
  const { t, num, say } = useCopy();
  const online = useOnline();
  const [materials, setMaterials] = useState<Material[]>([]);
  const [proposal, setProposal] = useState<GraphProposal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState("");
  const load = useCallback(() => loadSemester(api, course.id)
    .then(value => { setMaterials(value.materials); setProposal(value.proposal); setError(null); })
    .catch(setError)
    .finally(() => setLoading(false)), [course.id]);
  useEffect(() => { void load(); }, [load]);
  // Imports run in the engine; the list is the only source of upload and processing state.
  const processing = materials.some(m => fileState(m) === "processing");
  useEffect(() => {
    if (!processing || !online) return;
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [processing, online, load]);

  const { lectures, references } = useMemo(() => splitMaterials(materials), [materials]);
  const toReview = [...lectures, ...references].reduce((n, m) => n + pendingPages(m), 0);
  const counts = proposalCounts(proposal);
  const done = (message: string) => { setNotice(message); void load(); };

  if (!course.can_review) return <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">{t("Only course reviewers can prepare course materials.", "يمكن لمراجعي المقرر فقط تحضير مواد المقرر.")}</p>;
  if (loading) return <div role="status" aria-label={t("Loading course materials", "جارٍ تحميل مواد المقرر")} className="space-y-4"><Skeleton className="h-28" /><Skeleton className="h-64" /></div>;
  if (error) return <ErrorState title={t("Course materials could not be loaded", "تعذّر تحميل مواد المقرر")} description={say(errorText(error))}
    action={<Button size="sm" variant="outline" onClick={() => { setLoading(true); void load(); }}><RotateCcw aria-hidden="true" />{t("Retry", "إعادة المحاولة")}</Button>} />;

  return (
    <div className="space-y-8">
      {!online && <p role="status" className="flex items-center gap-2 rounded-lg bg-warning-soft p-3 text-sm text-warning-ink"><WifiOff className="size-4" aria-hidden="true" />{t("You are offline. Changes cannot be saved until the connection returns.", "أنت غير متصل. لا يمكن حفظ التغييرات حتى يعود الاتصال.")}</p>}
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-success">{notice}</p>

      <section aria-labelledby="overview">
        <h2 id="overview" className="sr-only">{t("Overview", "نظرة عامة")}</h2>
        <div className="mb-2"><DataChip kind="real" /></div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label={t("Lectures", "المحاضرات")} value={num(lectures.length)} detail={t(`${num(lectures.filter(l => l.lecture_number != null).length)} numbered`, `${num(lectures.filter(l => l.lecture_number != null).length)} مرقّمة`)} icon={FileText} />
          <Metric label={t("Reference files", "ملفات المراجع")} value={num(references.length)} detail={t("Context only, never graph proposals", "سياق فقط، لا تنتج مقترحات للخريطة")} icon={Layers} />
          <Metric label={t("Pages to review", "صفحات للمراجعة")} value={num(toReview)} detail={t("Reviewed on the Materials page", "تُراجع في صفحة المواد")} icon={AlertTriangle} />
          <Metric label={t("Proposed concepts", "المفاهيم المقترحة")} value={num(counts.concepts)} detail={t(`${num(counts.links)} proposed links`, `${num(counts.links)} روابط مقترحة`)} icon={FlaskConical} />
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2" aria-label={t("Uploads", "الرفع")}>
        <MaterialPanel course={course} kind="lecture" items={lectures} online={online} onChanged={done} />
        <MaterialPanel course={course} kind="umbrella" items={references} online={online} onChanged={done} />
      </section>

      <Extraction course={course} materials={materials} online={online} onBuilt={done} />
      <LectureCards lectures={lectures} />
      <ConceptReview key={proposalKey(proposal)} course={course} proposal={proposal} online={online} onSaved={done} />
    </div>
  );
}

const FILE_TONE: Record<FileState, "progress" | "danger" | "success"> = { processing: "progress", failed: "danger", ready: "success", published: "success" };

function FileBadge({ m }: { m: Material }) {
  const { t } = useInstructor();
  const state = fileState(m);
  const label = { processing: t("Processing", "قيد المعالجة"), failed: t("Failed", "تعذّرت المعالجة"), ready: t("Uploaded", "تم الرفع"), published: t("Published", "منشور") }[state];
  return <Badge tone={FILE_TONE[state]}>{state === "processing" && <Loader2 className="size-3 motion-safe:animate-spin" aria-hidden="true" />}{label}</Badge>;
}

function MaterialPanel({ course, kind, items, online, onChanged }: { course: LiveCourse; kind: Kind; items: Material[]; online: boolean; onChanged: (message: string) => void }) {
  const { t, num, say } = useCopy();
  const lecture = kind === "lecture";
  const [replacing, setReplacing] = useState<string | null>(null);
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
      <UploadForm course={course} kind={kind} disabled={!online} onDone={title => onChanged(t(`Uploaded “${title}”. Processing has started.`, `تم رفع «${title}». بدأت المعالجة.`))} />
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
                {imported && pendingPages(m) > 0 && <Button asChild size="sm" variant="outline"><Link href="/instructor/materials"><ExternalLink aria-hidden="true" />{t("Review pages", "مراجعة الصفحات")}</Link></Button>}
                {imported && <Button size="sm" variant="ghost" disabled={!online} onClick={() => setReplacing(replacing === m.id ? null : m.id)} aria-expanded={replacing === m.id} aria-label={t(`Upload a new version of ${m.title}`, `رفع نسخة جديدة من ${m.title}`)}><Replace aria-hidden="true" />{t("Replace", "استبدال")}</Button>}
              </div>
              {replacing === m.id && <div className="mt-3 border-t pt-3"><UploadForm course={course} kind={kind} revisionOf={m} disabled={!online} onDone={title => { setReplacing(null); onChanged(t(`Uploaded a new version of “${title}”.`, `تم رفع نسخة جديدة من «${title}».`)); }} onCancel={() => setReplacing(null)} /></div>}
            </li>
          );
        })}
      </ul>
      {!items.length && <p className="mt-4 text-sm text-muted-foreground">{lecture ? t("No lectures uploaded yet.", "لم تُرفع أي محاضرة بعد.") : t("No reference files yet.", "لا توجد ملفات مرجعية بعد.")}</p>}
    </Card>
  );
}

/** Upload (or revision upload) through POST /courses/{id}/materials with the shared rights fields. */
function UploadForm({ course, kind, revisionOf, disabled, onDone, onCancel }: { course: LiveCourse; kind: Kind; revisionOf?: Material; disabled: boolean; onDone: (title: string) => void; onCancel?: () => void }) {
  const { t, say } = useCopy();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState(revisionOf?.title ?? "");
  const [locale, setLocale] = useState<"en" | "ar">("en");
  const [rights, setRights] = useState(false);
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const typeHint = kind === "lecture" ? t("PDF only", "PDF فقط") : t("PDF, text or Markdown", "PDF أو نص أو Markdown");
  const choose = (picked: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!picked) return;
    if (!acceptsFile(kind, picked.name)) { setFile(null); setError(t(`${picked.name}: ${kind === "lecture" ? "lectures must be PDF files." : "use a PDF, text or Markdown file."}`, `${picked.name}: ${kind === "lecture" ? "يجب أن تكون المحاضرات ملفات PDF." : "استخدم ملف PDF أو نص أو Markdown."}`)); return; }
    setFile(picked); setError("");
    setTitle(current => current || picked.name.replace(/\.[^.]+$/, ""));
  };
  const ready = !!file && !!title.trim() && rightsReady(rights, reference) && !busy && !disabled;
  async function submit() {
    if (!ready || !file) return;
    setBusy(true); setError("");
    try {
      await instructorApi.upload(course.id, { file, kind, title: title.trim(), locale, rights_confirmed: true, rights_reference: reference.trim(), ...(revisionOf ? { revision_of: revisionOf.id } : {}) });
      onDone(title.trim());
      setFile(null); setTitle(revisionOf?.title ?? ""); setReference(""); setRights(false);
    } catch (e) {
      setError(say(errorText(e)));
    } finally { setBusy(false); }
  }
  const id = `${kind}-${revisionOf?.id ?? "new"}-file`;
  return (
    <div className={cn(!revisionOf && "rounded-xl border-2 border-dashed bg-muted/30 p-5 text-center")}>
      {!revisionOf && <UploadCloud className="mx-auto mb-2 size-8 text-primary" aria-hidden="true" />}
      <input ref={input} id={id} type="file" accept={ACCEPT[kind]} className="sr-only" onChange={e => choose(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button type="button" variant="outline" size={revisionOf ? "sm" : "default"} disabled={disabled || busy} onClick={() => input.current?.click()}>
          {revisionOf ? t("Choose the new file", "اختيار الملف الجديد") : kind === "lecture" ? t("Choose a lecture file", "اختيار ملف محاضرة") : t("Choose a reference file", "اختيار ملف مرجعي")}
        </Button>
        {onCancel && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onCancel}>{t("Cancel", "إلغاء")}</Button>}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{file ? <span dir="ltr">{file.name}</span> : t(`${typeHint} · size limit set by the server`, `${typeHint} · حد الحجم يحدده الخادم`)}</p>
      {file && (
        <form className="mt-3 grid gap-3 text-start sm:grid-cols-2" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <label className="space-y-1 sm:col-span-2"><span className="text-xs font-semibold text-muted-foreground">{t("Title", "العنوان")}</span>
            <input className={cn(fieldClass, "h-10")} maxLength={200} value={title} onChange={e => setTitle(e.target.value)} required /></label>
          <label className="space-y-1"><span className="text-xs font-semibold text-muted-foreground">{t("Language of the file", "لغة الملف")}</span>
            <select className={cn(fieldClass, "h-10")} value={locale} onChange={e => setLocale(e.target.value as typeof locale)}><option value="en">English</option><option value="ar">العربية</option></select></label>
          <RightsFields confirmed={rights} reference={reference} onConfirmed={setRights} onReference={setReference} wide="sm:col-span-2" />
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={!ready}>{busy ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : <UploadCloud aria-hidden="true" />}{busy ? t("Uploading…", "جارٍ الرفع…") : t("Upload", "رفع")}</Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => { setFile(null); setError(""); }}>{t("Clear", "مسح")}</Button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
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

/** Concept extraction run: POST /knowledge/builds (202 + poll). Threshold and auto-approve are not in the contract. */
function Extraction({ course, materials, online, onBuilt }: { course: LiveCourse; materials: Material[]; online: boolean; onBuilt: (message: string) => void }) {
  const { t, num, say, language } = useCopy();
  const actions = useKnowledgeActions(course.id);
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [threshold, setThreshold] = useState(80);
  const documents = buildDocumentIds(materials);
  const processing = materials.some(m => fileState(m) === "processing");
  async function run() {
    if (busy || !documents.length) return;
    setBusy(true); setError(""); setJob(null);
    try {
      const result = await actions.startBuild({ document_ids: documents, locale: language === "ar" ? "ar" : "en" });
      setJob(result);
      if (result.status === "completed") onBuilt(t("Extraction requested. The proposal below updates when the engine finishes the build.", "طُلب الاستخراج. يتحدّث المقترح أدناه عندما ينهي المحرك البناء."));
      else if (result.status === "failed") setError(t(`The build request failed (${result.error_code ?? "unknown"}).`, `تعذّر طلب البناء (${result.error_code ?? "unknown"}).`));
    } catch (e) { setError(say(errorText(e))); } finally { setBusy(false); }
  }
  const status = job ? { queued: t("Queued", "في الانتظار"), processing: t("Processing", "قيد المعالجة"), completed: t("Requested", "تم الطلب"), failed: t("Failed", "فشل"), cancelled: t("Cancelled", "أُلغي") }[job.status] : null;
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

/** Concept review on the real proposal (D41/D42), using the Graph review model; links are decided on the Graph screen. */
function ConceptReview({ course, proposal, online, onSaved }: { course: LiveCourse; proposal: GraphProposal | null; online: boolean; onSaved: (message: string) => void }) {
  const { t, num, say, language } = useCopy();
  const initial = useMemo(() => (proposal ? initialReview(proposal) : null), [proposal]);
  // Remounted (keyed by proposalKey) whenever the server's proposal or its review changes.
  const [state, setState] = useState<ReviewState | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const heading = <SectionTitle title={t("Concept extraction results", "نتائج استخراج المفاهيم")} description={t("Concepts from the latest knowledge proposal. Keep or reject them here; decide their links on the Graph review screen.", "المفاهيم من أحدث مقترح معرفي. أبقِها أو ارفضها هنا، وقرّر روابطها في شاشة مراجعة الخريطة.")}>
    <div className="flex flex-wrap items-center gap-2"><DataChip kind="real" /><Button asChild size="sm" variant="outline"><Link href="/instructor/graph"><GitBranch aria-hidden="true" />{t("Open Graph review", "فتح مراجعة الخريطة")}</Link></Button></div>
  </SectionTitle>;
  if (!proposal || !state || !initial || !proposal.concepts.length) {
    return <section aria-labelledby="concepts-h"><h2 id="concepts-h" className="sr-only">{t("Concepts", "المفاهيم")}</h2>{heading}
      <EmptyState icon={GitBranch} title={t("No proposal to review yet", "لا يوجد مقترح للمراجعة بعد")} description={t("Run the concept extraction. The proposal appears here when the engine finishes the build.", "شغّل استخراج المفاهيم. يظهر المقترح هنا عندما ينهي المحرك البناء.")} /></section>;
  }
  const dirty = dirtyCount(initial, state);
  const undecided = undecidedCount(proposal, state);
  const lang = language === "ar" ? "ar" : "en";
  async function save() {
    if (!proposal || !state || busy || undecided || !online) return;
    setBusy(true); setError("");
    try {
      await api.reviewEdges(course.id, reviewPayload(proposal, state));
      onSaved(t("Concept review saved.", "تم حفظ مراجعة المفاهيم."));
    } catch (e) { setError(say(errorText(e))); } finally { setBusy(false); }
  }
  return (
    <section aria-labelledby="concepts-h">
      <h2 id="concepts-h" className="sr-only">{t("Concepts", "المفاهيم")}</h2>
      {heading}
      <ul className="grid gap-3 md:grid-cols-2">
        {proposal.concepts.map(c => {
          const rejected = state.rejectedConcepts.includes(c.id);
          const links = proposal.edges.filter(e => e.from_concept === c.id || e.to_concept === c.id).length;
          const label = pickLabel(c.label, lang, c.id);
          return (
            <li key={c.id} className={cn("rounded-xl border bg-card p-4", rejected && "opacity-70")} data-testid="proposal-concept">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0"><p className="font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">{t(`${num(c.evidence_ids.length)} evidence pages · ${num(links)} links`, `صفحات الأدلة: ${num(c.evidence_ids.length)} · الروابط: ${num(links)}`)}</p></div>
                <Badge tone={rejected ? "danger" : "neutral"}>{rejected ? t("Rejected", "مرفوض") : t("Kept", "مُبقى")}</Badge>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {rejected
                  ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => setState(s => s && setConceptRejected(s, c.id, false))} aria-label={t(`Keep ${label}`, `إبقاء ${label}`)}><RotateCcw aria-hidden="true" />{t("Keep", "إبقاء")}</Button>
                  : <Button size="sm" variant="ghost" className="text-danger" disabled={busy} onClick={() => setState(s => s && setConceptRejected(s, c.id, true))} aria-label={t(`Reject ${label}`, `رفض ${label}`)}><XCircle aria-hidden="true" />{t("Reject", "رفض")}</Button>}
                <span className="ms-auto flex flex-wrap items-center gap-1" aria-label={t("Simulated tools", "أدوات محاكاة")}>
                  {[[Pencil, t("Edit", "تعديل")], [Merge, t("Merge", "دمج")], [Split, t("Split", "تقسيم")]].map(([Icon, text]) => {
                    const I = Icon as typeof Pencil;
                    return <Button key={text as string} size="sm" variant="ghost" disabled title={t("Not available in the backend yet (Simulated)", "غير متاح في الخادم بعد (محاكاة)")}><I aria-hidden="true" />{text as string}</Button>;
                  })}
                  <DataChip kind="simulated" />
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {(dirty > 0 || error) && (
        <div role="region" aria-label={t("Save concept review", "حفظ مراجعة المفاهيم")} className="sticky bottom-4 z-20 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-ai bg-card p-3 shadow-lg">
          <p className="text-sm font-semibold">{t(`${num(dirty)} unsaved changes`, `تغييرات غير محفوظة: ${num(dirty)}`)}</p>
          {undecided > 0 && <p className="text-sm text-muted-foreground">{t(`${num(undecided)} links are still undecided. Saving now would drop them, so decide them on the Graph review screen first.`, `ما زالت ${num(undecided)} من الروابط بلا قرار. الحفظ الآن سيحذفها، لذا قرّرها أولًا في شاشة مراجعة الخريطة.`)}</p>}
          {error && <p role="alert" className="basis-full text-sm text-danger">{error}</p>}
          <div className="ms-auto flex gap-2">
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setState(initial); setError(""); }}><RotateCcw aria-hidden="true" />{t("Discard", "تجاهل")}</Button>
            <Button size="sm" disabled={busy || !!undecided || !online} onClick={save}><Send aria-hidden="true" />{busy ? t("Saving…", "جارٍ الحفظ…") : t("Save review", "حفظ المراجعة")}</Button>
          </div>
        </div>
      )}
      {!dirty && proposal.edges.length > 0 && <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="size-4 text-success" aria-hidden="true" />{t(`${num(proposal.edges.length)} proposed links are reviewed on the Graph review screen.`, `تُراجع ${num(proposal.edges.length)} من الروابط المقترحة في شاشة مراجعة الخريطة.`)}</p>}
    </section>
  );
}
