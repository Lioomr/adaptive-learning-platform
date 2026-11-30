import { AppError, changeJob, db, extractStep, type AuthContext, type Role } from "./reference";
import type { ModelClient } from "./model";
import type { ClaimedJob } from "./jobs";
import type { Kind } from "./schemas";

export type Done = { result: unknown; tokens: number };
export type Deps = {
  tenantId: string;
  model: ModelClient;
  /** Call between steps; throws `Stopped` when the job was cancelled or its lease lost. */
  step: () => Promise<void>;
};
type Handler = (job: ClaimedJob, deps: Deps) => Promise<Done>;

/**
 * The actor's context for the reference functions. The payload carries no authority: the role
 * comes from `memberships`, and every reference entry point re-checks course access itself.
 */
async function actor(job: ClaimedJob, tenantId: string, locale: "en" | "ar" = "en"): Promise<AuthContext> {
  const { rows } = await db
    .tenant(tenantId)
    .query<{ role: Role }>("SELECT role FROM memberships WHERE tenant_id=$1 AND user_id=$2 AND active", [
      tenantId,
      job.requested_by,
    ]);
  if (!rows[0]) throw new AppError(403, "COURSE_FORBIDDEN");
  return { tenantId, userId: job.requested_by, role: rows[0].role, courseId: job.course_id, locale };
}

/** engine-payloads.md `prerequisite_extract`: the reference step-by-step extraction
 * (prerequisites.ts `extractStep`), one model call per step, cancellable between steps. */
const prerequisiteExtract: Handler = async (job, { tenantId, model, step }) => {
  const ctx = await actor(job, tenantId);
  const input = {
    lectureSourceKey: job.payload.lecture_source_key,
    lectureOnlyAllowed: job.payload.lecture_only_allowed,
    recheckPublished: job.payload.recheck_published,
  };
  for (;;) {
    const run = await extractStep(ctx, input, model);
    if (run.done) {
      const proposal = run.proposal;
      return {
        tokens: proposal.stats.tokens,
        result: {
          proposal_id: proposal.id,
          quality: {
            extracted: proposal.extracted.edges.length,
            dropped: proposal.dropped.map((d) => ({ reason: d.reason })),
          },
          tokens: proposal.stats.tokens,
        },
      };
    }
    await step();
  }
};

/** engine-payloads.md `build_request` (D24): the reference `changeJob` (build-jobs.ts) owns
 * document validation, request_key hashing, recheck expansion and reuse. `reused` is true when
 * no new km_build_jobs row was inserted. */
const buildRequest: Handler = async (job, { tenantId }) => {
  const p = job.payload;
  const ctx = await actor(job, tenantId, p.locale);
  const input =
    p.action === "create"
      ? { action: "create", documentIds: p.document_ids }
      : p.action === "recheck-lecture"
        ? { action: "recheck-lecture", lectureId: p.lecture_id }
        : { action: "retry", id: p.job_id };
  const before = await db
    .tenant(tenantId)
    .query<{ id: string }>("SELECT id FROM km_build_jobs WHERE tenant_id=$1 AND course_id=$2", [tenantId, job.course_id]);
  const build = await changeJob(ctx, input);
  return { tokens: 0, result: { build_job_id: build.id, reused: before.rows.some((r) => r.id === build.id) } };
};

/** Kinds without a handler are never claimed and stay queued (see the T-07 report). */
export const HANDLERS: Partial<Record<Kind, Handler>> = {
  prerequisite_extract: prerequisiteExtract,
  build_request: buildRequest,
};
