"use client";
import * as React from "react";
import { AlertTriangle, CheckCircle2, FileText, FlaskConical, History, Loader2, Plus, Trash2, UploadCloud } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/feedback/states";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { findConcept, findCourse } from "@/data/fixtures";
import { useHydrated } from "@/hooks/use-hydrated";
import { canInstructorViewCourse, instructorForCourse } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { useDemo } from "@/store/demo";
import type { CourseId } from "@/types";
import { api } from "@/services/api-client";
import type { Material as ApiMaterial, MaterialPage, PageReview } from "@/services/api-types";
import { useInstructor } from "@/features/instructor/portal/context";
import { fieldClass } from "@/features/instructor/portal/forms";
import { apiErrorText, instructorApi } from "@/features/instructor/live/instructor-api";
import { courseMaterials } from "@/features/instructor/live/knowledge";
import { useInstructorLive, useRequiredLive, type LiveCourse } from "@/features/instructor/live/session";
import { PdfPageReview, ReviewStatus } from "./pdf-page-review";
import { nextPendingPage } from "./page-review-navigation";
import {
  ACCEPTED_TYPES,
  LOW_CONFIDENCE,
  MAX_SIZE_MB,
  formatSize,
  initialMaterials,
  sampleAdditions,
  simulatedOutcomeFor,
  stageFor,
  statusLabel,
  type Material,
  type MaterialStatus,
} from "./materials-mock";

const TICK_MS = 500;
const STEP = 9;

/** IN2 Upload materials. Live mode reads and uploads through the Notch API; the demo stays simulated. */
export function MaterialsWorkspace() {
  const live = useInstructorLive();
  return live ? <LiveMaterialsWorkspace /> : <DemoMaterialsWorkspace />;
}

function DemoMaterialsWorkspace() {
  const hydrated = useHydrated();
  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span>IN2 · Upload materials</span>
            <Badge tone="ai">
              <FlaskConical aria-hidden="true" /> Demo / Simulated
            </Badge>
          </>
        }
        title="Course materials"
        description="Add lecture slides, notes and handouts. Extraction is simulated: files are not uploaded, read or stored, and results are sample data."
      />
      {hydrated ? (
        <MaterialsContent />
      ) : (
        <div role="status" aria-label="Loading materials" className="space-y-6">
          <Skeleton className="h-44" />
          <Skeleton className="h-72" />
        </div>
      )}
    </>
  );
}

function MaterialsContent() {
  const courseId = useDemo(s => s.courseId);
  const course = findCourse(courseId);
  const instructor = instructorForCourse(courseId);
  const [byCourse, setByCourse] = React.useState(initialMaterials);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [announcement, setAnnouncement] = React.useState("");
  const sampleIndex = React.useRef<Record<CourseId, number>>({ "C-PY": 0, "C-MATH": 0 });
  const counter = React.useRef(0);

  const materials = byCourse[courseId];
  const processing = Object.values(byCourse).some(list => list.some(m => m.progress < 100));

  // Simulated extraction pipeline: advance progress on a timer, then settle on a preset result.
  React.useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(() => {
      setByCourse(prev => {
        const next = { ...prev };
        (Object.keys(next) as CourseId[]).forEach(cid => {
          next[cid] = next[cid].map(m => {
            if (m.progress >= 100) return m;
            const progress = Math.min(100, m.progress + STEP);
            const status: MaterialStatus = progress >= 100 ? (m.confidence < LOW_CONFIDENCE ? "needs-review" : "ready") : stageFor(progress);
            return { ...m, progress, status };
          });
        });
        return next;
      });
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [processing]);

  if (!course || !instructor || !canInstructorViewCourse(instructor.id, courseId)) {
    return <ErrorState title="Course not assigned" description="This simulated instructor is not assigned to the selected course." />;
  }

  const nextId = () => `MAT-LOCAL-${++counter.current}`;

  const addMaterials = (items: Material[]) => {
    setByCourse(prev => ({ ...prev, [courseId]: [...items, ...prev[courseId]] }));
    setAnnouncement(`${items.length} file${items.length === 1 ? "" : "s"} added. Simulated extraction started.`);
  };

  const addFromDevice = (files: FileList | File[]) => {
    const list = Array.from(files);
    const accepted = list.filter(f => f.size <= MAX_SIZE_MB * 1024 * 1024);
    const rejected = list.length - accepted.length;
    if (accepted.length) {
      addMaterials(
        accepted.map<Material>(f => {
          const outcome = simulatedOutcomeFor(f.name);
          return {
            id: nextId(),
            courseId,
            name: f.name,
            kind: outcome.kind,
            pages: outcome.kind === "Scan" ? 1 : 1 + (f.name.length % 24),
            sizeKb: Math.max(1, Math.round(f.size / 1024)),
            conceptIds: [],
            confidence: outcome.confidence,
            lowConfidenceReason: outcome.lowConfidenceReason,
            status: "queued",
            progress: 0,
            versions: [{ version: 1, addedLabel: "Just now (this session)", note: "Added from this device. Name and size only; contents were not read." }],
          };
        }),
      );
    }
    if (rejected) setAnnouncement(`${rejected} file${rejected === 1 ? " was" : "s were"} larger than ${MAX_SIZE_MB} MB and not added.`);
  };

  const addSample = () => {
    const pool = sampleAdditions[courseId];
    const i = sampleIndex.current[courseId] % pool.length;
    sampleIndex.current[courseId] += 1;
    const sample = pool[i];
    addMaterials([
      { ...sample, id: nextId(), status: "queued", progress: 0, versions: [{ version: 1, addedLabel: "Just now (this session)", note: "Sample file added for the demo." }] },
    ]);
  };

  const addVersion = (id: string) => {
    setByCourse(prev => ({
      ...prev,
      [courseId]: prev[courseId].map(m =>
        m.id === id
          ? {
              ...m,
              status: "queued",
              progress: 0,
              versions: [{ version: m.versions[0].version + 1, addedLabel: "Just now (this session)", note: "New version (simulated). Previous version kept for reference." }, ...m.versions],
            }
          : m,
      ),
    }));
    setAnnouncement("New version added. Simulated extraction restarted.");
  };

  const remove = (id: string) => {
    const target = materials.find(m => m.id === id);
    setByCourse(prev => ({ ...prev, [courseId]: prev[courseId].filter(m => m.id !== id) }));
    if (selectedId === id) setSelectedId(null);
    setAnnouncement(`${target?.name ?? "File"} removed from this list (demo state only).`);
  };

  const lowConfidence = materials.filter(m => m.status === "needs-review");
  const selected = materials.find(m => m.id === selectedId) ?? materials[0];
  const readyCount = materials.filter(m => m.status === "ready").length;
  const inProgress = materials.filter(m => m.progress < 100).length;

  return (
    <div className="space-y-6">
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Badge tone="brand">{course.title}</Badge>
        <span>
          Materials for <span className="font-medium text-foreground">{instructor.name}</span> (simulated assignment) · {materials.length} files · {readyCount} ready ·{" "}
          {lowConfidence.length} need review{inProgress ? ` · ${inProgress} processing` : ""}
        </span>
      </p>

      <Dropzone onFiles={addFromDevice} onSample={addSample} />

      {lowConfidence.length ? (
        <section aria-labelledby="low-conf-heading" className="flex gap-3 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning-ink" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="low-conf-heading" className="font-semibold text-warning-ink">
              Low-confidence extraction · {lowConfidence.length} file{lowConfidence.length === 1 ? "" : "s"}
            </h2>
            <p className="mt-0.5 leading-6 text-foreground/80">
              Simulated confidence is below {LOW_CONFIDENCE}%. Check these files before their suggested concepts are used in concept approvals (IN3).
            </p>
            <ul className="mt-2 space-y-1" role="list">
              {lowConfidence.map(m => (
                <li key={m.id}>
                  <button type="button" onClick={() => setSelectedId(m.id)} className="rounded text-start font-medium text-warning-ink underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                    {m.name}
                  </button>{" "}
                  <span className="text-foreground/80">— {m.confidence}%. {m.lowConfidenceReason}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-12">
        <Card as="section" aria-labelledby="files-heading" className="min-w-0 xl:col-span-8">
          <CardHeader>
            <div>
              <CardTitle id="files-heading">Files</CardTitle>
              <CardDescription>Sample data · confidence and concept matches are simulated.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className={cn(materials.length && "px-0 pb-2 sm:px-0")}>
            {materials.length ? (
              <ul className="divide-y divide-border" role="list">
                {materials.map(m => (
                  <FileRow key={m.id} material={m} selected={m.id === selected?.id} onSelect={() => setSelectedId(m.id)} onRemove={() => remove(m.id)} />
                ))}
              </ul>
            ) : (
              <EmptyState icon={FileText} title="No materials yet" description="Drop files above or add a sample file to see simulated extraction." />
            )}
          </CardContent>
        </Card>

        <Card as="aside" aria-labelledby="versions-heading" className="min-w-0 xl:col-span-4 xl:self-start">
          <CardHeader>
            <div className="flex items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
                <History className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <CardTitle id="versions-heading">Versions</CardTitle>
                <CardDescription className="break-words">{selected ? selected.name : "Select a file to see its versions."}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {selected ? (
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">Suggested concepts (simulated)</p>
                  {selected.progress < 100 ? (
                    <p className="text-sm text-muted-foreground">Available when simulated extraction finishes.</p>
                  ) : selected.conceptIds.length ? (
                    <ul className="flex flex-wrap gap-1.5" role="list">
                      {selected.conceptIds.map(id => (
                        <li key={id}>
                          <Badge tone="ai">{findConcept(id)?.title ?? id}</Badge>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">No concept match in the demo for files added from your device.</p>
                  )}
                </div>
                <ol className="space-y-3 border-s border-border ps-4" role="list">
                  {selected.versions.map((v, i) => (
                    <li key={v.version} className="relative">
                      <span aria-hidden="true" className={cn("absolute -start-[21px] top-1.5 size-2.5 rounded-full", i === 0 ? "bg-progress" : "bg-border")} />
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        Version {v.version}
                        {i === 0 ? <Badge tone="progress">Current</Badge> : null}
                      </p>
                      <p className="text-xs text-muted-foreground">{v.addedLabel}</p>
                      <p className="mt-0.5 text-sm leading-5 text-muted-foreground">{v.note}</p>
                    </li>
                  ))}
                </ol>
                <Button variant="outline" className="w-full" onClick={() => addVersion(selected.id)} disabled={selected.progress < 100}>
                  <UploadCloud aria-hidden="true" /> Add new version (simulated)
                </Button>
              </div>
            ) : (
              <EmptyState icon={History} title="No file selected" />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Dropzone({
  onFiles,
  onSample,
  hint = `PDF, PPTX, DOCX or images up to ${MAX_SIZE_MB} MB. Simulated: only the file name and size are used; nothing leaves this browser.`,
  accept = ACCEPTED_TYPES,
  multiple = true,
  children,
}: {
  onFiles: (files: FileList) => void;
  onSample?: () => void;
  hint?: string;
  accept?: string;
  multiple?: boolean;
  children?: React.ReactNode;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  return (
    <section
      aria-labelledby="dropzone-heading"
      onDragOver={e => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
      }}
      className={cn(
        "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors",
        dragging ? "border-progress bg-progress-soft/60" : "border-border bg-card",
      )}
    >
      <span className="grid size-12 place-items-center rounded-full bg-secondary text-secondary-foreground">
        <UploadCloud className="size-6" aria-hidden="true" />
      </span>
      <div>
        <h2 id="dropzone-heading" className="text-base font-semibold text-foreground">
          Drop course files here
        </h2>
        <p id="dropzone-hint" className="mt-1 text-sm text-muted-foreground">
          {hint}
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => inputRef.current?.click()} aria-describedby="dropzone-hint">
          <UploadCloud aria-hidden="true" /> Choose files
        </Button>
        {onSample ? (
          <Button variant="outline" onClick={onSample}>
            <Plus aria-hidden="true" /> Add sample file
          </Button>
        ) : null}
      </div>
      {children}
      <input
        ref={inputRef}
        type="file"
        multiple={multiple}
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={e => {
          if (e.target.files?.length) onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </section>
  );
}

const statusTone: Record<MaterialStatus, "neutral" | "progress" | "success" | "warning"> = {
  queued: "neutral",
  extracting: "progress",
  detecting: "progress",
  ready: "success",
  "needs-review": "warning",
};

type RowView = {
  name: string;
  meta: string;
  /** Shown with a spinner while the file is still being processed. */
  busy?: { label: string; progress?: number };
  badge: { tone: "neutral" | "progress" | "success" | "warning" | "danger"; label: string; ok: boolean };
  note?: { text: string; warn: boolean };
};

function FileRow({ material: m, selected, onSelect, onRemove }: { material: Material; selected: boolean; onSelect: () => void; onRemove: () => void }) {
  const busy = m.progress < 100;
  return (
    <FileRowView
      view={{
        name: m.name,
        meta: `${m.kind} · ${m.pages} ${m.pages === 1 ? "page" : "pages"} · ${formatSize(m.sizeKb)} · v${m.versions[0].version}`,
        busy: busy ? { label: statusLabel[m.status], progress: m.progress } : undefined,
        badge: { tone: statusTone[m.status], label: statusLabel[m.status], ok: m.status === "ready" },
        note: { text: `${m.confidence}% confidence`, warn: m.confidence < LOW_CONFIDENCE },
      }}
      selected={selected}
      onSelect={onSelect}
      action={
        <Button variant="ghost" size="icon-sm" onClick={onRemove} disabled={busy} aria-label={`Remove ${m.name} from list`} title="Remove from list (demo state only)">
          <Trash2 aria-hidden="true" />
        </Button>
      }
    />
  );
}

function FileRowView({ view: v, selected, onSelect, action }: { view: RowView; selected: boolean; onSelect: () => void; action?: React.ReactNode }) {
  return (
    <li className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 sm:px-6", selected && "bg-secondary/60")}>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-1 text-start outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
          <FileText className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-foreground">{v.name}</span>
          <span className="block text-xs text-muted-foreground">{v.meta}</span>
        </span>
      </button>

      <div className="flex w-full items-center gap-3 sm:w-56">
        {v.busy ? (
          <div className="w-full">
            <div className="mb-1 flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5 text-progress-ink">
                <Loader2 className="size-3 motion-safe:animate-spin" aria-hidden="true" />
                {v.busy.label}
              </span>
              {v.busy.progress !== undefined ? <span className="tabular-nums text-muted-foreground">{v.busy.progress}%</span> : null}
            </div>
            <Progress value={v.busy.progress ?? null} aria-label={`${v.name} ${v.busy.label}`} />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={v.badge.tone}>
              {v.badge.ok ? <CheckCircle2 aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}
              {v.badge.label}
            </Badge>
            {v.note ? <span className={cn("text-xs tabular-nums", v.note.warn ? "text-warning-ink" : "text-muted-foreground")}>{v.note.text}</span> : null}
          </div>
        )}
      </div>

      {action}
    </li>
  );
}

// ---------- Live mode: the same screen fed by GET/POST /courses/{id}/materials ----------

const LIVE_ACCEPT = ".pdf,.txt,.md,application/pdf,text/plain,text/markdown";
const LIVE_MAX_MB = 3.5;
const materialKey = (material: ApiMaterial) => material.upload_id ?? material.id;

function liveRow(m: ApiMaterial): RowView {
  const pending = (m.pages ?? []).filter(p => p.status === "pending").length;
  const meta = `${m.role === "umbrella" ? "Reference" : "Lecture"} · ${m.page_count ?? 0} ${m.page_count === 1 ? "page" : "pages"}${m.current_version === false ? " · older version" : ""}`;
  if (m.status === "processing") return { name: m.title, meta, busy: { label: "Processing" }, badge: { tone: "progress", label: "Processing", ok: false } };
  if (m.status === "failed") return { name: m.title, meta, badge: { tone: "danger", label: `Failed · ${m.error_code ?? "unknown"}`, ok: false } };
  return {
    name: m.title,
    meta,
    badge: pending ? { tone: "warning", label: "Needs review", ok: false } : { tone: "success", label: "Ready", ok: true },
    note: pending ? { text: `${pending} ${pending === 1 ? "page" : "pages"} to review`, warn: true } : undefined,
  };
}

function LiveMaterialsWorkspace() {
  const { course } = useRequiredLive();
  const { t } = useInstructor();
  return (
    <>
      <PageHeader
        eyebrow={<span>{t("Upload materials", "رفع المواد")}</span>}
        title={t("Course materials", "مواد المقرر")}
        description={t("Upload lecture PDFs and references. Approved pages can be used by the tutor and in the knowledge graph.", "ارفع ملفات PDF للمحاضرات والمراجع. يمكن استخدام الصفحات المعتمدة في المساعد الذكي وخريطة المعرفة.")}
      />
      {course ? <LiveMaterialsContent key={course.id} course={course} /> : <EmptyState icon={FileText} title={t("No course assigned", "لا يوجد مقرر مسند")} description={t("An administrator assigns the courses you teach.", "يسند المسؤول المقررات التي تدرّسها.")} />}
    </>
  );
}

function LiveMaterialsContent({ course }: { course: LiveCourse }) {
  const { t, num, language } = useInstructor();
  const [materials, setMaterials] = React.useState<ApiMaterial[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<unknown>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [review, setReview] = React.useState<{ key: string; page: number }>();
  const trigger = React.useRef<HTMLButtonElement>(null);
  const [announcement, setAnnouncement] = React.useState("");
  const load = React.useCallback(
    () => courseMaterials(course.id).then(items => { setMaterials(items); setError(null); }).catch(setError).finally(() => setLoading(false)),
    [course.id],
  );
  React.useEffect(() => { void load(); }, [load]);
  // The engine parses uploads in the background; refresh while any file is still processing.
  const processing = materials.some(m => m.status === "processing");
  React.useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [processing, load]);

  const selected = materials.find(m => materialKey(m) === selectedId) ?? materials.find(m => m.pages?.length) ?? materials[0];
  const reviewPage = selected && review?.key === materialKey(selected) ? review.page : undefined;
  const toReview = materials.reduce((n, m) => n + (m.pages ?? []).filter(p => p.status === "pending").length, 0);
  const failed = materials.filter(m => m.status === "failed").length;
  const finish = (page: MaterialPage, status: PageReview["status"]) => {
    if (!selected) return;
    setMaterials(current => current.map(material => material.id !== selected.id ? material : {
      ...material, pages: material.pages?.map(row => row.id === page.id ? { ...row, status } : row),
    }));
    const next = nextPendingPage(selected.pages ?? [], page.page);
    setReview(current => current?.key === materialKey(selected) && current.page === page.page
      ? { ...current, page: next?.page ?? page.page }
      : current);
    setAnnouncement(t(`Decision saved for page ${num(page.page)}.`, `تم حفظ القرار للصفحة ${num(page.page)}.`));
    void load();
  };

  return (
    <div className="space-y-6">
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Badge tone="brand">{course.code} · {course.title[language]}</Badge>
        <span>
          {t(`${num(materials.length)} files · ${num(toReview)} pages to review`, `الملفات: ${num(materials.length)} · الصفحات قيد المراجعة: ${num(toReview)}`)}
          {failed ? t(` · ${num(failed)} failed`, ` · الملفات التي تعذّرت معالجتها: ${num(failed)}`) : ""}
          {processing ? t(" · processing", " · جارٍ المعالجة") : ""}
        </span>
      </p>

      <p className="flex gap-2 rounded-lg border border-info/30 bg-info-soft px-4 py-2.5 text-sm text-info-ink">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        Reference (umbrella) files never produce graph proposals; only lectures do.
      </p>

      {course.can_review ? (
        <LiveUpload course={course} onUploaded={title => { setAnnouncement(`Uploaded “${title}”. Processing has started.`); void load(); }} />
      ) : (
        <p className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">Only course reviewers can upload materials.</p>
      )}
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-success">{announcement}</p>
      {error ? <div className="space-y-2">
        <ErrorState title={t("Materials could not be loaded", "تعذّر تحميل المواد")} description={apiErrorText(error)} />
        <Button variant="outline" onClick={() => { setLoading(true); void load(); }}>{t("Retry", "إعادة المحاولة")}</Button>
      </div> : null}

      {selected && reviewPage !== undefined && <PdfPageReview
        key={materialKey(selected)} courseId={course.id} canReview={course.can_review} material={selected}
        page={reviewPage} onPage={page => setReview({ key: materialKey(selected), page })} onDecision={finish}
        onRefresh={() => void load()} onClose={() => { setReview(undefined); trigger.current?.focus(); }} quarantine
      />}

      <div className="grid gap-6 xl:grid-cols-12">
        <Card as="section" aria-labelledby="files-heading" className="min-w-0 xl:col-span-8">
          <CardHeader>
            <div>
              <CardTitle id="files-heading">{t("Files", "الملفات")}</CardTitle>
              <CardDescription>{t("Uploaded files for this course.", "الملفات المرفوعة لهذا المقرر.")}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className={cn(materials.length && "px-0 pb-2 sm:px-0")}>
            {loading ? (
              <Skeleton className="h-40" />
            ) : materials.length ? (
              <ul className="divide-y divide-border" role="list">
                {materials.map(m => <FileRowView key={materialKey(m)} view={liveRow(m)} selected={selected !== undefined && materialKey(m) === materialKey(selected)} onSelect={() => {
                  setSelectedId(materialKey(m));
                  setReview(undefined);
                }} />)}
              </ul>
            ) : (
              <EmptyState icon={FileText} title={t("No materials yet", "لا توجد مواد بعد")} description={t("Upload the first lecture PDF above.", "ارفع أول ملف PDF لمحاضرة أعلاه.")} />
            )}
          </CardContent>
        </Card>

        <Card as="aside" aria-labelledby="pages-heading" className="min-w-0 xl:col-span-4 xl:self-start">
          <CardHeader>
            <div className="flex items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
                <History className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <CardTitle id="pages-heading">{t("Pages", "الصفحات")}</CardTitle>
                <CardDescription className="break-words">{selected ? selected.title : t("Select a file to see its pages.", "اختر ملفًا لعرض صفحاته.")}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {selected && course.can_publish && selected.status !== "published" && selected.status !== "failed" && selected.status !== "processing" ? (
              <PublishMaterial material={selected} onDone={msg => { setAnnouncement(msg); void load(); }} />
            ) : null}
            {selected?.pages?.length ? (
              <ol className="space-y-3" role="list">
                {selected.pages.map(p => (
                  <li key={p.id} className="space-y-2 border-b pb-3 last:border-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
                      <div className="flex items-center gap-2">{t(`Page ${num(p.page)}`, `صفحة ${num(p.page)}`)} <ReviewStatus status={p.status} /></div>
                      {course.can_review && <Button variant="outline" size="sm" className="aria-[current=true]:border-primary aria-[current=true]:bg-secondary" onClick={event => {
                        trigger.current = event.currentTarget;
                        setReview({ key: materialKey(selected), page: p.page });
                      }}
                        aria-current={reviewPage === p.page ? "true" : undefined}
                        aria-label={t(`Review page ${num(p.page)}`, `مراجعة الصفحة ${num(p.page)}`)}>{t("Review page", "مراجعة الصفحة")}</Button>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState
                icon={History}
                title={selected?.status === "failed" ? t("No pages extracted", "لم تُستخرج أي صفحات") : t("No pages yet", "لا توجد صفحات بعد")}
                description={selected?.status === "failed"
                  ? t("The file could not be read.", "تعذّرت قراءة الملف.")
                  : t("Pages appear when processing finishes.", "تظهر الصفحات عند اكتمال المعالجة.")}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function LiveUpload({ course, onUploaded }: { course: LiveCourse; onUploaded: (title: string) => void }) {
  const [file, setFile] = React.useState<File | null>(null);
  const [title, setTitle] = React.useState("");
  const [kind, setKind] = React.useState<"lecture" | "umbrella">("lecture");
  const [locale, setLocale] = React.useState<"en" | "ar">("en");
  const [rights, setRights] = React.useState(false);
  const [reference, setReference] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const tooBig = !!file && file.size > LIVE_MAX_MB * 1024 * 1024;
  const ready = !!file && !tooBig && !!title.trim() && rights && reference.trim().length >= 5 && !busy;
  const choose = (files: FileList) => {
    const f = files[0];
    if (!f) return;
    setFile(f);
    setError("");
    setTitle(current => current || f.name.replace(/\.[^.]+$/, ""));
  };
  const submit = async () => {
    if (!ready || !file) return;
    setBusy(true);
    setError("");
    try {
      await instructorApi.upload(course.id, { file, title: title.trim(), kind, locale, rights_confirmed: true, rights_reference: reference.trim() });
      onUploaded(title.trim());
      setFile(null); setTitle(""); setReference(""); setRights(false);
    } catch (e) {
      setError(apiErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dropzone onFiles={choose} multiple={false} accept={LIVE_ACCEPT} hint={file ? `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB` : `Lectures must be PDF; references may also be text or Markdown. Up to ${LIVE_MAX_MB} MB.`}>
      {file ? (
        <form className="grid w-full max-w-2xl gap-3 text-start sm:grid-cols-3" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <label className="space-y-1 sm:col-span-3"><span className="text-xs font-semibold text-muted-foreground">Title</span>
            <input className={cn(fieldClass, "h-10")} maxLength={200} value={title} onChange={e => setTitle(e.target.value)} required /></label>
          <label className="space-y-1"><span className="text-xs font-semibold text-muted-foreground">Kind</span>
            <select className={cn(fieldClass, "h-10")} value={kind} onChange={e => setKind(e.target.value as typeof kind)}><option value="lecture">Lecture</option><option value="umbrella">Reference</option></select></label>
          <label className="space-y-1"><span className="text-xs font-semibold text-muted-foreground">Language of the file</span>
            <select className={cn(fieldClass, "h-10")} value={locale} onChange={e => setLocale(e.target.value as typeof locale)}><option value="en">English</option><option value="ar">العربية</option></select></label>
          <label className="space-y-1"><span className="text-xs font-semibold text-muted-foreground">Rights reference</span>
            <input className={cn(fieldClass, "h-10")} placeholder="At least 5 characters" value={reference} onChange={e => setReference(e.target.value)} /></label>
          <label className="flex items-start gap-2 text-sm sm:col-span-3"><input type="checkbox" className="mt-1 size-4" checked={rights} onChange={e => setRights(e.target.checked)} />I confirm I have the right to use this material in the course.</label>
          {tooBig ? <p role="alert" className="text-sm text-danger sm:col-span-3">The file is larger than {LIVE_MAX_MB} MB.</p> : null}
          {error ? <p role="alert" className="text-sm text-danger sm:col-span-3">{error}</p> : null}
          <div className="flex gap-2 sm:col-span-3">
            <Button type="submit" disabled={!ready}>{busy ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : <UploadCloud aria-hidden="true" />}{busy ? "Uploading…" : "Upload"}</Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => { setFile(null); setTitle(""); }}>Cancel</Button>
          </div>
        </form>
      ) : null}
    </Dropzone>
  );
}

/** Publishes a material for the tutor and students once at least one page is approved (can_publish). */
function PublishMaterial({ material, onDone }: { material: ApiMaterial; onDone: (message: string) => void }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const approved = (material.pages ?? []).some(p => p.status === "approved");
  return (
    <div className="mb-4 space-y-1.5 border-b pb-4">
      <Button className="w-full" disabled={busy || !approved} onClick={async () => {
        setBusy(true); setError("");
        try { await api.publishMaterial(material.id); onDone(`“${material.title}” published for the tutor and students.`); }
        catch (e) { setError(apiErrorText(e)); } finally { setBusy(false); }
      }}>
        <UploadCloud aria-hidden="true" /> Publish for tutor and students
      </Button>
      {!approved ? <p className="text-xs text-muted-foreground">Approve at least one page before publishing.</p> : null}
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}
