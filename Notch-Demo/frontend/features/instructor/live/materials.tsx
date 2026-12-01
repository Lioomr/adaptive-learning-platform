"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/services/api-client";
import type { Material, PageReview } from "@/services/api-types";
import { LiveSessionGate, useLiveSession } from "@/features/student/live/workspace";
import { ApiProblem, TaughtCoursePicker, useTaughtCourse } from "./course";

/** Materials with page review (can_review) and publish (can_publish), per the contract. */
export function LiveMaterialsScreen() {
  return <LiveSessionGate requiredRole="instructor"><Screen /></LiveSessionGate>;
}

const STATUS: Record<string, [string, string]> = { pending: ["Pending", "قيد المراجعة"], approved: ["Approved", "معتمدة"], quarantined: ["Quarantined", "محجورة"], rejected: ["Rejected", "مرفوضة"] };

function Screen() {
  const { t } = useLiveSession();
  const ctx = useTaughtCourse();
  const [materials, setMaterials] = useState<Material[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!ctx.courseId);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => { setLoading(true); setReload(n => n + 1); }, []);
  const canReview = !!ctx.access?.can_review;
  const canPublish = !!ctx.access?.can_publish;

  useEffect(() => {
    if (!ctx.courseId) return;
    let active = true;
    api.materials(ctx.courseId).then(page => { if (active) { setMaterials(page.items); setCursor(page.next_cursor); setError(null); } })
      .catch(e => { if (active) { setMaterials([]); setCursor(null); setError(e); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [ctx.courseId, reload]);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(null); setNotice("");
    try { await work(); } catch (e) { setError(e); } finally { setBusy(false); }
  }
  const decide = (materialId: string, pageId: string, status: PageReview["status"]) => run(async () => { await api.reviewPage(ctx.courseId, materialId, pageId, { status }); refresh(); });
  const publish = (materialId: string) => run(async () => { await api.publishMaterial(materialId); setNotice(t("Material published.", "تم نشر المادة.")); refresh(); });

  return <div className="space-y-6">
    <h1 className="text-3xl font-semibold">{t("Course materials", "مواد المقرر")}</h1>
    <TaughtCoursePicker ctx={ctx} />
    {notice && <p role="status">{notice}</p>}
    <ApiProblem error={error} />
    {loading && <p role="status">{t("Loading materials…", "جارٍ تحميل المواد…")}</p>}
    {!loading && !error && !!ctx.courseId && !materials.length && <p role="status">{t("No materials uploaded yet.", "لم تُرفع مواد بعد.")}</p>}
    <ul className="grid gap-4">{materials.map(material => {
      const approved = (material.pages ?? []).some(page => page.status === "approved");
      return <li key={material.id}><Card>
        <CardHeader><CardTitle>{material.title}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">{material.status ?? ""}{material.error_code && ` (${material.error_code})`}{material.page_count !== undefined && ` · ${material.page_count} ${t("pages", "صفحة")}`}</p>
          <ul className="space-y-3">{material.pages?.map(page => <li key={page.id} className="flex flex-wrap items-center justify-between gap-3">
            <span>{t("Page", "صفحة")} {page.page}: {t(...(STATUS[page.status] ?? STATUS.pending))}</span>
            {canReview && page.status === "pending" && <span className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => decide(material.id, page.id, "approved")}>{t("Approve", "اعتماد")}</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(material.id, page.id, "quarantined")}>{t("Quarantine", "حجر")}</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(material.id, page.id, "rejected")}>{t("Reject", "رفض")}</Button>
            </span>}
          </li>)}</ul>
          {canPublish && material.status !== "published" && <Button disabled={busy || !approved} onClick={() => publish(material.id)}>{t("Publish for tutor and students", "نشر للمدرّس والطلاب")}</Button>}
          {canPublish && material.status !== "published" && !approved && <p className="text-sm text-muted-foreground">{t("Approve at least one page before publishing.", "اعتمد صفحة واحدة على الأقل قبل النشر.")}</p>}
        </CardContent></Card></li>;
    })}</ul>
    {cursor !== null && <Button variant="outline" disabled={busy} onClick={() => run(async () => { const page = await api.materials(ctx.courseId, cursor); setMaterials(current => [...current, ...page.items]); setCursor(page.next_cursor); })}>{t("Load more", "تحميل المزيد")}</Button>}
  </div>;
}
