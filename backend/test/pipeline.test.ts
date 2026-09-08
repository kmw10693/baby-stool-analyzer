import { loadConfig, type Config } from "../src/config.js";
import { MockEngine } from "../src/engine/mock.js";
import { runAnalysis } from "../src/pipeline.js";
import { PNG_1X1_BUFFER } from "./fixtures.js";

const config: Config = loadConfig({ ...process.env, ENGINE: "mock" });
const engine = new MockEngine();

function analyze(note?: string) {
  return runAnalysis({
    imageBuffer: PNG_1X1_BUFFER,
    context: { locale: "ko", note },
    engine,
    config,
  });
}

describe("runAnalysis (mock engine, full pipeline)", () => {
  it("default photo -> info", async () => {
    const r = await analyze();
    expect(r.severity).toBe("info");
    expect(r.engine.name).toBe("mock");
    expect(r.spokenSummary.length).toBeGreaterThan(0);
    expect(r.detailedSummary.length).toBeGreaterThan(0);
  });

  it("caregiver note 'white' -> pale-stool call_doctor path", async () => {
    const r = await analyze("변이 흰색이에요");
    expect(r.severity).toBe("call_doctor");
    expect(r.triggeredRules.map((x) => x.id)).toContain("pale_stool");
  });

  it("caregiver note 'blood' -> call_doctor path", async () => {
    const r = await analyze("피가 보여요");
    expect(r.severity).toBe("call_doctor");
  });

  it("caregiver note 'blurry' -> needsRetake", async () => {
    const r = await analyze("사진이 흐림");
    expect(r.needsRetake).toBe(true);
  });

  it("result shape carries schemaVersion and normalized findings", async () => {
    const r = await analyze();
    expect(r.schemaVersion).toBe("1.0");
    expect(Array.isArray(r.assessment.findings)).toBe(true);
  });
});
