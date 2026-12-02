"use client";
import { useEffect, useMemo, useState } from "react";
import { GitBranch, RotateCcw } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/feedback/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ApiError, api } from "@/services/api-client";
import type { ConfidenceConcept, Course, Faculty, GraphRelease, Material } from "@/services/api-types";
import { COPY, pick } from "./copy";
import { KnowledgeModelView } from "./knowledge-model";
import { courseModel, majorOf, placeInMajor, type MajorSource } from "./real-data";
import { SAMPLE_MODEL } from "./sample-data";
import type { Bilingual, Lang } from "./types";

type Source = "mine" | "sample";

/**
 * The Knowledge Model for one course with a "My course / Sample" switch.
 * "My course" is built only from the course's own lectures, published graph and
 * concept statuses; "Sample" is the simulated example. The two are never combined.
 */
export function CourseKnowledgeMap({
  course,
  lectures,
  confidence,
  lang,
}: {
  course: { id: string; title: Bilingual };
  /** Lecture files in lecture-number order. */
  lectures: Material[];
  /** Concept statuses from the confidence overview; a new list reloads the graph. */
  confidence?: ConfidenceConcept[];
  lang: Lang;
}) {
  const t = (b: Bilingual) => pick(b, lang);
  const [source, setSource] = useState<Source>("mine");
  const [graph, setGraph] = useState<GraphRelease | null>(null);
  const [major, setMajor] = useState<MajorSource | undefined>(undefined);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  /** Bumped by Retry to read the graph again. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (source !== "mine") return;
    let current = true;
    api.graph(course.id).then(
      (value) => {
        if (!current) return;
        setGraph(value);
        setState("ready");
      },
      (error) => {
        if (!current) return;
        // 409 not_published: the course has no published graph yet. Not an error.
        if (error instanceof ApiError && error.status === 409) {
          setGraph(null);
          setState("ready");
        } else setState("error");
      },
    );
    return () => {
      current = false;
    };
  }, [source, course.id, attempt, confidence]);

  // The course's major, from the catalog. A failed read only leaves the major out.
  useEffect(() => {
    if (source !== "mine") return;
    let current = true;
    const allCourses = async () => {
      const items: Course[] = [];
      let cursor: string | undefined;
      do {
        const page = await api.courses(cursor);
        items.push(...page.items);
        cursor = page.next_cursor ?? undefined;
      } while (cursor);
      return items;
    };
    Promise.all([allCourses(), api.faculties()]).then(
      ([courses, faculties]: [Course[], Faculty[]]) => {
        if (current) setMajor(majorOf(courses.find((c) => c.id === course.id)?.major_id, faculties));
      },
      () => {
        if (current) setMajor(undefined);
      },
    );
    return () => {
      current = false;
    };
  }, [source, course.id, attempt]);

  const retry = () => {
    setState("loading");
    setAttempt((n) => n + 1);
  };

  const model = useMemo(
    () =>
      placeInMajor(courseModel({
        course,
        lectures,
        graph,
        confidence,
        lectureHref: (m) => `/instructor/semester/lectures/${encodeURIComponent(m.id)}?${new URLSearchParams({ course: course.id })}`,
      }), major),
    [course, lectures, graph, confidence, major],
  );

  const tab = (value: Source, label: Bilingual) => (
    <button
      type="button"
      role="radio"
      aria-checked={source === value}
      onClick={() => setSource(value)}
      className={cn(
        "min-h-10 rounded-lg px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
        source === value ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {t(label)}
    </button>
  );

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label={t(COPY.source)} className="inline-flex gap-1 rounded-xl border bg-muted/30 p-1">
        {tab("mine", COPY.myCourse)}
        {tab("sample", COPY.sample)}
      </div>
      {source === "sample" ? (
        <KnowledgeModelView key="sample" model={SAMPLE_MODEL} lang={lang} simulated />
      ) : state === "loading" ? (
        <div role="status" aria-label={t(COPY.loadingMap)} className="space-y-3">
          <Skeleton className="h-12" />
          <Skeleton className="h-[520px]" />
        </div>
      ) : state === "error" ? (
        <ErrorState
          title={t(COPY.mapError)}
          action={
            <Button size="sm" variant="outline" onClick={retry}>
              <RotateCcw aria-hidden="true" />
              {t(COPY.retry)}
            </Button>
          }
        />
      ) : (
        <>
          {!graph?.concepts?.length && <EmptyState icon={GitBranch} title={t(COPY.nothingPublished)} description={t(COPY.nothingPublishedNote)} />}
          <KnowledgeModelView key={`mine:${course.id}:${major?.id ?? ""}`} model={model} lang={lang} simulated={false} />
        </>
      )}
    </div>
  );
}
