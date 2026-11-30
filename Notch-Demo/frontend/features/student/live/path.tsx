"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/services/api-client";
import type { Path } from "@/services/api-types";
import { LiveAnnouncements } from "./announcements";
import { ApiFeedback, useLiveSession } from "./workspace";

export function LivePath({ courseId }: { courseId: string }) {
  const { me, t, text } = useLiveSession();
  const enrolled = me.courses.some(course => course.course_id === courseId && course.access_role === "student");
  const [path, setPath] = useState<Path | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!enrolled) return;
    let active = true;
    api.path(courseId).then(value => { if (active) { setPath(value); setError(null); } }).catch(e => { if (active) setError(e); });
    return () => { active = false; };
  }, [courseId, enrolled, reload]);

  const practiceHref = (objectiveId?: string) => `/student/courses/${encodeURIComponent(courseId)}/practice${objectiveId ? `?objective=${encodeURIComponent(objectiveId)}` : ""}`;
  if (!enrolled) return <div className="space-y-4"><p>{t("Enroll in this course to see your learning path.", "سجّل في هذا المقرر لعرض مسار التعلم.")}</p><Button asChild><Link href="/student/courses">{t("Courses", "المقررات")}</Link></Button></div>;
  return <div className="space-y-6">
    <h1 className="text-3xl font-semibold">{t("Learning path", "مسار التعلم")}</h1>
    <ApiFeedback error={error} t={t} />
    {!!error && <Button variant="outline" onClick={() => { setError(null); setReload(n => n + 1); }}>{t("Retry", "حاول مجدداً")}</Button>}
    {!path && !error && <p role="status">{t("Loading your path…", "جارٍ تحميل مسارك…")}</p>}
    {path && <>
      {path.next?.next_objective_id && <Button asChild><Link href={practiceHref(path.next.next_objective_id)}>{t("Continue with the recommended objective", "تابع الهدف الموصى به")}</Link></Button>}
      {!path.objectives?.length && <p role="status">{t("No learning path is published for this course yet.", "لا يوجد مسار تعلم منشور لهذا المقرر بعد.")}</p>}
      <ol className="grid gap-4">{path.objectives?.map(({ objective, mastery, unlocked }) => <li key={objective.id}><Card>
        <CardHeader><CardTitle>{objective.title ? text(objective.title) : objective.id}</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p>{mastery === undefined ? t("Not assessed yet", "لم يُقيَّم بعد") : `${t("Mastery", "الإتقان")}: ${Math.round(mastery * 100)}%`}{unlocked === false && ` · ${t("Locked until prerequisites are met", "مقفل حتى استيفاء المتطلبات السابقة")}`}</p>
          {unlocked !== false && <Button asChild variant="outline"><Link href={practiceHref(objective.id)}>{t("Practice", "التدريب")}</Link></Button>}
        </CardContent>
      </Card></li>)}</ol>
    </>}
    <LiveAnnouncements courseId={courseId} />
  </div>;
}
