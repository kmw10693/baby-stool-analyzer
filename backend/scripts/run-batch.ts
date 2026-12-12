/** Run the pipeline over a labelled folder and print a comparison table. */
import { readFileSync } from "node:fs";
import { loadConfig } from "../src/config.js";
import { AnalyzeContextSchema } from "../src/domain/schema.js";
import { createEngine } from "../src/engine/index.js";
import { runAnalysis } from "../src/pipeline.js";

const dir = process.argv[2]!;
const manifest = JSON.parse(readFileSync(`${dir}/manifest.json`, "utf8")) as
  { order: number; headline: string }[];
const config = loadConfig(process.env);
const engine = await createEngine(config);
const ageDays = process.argv[3] ? Number(process.argv[3]) : undefined;
const context = AnalyzeContextSchema.parse({
  locale: "ko",
  ...(ageDays === undefined ? {} : { babyAgeDays: ageDays }),
});

const rows: string[][] = [];
for (const s of manifest) {
  if (s.order >= 12) continue;
  const p = `${dir}/s${String(s.order).padStart(2, "0")}.jpg`;
  try {
    const r = await runAnalysis({
      imageBuffer: readFileSync(p), context, engine, config,
    });
    const a = r.assessment;
    rows.push([
      String(s.order), s.headline.slice(0, 38),
      a.stoolPresent ? "Y" : "N", a.color, a.consistency,
      a.findings.join("+"), r.severity, r.needsRetake ? "RETAKE" : "-",
      a.modelConfidence.toFixed(2), a.imageQuality,
    ]);
    console.error(`[${s.order}] ${s.headline} -> ${a.color}/${a.consistency} sev=${r.severity} conf=${a.modelConfidence}`);
    console.error(`     음성: ${r.spokenSummary}\n`);
  } catch (e) {
    rows.push([String(s.order), s.headline.slice(0, 38), "ERR", String(e).slice(0, 40), "", "", "", "", "", ""]);
    console.error(`[${s.order}] FAILED: ${e}`);
  }
}

const head = ["#", "label (truth)", "stool", "color", "consistency", "findings", "severity", "retake", "conf", "quality"];
const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
const line = (r: string[]) => r.map((c, i) => (c ?? "").padEnd(w[i]!)).join("  ");
console.log("\n" + line(head));
console.log(w.map((n) => "-".repeat(n)).join("  "));
for (const r of rows) console.log(line(r));
