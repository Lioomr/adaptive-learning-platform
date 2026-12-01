import { ApiError } from "@/services/api-client";
import type { GraphProposal, Material } from "@/services/api-types";

/**
 * Pure model for Semester Preparation in live mode (D46). Lectures are `role=instructor`
 * materials, references are `role=umbrella`; everything shown comes from
 * GET /courses/{id}/materials and GET /courses/{id}/knowledge/proposal.
 */

export type Copy = { en: string; ar: string };

/** File state from Material.status (D46 point 4). */
export type FileState = "processing" | "failed" | "ready" | "published";
/** Per-lecture "process" state: pages reviewed and published (D46 point 4). */
export type LectureProcess = "processing" | "failed" | "needs-review" | "reviewed" | "published";

export const isReference = (m: Material) => m.role === "umbrella";
export const materialKey = (m: Material) => m.upload_id ?? m.id;

export function fileState(m: Material): FileState {
  if (m.status === "processing") return "processing";
  if (m.status === "failed") return "failed";
  if (m.status === "published") return "published";
  return "ready";
}

export function pendingPages(m: Material) {
  return (m.pages ?? []).filter(p => p.status === "pending").length;
}

export function lectureProcess(m: Material): LectureProcess {
  const file = fileState(m);
  if (file === "processing" || file === "failed" || file === "published") return file;
  return pendingPages(m) > 0 || !(m.pages ?? []).length ? "needs-review" : "reviewed";
}

/** Current versions only; lectures by number (unnumbered last), then title. */
export function splitMaterials(materials: Material[]) {
  const inFlight = (m: Material) => fileState(m) === "processing" || fileState(m) === "failed";
  // A duplicate upload resolves to the original material (same id): show it once.
  const seen = new Set<string>();
  const current = materials.filter(m => {
    if (inFlight(m)) return true;
    if (m.current_version === false || seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
  const byNumber = (a: Material, b: Material) =>
    (a.lecture_number ?? Number.MAX_SAFE_INTEGER) - (b.lecture_number ?? Number.MAX_SAFE_INTEGER) || a.title.localeCompare(b.title);
  return {
    lectures: current.filter(m => !isReference(m)).sort(byNumber),
    references: current.filter(isReference).sort((a, b) => a.title.localeCompare(b.title)),
  };
}

/**
 * Material ids a knowledge build can use: imported current versions with at least one approved
 * page. The engine fails the whole build with insufficient_evidence on a document without one.
 */
export function buildDocumentIds(materials: Material[]) {
  const ready = materials.filter(m => m.current_version !== false && (fileState(m) === "ready" || fileState(m) === "published")
    && (m.pages ?? []).some(p => p.status === "approved"));
  return [...new Set(ready.map(m => m.id))];
}

export function proposalCounts(proposal: GraphProposal | null) {
  return { concepts: proposal?.concepts.length ?? 0, links: proposal?.edges.length ?? 0 };
}

/** Identity of a proposal and its saved review, so review state resets only when the server changes. */
export function proposalKey(proposal: GraphProposal | null) {
  if (!proposal) return "none";
  return [proposal.proposal_id, ...proposal.concepts.map(c => c.id), ...proposal.edges.map(e => `${e.id}:${e.status}:${e.kind}`)].join("|");
}

const LECTURE_TYPES = /\.pdf$/i;
const REFERENCE_TYPES = /\.(pdf|txt|md)$/i;
export const ACCEPT = { lecture: ".pdf,application/pdf", umbrella: ".pdf,.txt,.md,application/pdf,text/plain,text/markdown" } as const;

/** Client-side hint only; the server's unsupported_type answer is authoritative. */
export function acceptsFile(kind: "lecture" | "umbrella", name: string) {
  return (kind === "lecture" ? LECTURE_TYPES : REFERENCE_TYPES).test(name);
}

const ENGINE_FAILURES: Record<string, Copy> = {
  unsupported_type: { en: "This file type is not supported. Lectures must be PDF; references may be PDF, text or Markdown.", ar: "نوع الملف غير مدعوم. يجب أن تكون المحاضرات بصيغة PDF، والمراجع بصيغة PDF أو نص أو Markdown." },
  parse_failed: { en: "The file could not be read.", ar: "تعذّرت قراءة الملف." },
  too_many_pages: { en: "The file has more pages than the server allows.", ar: "يحتوي الملف على صفحات أكثر مما يسمح به الخادم." },
};

/** Why an imported material failed (Material.error_code). */
export function failureText(code: string | null | undefined): Copy {
  return (code && ENGINE_FAILURES[code]) || { en: `Processing failed (${code ?? "unknown"}).`, ar: `تعذّرت المعالجة (${code ?? "unknown"}).` };
}

/** Plain-language, bilingual message for an upload, numbering or build failure. */
export function errorText(error: unknown): Copy {
  if (error instanceof ApiError) {
    const server = error.message;
    if (error.status === 401) return { en: "Your session has expired. Sign in again.", ar: "انتهت جلستك. سجّل الدخول مرة أخرى." };
    if (error.status === 403) return { en: "Your course role does not allow this action.", ar: "لا يسمح دورك في المقرر بهذا الإجراء." };
    if (error.status === 404) return { en: "This course or file is not available to you.", ar: "هذا المقرر أو الملف غير متاح لك." };
    if (error.status === 413 || error.code === "file_too_large") return { en: `The file is larger than the server limit. ${server}`, ar: "الملف أكبر من الحد الذي يسمح به الخادم." };
    if (error.code === "rights_unconfirmed") return { en: "Confirm that you have the right to use this material.", ar: "أكّد أن لديك حق استخدام هذه المادة." };
    if (error.code === "lecture_number_taken") return { en: "Another lecture of this course already has this number.", ar: "محاضرة أخرى في هذا المقرر تستخدم هذا الرقم." };
    if (error.code === "not_a_lecture") return { en: "Only lectures have a lecture number.", ar: "رقم المحاضرة للمحاضرات فقط." };
    if (error.status === 409) return { en: `This cannot be done yet: ${server}`, ar: "لا يمكن تنفيذ ذلك الآن. انتظر انتهاء المعالجة ثم أعد المحاولة." };
    if (error.status === 400 && error.details && "file" in error.details) return ENGINE_FAILURES.unsupported_type;
    if (error.status === 400 && error.details && "rights_reference" in error.details) return { en: "The rights reference needs at least 5 characters.", ar: "يحتاج مرجع الحقوق إلى ٥ أحرف على الأقل." };
    if (error.status === 400) return { en: `The server rejected the request. ${server}`, ar: "رفض الخادم الطلب. تحقق من الحقول وأعد المحاولة." };
    if (error.status >= 500) return { en: "The server is unavailable. Try again shortly.", ar: "الخادم غير متاح. حاول مرة أخرى بعد قليل." };
    return { en: server, ar: "تعذّر إكمال الطلب." };
  }
  return { en: "The request could not be completed. Check your connection and retry.", ar: "تعذّر إكمال الطلب. تحقق من الاتصال وأعد المحاولة." };
}

type SemesterApi = {
  materials: (courseId: string, cursor?: string) => Promise<{ items: Material[]; next_cursor?: string | null }>;
  proposal: (courseId: string) => Promise<GraphProposal>;
};

/** Loads every page of materials plus the latest proposal; a missing proposal is not an error. */
export async function loadSemester(client: SemesterApi, courseId: string) {
  const materials: Material[] = [];
  let cursor: string | undefined;
  do {
    const page = await client.materials(courseId, cursor);
    materials.push(...page.items);
    cursor = page.next_cursor ?? undefined;
  } while (cursor);
  let proposal: GraphProposal | null = null;
  try {
    const value = await client.proposal(courseId);
    proposal = value.proposal_id ? { ...value, concepts: value.concepts ?? [], edges: value.edges ?? [] } : null;
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
  }
  return { materials, proposal };
}
