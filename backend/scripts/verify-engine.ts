/**
 * Run the real analysis pipeline against a local image file and print
 * everything the API would return.
 *
 *   npx tsx scripts/verify-engine.ts <image-path> [--age-days 180] [--feeding formula]
 *
 * Needs ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN) in the environment or in
 * backend/.env. Add --mock to exercise the plumbing without an API call.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { loadConfig } from "../src/config.js";
import { AnalyzeContextSchema } from "../src/domain/schema.js";
import { createEngine } from "../src/engine/index.js";
import { runAnalysis } from "../src/pipeline.js";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main() {
  const imagePath = process.argv[2];
  if (!imagePath || imagePath.startsWith("--")) {
    console.error(
      "usage: npx tsx scripts/verify-engine.ts <image-path> [--age-days N] [--feeding breast_milk|formula|mixed] [--note TEXT] [--mock]",
    );
    process.exit(2);
  }

  const env = { ...process.env };
  if (process.argv.includes("--mock")) env.ENGINE = "mock";
  const config = loadConfig(env);

  if (config.engine === "claude" && !env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN) {
    console.error(
      "ENGINE=claude but no ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN found.\n" +
        "Set it in backend/.env, or pass --mock to test the plumbing only.",
    );
    process.exit(2);
  }

  const imageBuffer = readFileSync(imagePath);
  const context = AnalyzeContextSchema.parse({
    ...(arg("age-days") ? { babyAgeDays: Number(arg("age-days")) } : {}),
    ...(arg("feeding") ? { feeding: arg("feeding") } : {}),
    ...(arg("note") ? { note: arg("note") } : {}),
    locale: "ko",
  });

  console.error(
    `[verify] ${basename(imagePath)} (${(imageBuffer.length / 1024).toFixed(0)} KB) ` +
      `· engine=${config.engine} · model=${config.ANALYSIS_MODEL} ` +
      `· maxTokens=${config.ANALYSIS_MAX_TOKENS} · whiteBalance=${config.WHITE_BALANCE}`,
  );

  const started = Date.now();
  const engine = await createEngine(config);
  const result = await runAnalysis({ imageBuffer, context, engine, config });
  const elapsed = Date.now() - started;

  console.log(JSON.stringify(result, null, 2));

  console.error(`\n[verify] ${elapsed} ms`);
  console.error(`[verify] severity=${result.severity} needsRetake=${result.needsRetake}`);
  console.error(`[verify] confidence=${result.assessment.modelConfidence}`);
  console.error(`[verify] image=${result.image.width}x${result.image.height}`);
  console.error(`\n[음성용]\n${result.spokenSummary}`);
  console.error(`\n[상세]\n${result.detailedSummary}`);
  if (result.nextSteps.length) {
    console.error(`\n[다음 단계]\n${result.nextSteps.map((s) => `- ${s}`).join("\n")}`);
  }
}

main().catch((err) => {
  console.error("\n[verify] FAILED");
  console.error(err);
  process.exit(1);
});
