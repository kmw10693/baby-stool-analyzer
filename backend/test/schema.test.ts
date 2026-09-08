import {
  AnalyzeRequestSchema,
  AssessmentSchema,
  normalizeAssessment,
} from "../src/domain/schema.js";
import { makeAssessment, PNG_1X1_DATA_URL } from "./fixtures.js";

describe("AnalyzeRequestSchema", () => {
  it("accepts a minimal request and defaults the locale to ko", () => {
    const r = AnalyzeRequestSchema.parse({ image: PNG_1X1_DATA_URL });
    expect(r.context.locale).toBe("ko");
  });

  it("accepts context fields", () => {
    const r = AnalyzeRequestSchema.parse({
      image: "abc",
      context: { babyAgeDays: 10, feeding: "breast_milk", note: "3일째" },
    });
    expect(r.context.babyAgeDays).toBe(10);
    expect(r.context.feeding).toBe("breast_milk");
  });

  it("rejects an empty image", () => {
    expect(AnalyzeRequestSchema.safeParse({ image: "" }).success).toBe(false);
  });

  it("rejects an unknown feeding value", () => {
    expect(
      AnalyzeRequestSchema.safeParse({
        image: "abc",
        context: { feeding: "juice" },
      }).success,
    ).toBe(false);
  });

  it("rejects unknown top-level keys", () => {
    expect(
      AnalyzeRequestSchema.safeParse({ image: "abc", foo: 1 }).success,
    ).toBe(false);
  });
});

describe("AssessmentSchema", () => {
  it("accepts a well-formed assessment", () => {
    expect(AssessmentSchema.safeParse(makeAssessment()).success).toBe(true);
  });

  it("rejects an out-of-vocabulary colour", () => {
    expect(
      AssessmentSchema.safeParse(makeAssessment({ color: "purple" as never }))
        .success,
    ).toBe(false);
  });

  it("rejects confidence outside 0..1", () => {
    expect(
      AssessmentSchema.safeParse(makeAssessment({ modelConfidence: 1.4 }))
        .success,
    ).toBe(false);
  });
});

describe("normalizeAssessment", () => {
  it("drops 'none' when other findings are present", () => {
    const a = normalizeAssessment(
      makeAssessment({ findings: ["none", "mucus", "mucus"] }),
    );
    expect(a.findings).toEqual(["mucus"]);
  });

  it("falls back to ['none'] for an empty findings array", () => {
    expect(normalizeAssessment(makeAssessment({ findings: [] })).findings).toEqual(
      ["none"],
    );
  });
});
