import assert from "node:assert/strict";
import { test } from "node:test";
import { failure } from "../src/errors";
import type { ClaimedJob } from "../src/jobs";
import { consentGuarded, FakeModel, type ModelClient } from "../src/model";
import { SourceError } from "../src/reference";
import { runJob } from "../src/worker";

/** Records every provider call; never answers from a real provider. */
function spyModel() {
  const calls: string[] = [];
  const model: ModelClient = {
    modelId: "spy",
    embeddingModelId: "spy-embed",
    async generate() {
      calls.push("generate");
      return { value: {}, tokens: 1 };
    },
    async embed(texts) {
      calls.push("embed");
      return texts.map(() => [0]);
    },
  };
  return { model, calls };
}

test("A33: the consent check runs before every generation and embedding call", async () => {
  const { model, calls } = spyModel();
  const checks: string[] = [];
  const guarded = consentGuarded(model, async () => void checks.push(`check-before-${calls.length}`));
  await guarded.embed!(["q"], "query");
  await guarded.generate({ operation: "tutor", system: "", schema: {}, payload: {} });
  assert.deepEqual(calls, ["embed", "generate"]);
  assert.deepEqual(checks, ["check-before-0", "check-before-1"]);
  assert.equal(guarded.modelId, "spy");
  assert.equal(guarded.embeddingModelId, "spy-embed");
});

test("A33: a failed consent check stops the provider call", async () => {
  const { model, calls } = spyModel();
  const guarded = consentGuarded(model, async () => {
    throw new SourceError("consent_required", 403);
  });
  await assert.rejects(guarded.generate({ operation: "tutor", system: "", schema: {}, payload: {} }), /consent_required/);
  await assert.rejects(guarded.embed!(["q"], "query"), /consent_required/);
  assert.deepEqual(calls, []);
});

test("A33: missing consent fails without retry; an unverifiable check retries (bounded by MAX_FAILURES)", () => {
  assert.deepEqual(failure(new SourceError("consent_required", 403)), { code: "forbidden", message: "consent_required", retry: false });
  assert.deepEqual(failure(new SourceError("consent_unverified", 503)), { code: "internal_error", message: "consent_unverified", retry: true });
});

/** A stand-in for the engine pool: answers the consent function and records the job updates. */
function fakePool(consent: "yes" | "no" | "error") {
  const updates: unknown[][] = [];
  const sql = {
    async query(text: string, params: unknown[] = []) {
      if (text.includes("nb_engine_job_consent")) {
        if (consent === "error") throw new Error("connection lost");
        return { rows: [{ ok: consent === "yes" }], rowCount: 1 };
      }
      if (text.startsWith("UPDATE nb_engine_job")) updates.push([text, ...params]);
      return { rows: [], rowCount: 1 };
    },
  };
  return { sql: sql as any, updates };
}

const tutorJob = (): ClaimedJob => ({
  id: "00000000-0000-4000-8000-000000000001",
  kind: "tutor_answer",
  course_id: "CET351",
  requested_by: "student-1",
  payload: {
    locale: "en", question: "What is recall?", strictness: "hints-then-answer", course_ids: ["CET351"],
    mastery_context: [], preferences: { presentation: "short" }, consent_form_version: "2026-11",
  },
  failures: 0,
  token: "lease-token",
});

test("A33: a tutor job without active consent ends as forbidden and calls no provider", async () => {
  const { model, calls } = spyModel();
  const { sql, updates } = fakePool("no");
  await runJob({ sql, tenantId: "notch", model }, tutorJob());
  assert.deepEqual(calls, []);
  assert.equal(updates.length, 1);
  assert.match(String(updates[0][0]), /status='failed'/);
  assert.deepEqual(updates[0].slice(3), ["forbidden", "consent_required"]);
});

test("A33: when consent cannot be verified the tutor job is queued for a bounded retry", async () => {
  const { model, calls } = spyModel();
  const { sql, updates } = fakePool("error");
  await runJob({ sql, tenantId: "notch", model }, tutorJob());
  assert.deepEqual(calls, []);
  assert.match(String(updates[0][0]), /status='queued', failures=failures\+1/);
  assert.deepEqual(updates[0].slice(3), ["internal_error", "consent_unverified"]);
  // On the last allowed attempt the same failure is final.
  const last = fakePool("error");
  await runJob({ sql: last.sql, tenantId: "notch", model }, { ...tutorJob(), failures: 2 });
  assert.match(String(last.updates[0][0]), /status='failed'/);
});

test("the fake model is untouched by the guard when consent is active", async () => {
  let checks = 0;
  const guarded = consentGuarded(new FakeModel(), async () => void checks++);
  const answer = await guarded.generate({
    operation: "tutor", system: "", schema: {}, payload: { authorizedEvidence: [{ id: "ev-1" }] },
  });
  assert.equal((answer.value as any).evidenceIds[0], "ev-1");
  assert.equal(checks, 1);
});
