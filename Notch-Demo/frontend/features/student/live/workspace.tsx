"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/services/api-client";
import { isLiveMode } from "@/services/api-mode";
import type { Bilingual, Me, Role } from "@/services/api-types";
import { homeFor } from "@/services/live-views";
import { StudentPortalLayout, useStudent } from "@/features/student/portal/context";

type Language = "en" | "ar";
type Translate = (en: string, ar: string) => string;
type Session = { me: Me; setMe: (me: Me) => void; language: Language; t: Translate; text: (value: Bilingual) => string };
export const SessionContext = createContext<Session | null>(null);

const NAV: Record<Role, { href: string; en: string; ar: string }[]> = {
  student: [{ href: "/student/st14", en: "Exam plan", ar: "??? ????????" }, { href: "/student/st15", en: "Mock exam", ar: "?????? ??????" }, { href: "/student/st19", en: "Post-test", ar: "???????? ??????" }, { href: "/student/st20", en: "Survey", ar: "?????????" }, { href: "/student/courses", en: "Courses", ar: "المقررات" }, { href: "/student/chatbot", en: "Tutor", ar: "المدرّس الذكي" }],
  instructor: [
    { href: "/instructor/materials", en: "Materials", ar: "المواد" },
    { href: "/instructor/approvals", en: "Review queue", ar: "قائمة المراجعة" },
    { href: "/instructor/assessments", en: "Question bank", ar: "بنك الأسئلة" },
    { href: "/instructor/settings", en: "Settings", ar: "الإعدادات" },
  ],
  advisor: [{ href: "/advisor/ad2", en: "Caseload", ar: "الطلاب" }],
};
const DEMO_HOME: Record<Role, string> = { student: "/student/dashboard", instructor: "/instructor/dashboard", advisor: "/advisor/ad1" };

export function useLiveSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("Live student session is unavailable.");
  return session;
}

export function ApiFeedback({ error, t }: { error: unknown; t: Translate }) {
  if (!error) return null;
  const message = error instanceof ApiError
    ? error.code === "consent_required"
      ? t("Course consent is required before practice. Contact your course team to complete consent.", "موافقة المشاركة في المقرر مطلوبة قبل التدريب. تواصل مع فريق المقرر لإتمام الموافقة.")
      : error.code === "invalid_credentials"
        ? t("The email or password is incorrect.", "البريد الإلكتروني أو كلمة المرور غير صحيحة.")
      : error.status === 401
        ? t("Your session has expired. Sign in to continue.", "انتهت جلستك. سجل الدخول للمتابعة.")
        : error.message
    : t("The request could not be completed. Check your connection and retry.", "تعذر إكمال الطلب. تحقق من اتصالك وحاول مجدداً.");
  return <div role="alert" className="rounded-xl border border-danger bg-danger-soft p-4 text-danger-ink">
    <p>{message}</p>
    {error instanceof ApiError && error.status === 401 && error.code !== "invalid_credentials" && <Link className="mt-2 inline-block underline" href="/login">{t("Sign in", "تسجيل الدخول")}</Link>}
  </div>;
}

function LoginForm({ onSuccess, t }: { onSuccess: (me: Me) => void; t: Translate }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return <Card className="mx-auto w-full max-w-md">
    <CardHeader><CardTitle>{t("Sign in", "تسجيل الدخول")}</CardTitle></CardHeader>
    <CardContent>
      <form className="space-y-5" onSubmit={async event => {
        event.preventDefault();
        if (busy) return;
        const form = event.currentTarget;
        const values = new FormData(form);
        setBusy(true); setError(null);
        try {
          const me = await api.login(String(values.get("email") ?? "").trim(), String(values.get("password") ?? ""));
          form.reset();
          onSuccess(me);
        } catch (e) { setError(e); } finally { setBusy(false); }
      }}>
        <label className="block space-y-2"><span>{t("University email", "البريد الجامعي")}</span><input required name="email" type="email" autoComplete="username" className="min-h-11 w-full rounded-lg border bg-background px-3" disabled={busy} /></label>
        <label className="block space-y-2"><span>{t("Password", "كلمة المرور")}</span><input required name="password" type="password" autoComplete="current-password" className="min-h-11 w-full rounded-lg border bg-background px-3" disabled={busy} /></label>
        <ApiFeedback error={error} t={t} />
        <Button type="submit" className="min-h-11 w-full" disabled={busy}>{busy ? t("Signing in…", "جارٍ تسجيل الدخول…") : t("Sign in", "تسجيل الدخول")}</Button>
      </form>
    </CardContent>
  </Card>;
}

export function LiveWorkspace({ children, requiredRole }: { children: React.ReactNode; requiredRole?: Role }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [language, setLanguage] = useState<Language>("en");
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const t: Translate = (en, ar) => language === "ar" ? ar : en;
  const role: Role = me?.role ?? requiredRole ?? "student";

  useEffect(() => {
    let active = true;
    api.me().then(account => {
      if (active) { setMe(account); setLanguage(account.preferences?.ui_language ?? "en"); setError(null); }
    }).catch(e => {
      if (active && !(e instanceof ApiError && e.status === 401)) setError(e);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  return <div className="min-h-dvh" lang={language} dir={language === "ar" ? "rtl" : "ltr"}>
    <a href="#live-main" className="sr-only focus:not-sr-only">{t("Skip to main content", "انتقل إلى المحتوى")}</a>
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-4">
        <Link href={homeFor(role)} className="text-xl font-semibold text-primary">Notch</Link>
        <nav aria-label={t("Main navigation", "التنقل الرئيسي")} className="flex flex-wrap items-center gap-4">
          {NAV[role].map(link => <Link key={link.href} href={link.href} className="font-medium underline-offset-4 hover:underline">{t(link.en, link.ar)}</Link>)}
          <Link href={DEMO_HOME[role]} className="text-sm text-muted-foreground">{t("Demo features", "الميزات التجريبية")}</Link>
          <div className="flex items-center gap-2 text-sm"><label htmlFor="live-language">{t("Language", "اللغة")}</label><select id="live-language" className="min-h-11 rounded-lg border bg-background px-2" value={language} onChange={e => setLanguage(e.target.value as Language)}><option value="en">English</option><option value="ar">العربية</option></select></div>
          {me && <Button variant="outline" disabled={loggingOut} onClick={async () => {
            setLoggingOut(true); setError(null);
            try { await api.logout(); setMe(null); } catch (e) { setError(e); } finally { setLoggingOut(false); }
          }}>{t("Sign out", "تسجيل الخروج")}</Button>}
        </nav>
      </div>
    </header>
    <main id="live-main" className="mx-auto max-w-6xl space-y-6 px-5 py-8">
      {loading ? <p role="status">{t("Loading your account…", "جارٍ تحميل حسابك…")}</p> : <>
        <ApiFeedback error={error} t={t} />
        {!me && error ? <Button onClick={() => { setLoading(true); setError(null); setReload(n => n + 1); }}>{t("Retry", "حاول مجدداً")}</Button>
          : !me ? <LoginForm t={t} onSuccess={account => { setMe(account); setLanguage(account.preferences?.ui_language ?? language); }} />
          : <SessionContext.Provider value={{ me, setMe, language, t, text: value => value[language] }}>
            <p className="rounded-lg border bg-card p-3 text-sm" role="status">{t("Real data", "?????? ?????")}</p>
            <p className="text-sm text-muted-foreground">{me.name[language]}</p>
            {requiredRole && me.role !== requiredRole
              ? <div className="space-y-3"><p role="alert">{t("This area is not available for your role.", "هذه المساحة غير متاحة لدورك.")}</p><Link className="underline" href={homeFor(me.role)}>{t("Go to your workspace", "الانتقال إلى مساحتك")}</Link></div>
              : children}
          </SessionContext.Provider>}
      </>}
    </main>
  </div>;
}

export function StudentModeLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const supported = ["/student/st14", "/student/st15", "/student/st19", "/student/st20"].includes(path) || path === "/student" || path === "/student/courses" || path === "/student/st9" || path === "/student/chatbot" || /^\/student\/courses\/[^/]+(?:\/(?:practice|path))?$/.test(path);
  if (isLiveMode() && supported) return <LiveWorkspace>{children}</LiveWorkspace>;
  return <StudentPortalLayout>{isLiveMode() && <DemoFeatureNotice />}{children}</StudentPortalLayout>;
}

function DemoFeatureNotice() {
  const { t } = useStudent();
  return <p className="mb-4 rounded-xl border bg-card p-4">{t("This feature is a demo.", "هذه الميزة تجريبية.")} <Link href="/student/courses" className="underline">{t("Return to courses", "العودة للمقررات")}</Link></p>;
}

export function SignedInNotice() {
  const { t, me } = useLiveSession();
  const router = useRouter();
  useEffect(() => { router.replace(homeFor(me.role)); }, [me.role, router]);
  return <><p role="status">{t("You are signed in.", "تم تسجيل دخولك.")}</p><Link href={homeFor(me.role)} className="underline">{t("Continue", "متابعة")}</Link></>;
}

/** Renders children inside the live session, adding the live shell only when no layout provides it yet. */
export function LiveSessionGate({ children, requiredRole }: { children: React.ReactNode; requiredRole?: Role }) {
  return useContext(SessionContext) ? <>{children}</> : <LiveWorkspace requiredRole={requiredRole}>{children}</LiveWorkspace>;
}
