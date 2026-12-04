"use client";

import { useCallback, useEffect, useState } from "react";
import { BookOpen, GraduationCap, LoaderCircle, LogOut, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiError, api } from "@/services/api-client";
import { isLiveMode } from "@/services/api-mode";
import type { AdminDirectoryPage, AdminDirectoryUser, AdminIdentity } from "@/services/api-types";

type Directory = "students" | "instructors";
const PAGE_SIZE = 50;

function message(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === "invalid_credentials") return "The email or password is incorrect.";
    if (error.status === 403) return "Your account does not have administrator access.";
    if (error.status === 401) return "Your administrator session has expired. Sign in again.";
    return error.message;
  }
  return "The request could not be completed. Check the API connection and retry.";
}

function Login({ onSuccess }: { onSuccess: (identity: AdminIdentity) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <Card className="mx-auto w-full max-w-md">
    <CardHeader>
      <div className="mb-2 flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="size-6" /></div>
      <CardTitle>Administrator sign in</CardTitle>
      <CardDescription>Use the administrator account provisioned by your platform team.</CardDescription>
    </CardHeader>
    <CardContent>
      <form className="space-y-4" onSubmit={async event => {
        event.preventDefault();
        if (busy) return;
        const form = event.currentTarget;
        const data = new FormData(form);
        setBusy(true); setError("");
        try {
          const identity = await api.adminLogin(String(data.get("email") ?? "").trim(), String(data.get("password") ?? ""));
          form.reset();
          onSuccess(identity);
        } catch (cause) { setError(message(cause)); }
        finally { setBusy(false); }
      }}>
        <label className="block space-y-2 text-sm font-medium">Username / email
          <input name="email" type="email" autoComplete="username" required disabled={busy} className="min-h-11 w-full rounded-lg border border-input bg-background px-3" />
        </label>
        <label className="block space-y-2 text-sm font-medium">Password
          <input name="password" type="password" autoComplete="current-password" required disabled={busy} className="min-h-11 w-full rounded-lg border border-input bg-background px-3" />
        </label>
        {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm text-danger-ink">{error}</p>}
        <Button type="submit" disabled={busy} className="w-full">{busy ? <><LoaderCircle className="animate-spin" /> Signing in…</> : "Sign in"}</Button>
      </form>
    </CardContent>
  </Card>;
}

function DirectoryTable({ rows, kind }: { rows: AdminDirectoryUser[]; kind: Directory }) {
  if (!rows.length) return <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No {kind} records found.</div>;
  return <div className="overflow-x-auto rounded-xl border">
    <table className="w-full min-w-[680px] text-left text-sm">
      <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
        <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Course access</th></tr>
      </thead>
      <tbody>{rows.map(row => <tr key={row.id} className="border-t border-border">
        <td className="px-4 py-3 font-medium">{row.name.en || row.name.ar || "Unnamed account"}{row.name.ar && row.name.en && <span className="mt-1 block text-xs font-normal text-muted-foreground" dir="rtl">{row.name.ar}</span>}</td>
        <td className="px-4 py-3 text-muted-foreground">{row.email ?? "Not linked"}</td>
        <td className="px-4 py-3"><span className={row.status === "active" ? "rounded-full bg-success-soft px-2.5 py-1 text-xs font-medium text-success-ink" : "rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"}>{row.status}</span></td>
        <td className="px-4 py-3 text-muted-foreground">{row.courses.length ? row.courses.join(", ") : "—"}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function AdminPortal() {
  const [identity, setIdentity] = useState<AdminIdentity | null>(null);
  const [directory, setDirectory] = useState<Directory>("students");
  const [page, setPage] = useState<AdminDirectoryPage | null>(null);
  const [totals, setTotals] = useState({ students: 0, instructors: 0 });
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  const loadDirectory = useCallback(async (kind: Directory, nextOffset: number) => {
    setLoading(true); setError("");
    try {
      const [result, other] = await Promise.all([
        kind === "students" ? api.adminStudents(nextOffset, PAGE_SIZE) : api.adminInstructors(nextOffset, PAGE_SIZE),
        kind === "students" ? api.adminInstructors(0, 1) : api.adminStudents(0, 1),
      ]);
      setPage(result);
      setTotals(kind === "students" ? { students: result.total, instructors: other.total } : { students: other.total, instructors: result.total });
      setOffset(nextOffset);
    } catch (cause) { setError(message(cause)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    let active = true;
    api.adminMe().then(value => { if (active) setIdentity(value); }).catch(cause => {
      if (active && !(cause instanceof ApiError && cause.status === 401)) setError(message(cause));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (identity) void loadDirectory(directory, 0);
  }, [identity, directory, loadDirectory]);

  if (!isLiveMode()) return <main className="mx-auto max-w-3xl px-5 py-16"><Card><CardHeader><CardTitle>Admin Portal requires Live mode</CardTitle><CardDescription>Real student and instructor records are available only through the Django database API. Set NEXT_PUBLIC_API_MODE=live and configure the same-origin Django API proxy.</CardDescription></CardHeader></Card></main>;

  return <div className="min-h-dvh bg-background">
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-center gap-3"><div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground"><ShieldCheck className="size-5" /></div><div><p className="font-semibold text-primary">Notch</p><p className="text-xs text-muted-foreground">Administration</p></div></div>
        {identity && <div className="flex items-center gap-3"><span className="hidden text-sm text-muted-foreground sm:inline">{identity.email}</span><Button variant="outline" size="sm" disabled={signingOut} onClick={async () => { setSigningOut(true); try { await api.adminLogout(); setIdentity(null); setPage(null); } catch (cause) { setError(message(cause)); } finally { setSigningOut(false); } }}><LogOut /> Sign out</Button></div>}
      </div>
    </header>
    <main className="mx-auto max-w-7xl space-y-7 px-5 py-8 sm:py-10">
      {!identity ? loading ? <div className="py-16 text-center text-sm text-muted-foreground">Checking administrator session…</div> : <Login onSuccess={value => { setIdentity(value); setError(""); }} /> : <>
        <div><p className="text-sm font-semibold text-primary">ADMINISTRATION</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">People directory</h1><p className="mt-2 text-muted-foreground">Read-only access to registered students and instructors in the database.</p></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Card><CardContent className="flex items-center gap-4"><div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><GraduationCap /></div><div><p className="text-sm text-muted-foreground">Registered students</p><p className="text-2xl font-semibold tabular-nums">{totals.students}</p></div></CardContent></Card>
          <Card><CardContent className="flex items-center gap-4"><div className="flex size-11 items-center justify-center rounded-xl bg-ai-soft text-ai"><BookOpen /></div><div><p className="text-sm text-muted-foreground">Registered instructors</p><p className="text-2xl font-semibold tabular-nums">{totals.instructors}</p></div></CardContent></Card>
        </div>
        <Card>
          <CardHeader className="gap-3"><div><CardTitle>Registered people</CardTitle><CardDescription>Records are loaded from the live database. No demo fixtures are used.</CardDescription></div><Button variant="outline" size="sm" onClick={() => void loadDirectory(directory, offset)} disabled={loading}><RefreshCw className={loading ? "animate-spin" : ""} /> Refresh</Button></CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border bg-muted/40 p-1">
                <button onClick={() => { setDirectory("students"); setOffset(0); setPage(null); }} className={directory === "students" ? "rounded-md bg-card px-4 py-2 text-sm font-semibold shadow-sm" : "px-4 py-2 text-sm text-muted-foreground"}><Users className="mr-2 inline size-4" />Students</button>
                <button onClick={() => { setDirectory("instructors"); setOffset(0); setPage(null); }} className={directory === "instructors" ? "rounded-md bg-card px-4 py-2 text-sm font-semibold shadow-sm" : "px-4 py-2 text-sm text-muted-foreground"}><BookOpen className="mr-2 inline size-4" />Instructors</button>
              </div>
              {page && <p className="text-sm text-muted-foreground">Showing {page.total === 0 ? 0 : offset + 1}–{Math.min(offset + page.items.length, page.total)} of {page.total}</p>}
            </div>
            {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm text-danger-ink">{error}</p>}
            {loading ? <div className="py-12 text-center text-sm text-muted-foreground"><LoaderCircle className="mr-2 inline size-4 animate-spin" />Loading database records…</div> : page && <DirectoryTable rows={page.items} kind={directory} />}
            <div className="flex items-center justify-between border-t pt-4">
              <Button variant="outline" size="sm" disabled={loading || offset === 0} onClick={() => void loadDirectory(directory, Math.max(0, offset - PAGE_SIZE))}>Previous</Button>
              <Button variant="outline" size="sm" disabled={loading || page?.next_offset == null} onClick={() => page?.next_offset != null && void loadDirectory(directory, page.next_offset)}>Next</Button>
            </div>
          </CardContent>
        </Card>
      </>}
    </main>
  </div>;
}
