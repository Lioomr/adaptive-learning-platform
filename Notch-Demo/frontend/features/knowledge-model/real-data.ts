import type { ConfidenceConcept, GraphRelease, Material } from "@/services/api-types";
import type { Bilingual, HierarchyNode, KnowledgeModel, Relationship, WaitingConcept } from "./types";

/**
 * Builds the Knowledge Model of one real course from what the API already returns:
 * - lectures: the course's uploaded lecture files, already in lecture-number order;
 * - graph: the published release (GET /courses/{id}/graph), or null when nothing is published;
 * - confidence: the extraction status of each concept (GET /courses/{id}/knowledge/confidence).
 *
 * A concept belongs to the first lecture whose page it cites (the backend rule in
 * apps/learning/lectures.py). Only published concepts become nodes; concepts that are
 * still being scored or approved are listed apart, and rejected ones are left out.
 * No definitions are stored for real concepts, so none are set.
 */
export type CourseSource = {
  course: { id: string; title: Bilingual };
  lectures: Material[];
  graph: GraphRelease | null;
  confidence?: ConfidenceConcept[];
  /** The lecture's own page (its slides). */
  lectureHref?: (lecture: Material) => string;
};

export const majorNodeId = (majorId: string) => `major:${majorId}`;
export const courseNodeId = (courseId: string) => `course:${courseId}`;
export const lectureNodeId = (materialId: string) => `lecture:${materialId}`;
export const outsideNodeId = (courseId: string) => `lecture:${courseId}:outside`;

const WAITING = new Set<WaitingConcept["status"]>(["scoring", "needs_approval", "awaiting_publication"]);

/** Use the other language when one side of a label is empty. */
export function bilingual(label: Partial<Bilingual> | undefined, fallback = ""): Bilingual {
  const en = label?.en?.trim() || label?.ar?.trim() || fallback;
  const ar = label?.ar?.trim() || label?.en?.trim() || fallback;
  return { en, ar };
}

function usable(m: Material) {
  return m.status !== "processing" && m.status !== "failed";
}

export function courseModel(src: CourseSource): KnowledgeModel {
  const courseId = courseNodeId(src.course.id);
  const nodes: HierarchyNode[] = [{ id: courseId, level: "course", parentId: null, name: src.course.title }];

  const lectures = src.lectures.filter(usable);
  const lectureOfPage = new Map<string, string>();
  lectures.forEach((m, i) => {
    const id = lectureNodeId(m.id);
    nodes.push({
      id,
      level: "lecture",
      parentId: courseId,
      name: { en: m.title, ar: m.title },
      order: m.lecture_number ?? 1000 + i,
      ...(src.lectureHref ? { href: src.lectureHref(m) } : {}),
    });
    for (const page of m.pages ?? []) if (!lectureOfPage.has(page.id)) lectureOfPage.set(page.id, id);
  });

  const status = new Map((src.confidence ?? []).map((c) => [c.id, c.status]));
  const published = (src.graph?.concepts ?? []).filter((c) => status.get(c.id) !== "rejected");
  const placed: HierarchyNode[] = [];
  const outside: HierarchyNode[] = [];
  published.forEach((c, i) => {
    const lecture = (c.evidence_ids ?? []).map((e) => lectureOfPage.get(e)).find(Boolean);
    const node: HierarchyNode = { id: c.id, level: "concept", parentId: lecture ?? outsideNodeId(src.course.id), name: bilingual(c.label, c.id), order: i };
    (lecture ? placed : outside).push(node);
  });
  if (outside.length) {
    nodes.push({ id: outsideNodeId(src.course.id), level: "lecture", parentId: courseId, name: { en: "Not in a lecture", ar: "خارج المحاضرات" }, order: Number.MAX_SAFE_INTEGER });
  }
  nodes.push(...placed, ...outside);

  const known = new Set(published.map((c) => c.id));
  const seen = new Map<string, number>();
  const relationships: Relationship[] = [];
  for (const e of src.graph?.edges ?? []) {
    if (!known.has(e.from) || !known.has(e.to) || e.from === e.to) continue;
    const type = e.type || "prerequisite";
    const base = `${type}:${e.from}>${e.to}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    relationships.push({ id: n ? `${base}#${n}` : base, type, from: e.from, to: e.to });
  }

  const waiting: WaitingConcept[] = (src.confidence ?? [])
    .filter((c): c is ConfidenceConcept & { status: WaitingConcept["status"] } => WAITING.has(c.status as WaitingConcept["status"]) && !known.has(c.id))
    .map((c) => ({ id: c.id, name: bilingual(c.label, c.id), courseId: src.course.id, status: c.status }));

  return { nodes, relationships, waiting };
}

/** A major from the catalog (GET /catalog/faculties), for the top of the map. */
export type MajorSource = { id: string; name: Bilingual };

/** Finds a course's major in the catalog; undefined when the course is not placed yet. */
export function majorOf(majorId: string | null | undefined, faculties: { majors?: { id: string; name: Bilingual }[] }[]): MajorSource | undefined {
  if (!majorId) return undefined;
  const major = faculties.flatMap((f) => f.majors ?? []).find((m) => m.id === majorId);
  return major ? { id: major.id, name: bilingual(major.name, major.id) } : undefined;
}

/** Puts the model's top-level courses under their major. Without a major the model is unchanged. */
export function placeInMajor(model: KnowledgeModel, major: MajorSource | undefined): KnowledgeModel {
  if (!major) return model;
  const id = majorNodeId(major.id);
  return {
    ...model,
    nodes: [
      { id, level: "major", parentId: null, name: major.name },
      ...model.nodes.map((n) => (n.level === "course" && !n.parentId ? { ...n, parentId: id } : n)),
    ],
  };
}
