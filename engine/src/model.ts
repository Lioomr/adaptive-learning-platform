import { GeminiGateway, SourceError, type ModelGateway, type ModelRequest } from "./reference";

/**
 * The one model interface of the engine: the reference `ModelGateway`. Every job handler gets a
 * `ModelClient`; ENGINE_MODEL chooses the implementation. There is no default, so a run never
 * reaches a provider by accident.
 */
export type ModelClient = ModelGateway;

export function createModelClient(kind = process.env.ENGINE_MODEL): ModelClient {
  if (kind === "fake") return new FakeModel();
  if (kind === "gemini") return new GeminiGateway();
  throw new Error("ENGINE_MODEL must be fake or gemini");
}

/**
 * Some reference functions build their own `new GeminiGateway()` (drainCourse -> extractStep has
 * no gateway parameter). When the configured client is not Gemini, route those through it too,
 * so the engine has exactly one model client and a fake run makes no provider call.
 */
export function useEverywhere(client: ModelClient): void {
  if (client instanceof GeminiGateway) return;
  const proto = GeminiGateway.prototype as unknown as Record<string, unknown>;
  for (const name of ["generate", "embed", "transcribe", "transcribeImages"]) {
    const method = (client as unknown as Record<string, unknown>)[name];
    proto[name] = typeof method === "function" ? method.bind(client) : undefined;
  }
}

/**
 * Deterministic stand-in for tests and local runs. NOT Gemini: it answers from the request shape
 * only, like the reference test replay models. Any other request fails as an unconfigured provider.
 */
export class FakeModel implements ModelClient {
  readonly modelId = "fake-model-not-gemini";
  async generate(request: ModelRequest): Promise<{ value: unknown; tokens: number }> {
    const payload = request.payload as { evidence?: { id: string }[]; lectureConcepts?: unknown[] };
    if (request.operation === "propose" && payload?.evidence?.length) {
      const first = payload.evidence[0].id;
      return {
        tokens: 50,
        value: {
          concepts: [
            { key: "k1", label: { ar: `مفهوم ${first}`, en: `Concept ${first}` }, aliases: [], evidenceIds: [first] },
            // Cites nothing that was supplied: the reference drops it (reason uncited_concept).
            { key: "k2", label: { ar: "بلا دليل", en: "Uncited" }, aliases: [], evidenceIds: ["not-supplied"] },
          ],
        },
      };
    }
    if (request.operation === "propose" && Array.isArray(payload?.lectureConcepts))
      return { tokens: 50, value: { foundations: [], edges: [] } };
    throw new SourceError("provider_unconfigured", 503);
  }
}
