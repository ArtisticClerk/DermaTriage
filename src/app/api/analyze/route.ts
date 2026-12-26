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
import { askClaude } from "@/lib/claude";
import { buildPlan } from "@/lib/rulesEngine";
import type { AnalyzeResponse, ApiError, VisionResult } from "@/lib/types";
import {
  RequestError,
  intakeForPrompt,
  parseAnalyzeRequest,
  sanitizeVision,
} from "@/lib/vision";

export const maxDuration = 60;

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
  zones: [
    { zone: "forehead", assessed: true, traits: { oil_sheen: "high", visible_redness: "none", uneven_tone_spots: "none", surface_texture: "low", visible_blemishes: "none" }, note: "Shine across the centre, with slight texture near the hairline." },
    { zone: "eye_area", assessed: true, traits: { oil_sheen: "none", visible_redness: "none", uneven_tone_spots: "low", surface_texture: "none", visible_blemishes: "none" }, note: "Slightly darker skin under both eyes." },
    { zone: "nose", assessed: true, traits: { oil_sheen: "moderate", visible_redness: "none", uneven_tone_spots: "none", surface_texture: "low", visible_blemishes: "none" }, note: "Shine and visible pores on the tip." },
    { zone: "left_cheek", assessed: true, traits: { oil_sheen: "none", visible_redness: "none", uneven_tone_spots: "moderate", surface_texture: "none", visible_blemishes: "low" }, note: "A few small dark marks near the jaw." },
    { zone: "right_cheek", assessed: true, traits: { oil_sheen: "none", visible_redness: "low", uneven_tone_spots: "moderate", surface_texture: "none", visible_blemishes: "none" }, note: "Scattered dark marks and slight redness." },
    { zone: "mouth_chin", assessed: true, traits: { oil_sheen: "low", visible_redness: "none", uneven_tone_spots: "none", surface_texture: "none", visible_blemishes: "low" }, note: "A few small spots on the chin." },
  ],
  medical_findings: [],
};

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

    const { intake, region, lang, images } = parseAnalyzeRequest(body);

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
      const { raw } = await askClaude(
        apiKey,
        images.map((i) => ({ ...i, label: i.view === "front" ? "front" : `${i.view} profile` })),
        intakeForPrompt(intake, lang),
      );
      try {
        vision = sanitizeVision(raw, lang);
      } catch {
        return fail(502, "bad_upstream_output", "The analysis came back in an unexpected format. Please try again.");
      }
    }

    const plan =
      vision.image_quality.usable && vision.visible_traits
        ? buildPlan(intake, vision.visible_traits, region, vision, lang)
        : intake.redFlags.length > 0
          ? buildPlan(intake, null, region, undefined, lang) // red flags escalate even without usable photos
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
