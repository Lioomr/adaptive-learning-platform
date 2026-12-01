"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AdvisorLayout } from "@advisor/components/advisor-layout";
import { LiveWorkspace } from "@/features/student/live/workspace";
import { isLiveMode } from "@/services/api-mode";

/** Live mode serves the API-backed caseload; the other advisor screens stay demos without persistence. */
export function AdvisorModeLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (!isLiveMode()) return <AdvisorLayout>{children}</AdvisorLayout>;
  if (path === "/advisor/ad2" || path === "/advisor/ad3") return <LiveWorkspace requiredRole="advisor">{children}</LiveWorkspace>;
  return <AdvisorLayout><p className="mb-4 rounded-xl border bg-card p-4">This feature is a demo. <Link href="/advisor/ad2" className="underline">Return to the caseload</Link></p>{children}</AdvisorLayout>;
}
