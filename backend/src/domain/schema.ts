import { z } from "zod";
import {
  AMOUNTS,
  CONSISTENCIES,
  FEEDINGS,
  FINDINGS,
  IMAGE_QUALITIES,
  LOCALES,
  PHOTO_ISSUES,
  STOOL_COLORS,
} from "./types.js";

/**
 * Structured output the vision model must return. It DESCRIBES only — no
 * advice, no diagnosis, no reassurance. All medical guidance is added
 * afterwards by the deterministic safety layer (src/safety/*).
 */
export const AssessmentSchema = z
  .object({
    stoolPresent: z
      .boolean()
      .describe("Whether any stool is actually visible in the photo."),
    imageQuality: z
      .enum(IMAGE_QUALITIES)
      .describe(
        "Usability of the photo for judging colour and texture. 'poor' if dim, blurry, strongly colour-tinted, over-exposed, or the stool is mostly hidden.",
      ),
    imageQualityNotes: z
      .string()
      .describe(
        "Short note on any lighting/focus/framing/colour-cast problem. Empty string if none.",
      ),
    photoIssues: z
      .array(z.enum(PHOTO_ISSUES))
      .default([])
      .describe(
        "Every photo problem that makes the stool hard to judge. Empty array if none.",
      ),
    color: z
      .enum(STOOL_COLORS)
      .describe(
        "Single closest primary colour. Never round black, bright_red, dark_red, white_or_pale, or gray to a neighbouring colour — look carefully before choosing one of these or ruling them out.",
      ),
    colorDescription: z
      .string()
      .describe("Free-text description of the colour(s) seen, including range and variation."),
    consistency: z.enum(CONSISTENCIES),
    consistencyDescription: z.string(),
    findings: z
      .array(z.enum(FINDINGS))
      .describe(
        'All notable findings. Use ["none"] if there are none. "black_tarry_appearance" only when the stool looks black AND sticky/tar-like. "visible_red_blood" for red streaks, flecks, spots, or red jelly-like material.',
      ),
    approxAmount: z.enum(AMOUNTS),
    objectiveDescription: z
      .string()
      .describe(
        "1-3 sentences describing only what is visibly present. No advice, no diagnosis, no reassurance.",
      ),
    modelConfidence: z
      .number()
      .min(0)
      .max(1)
      .describe("Overall confidence in this assessment, 0 to 1."),
    uncertaintyNotes: z
      .string()
      .describe("What you are unsure about and why. Empty string if fully confident."),
  })
  .strict();

export type Assessment = z.infer<typeof AssessmentSchema>;

export const AnalyzeContextSchema = z
  .object({
    babyAgeDays: z.coerce.number().int().min(0).max(2000).optional(),
    feeding: z.enum(FEEDINGS).optional(),
    locale: z.enum(LOCALES).default("ko"),
    note: z.string().max(500).optional(),
  })
  .strict();

export type AnalyzeContext = z.infer<typeof AnalyzeContextSchema>;

export const AnalyzeRequestSchema = z
  .object({
    // base64 (optionally a data: URL). JPEG / PNG / WebP.
    image: z.string().min(1),
    mimeType: z
      .enum(["image/jpeg", "image/png", "image/webp"])
      .optional(),
    context: AnalyzeContextSchema.default({ locale: "ko" }),
  })
  .strict();

export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

/**
 * Coerce a raw model assessment into a clean shape:
 * dedupe findings and normalise the "none" sentinel.
 */
export function normalizeAssessment(a: Assessment): Assessment {
  let findings = Array.from(new Set(a.findings));
  if (findings.length === 0) findings = ["none"];
  if (findings.length > 1) findings = findings.filter((f) => f !== "none");
  return { ...a, findings };
}
