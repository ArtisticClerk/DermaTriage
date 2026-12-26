/**
 * POST /api/analyze
 *
 * Receives three photos and the intake, calls the Claude Messages API (vision)
 * with the server-side ANTHROPIC_API_KEY, sanitises the structured result and
 * merges it with the deterministic rules engine.
 *
 * Privacy: photos are held in memory for the duration of the request only.
 * Nothing is written to disk or logged, and the response is never cached.
 */
import { buildPlan } from "@/lib/rulesEngine";
import type { AnalyzeResponse, ApiError, VisionResult } from "@/lib/types";
import {
  RequestError,
  SYSTEM_PROMPT,
  TOOL,
  intakeForPrompt,
  parseAnalyzeRequest,
  sanitizeVision,
  type ParsedImage,
} from "@/lib/vision";

export const maxDuration = 60;

const API_URL = "https://api.anthropic.com/v1/messages";
const DEFAULT_MODEL = "claude-sonnet-5-6";
const MAX_BODY_BYTES = 4_200_000; // stays under Vercel's 4.5 MB request limit

const NO_STORE = { "Cache-Control": "no-store" };

function fail(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } } satisfies ApiError, {
    status,
    headers: NO_STORE,
  });
}

// Best-effort limiter. Serverless instances do not share memory, so put a
// real limiter (Vercel Firewall, Upstash, Cloudflare) in front for production.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 6;
const hits = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5_000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

const MOCK_VISION: VisionResult = {
  image_quality: { usable: true, issues: [] },
  visible_traits: {
    oil_sheen: "moderate",
    visible_redness: "low",
    uneven_tone_spots: "moderate",
    surface_texture: "low",
    visible_blemishes: "low",
  },
  medical_escalation_flag: false,
  escalation_reason: null,
  observational_summary: "Signs consistent with mild uneven tone and T-zone oil sheen.",
};

async function callClaude(
  apiKey: string,
  images: ParsedImage[],
  intakeText: string,
): Promise<unknown> {
  const content: unknown[] = [];
  for (const img of images) {
    content.push({ type: "text", text: `Photo: ${img.view === "front" ? "front" : `${img.view} profile`}` });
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
      max_tokens: 700,
      system: SYSTEM_PROMPT,
      tools: [TOOL],
      tool_choice: { type: "tool", name: TOOL.name },
      messages: [{ role: "user", content }],
    }),
    signal: AbortSignal.timeout(50_000),
  });

  if (!res.ok) {
    // Log status only. Never log the request body: it contains photos.
    console.error(`[analyze] Claude API returned ${res.status}`);
    throw new RequestError(
      res.status === 429 || res.status === 529 ? "upstream_busy" : "upstream_error",
      res.status === 429 || res.status === 529
        ? "The analysis service is busy. Please try again in a minute."
        : "The analysis service could not process the photos.",
      502,
    );
  }
  const data = (await res.json()) as { content?: { type: string; name?: string; input?: unknown }[] };
  const block = data.content?.find((b) => b.type === "tool_use" && b.name === TOOL.name);
  if (!block) {
    throw new RequestError(
      "upstream_declined",
      "The photos could not be assessed. You can retake them or continue with answers only.",
      502,
    );
  }
  return block.input;
}

export async function POST(request: Request) {
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    if (rateLimited(ip)) {
      return fail(429, "rate_limited", "Too many scans in a short time. Please wait a minute.");
    }
    if (!request.headers.get("content-type")?.includes("application/json")) {
      return fail(415, "bad_content_type", "Send JSON.");
    }
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return fail(413, "payload_too_large", "The photos are too large. Please retake them.");
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return fail(400, "bad_json", "The request was not valid JSON.");
    }

    const { intake, region, images } = parseAnalyzeRequest(body);

    let vision: VisionResult;
    let mock = false;
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (process.env.DERMATRIAGE_MOCK === "1" && process.env.VERCEL_ENV !== "production") {
      vision = MOCK_VISION;
      mock = true;
    } else if (!apiKey) {
      return fail(
        503,
        "not_configured",
        "Photo analysis is not configured on this server. You can continue with answers only.",
      );
    } else {
      const raw = await callClaude(apiKey, images, intakeForPrompt(intake));
      try {
        vision = sanitizeVision(raw);
      } catch {
        return fail(502, "bad_upstream_output", "The analysis came back in an unexpected format. Please try again.");
      }
    }

    const plan =
      vision.image_quality.usable && vision.visible_traits
        ? buildPlan(intake, vision.visible_traits, region, vision)
        : intake.redFlags.length > 0
          ? buildPlan(intake, null, region) // red flags escalate even without usable photos
          : null;

    const payload: AnalyzeResponse = { vision, plan, ...(mock ? { mock: true } : {}) };
    return Response.json(payload, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof RequestError) return fail(err.status, err.code, err.message);
    if (err instanceof Error && err.name === "TimeoutError") {
      return fail(504, "timeout", "The analysis took too long. Please try again.");
    }
    console.error("[analyze] unexpected error");
    return fail(500, "internal", "Something went wrong. Please try again.");
  }
}
