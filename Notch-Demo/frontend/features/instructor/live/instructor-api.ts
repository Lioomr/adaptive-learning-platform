import { ApiError } from "@/services/api-client";
import { isLiveMode } from "@/services/api-mode";
import type { Bilingual, Material, Page, PageReview } from "@/services/api-types";

/**
 * Instructor endpoints from docs/backend/openapi.yaml that the shared API client does not
 * expose yet (multipart upload, announcements) or calls at an outdated path (page review, D39). Same
 * transport rules as services/api-client.ts: same-origin /api/v1, CSRF header on writes,
 * no caching, no automatic retries. Candidates to move into the shared client.
 */
function csrfToken(): string {
  if (typeof document === "undefined") return "";
  const raw = document.cookie.split(";").map(c => c.trim()).find(c => c.startsWith("csrftoken="))?.slice("csrftoken=".length);
  if (!raw) return "";
  try { return decodeURIComponent(raw); } catch { return ""; }
}

async function send<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  if (!isLiveMode()) throw new Error("API requests are disabled in demo mode.");
  const headers = new Headers({ Accept: "application/json" });
  if (method !== "GET") {
    if (!csrfToken()) await fetch("/api/v1/auth/csrf", { credentials: "same-origin", cache: "no-store" });
    const token = csrfToken();
    if (!token) throw new ApiError(403, "csrf", "CSRF cookie is unavailable. Check the same-site API connection and retry.");
    headers.set("X-CSRFToken", token);
  }
  let payloadBody: BodyInit | undefined;
  if (body instanceof FormData) payloadBody = body;
  else if (body !== undefined) { headers.set("Content-Type", "application/json"); payloadBody = JSON.stringify(body); }
  const response = await fetch(`/api/v1${path}`, { method, headers, credentials: "same-origin", cache: "no-store", body: payloadBody });
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload?.error;
    throw new ApiError(response.status, typeof error?.code === "string" ? error.code : "request_failed", typeof error?.message === "string" ? error.message : `Request failed (${response.status}).`, error?.details);
  }
  return payload as T;
}

const course = (id: string) => `/courses/${encodeURIComponent(id)}`;

export type MaterialUpload = { file: File; kind: "lecture" | "umbrella"; title: string; rights_confirmed: boolean; rights_reference?: string; locale?: "en" | "ar" };
export type Announcement = { id: string; title: Bilingual; body: Bilingual; created_at?: string };

export const instructorApi = {
  /** D39: page review is course-scoped. services/api-client.ts reviewPage still calls the old path. */
  reviewPage: (courseId: string, materialId: string, pageId: string, input: PageReview) =>
    send<void>(`${course(courseId)}/materials/${encodeURIComponent(materialId)}/pages/${encodeURIComponent(pageId)}/review`, "POST", { status: input.status, ...(input.note ? { note: input.note } : {}) }),
  upload: (courseId: string, input: MaterialUpload) => {
    const form = new FormData();
    form.set("file", input.file);
    form.set("kind", input.kind);
    form.set("title", input.title);
    form.set("rights_confirmed", input.rights_confirmed ? "true" : "false");
    if (input.rights_reference) form.set("rights_reference", input.rights_reference);
    if (input.locale) form.set("locale", input.locale);
    return send<Material>(`${course(courseId)}/materials`, "POST", form);
  },
  announcements: (courseId: string, cursor?: string) => send<Page<Announcement>>(`${course(courseId)}/announcements${cursor ? `?${new URLSearchParams({ cursor })}` : ""}`),
  announce: (courseId: string, input: { title: Bilingual; body: Bilingual }) => send<void>(`${course(courseId)}/announcements`, "POST", input),
};

/** Plain-language message for an API failure (no raw payload). */
export function apiErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Your session has expired. Sign in again.";
    if (error.status === 403) return "Your course role does not allow this action.";
    if (error.status === 404) return "The server does not offer this action yet (404).";
    if (error.status === 413) return "The file is too large.";
    const details = error.details ? Object.values(error.details).flat().filter(v => typeof v === "string").join(" ") : "";
    return `${error.message}${details ? ` ${details}` : ""}`;
  }
  return "The request could not be completed. Check your connection and retry.";
}
