"use client";
import { useRouter } from "next/navigation";
import { ClipboardList, ChevronDown, FilePlus2, ListChecks, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu } from "radix-ui";
import { cn } from "@/lib/utils";
import { NativeSelect, Status } from "@/features/instructor/portal/forms";
import { PageTitle } from "@/features/instructor/portal/ui";
import { TERMS } from "@/features/instructor/reports/data";
import { Assignments } from "./assignments";
import { Attendance } from "./attendance";
import { Compose } from "./communication";
import { canRecord } from "./data";
import { useCoursework, type Tab } from "./use-coursework";

export function Coursework({ courseId }: { courseId?: string } = {}) {
  const router = useRouter();
  const cw = useCoursework(courseId);
  const { t, num, w, tab, scope, archived } = cw;
  const submissions = cw.content.submissions;
  const waiting = submissions.filter((s) => s.status === "submitted" && cw.inScope(s.courseId)).length;
  const unrecorded = w.sessions.filter((s) => s.courseId === scope[0]?.id && canRecord(s) && !s.recorded).length;
  const tabs: [Tab, string, string, number, string][] = [["assignments", "Coursework", "الأعمال الدراسية", waiting, "bg-warning text-white"], ["attendance", "Attendance", "الحضور", unrecorded, "bg-warning text-white"]];
  const takeAttendance = () => {
    const course = scope[0];
    if (!course) return;
    const session = [...w.sessions].filter((item) => item.courseId === course.id && canRecord(item) && !item.recorded).sort((a, b) => b.date.localeCompare(a.date))[0];
    cw.goTo({ tab: "attendance", ...(session ? { session: session.id } : {}) });
  };
  const create = (kind: "quiz" | "assessment" | "assignment") => {
    const target = courseId ?? (cw.course === "all" ? scope[0]?.id : cw.course);
    if (target) router.push(`/instructor/courses/${target}/coursework/create?type=${kind}`);
  };
  return (
    <div className="space-y-6 animate-fade-in">
      <PageTitle eyebrow={t("COURSEWORK", "الأعمال الدراسية")} title={t("Coursework", "الأعمال الدراسية")} description={t("Manage quizzes, assessments, assignments, and attendance for this course.", "أدر الاختبارات والتقييمات والواجبات والحضور لهذا المقرر.")} action={<div className="flex flex-wrap gap-2"><DropdownMenu.Root dir={cw.language === "ar" ? "rtl" : "ltr"}><DropdownMenu.Trigger asChild><Button disabled={archived}><ClipboardList aria-hidden="true" />{t("Create", "إنشاء")}<ChevronDown aria-hidden="true" /></Button></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content align="end" sideOffset={8} className="z-40 min-w-48 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-raised"><DropdownMenu.Item asChild><button type="button" onClick={() => create("quiz")} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm outline-none data-[highlighted]:bg-secondary data-[highlighted]:text-primary"><ListChecks aria-hidden="true" />{t("Quiz", "اختبار قصير")}</button></DropdownMenu.Item><DropdownMenu.Item asChild><button type="button" onClick={() => create("assessment")} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm outline-none data-[highlighted]:bg-secondary data-[highlighted]:text-primary"><ClipboardList aria-hidden="true" />{t("Assessment", "تقييم")}</button></DropdownMenu.Item><DropdownMenu.Item asChild><button type="button" onClick={() => create("assignment")} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm outline-none data-[highlighted]:bg-secondary data-[highlighted]:text-primary"><FilePlus2 aria-hidden="true" />{t("Assignment", "واجب")}</button></DropdownMenu.Item></DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root><Button variant="outline" disabled={archived} onClick={takeAttendance}><UserCheck aria-hidden="true" />{t("Take attendance", "تسجيل الحضور")}</Button></div>} />
      <div role="search" aria-label={t("Filters", "المرشحات")} className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
        {!courseId && <label className="grid gap-1 text-xs text-muted-foreground">{t("Course", "المقرر")}<NativeSelect value={cw.course} onChange={(event) => cw.setCourse(event.target.value)}><option value="all">{t("All my courses", "كل مقرراتي")}</option>{cw.assigned.map((item) => <option key={item.id} value={item.id}>{item.code} · {t(item.title)}</option>)}</NativeSelect></label>}
        <label className="grid gap-1 text-xs text-muted-foreground">{t("Academic term", "الفصل الأكاديمي")}<NativeSelect value={cw.term.id} onChange={(event) => cw.setTerm(event.target.value)}>{TERMS.map((item) => <option key={item.id} value={item.id}>{t(item.label)}</option>)}</NativeSelect></label>
      </div>
      {archived && <p role="status" className="rounded-lg bg-warning-soft p-3 text-sm text-warning-ink">{t("Archived term: shown read-only as a mock snapshot of the current data. Creating, recording and sending are turned off.", "فصل مؤرشف: يُعرض للقراءة فقط كنسخة تجريبية من البيانات الحالية. الإنشاء والتسجيل والإرسال معطلة.")}</p>}
      <div role="status" aria-live="polite" className="min-h-5">{w.notice && <Status message={w.notice} />}</div>
      <div role="tablist" aria-label={t("Coursework sections", "أقسام الأعمال الدراسية")} className="flex gap-1 border-b">
        {tabs.map(([id, en, ar, count, badge]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => cw.setTab(id)} className={cn("relative min-h-11 whitespace-nowrap px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring", tab === id ? "text-primary after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-primary" : "text-muted-foreground hover:text-foreground")}>{t(en, ar)}{count > 0 && <span className={cn("ms-2 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums", badge)}>{num(count)}</span>}</button>)}
      </div>
      <div role="tabpanel">{tab === "attendance" ? <Attendance cw={cw} /> : <Assignments cw={cw} onCreate={() => create("assignment")} />}</div>
      <Compose cw={cw} />
    </div>
  );
}
