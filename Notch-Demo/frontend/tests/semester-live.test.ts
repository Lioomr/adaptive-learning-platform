import assert from "node:assert/strict";
import test from "node:test";
import { ApiError } from "../services/api-client";
import type { GraphProposal, Material } from "../services/api-types";
import { acceptsFile, buildDocumentIds, errorText, failureText, fileState, lectureProcess, loadSemester, proposalKey, splitMaterials } from "../features/instructor/semester/live-model";
import { instructorApi } from "../features/instructor/live/instructor-api";

const material = (over: Partial<Material>): Material => ({ id: "v1", title: "Lecture", role: "instructor", status: "pending", current_version: true, upload_id: "u1", pages: [], ...over });

test("file state follows Material.status (D46 point 4)", () => {
  assert.equal(fileState(material({ status: "processing" })), "processing");
  assert.equal(fileState(material({ status: "failed" })), "failed");
  assert.equal(fileState(material({ status: "published" })), "published");
  assert.equal(fileState(material({ status: "pending" })), "ready");
  assert.equal(fileState(material({ status: "approved" })), "ready");
});

test("lecture process is pages reviewed and published", () => {
  const page = (status: "pending" | "approved" | "rejected") => ({ id: status, page: 1, status });
  assert.equal(lectureProcess(material({ status: "processing" })), "processing");
  assert.equal(lectureProcess(material({ status: "failed" })), "failed");
  assert.equal(lectureProcess(material({ pages: [page("approved"), page("pending")] })), "needs-review");
  assert.equal(lectureProcess(material({ pages: [] })), "needs-review");
  assert.equal(lectureProcess(material({ pages: [page("approved"), page("rejected")] })), "reviewed");
  assert.equal(lectureProcess(material({ status: "published", pages: [page("approved")] })), "published");
});

test("lectures sort by number with unnumbered last; references, old versions and duplicates are separated", () => {
  const rows = [
    material({ id: "b", title: "B", lecture_number: null, upload_id: "ub" }),
    material({ id: "a", title: "A", lecture_number: 2, upload_id: "ua" }),
    material({ id: "c", title: "C", lecture_number: 1, upload_id: "uc" }),
    material({ id: "c", title: "C", lecture_number: 1, upload_id: "uc-duplicate" }),
    material({ id: "old", title: "Old", current_version: false, upload_id: "uo" }),
    material({ id: "up", title: "In flight", status: "processing", current_version: false, upload_id: "up" }),
    material({ id: "r", title: "Book", role: "umbrella", upload_id: "ur" }),
  ];
  const { lectures, references } = splitMaterials(rows);
  assert.deepEqual(lectures.map(l => l.upload_id), ["uc", "ua", "ub", "up"]);
  assert.deepEqual(references.map(r => r.id), ["r"]);
  assert.deepEqual(buildDocumentIds(rows), []);
  const approved = [{ id: "p", page: 1, status: "approved" as const }];
  const pending = [{ id: "q", page: 1, status: "pending" as const }];
  const withEvidence = rows.map(r => ({ ...r, pages: r.id === "b" ? pending : approved }));
  assert.deepEqual(buildDocumentIds(withEvidence), ["a", "c", "r"]);
});

test("accepted types: lectures PDF only, references PDF, text or Markdown", () => {
  assert.equal(acceptsFile("lecture", "Week 1.PDF"), true);
  assert.equal(acceptsFile("lecture", "notes.md"), false);
  assert.equal(acceptsFile("lecture", "slides.pptx"), false);
  assert.equal(acceptsFile("umbrella", "book.txt"), true);
  assert.equal(acceptsFile("umbrella", "book.md"), true);
  assert.equal(acceptsFile("umbrella", "deck.pptx"), false);
});

test("server errors map to bilingual messages", () => {
  const cases: [ApiError, RegExp][] = [
    [new ApiError(413, "file_too_large", "Upload exceeds the size limit."), /larger than the server limit\. Upload exceeds the size limit\./],
    [new ApiError(409, "lecture_number_taken", "taken"), /already has this number/],
    [new ApiError(409, "not_a_lecture", "no"), /Only lectures/],
    [new ApiError(409, "conflict", "A new lecture can be numbered once its import has completed."), /cannot be done yet: A new lecture/],
    [new ApiError(400, "validation_error", "Invalid request.", { file: ["invalid"] }), /not supported/],
    // Upload rights are no longer asked for; a stray rights field is an ordinary rejected request.
    [new ApiError(400, "validation_error", "Invalid request.", { rights_reference: ["Unknown field."] }), /server rejected the request/],
    [new ApiError(401, "unauthenticated", "x"), /session has expired/],
    [new ApiError(404, "not_found", "x"), /not available to you/],
    [new ApiError(503, "service_unavailable", "x"), /unavailable/],
  ];
  for (const [error, en] of cases) {
    const text = errorText(error);
    assert.match(text.en, en);
    assert.ok(text.ar.length > 0 && /[؀-ۿ]/.test(text.ar), `Arabic for ${error.code}`);
  }
  assert.match(errorText(new TypeError("Failed to fetch")).en, /Check your connection/);
  assert.match(failureText("unsupported_type").en, /not supported/);
  assert.match(failureText("too_many_pages").en, /more pages/);
  assert.match(failureText("weird").en, /\(weird\)/);
});

test("the loader reads every materials page and treats a missing proposal as none", async () => {
  const pages: Record<string, { items: Material[]; next_cursor: string | null }> = {
    start: { items: [material({ id: "1" })], next_cursor: "next" },
    next: { items: [material({ id: "2" })], next_cursor: null },
  };
  const seen: (string | undefined)[] = [];
  const client = {
    materials: async (_: string, cursor?: string) => { seen.push(cursor); return pages[cursor ?? "start"]; },
    proposal: async (): Promise<GraphProposal> => { throw new ApiError(404, "not_found", "none"); },
  };
  const result = await loadSemester(client, "CET351");
  assert.deepEqual(result.materials.map(m => m.id), ["1", "2"]);
  assert.deepEqual(seen, [undefined, "next"]);
  assert.equal(result.proposal, null);

  const empty = await loadSemester({ ...client, proposal: async () => ({ proposal_id: null, build_job_id: null, concepts: [], edges: [] }) }, "CET351");
  assert.equal(empty.proposal, null);

  const failing = { ...client, proposal: async (): Promise<GraphProposal> => { throw new ApiError(500, "internal_error", "boom"); } };
  await assert.rejects(loadSemester(failing, "CET351"), /boom/);
});

test("proposal key changes only when the server proposal or its review changes", () => {
  const proposal: GraphProposal = { proposal_id: "p1", build_job_id: "b1", concepts: [{ id: "a", label: { en: "A", ar: "أ" }, evidence_ids: [] }], edges: [{ id: "e", from_concept: "a", to_concept: "b", kind: "prerequisite", status: "proposed", evidence_ids: [] }] };
  assert.equal(proposalKey(proposal), proposalKey({ ...proposal }));
  assert.notEqual(proposalKey(proposal), proposalKey({ ...proposal, edges: [{ ...proposal.edges[0], status: "kept" }] }));
  assert.equal(proposalKey(null), "none");
});

test("an upload sends the file and its fields without any rights confirmation (filled by the backend)", async (t) => {
  const sent: FormData[] = [];
  const mode = process.env.NEXT_PUBLIC_API_MODE;
  process.env.NEXT_PUBLIC_API_MODE = "live";
  Object.assign(globalThis, { document: { cookie: "csrftoken=t" } });
  t.after(() => {
    process.env.NEXT_PUBLIC_API_MODE = mode;
    Reflect.deleteProperty(globalThis, "document");
  });
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    sent.push(init.body as FormData);
    return new Response(JSON.stringify({ id: "u1" }), { status: 201 });
  });
  await instructorApi.upload("C1", { file: new File(["%PDF-"], "l1.pdf", { type: "application/pdf" }), kind: "lecture", title: "Lecture 1", locale: "en" });
  assert.equal(sent.length, 1);
  assert.deepEqual([...sent[0].keys()].sort(), ["file", "kind", "locale", "title"]);
});
