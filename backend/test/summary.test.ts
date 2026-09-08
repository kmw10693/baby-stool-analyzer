import { loadConfig, type Config } from "../src/config.js";
import type { AnalyzeContext } from "../src/domain/schema.js";
import { evaluate } from "../src/safety/rules.js";
import { buildOutcome, DISCLAIMER } from "../src/safety/summary.js";
import { makeAssessment } from "./fixtures.js";

const config: Config = loadConfig({ ...process.env, ENGINE: "mock" });
const ctx: AnalyzeContext = { locale: "ko" };

function outcomeFor(a = makeAssessment(), c = ctx) {
  const assessment = a;
  return buildOutcome({ assessment, evaluation: evaluate(assessment, c, config) });
}

describe("buildOutcome", () => {
  it("never claims the baby is healthy or normal", () => {
    for (const a of [
      makeAssessment(),
      makeAssessment({ color: "green" }),
      makeAssessment({ consistency: "watery" }),
      makeAssessment({ color: "white_or_pale" }),
    ]) {
      const o = outcomeFor(a);
      expect(o.spokenSummary).not.toMatch(/정상|건강/);
      expect(o.detailedSummary).not.toMatch(/정상|건강/);
    }
  });

  it("always ends the spoken summary with the not-a-diagnosis line", () => {
    expect(outcomeFor().spokenSummary).toContain("이 안내는 진단이 아닙니다.");
  });

  it("includes the full disclaimer in the detailed summary", () => {
    expect(outcomeFor().detailedSummary).toContain(DISCLAIMER);
  });

  it("info case describes the stool and reports no danger signs", () => {
    const o = outcomeFor();
    expect(o.severity).toBe("info");
    expect(o.spokenSummary).toContain("노란색 변");
    expect(o.spokenSummary).toContain("특별한 위험 신호는 보이지 않습니다.");
  });

  it("call_doctor case tells the parent to contact the paediatrician", () => {
    const o = outcomeFor(makeAssessment({ color: "white_or_pale" }));
    expect(o.severity).toBe("call_doctor");
    expect(o.spokenSummary).toContain("소아과에 연락");
    expect(o.nextSteps.join(" ")).toContain("소아과에 전화");
  });

  it("urgent case mentions the emergency room", () => {
    const o = outcomeFor(
      makeAssessment({
        findings: ["visible_red_blood"],
        approxAmount: "large",
      }),
    );
    expect(o.severity).toBe("urgent");
    expect(o.spokenSummary).toContain("응급실");
  });

  it("retake case leads with re-shoot guidance but still surfaces a danger sign", () => {
    const o = outcomeFor(
      makeAssessment({
        color: "white_or_pale",
        imageQuality: "poor",
        modelConfidence: 0.3,
      }),
    );
    expect(o.needsRetake).toBe(true);
    expect(o.spokenSummary).toContain("다시 촬영");
    expect(o.spokenSummary).toContain("소아과");
    expect(o.severity).toBe("call_doctor");
  });
});
