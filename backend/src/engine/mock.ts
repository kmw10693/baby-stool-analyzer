import type { Assessment } from "../domain/schema.js";
import type { AnalysisEngine, EngineInput } from "./index.js";

/**
 * Deterministic fake engine. Needs no API key. The caregiver note (or the
 * `context.note` field) is scanned for keywords so the whole pipeline and the
 * mobile app can be exercised against every severity path.
 */
export class MockEngine implements AnalysisEngine {
  readonly name = "mock";
  readonly model = undefined;

  async analyze(input: EngineInput): Promise<Assessment> {
    const note = (input.context.note ?? "").toLowerCase();
    const has = (...ks: string[]) => ks.some((k) => note.includes(k));

    if (has("white", "pale", "clay", "흰", "회백", "점토")) {
      return base({
        color: "white_or_pale",
        colorDescription: "전체적으로 흰색에 가까운 회백색.",
        consistency: "pasty",
        consistencyDescription: "된 반죽 같은 질감.",
        objectiveDescription:
          "기저귀 전체에 흰색에 가까운 회백색 변이 보입니다. 다른 색조는 거의 없습니다.",
      });
    }
    if (has("blood", "red", "피", "혈")) {
      return base({
        color: "brown",
        colorDescription: "갈색 바탕에 선명한 붉은 줄무늬.",
        consistency: "mushy",
        consistencyDescription: "죽처럼 무른 편.",
        findings: ["visible_red_blood"],
        objectiveDescription:
          "갈색 변에 선명한 붉은색 줄무늬가 여러 개 섞여 있습니다.",
      });
    }
    if (has("black", "tar", "검", "타르")) {
      return base({
        color: "black",
        colorDescription: "전체적으로 검은색, 부분적으로 광택.",
        consistency: "pasty",
        consistencyDescription: "끈적하고 된 편.",
        findings: ["black_tarry_appearance"],
        approxAmount: "moderate",
        objectiveDescription:
          "검고 끈적해 보이는 변이 기저귀 가운데에 보입니다. 표면에 광택이 있습니다.",
      });
    }
    if (has("water", "diarrhea", "물", "설사")) {
      return base({
        color: "yellow",
        colorDescription: "노란색, 옅음.",
        consistency: "watery",
        consistencyDescription: "물처럼 흐르고 기저귀에 넓게 퍼짐.",
        approxAmount: "large",
        objectiveDescription:
          "옅은 노란색 액체가 기저귀 전체에 넓게 퍼져 있고 고형 성분은 거의 없습니다.",
      });
    }
    if (has("blur", "dark", "unclear", "흐림", "어두")) {
      return base({
        stoolPresent: false,
        imageQuality: "poor",
        imageQualityNotes: "사진이 어둡고 초점이 흐립니다.",
        photoIssues: ["too_dark", "blurry"],
        color: "unknown",
        colorDescription: "빛이 부족해 색을 판단하기 어렵습니다.",
        consistency: "unknown",
        consistencyDescription: "형체를 알아보기 어렵습니다.",
        objectiveDescription:
          "사진이 전반적으로 어둡고 흐려 기저귀 내용물을 분명히 알아보기 어렵습니다.",
        modelConfidence: 0.2,
        uncertaintyNotes: "조명과 초점이 부족해 대부분의 항목을 확신할 수 없습니다.",
      });
    }
    if (has("green", "녹색", "초록")) {
      return base({
        color: "green",
        colorDescription: "짙은 녹색.",
        consistency: "mushy",
        objectiveDescription: "짙은 녹색의 무른 변이 기저귀 가운데에 보입니다.",
      });
    }

    // default: mustard-yellow, seedy, unremarkable
    return base({});
  }
}

function base(overrides: Partial<Assessment>): Assessment {
  return {
    stoolPresent: true,
    imageQuality: "good",
    imageQualityNotes: "",
    photoIssues: [],
    color: "yellow",
    colorDescription: "겨자색에 가까운 노란색.",
    consistency: "seedy",
    consistencyDescription: "알갱이(씨앗) 같은 것이 섞인 무른 질감.",
    findings: ["none"],
    approxAmount: "moderate",
    objectiveDescription:
      "겨자색 노란색 변에 작은 알갱이가 섞여 있고 기저귀 가운데에 모여 있습니다.",
    modelConfidence: 0.9,
    uncertaintyNotes: "",
    ...overrides,
  };
}
