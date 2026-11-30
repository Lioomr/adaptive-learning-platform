import assert from "node:assert/strict";
import { test } from "node:test";
import { failure } from "../src/errors";
import { FakeModel, createModelClient, useEverywhere } from "../src/model";
import { AppError, GeminiGateway, SourceError } from "../src/reference";
import { KINDS, errors, load } from "../src/schemas";

test("every kind has payload and result schemas", () => {
  for (const kind of KINDS)
    for (const part of ["payload", "result"] as const) assert.equal(typeof load(kind, part), "object");
});

test("validator agrees with the Django side on the contract rules", () => {
  const result = load("prerequisite_extract", "result");
  const good = { proposal_id: "p1", quality: { extracted: 0, dropped: [{ reason: "uncited_concept" }] }, tokens: 5 };
  assert.deepEqual(errors(good, result), []);
  for (const bad of [{ ...good, tokens: -1 }, { ...good, tokens: 1.5 }, { ...good, extra: 1 }, { ...good, quality: { extracted: 1 } }])
    assert.notDeepEqual(errors(bad, result), []);
  const draft = load("question_draft", "payload").properties.settings.properties.kinds.properties.open;
  assert.notDeepEqual(errors(1, draft), []); // D18: open must stay 0
  const build = load("build_request", "payload");
  assert.deepEqual(errors({ action: "recheck-lecture", lecture_id: "l1", locale: "ar" }, build), []);
  assert.notDeepEqual(errors({ action: "create", lecture_id: "l1", locale: "ar" }, build), []);
});

test("reference errors map to contract failure codes without error text", () => {
  assert.deepEqual(failure(new SourceError("rate_limited", 429)), { code: "budget_exceeded", message: "rate_limited", retry: false });
  assert.deepEqual(failure(new SourceError("provider_busy", 503)), { code: "provider_unavailable", message: "provider_busy", retry: true });
  assert.equal(failure(new SourceError("insufficient_evidence", 422)).code, "evidence_missing");
  assert.equal(failure(new AppError(403, "COURSE_FORBIDDEN")).code, "forbidden");
  assert.equal(failure(new Error("secret document text")).message, "Error");
});

test("the model is chosen explicitly and the fake reaches every reference call site", async () => {
  assert.throws(() => createModelClient(undefined));
  assert.ok(createModelClient("gemini") instanceof GeminiGateway);
  const fake = createModelClient("fake");
  assert.ok(fake instanceof FakeModel);
  useEverywhere(fake);
  // drainCourse -> extractStep builds `new GeminiGateway()` itself: it must answer from the fake.
  const answer = await new GeminiGateway().generate({
    operation: "propose", system: "", schema: {}, payload: { evidence: [{ id: "ev-1" }] },
  });
  assert.equal((answer.value as any).concepts[0].evidenceIds[0], "ev-1");
  await assert.rejects(fake.generate({ operation: "tutor", system: "", schema: {}, payload: {} }), /provider_unconfigured/);
});
