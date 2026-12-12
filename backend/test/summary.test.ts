import { loadConfig, type Config } from "../src/config.js";
import type { AnalyzeContext } from "../src/domain/schema.js";
import { evaluate } from "../src/safety/rules.js";
import { buildOutcome, subjectParticle, DISCLAIMER } from "../src/safety/summary.js";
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
    expect(o.spokenSummary).toContain("소아과에 전화");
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

describe("unreadable photo must not reassure", () => {
  // Regression: an unassessable photo used to come back as
  // "판정: 특이 소견 없음" plus "특별히 하실 일은 없습니다" — false
  // reassurance for a parent who cannot check the photo themselves.
  const unreadable = makeAssessment({
    stoolPresent: false,
    imageQuality: "poor",
    imageQualityNotes: "화면 전체가 고른 황갈색입니다.",
    color: "unknown",
    consistency: "unknown",
    approxAmount: "unknown",
    modelConfidence: 0.1,
    uncertaintyNotes: "이 사진만으로는 아무것도 평가할 수 없습니다.",
  });

  it("marks the verdict as undeterminable, not 'no findings'", () => {
    const o = outcomeFor(unreadable);
    expect(o.needsRetake).toBe(true);
    expect(o.detailedSummary).toContain("판정: 판단 불가");
    expect(o.detailedSummary).not.toContain("판정: 특이 소견 없음");
  });

  it("offers no 'nothing to do' advice", () => {
    const o = outcomeFor(unreadable);
    expect(o.nextSteps).toHaveLength(1);
    expect(o.nextSteps[0]).toContain("다시 촬영");
    expect(o.detailedSummary).not.toMatch(/특별히 하실 일은 없습니다/);
    expect(o.spokenSummary).not.toMatch(/특별히 하실 일은 없습니다/);
  });

  it("still escalates when a danger sign was seen despite the bad photo", () => {
    const o = outcomeFor(
      makeAssessment({
        imageQuality: "poor",
        modelConfidence: 0.1,
        color: "bright_red",
        findings: ["visible_red_blood"],
      }),
    );
    expect(o.needsRetake).toBe(true);
    // The danger label must survive — a bad photo is not a reason to wait.
    expect(o.detailedSummary).not.toContain("판정: 판단 불가");
    expect(o.nextSteps.length).toBeGreaterThan(1);
  });
});

describe("spoken order: verdict and action first", () => {
  it("urgent leads with the action, before the description", () => {
    const o = outcomeFor(
      makeAssessment({ findings: ["visible_red_blood"], approxAmount: "large" }),
    );
    expect(o.spokenSummary.startsWith("즉시 진료가 필요합니다.")).toBe(true);
    expect(o.spokenSummary.indexOf("119")).toBeLessThan(
      o.spokenSummary.indexOf("변입니다"),
    );
    // the urgent blood message must not soften to "소아과의 확인"
    expect(o.spokenSummary).not.toContain("소아과의 확인이 필요합니다");
  });

  it("call_doctor leads with the time frame", () => {
    const o = outcomeFor(makeAssessment({ color: "white_or_pale" }));
    expect(o.spokenSummary.startsWith("소아과 연락을 권합니다. 오늘 중으로")).toBe(true);
  });

  it("never reads the literal 이(가) for Hangul labels", () => {
    for (const findings of [
      ["visible_red_blood"],
      ["mucus"],
      ["foam"],
      ["undigested_food"],
      ["black_tarry_appearance"],
    ] as const) {
      const o = outcomeFor(makeAssessment({ findings: [...findings] }));
      expect(o.spokenSummary).not.toContain("이(가)");
    }
  });
});

describe("subjectParticle", () => {
  it("picks 이 after a final consonant and 가 after a vowel", () => {
    expect(subjectParticle("거품")).toBe("이");
    expect(subjectParticle("붉은 피로 보이는 것")).toBe("이");
    expect(subjectParticle("점액(콧물 같은 끈적임)")).toBe("이");
    expect(subjectParticle("소화되지 않은 음식물")).toBe("이");
    expect(subjectParticle("타르 같은 피부")).toBe("가");
    expect(subjectParticle("ABC")).toBe("이(가)");
  });
});

describe("retake advice names the actual problem", () => {
  it("no diaper in frame -> aim, not lighting", () => {
    const o = outcomeFor(
      makeAssessment({
        stoolPresent: false,
        color: "unknown",
        consistency: "unknown",
        modelConfidence: 0.95,
      }),
    );
    expect(o.spokenSummary.startsWith("판단할 수 없습니다.")).toBe(true);
    expect(o.spokenSummary).toContain("기저귀나 변이 보이지 않습니다");
    expect(o.spokenSummary).not.toContain("밝은 곳");
    expect(o.detailedSummary).not.toContain("분석 신뢰도");
  });

  it("dark and blurry -> both fixes, in order", () => {
    const o = outcomeFor(
      makeAssessment({
        imageQuality: "poor",
        photoIssues: ["too_dark", "blurry"],
        color: "unknown",
        consistency: "unknown",
        modelConfidence: 0.2,
      }),
    );
    expect(o.spokenSummary).toContain("너무 어둡습니다");
    expect(o.spokenSummary).toContain("흔들렸습니다");
  });

  it("detail lines use noun forms and mention the retake only once", () => {
    const o = outcomeFor(
      makeAssessment({
        stoolPresent: false,
        color: "unknown",
        consistency: "unknown",
        modelConfidence: 0.95,
      }),
    );
    expect(o.detailedSummary).toContain("묽기: 판단하기 어려움");
    expect(o.detailedSummary).not.toContain("묽기: 묽기를");
    expect(o.detailedSummary.match(/보이지 않습니다\. 휴대폰을/g)).toHaveLength(1);
  });
});

describe("no double-telling", () => {
  it("a finding explained by its rule is not also listed in the description", () => {
    const o = outcomeFor(makeAssessment({ findings: ["visible_red_blood"] }));
    expect(o.spokenSummary.match(/붉은 피로 보이는 것/g)).toHaveLength(1);
  });

  it("a finding without its own rule is still described", () => {
    const o = outcomeFor(makeAssessment({ findings: ["foam"], consistency: "watery" }));
    expect(o.spokenSummary).toContain("거품이 있습니다");
  });
});

