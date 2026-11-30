import Link from "next/link";
import type { Metadata } from "next";
import { LiveWorkspace, SignedInNotice } from "@/features/student/live/workspace";
import { isLiveMode } from "@/services/api-mode";

export const metadata: Metadata = { title: "Sign in" };
export default function Page() {
  if (!isLiveMode()) return <main className="p-8"><Link href="/demo" className="underline">Continue to the demo</Link></main>;
  return <LiveWorkspace><SignedInNotice /></LiveWorkspace>;
}
