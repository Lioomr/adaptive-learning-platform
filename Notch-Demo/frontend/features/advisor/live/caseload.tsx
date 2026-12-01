"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/services/api-client";
import type { CaseloadStudent } from "@/services/api-types";
import { ApiFeedback, useLiveSession } from "@/features/student/live/workspace";

const RISK: Record<string, [string, string]> = { none: ["No flag", "لا تنبيه"], watch: ["Watch", "مراقبة"], at_risk: ["At risk", "معرّض للخطر"] };

/** Assigned students only (permissions.md); advisors get no instructor or student actions here. */
export function LiveCaseload() {
  const { t, text } = useLiveSession();
  const [students, setStudents] = useState<CaseloadStudent[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    api.caseload().then(page => { if (active) { setStudents(page.students); setCursor(page.next_cursor ?? null); setError(null); } })
      .catch(e => { if (active) setError(e); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);
  const unavailable = error instanceof ApiError && error.status === 404;
  return <div className="space-y-6">
    <h1 className="text-3xl font-semibold">{t("Caseload", "الطلاب")}</h1>
    {unavailable ? <p role="status" className="rounded-xl border bg-card p-4">{t("The caseload is not available yet.", "قائمة الطلاب غير متاحة بعد.")}</p> : <ApiFeedback error={error} t={t} />}
    {!!error && !unavailable && <Button variant="outline" onClick={() => { setLoading(true); setError(null); setReload(n => n + 1); }}>{t("Retry", "حاول مجدداً")}</Button>}
    {loading && <p role="status">{t("Loading caseload…", "جارٍ تحميل القائمة…")}</p>}
    {!loading && !error && !students.length && <p role="status">{t("No students are assigned to you.", "لا يوجد طلاب مسندون إليك.")}</p>}
    <ul className="grid gap-4 sm:grid-cols-2">{students.map(student => <li key={student.student_id}><Card>
      <CardHeader><CardTitle><Link className="underline" href={`/advisor/ad3?student=${encodeURIComponent(student.student_id)}`}>{text(student.name)}</Link></CardTitle></CardHeader>
      <CardContent className="space-y-1 text-sm">
        <p>{t(...(RISK[student.risk ?? "none"] ?? RISK.none))}{student.reason_code && ` · ${student.reason_code}`}</p>
        {student.last_active && <p className="text-muted-foreground">{t("Last active", "آخر نشاط")}: {student.last_active.slice(0, 10)}</p>}
      </CardContent></Card></li>)}</ul>
    {cursor !== null && <Button variant="outline" disabled={busy} onClick={async () => {
      setBusy(true);
      try { const page = await api.caseload(cursor); setStudents(c => [...c, ...page.students]); setCursor(page.next_cursor ?? null); } catch (e) { setError(e); } finally { setBusy(false); }
    }}>{t("Load more", "تحميل المزيد")}</Button>}
  </div>;
}
