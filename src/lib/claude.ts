/**
 * The single place that calls the Claude Messages API. Shared by /api/analyze
 * and the accuracy test in /eval, so both use the same model, prompt and schema.
 * Server-side only: it needs the API key.
 */
import { OUTPUT_SCHEMA, RequestError, SYSTEM_PROMPT } from "./vision";

const API_URL = "https://api.anthropic.com/v1/messages";
export const DEFAULT_MODEL = "claude-sonnet-5-6";

export interface LabelledImage {
  label: string;
  mediaType: string;
  base64: string;
}

export interface ClaudeResult {
  raw: unknown;
  usage: { inputTokens: number; outputTokens: number };
}

export async function askClaude(
  apiKey: string,
  images: LabelledImage[],
  intakeText: string,
): Promise<ClaudeResult> {
  const content: unknown[] = [];
  for (const img of images) {
    content.push({ type: "text", text: `Photo: ${img.label}` });
    content.push({
      type: "image",
      source: { type: "base64", media_type: img.mediaType, data: img.base64 },
    });
  }
  content.push({ type: "text", text: intakeText });

  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL,
      // Current models think before answering, and thinking counts toward this limit.
      max_tokens: 6000,
      system: SYSTEM_PROMPT,
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: OUTPUT_SCHEMA },
      },
      messages: [{ role: "user", content }],
    }),
    signal: AbortSignal.timeout(50_000),
  });

  if (!res.ok) {
    // Log the API's own error text only. Never log the request body: it contains photos.
    const detail = (await res.json().catch(() => null)) as {
      error?: { type?: string; message?: string };
    } | null;
    console.error(
      `[analyze] Claude API returned ${res.status} ${detail?.error?.type ?? ""}: ${(detail?.error?.message ?? "").slice(0, 300)}`,
    );
    const busy = res.status === 429 || res.status === 529;
    throw new RequestError(
      busy ? "upstream_busy" : "upstream_error",
      busy
        ? "The analysis service is busy. Please try again in a minute."
        : "The analysis service could not process the photos.",
      502,
    );
  }

  const data = (await res.json()) as {
    stop_reason?: string;
    content?: { type: string; text?: string }[];
    usage?: {
      input_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
      output_tokens?: number;
    };
  };
  const text = (data.content ?? [])
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("");
  try {
    if (data.stop_reason !== "end_turn") throw new Error("incomplete");
    const u = data.usage ?? {};
    return {
      raw: JSON.parse(text),
      usage: {
        inputTokens:
          (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
        outputTokens: u.output_tokens ?? 0,
      },
    };
  } catch {
    console.error(`[analyze] no usable JSON, stop_reason=${data.stop_reason}`);
    throw new RequestError(
      "upstream_declined",
      "The photos could not be assessed. You can retake them or continue with answers only.",
      502,
    );
  }
}
