import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { AppError } from "../errors";
import { getIntegration, missingFields, recordFailure, recordSuccess, requireIntegration } from "../integrations/store";

const DEFAULT_MODEL = { anthropic: "claude-opus-5-5", gemini: "gemini-flash-latest" } as const;
/** Models that accept the server-side refusal fallback. */
const FALLBACK_MODELS = /^claude-(opus-5|sonnet-5-5|fable-5)/;

export interface AiRequest<T> {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  effort?: "low" | "medium" | "high";
  timeoutMs?: number;
}

export interface AiResult<T> {
  data: T;
  /** Shown next to every suggestion, for example "claude-opus-5-5". */
  model: string;
}

export async function isAiConfigured(): Promise<boolean> {
  try {
    return missingFields("ai", await getIntegration("ai")).length === 0;
  } catch {
    return false;
  }
}

/** One structured answer, validated against the schema. The API key never leaves the server. */
export async function askAi<T>(request: AiRequest<T>): Promise<AiResult<T>> {
  const settings = await requireIntegration("ai");
  const provider = settings.provider === "gemini" ? "gemini" : "anthropic";
  const model = settings.model ?? DEFAULT_MODEL[provider];
  try {
    const raw = provider === "gemini" ? await askGemini(settings.apiKey!, model, request) : await askClaude(settings.apiKey!, model, request);
    const parsed = request.schema.safeParse(raw);
    if (!parsed.success) throw new AppError("The AI answer was incomplete. Try again, or fill in the details yourself.", "EXTERNAL");
    await recordSuccess("ai");
    return { data: parsed.data, model };
  } catch (error) {
    const known = error instanceof AppError ? error : new AppError("The AI provider could not be reached. Try again in a moment.", "EXTERNAL");
    await recordFailure("ai", known.message);
    throw known;
  }
}

async function askClaude<T>(apiKey: string, model: string, request: AiRequest<T>): Promise<unknown> {
  const client = new Anthropic({ apiKey, timeout: request.timeoutMs ?? 60_000, maxRetries: 1 });
  try {
    const response = await client.beta.messages.parse({
      model,
      max_tokens: 16_000,
      system: request.system,
      messages: [{ role: "user", content: request.prompt }],
      output_config: { format: betaZodOutputFormat(request.schema), effort: request.effort ?? "medium" },
      // If the model's safety check declines by mistake, the API retries on Anthropic's recommended model.
      ...(FALLBACK_MODELS.test(model) ? { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const } : {}),
    });
    if (response.stop_reason === "refusal") throw new AppError("The AI provider declined to answer this one. Fill in the details yourself.", "EXTERNAL");
    if (response.stop_reason === "max_tokens") throw new AppError("The text is too long for one AI request. Shorten it and try again.", "EXTERNAL");
    return response.parsed_output;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) throw new AppError("Anthropic rejected the API key. Check it on the Integrations page.", "EXTERNAL");
    if (error instanceof Anthropic.NotFoundError) throw new AppError(`Anthropic does not know the model “${model}”. Check it on the Integrations page.`, "EXTERNAL");
    if (error instanceof Anthropic.RateLimitError) throw new AppError("Anthropic's rate limit was reached. Try again in a minute.", "EXTERNAL");
    if (error instanceof Anthropic.APIConnectionError) throw new AppError("Anthropic could not be reached. Check the connection and try again.", "EXTERNAL");
    if (error instanceof Anthropic.APIError) throw new AppError(`Anthropic answered with an error (${error.status ?? "no status"}): ${error.message.slice(0, 200)}`, "EXTERNAL");
    throw error;
  }
}

async function askGemini<T>(apiKey: string, model: string, request: AiRequest<T>): Promise<unknown> {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(request.schema, { io: "output" }) as Record<string, unknown>;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: request.system }] },
      contents: [{ role: "user", parts: [{ text: request.prompt }] }],
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema },
    }),
    signal: AbortSignal.timeout(request.timeoutMs ?? 60_000),
  });
  const body = (await response.json().catch(() => ({}))) as {
    error?: { message?: string };
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  if (!response.ok) throw new AppError(`Gemini answered ${response.status}: ${(body.error?.message ?? "unknown error").slice(0, 200)}`, "EXTERNAL");
  const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("");
  if (!text) throw new AppError("Gemini declined to answer this one. Fill in the details yourself.", "EXTERNAL");
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("The AI answer was incomplete. Try again, or fill in the details yourself.", "EXTERNAL");
  }
}

export async function testAi(): Promise<string> {
  const result = await askAi({ system: "Reply with the requested JSON only.", prompt: "Set ok to true.", schema: z.object({ ok: z.boolean() }), effort: "low", timeoutMs: 30_000 });
  return `${result.model} answered.`;
}
