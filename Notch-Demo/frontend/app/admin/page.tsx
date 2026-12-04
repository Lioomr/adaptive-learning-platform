import type { Metadata } from "next";
import { AdminPortal } from "@/features/admin/admin-portal";

export const metadata: Metadata = {
  title: "Admin Portal",
  description: "Administrator access to registered students and instructors.",
};

export default function AdminPage() {
  return <AdminPortal />;
}
