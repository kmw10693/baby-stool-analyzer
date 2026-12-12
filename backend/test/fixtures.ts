import type { Assessment } from "../src/domain/schema.js";

// 1x1 px PNG — enough for sharp to decode in pipeline/route tests.
export const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export const PNG_1X1_DATA_URL = `data:image/png;base64,${PNG_1X1_BASE64}`;

export const PNG_1X1_BUFFER = Buffer.from(PNG_1X1_BASE64, "base64");

export function makeAssessment(overrides: Partial<Assessment> = {}): Assessment {
  return {
    stoolPresent: true,
    imageQuality: "good",
    imageQualityNotes: "",
    photoIssues: [],
    color: "yellow",
    colorDescription: "겨자색 노란색.",
    consistency: "seedy",
    consistencyDescription: "알갱이가 섞인 무른 질감.",
    findings: ["none"],
    approxAmount: "moderate",
    objectiveDescription: "겨자색 변에 작은 알갱이가 섞여 있습니다.",
    modelConfidence: 0.9,
    uncertaintyNotes: "",
    ...overrides,
  };
}
