import type { Config } from "./config.js";
import {
  normalizeAssessment,
  type AnalyzeContext,
  type Assessment,
} from "./domain/schema.js";
import type { Severity } from "./domain/types.js";
import type { AnalysisEngine } from "./engine/index.js";
import { preprocessImage } from "./image/preprocess.js";
import { evaluate, type RuleHit } from "./safety/rules.js";
import { buildOutcome } from "./safety/summary.js";

export interface AnalyzeResult {
  schemaVersion: "1.0";
  engine: { name: string; model: string | null };
  image: { width: number; height: number; whiteBalanceApplied: boolean };
  assessment: Assessment;
  severity: Severity;
  needsRetake: boolean;
  triggeredRules: RuleHit[];
  spokenSummary: string;
  detailedSummary: string;
  nextSteps: string[];
  disclaimer: string;
}

export async function runAnalysis(params: {
  imageBuffer: Buffer;
  context: AnalyzeContext;
  engine: AnalysisEngine;
  config: Config;
}): Promise<AnalyzeResult> {
  const { imageBuffer, context, engine, config } = params;

  const pre = await preprocessImage(imageBuffer, {
    maxDimension: config.MAX_IMAGE_DIMENSION,
    whiteBalance: config.WHITE_BALANCE === "on",
  });

  const raw = await engine.analyze({
    imageBase64: pre.base64,
    mediaType: "image/jpeg",
    context,
  });
  const assessment = normalizeAssessment(raw);

  const evaluation = evaluate(assessment, context, config);
  const outcome = buildOutcome({ assessment, evaluation });

  return {
    schemaVersion: "1.0",
    engine: { name: engine.name, model: engine.model ?? null },
    image: {
      width: pre.width,
      height: pre.height,
      whiteBalanceApplied: pre.whiteBalanceApplied,
    },
    assessment,
    severity: outcome.severity,
    needsRetake: outcome.needsRetake,
    triggeredRules: outcome.triggeredRules,
    spokenSummary: outcome.spokenSummary,
    detailedSummary: outcome.detailedSummary,
    nextSteps: outcome.nextSteps,
    disclaimer: outcome.disclaimer,
  };
}
