import type { Assessment } from "../domain/schema.js";
import {
  AMOUNT_LABEL_KO,
  COLOR_LABEL_KO,
  CONSISTENCY_LABEL_KO,
  FINDING_LABEL_KO,
  QUALITY_LABEL_KO,
  SEVERITY_LABEL_KO,
  severityRank,
  type Severity,
} from "../domain/types.js";
import type { Evaluation, RuleHit } from "./rules.js";

export const DISCLAIMER =
  "이 서비스는 사진에 보이는 상태를 설명해 드릴 뿐, 의학적 진단이나 진료를 대신하지 않습니다. 아기의 상태가 걱정되면 언제든 소아과 전문의와 상담하세요.";

const SPOKEN_DISCLAIMER = "이 안내는 진단이 아닙니다.";

export interface Outcome {
  severity: Severity;
  needsRetake: boolean;
  triggeredRules: RuleHit[];
  /** Concise text meant to be read aloud by TTS. */
  spokenSummary: string;
  /** Fuller text for the "read details" mode. */
  detailedSummary: string;
  nextSteps: string[];
  disclaimer: string;
}

export function buildOutcome(params: {
  assessment: Assessment;
  evaluation: Evaluation;
}): Outcome {
  const { assessment, evaluation } = params;
  const { severity, needsRetake, hits } = evaluation;

  // Messages that carry actual guidance (exclude info-only notes unless
  // they are all we have).
  const actionableHits = hits.filter((h) => severityRank(h.severity) >= 1);
  const infoHits = hits.filter(
    (h) => h.severity === "info" && h.id !== "image_unclear",
  );

  const spokenSummary = buildSpoken(
    assessment,
    severity,
    needsRetake,
    actionableHits,
    infoHits,
  );
  const nextSteps = buildNextSteps(severity, needsRetake);
  const detailedSummary = buildDetailed(
    assessment,
    severity,
    hits,
    nextSteps,
  );

  return {
    severity,
    needsRetake,
    triggeredRules: hits,
    spokenSummary,
    detailedSummary,
    nextSteps,
    disclaimer: DISCLAIMER,
  };
}

function describeStool(a: Assessment): string {
  const parts: string[] = [];
  if (a.color === "unknown") {
    parts.push("색은 판단하기 어렵습니다.");
  } else {
    parts.push(`${COLOR_LABEL_KO[a.color]} 변입니다.`);
  }
  if (a.consistency !== "unknown") {
    parts.push(`${CONSISTENCY_LABEL_KO[a.consistency]} 상태입니다.`);
  }
  const notable = a.findings.filter((f) => f !== "none");
  if (notable.length > 0) {
    const labels = notable.map((f) => FINDING_LABEL_KO[f]).join(", ");
    parts.push(`특이 사항으로 ${labels}이(가) 보입니다.`);
  }
  return parts.join(" ");
}

function joinMessages(hits: RuleHit[]): string {
  return Array.from(new Set(hits.map((h) => h.message))).join(" ");
}

function buildSpoken(
  a: Assessment,
  severity: Severity,
  needsRetake: boolean,
  actionableHits: RuleHit[],
  infoHits: RuleHit[],
): string {
  const parts: string[] = [];
  const hasActionable = actionableHits.length > 0;

  if (needsRetake) {
    parts.push(
      "사진이 흐리거나 변이 잘 보이지 않습니다. 더 밝은 곳에서 기저귀가 화면을 가득 채우도록 다시 촬영해 주세요.",
    );
    if (hasActionable) {
      parts.push(
        `확실하지는 않지만 다음이 관찰됩니다. ${joinMessages(actionableHits)}`,
      );
    }
  } else {
    parts.push(describeStool(a));

    switch (severity) {
      case "info":
        parts.push("특별한 위험 신호는 보이지 않습니다.");
        if (infoHits.length > 0) parts.push(joinMessages(infoHits));
        break;
      case "monitor":
        parts.push(`지켜볼 점이 있습니다. ${joinMessages(actionableHits)}`);
        break;
      case "call_doctor":
        parts.push(
          `소아과에 연락하시는 것이 좋겠습니다. ${joinMessages(actionableHits)}`,
        );
        break;
      case "urgent":
        parts.push(
          `지금 바로 의료진의 확인이 필요합니다. ${joinMessages(actionableHits)} 아기가 축 늘어지거나 반복해서 토하면 즉시 응급실 또는 119에 연락하세요.`,
        );
        break;
    }
  }

  parts.push(SPOKEN_DISCLAIMER);
  return parts.filter(Boolean).join(" ");
}

function buildNextSteps(severity: Severity, needsRetake: boolean): string[] {
  const steps: string[] = [];
  if (needsRetake) {
    steps.push(
      "더 밝은 곳에서 기저귀가 화면을 가득 채우도록 다시 촬영해 보세요.",
    );
  }

  switch (severity) {
    case "info":
      steps.push(
        "평소와 다른 점이 없다면 특별히 하실 일은 없습니다.",
        "다음 배변 때 한 번 더 확인해 보시면 좋습니다.",
      );
      break;
    case "monitor":
      steps.push(
        "다음 한두 번의 배변을 더 확인해 보세요.",
        "비슷한 상태가 계속되거나 심해지면, 또는 아기가 평소와 다르면 소아과에 문의하세요.",
      );
      break;
    case "call_doctor":
      steps.push(
        "오늘 중으로 소아과에 전화해 지금 상태를 설명하세요.",
        "가능하면 이 기저귀를 버리지 말고 사진과 함께 시간을 기록해 두세요.",
      );
      break;
    case "urgent":
      steps.push(
        "지금 바로 소아과나 응급 의료기관에 연락하세요.",
        "아기가 축 늘어지거나, 반복해서 토하거나, 잘 먹지 못하면 즉시 119 또는 응급실로 가세요.",
        "이 기저귀를 보관해 의료진에게 보여주세요.",
      );
      break;
  }
  return steps;
}

function buildDetailed(
  a: Assessment,
  severity: Severity,
  hits: RuleHit[],
  nextSteps: string[],
): string {
  const lines: string[] = [];
  if (a.objectiveDescription.trim()) lines.push(a.objectiveDescription.trim());

  lines.push(
    `색: ${COLOR_LABEL_KO[a.color]}${a.colorDescription ? ` (${a.colorDescription})` : ""}`,
    `묽기: ${CONSISTENCY_LABEL_KO[a.consistency]}${a.consistencyDescription ? ` (${a.consistencyDescription})` : ""}`,
    `양(대략): ${AMOUNT_LABEL_KO[a.approxAmount]}`,
  );

  const notable = a.findings.filter((f) => f !== "none");
  if (notable.length > 0) {
    lines.push(`특이 사항: ${notable.map((f) => FINDING_LABEL_KO[f]).join(", ")}`);
  }
  if (a.imageQuality !== "good") {
    lines.push(
      `사진 상태: ${QUALITY_LABEL_KO[a.imageQuality]}${a.imageQualityNotes ? ` — ${a.imageQualityNotes}` : ""}`,
    );
  }
  lines.push(`분석 신뢰도: 약 ${Math.round(a.modelConfidence * 100)}%`);
  if (a.uncertaintyNotes.trim()) {
    lines.push(`불확실한 점: ${a.uncertaintyNotes.trim()}`);
  }

  lines.push("", `판정: ${SEVERITY_LABEL_KO[severity]}`);
  for (const h of hits) lines.push(`- ${h.message}`);

  lines.push("", "다음 단계:");
  for (const s of nextSteps) lines.push(`- ${s}`);

  lines.push("", DISCLAIMER);
  return lines.join("\n");
}
