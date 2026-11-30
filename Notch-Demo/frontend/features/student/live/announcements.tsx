"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/services/api-client";
import type { Announcement } from "@/services/api-types";
import { ApiFeedback, useLiveSession } from "./workspace";

/** Course announcements for an enrolled student, newest first (server order). Held in memory only. */
export function LiveAnnouncements({ courseId }: { courseId: string }) {
  const { t, text, language } = useLiveSession();
  const [items, setItems] = useState<Announcement[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    api.announcements(courseId).then(page => { if (active) { setItems(page.items); setCursor(page.next_cursor); setError(null); } })
      .catch(e => { if (active) setError(e); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [courseId, reload]);

  const date = (value?: string) => value ? new Date(value).toLocaleDateString(language === "ar" ? "ar" : "en", { dateStyle: "medium", timeZone: "UTC" }) : "";
  return <section aria-labelledby="announcements-title" className="space-y-3">
    <h2 id="announcements-title" className="text-xl font-semibold">{t("Announcements", "الإعلانات")}</h2>
    <ApiFeedback error={error} t={t} />
    {!!error && <Button variant="outline" onClick={() => { setLoading(true); setError(null); setReload(n => n + 1); }}>{t("Retry announcements", "إعادة تحميل الإعلانات")}</Button>}
    {loading && <p role="status">{t("Loading announcements…", "جارٍ تحميل الإعلانات…")}</p>}
    {!loading && !error && !items.length && <p role="status">{t("No announcements yet.", "لا توجد إعلانات بعد.")}</p>}
    <ul className="space-y-3">{items.map(item => <li key={item.id}><Card>
      <CardHeader><CardTitle className="text-base">{text(item.title)}</CardTitle>{item.created_at && <p className="text-xs text-muted-foreground">{date(item.created_at)}</p>}</CardHeader>
      <CardContent><p className="whitespace-pre-line">{text(item.body)}</p></CardContent>
    </Card></li>)}</ul>
    {cursor !== null && <Button variant="outline" disabled={busy} onClick={async () => {
      setBusy(true);
      try { const page = await api.announcements(courseId, cursor); setItems(current => [...current, ...page.items]); setCursor(page.next_cursor); } catch (e) { setError(e); } finally { setBusy(false); }
    }}>{t("Load more", "تحميل المزيد")}</Button>}
  </section>;
}
