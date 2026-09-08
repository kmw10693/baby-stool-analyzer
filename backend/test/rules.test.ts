import { loadConfig, type Config } from "../src/config.js";
import type { AnalyzeContext } from "../src/domain/schema.js";
import { evaluate } from "../src/safety/rules.js";
import { makeAssessment } from "./fixtures.js";

const config: Config = loadConfig({ ...process.env, ENGINE: "mock" });
const ctx = (o: Partial<AnalyzeContext> = {}): AnalyzeContext => ({
  locale: "ko",
  ...o,
});

describe("evaluate", () => {
  it("normal mustard-yellow seedy stool -> info, no retake", () => {
    const e = evaluate(makeAssessment(), ctx(), config);
    expect(e.severity).toBe("info");
    expect(e.needsRetake).toBe(false);
  });

  it("pale / clay stool -> call_doctor", () => {
    const e = evaluate(
      makeAssessment({ color: "white_or_pale" }),
      ctx(),
      config,
    );
    expect(e.severity).toBe("call_doctor");
    expect(e.hits.map((h) => h.id)).toContain("pale_stool");
  });

  it("gray stool -> call_doctor", () => {
    expect(
      evaluate(makeAssessment({ color: "gray" }), ctx(), config).severity,
    ).toBe("call_doctor");
  });

  it("visible red blood -> call_doctor", () => {
    const e = evaluate(
      makeAssessment({ findings: ["visible_red_blood"] }),
      ctx(),
      config,
    );
    expect(e.severity).toBe("call_doctor");
  });

  it("large amount of visible blood -> urgent", () => {
    const e = evaluate(
      makeAssessment({ findings: ["visible_red_blood"], approxAmount: "large" }),
      ctx(),
      config,
    );
    expect(e.severity).toBe("urgent");
  });

  it("black tarry appearance -> at least call_doctor", () => {
    const e = evaluate(
      makeAssessment({
        color: "black",
        findings: ["black_tarry_appearance"],
        approxAmount: "small",
      }),
      ctx(),
      config,
    );
    expect(e.severity).toBe("call_doctor");
  });

  it("black tarry + moderate/large amount -> urgent", () => {
    const e = evaluate(
      makeAssessment({
        color: "black",
        findings: ["black_tarry_appearance"],
        approxAmount: "moderate",
      }),
      ctx(),
      config,
    );
    expect(e.severity).toBe("urgent");
  });

  it("plain black stool at 2 days old -> info (meconium context)", () => {
    const e = evaluate(
      makeAssessment({ color: "black", consistency: "pasty" }),
      ctx({ babyAgeDays: 2 }),
      config,
    );
    expect(e.severity).toBe("info");
    expect(e.hits.map((h) => h.id)).toContain("black_meconium_context");
  });

  it("plain black stool at 40 days old -> monitor", () => {
    const e = evaluate(
      makeAssessment({ color: "black", consistency: "pasty" }),
      ctx({ babyAgeDays: 40 }),
      config,
    );
    expect(e.severity).toBe("monitor");
  });

  it("plain black stool, age unknown -> monitor (no meconium assumption)", () => {
    const e = evaluate(
      makeAssessment({ color: "black", consistency: "pasty" }),
      ctx(),
      config,
    );
    expect(e.severity).toBe("monitor");
  });

  it("watery stool -> monitor", () => {
    expect(
      evaluate(makeAssessment({ consistency: "watery" }), ctx(), config)
        .severity,
    ).toBe("monitor");
  });

  it("mucus -> monitor", () => {
    expect(
      evaluate(makeAssessment({ findings: ["mucus"] }), ctx(), config).severity,
    ).toBe("monitor");
  });

  it("hard pebbles -> monitor", () => {
    expect(
      evaluate(makeAssessment({ consistency: "pebbles" }), ctx(), config)
        .severity,
    ).toBe("monitor");
  });

  it("green stool -> info only", () => {
    const e = evaluate(makeAssessment({ color: "green" }), ctx(), config);
    expect(e.severity).toBe("info");
    expect(e.hits.map((h) => h.id)).toContain("green_stool");
  });

  it("poor image quality -> needsRetake", () => {
    const e = evaluate(
      makeAssessment({ imageQuality: "poor" }),
      ctx(),
      config,
    );
    expect(e.needsRetake).toBe(true);
  });

  it("low model confidence -> needsRetake", () => {
    const e = evaluate(
      makeAssessment({ modelConfidence: 0.2 }),
      ctx(),
      config,
    );
    expect(e.needsRetake).toBe(true);
  });

  it("no stool present -> needsRetake", () => {
    const e = evaluate(
      makeAssessment({ stoolPresent: false }),
      ctx(),
      config,
    );
    expect(e.needsRetake).toBe(true);
  });

  it("danger sign still escalates even when the image needs a retake", () => {
    const e = evaluate(
      makeAssessment({
        color: "white_or_pale",
        imageQuality: "poor",
        modelConfidence: 0.3,
      }),
      ctx(),
      config,
    );
    expect(e.needsRetake).toBe(true);
    expect(e.severity).toBe("call_doctor");
  });
});
