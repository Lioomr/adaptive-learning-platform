"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/services/api-client";
import type { Course, Faculty, StudyMap } from "@/services/api-types";
import { ApiFeedback, useLiveSession } from "./workspace";

export function LiveCatalog() {
  const { me, setMe, t, text } = useLiveSession();
  const [courses, setCourses] = useState<Course[]>([]);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [major, setMajor] = useState("");
  const [map, setMap] = useState<StudyMap | null>(null);
  const [loading, setLoading] = useState(true);
  const [mapLoading, setMapLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [mapError, setMapError] = useState<unknown>(null);
  const [query, setQuery] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([api.courses(), api.faculties()]).then(([page, catalog]) => {
      if (active) { setCourses(page.items); setCursor(page.next_cursor); setFaculties(catalog); }
    }).catch(e => { if (active) setError(e); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  useEffect(() => {
    if (!major) return;
    let active = true;
    api.studyMap(major).then(value => { if (active) setMap(value); })
      .catch(e => { if (active) setMapError(e); }).finally(() => { if (active) setMapLoading(false); });
    return () => { active = false; };
  }, [major]);

  const shown = courses.filter(course => `${course.code ?? ""} ${course.title.en} ${course.title.ar}`.toLowerCase().includes(query.trim().toLowerCase()) && (!major || course.major_id === major));
  return <div className="space-y-6">
    <div><p className="text-sm font-medium text-primary">{t("YOUR CLASSROOM", "مساحتك الدراسية")}</p><h1 className="mt-2 text-3xl font-semibold">{t("Courses", "المقررات")}</h1><p className="mt-2 text-muted-foreground">{t("Find a course, enroll, and practise at your pace.", "اختر مقرراً وسجّل فيه وتدرّب بالوتيرة المناسبة لك.")}</p></div>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="space-y-2"><span className="block text-sm font-medium">{t("Search courses", "البحث في المقررات")}</span><input className="min-h-11 w-full rounded-lg border bg-card px-3" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <div className="space-y-2"><label htmlFor="live-major" className="block text-sm font-medium">{t("Major", "التخصص")}</label><select id="live-major" className="min-h-11 w-full rounded-lg border bg-card px-3" value={major} onChange={e => { setMajor(e.target.value); setMap(null); setMapError(null); setMapLoading(!!e.target.value); }}><option value="">{t("All majors", "كل التخصصات")}</option>{faculties.map(faculty => <optgroup key={faculty.id} label={text(faculty.name)}>{faculty.majors?.map(value => <option key={value.id} value={value.id}>{text(value.name)}</option>)}</optgroup>)}</select></div>
    </div>
    <ApiFeedback error={error} t={t} />
    {!!error && <Button variant="outline" onClick={() => { setLoading(true); setError(null); setReload(n => n + 1); }}>{t("Retry courses", "إعادة تحميل المقررات")}</Button>}
    {loading ? <p role="status">{t("Loading courses…", "جارٍ تحميل المقررات…")}</p> : <>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{shown.map(course => {
        const enrolled = me.courses.some(access => access.course_id === course.id && access.access_role === "student");
        return <Card key={course.id}>
          <CardHeader><p className="text-sm text-muted-foreground">{course.code}</p><CardTitle>{text(course.title)}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {!!course.prerequisites?.length && <p className="text-sm">{t("Prerequisites", "المتطلبات السابقة")}: {course.prerequisites.join(", ")}</p>}
            {enrolled ? <div className="flex flex-wrap gap-3"><Button asChild><Link href={`/student/courses/${encodeURIComponent(course.id)}/practice`}>{t("Practice", "التدريب")}</Link></Button><Button asChild variant="outline"><Link href={`/student/courses/${encodeURIComponent(course.id)}/path`}>{t("Learning path", "مسار التعلم")}</Link></Button></div>
              : course.open_enrollment && me.role === "student" ? <Button disabled={busy} onClick={async () => {
                setBusy(true); setError(null);
                try { setMe(await api.enroll(course.id)); } catch (e) { setError(e); } finally { setBusy(false); }
              }}>{t("Enroll", "التسجيل")}</Button>
                : <p className="text-sm text-muted-foreground">{t("Enrollment is unavailable.", "التسجيل غير متاح.")}</p>}
          </CardContent>
        </Card>;
      })}</div>
      {!shown.length && <p role="status">{t("No matching courses.", "لا توجد مقررات مطابقة.")}</p>}
      {cursor !== null && <Button variant="outline" disabled={busy} onClick={async () => {
        setBusy(true); setError(null);
        try { const page = await api.courses(cursor); setCourses(current => [...new Map([...current, ...page.items].map(course => [course.id, course])).values()]); setCursor(page.next_cursor); }
        catch (e) { setError(e); } finally { setBusy(false); }
      }}>{busy ? t("Loading…", "جارٍ التحميل…") : t("Load more courses", "تحميل مقررات أخرى")}</Button>}
    </>}
    <ApiFeedback error={mapError} t={t} />
    {mapLoading && <p role="status">{t("Loading study map…", "جارٍ تحميل الخطة الدراسية…")}</p>}
    {map && <section aria-label={t("Study map", "الخطة الدراسية")} className="space-y-3"><h2 className="text-xl font-semibold">{t("Study map", "الخطة الدراسية")}</h2>{map.terms?.map((term, index) => <Card key={`${term.label}-${index}`}><CardHeader><CardTitle>{term.label}</CardTitle></CardHeader><CardContent><ul className="space-y-2">{term.courses.map(course => <li key={course.id}>{course.code} · {text(course.title)}{!!course.prerequisites?.length && <p className="text-sm text-muted-foreground">{t("Prerequisites", "المتطلبات السابقة")}: {course.prerequisites.join(", ")}</p>}</li>)}</ul></CardContent></Card>)}</section>}
  </div>;
}
