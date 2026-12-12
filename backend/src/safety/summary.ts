import type { Assessment } from "../domain/schema.js";
import {
  AMOUNT_LABEL_KO,
  COLOR_LABEL_KO,
  CONSISTENCY_LABEL_KO,
  FINDING_LABEL_KO,
  QUALITY_LABEL_KO,
  SEVERITY_LABEL_KO,
  severityRank,
  type Finding,
  type PhotoIssue,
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
  const nextSteps = buildNextSteps(assessment, severity, needsRetake);
  const detailedSummary = buildDetailed(
    assessment,
    severity,
    needsRetake,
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

/**
 * Korean subject particle for a word: 이 after a final consonant, 가 after a
 * vowel. Trailing parenthetical glosses are ignored ("점액(콧물 같은 끈적임)"
 * takes the particle of "점액"). Non-Hangul endings fall back to 이(가) rather
 * than guessing.
 */
export function subjectParticle(word: string): string {
  const core = word.replace(/\([^)]*\)\s*$/, "").trim();
  const last = core.charCodeAt(core.length - 1);
  if (Number.isNaN(last) || last < 0xac00 || last > 0xd7a3) return "이(가)";
  return (last - 0xac00) % 28 === 0 ? "가" : "이";
}

/** Findings whose rule message already says it, so the description skips them. */
const FINDING_COVERED_BY_RULE: Partial<Record<string, Finding>> = {
  red_blood: "visible_red_blood",
  black_tarry: "black_tarry_appearance",
  black_meconium_context: "black_tarry_appearance",
  mucus: "mucus",
};

function describeStool(a: Assessment, hits: RuleHit[] = []): string {
  const covered = new Set(hits.map((h) => FINDING_COVERED_BY_RULE[h.id]));
  const parts: string[] = [];
  if (a.color === "unknown") {
    parts.push("색은 판단하기 어렵습니다.");
  } else {
    parts.push(`${COLOR_LABEL_KO[a.color]} 변입니다.`);
  }
  if (a.consistency !== "unknown") {
    parts.push(`${CONSISTENCY_LABEL_KO[a.consistency]} 상태입니다.`);
  }
  const notable = a.findings.filter((f) => f !== "none" && !covered.has(f));
  if (notable.length > 0) {
    const labels = notable.map((f) => FINDING_LABEL_KO[f]);
    const last = labels[labels.length - 1]!;
    parts.push(`특이 사항으로 ${labels.join(", ")}${subjectParticle(last)} 있습니다.`);
  }
  return parts.join(" ");
}

/** Messages, most severe first, de-duplicated. */
function joinMessages(hits: RuleHit[]): string {
  const sorted = [...hits].sort(
    (x, y) => severityRank(y.severity) - severityRank(x.severity),
  );
  return Array.from(new Set(sorted.map((h) => h.message))).join(" ");
}

const ISSUE_SENTENCE_KO: Record<PhotoIssue, string> = {
  too_dark: "사진이 너무 어둡습니다. 불을 켜거나 더 밝은 곳에서 찍어 주세요.",
  blurry: "사진이 흔들렸습니다. 촬영할 때 휴대폰을 잠시 멈춰 주세요.",
  too_far:
    "기저귀가 너무 작게 찍혔습니다. 기저귀 위 약 30센티미터까지 가까이 가 주세요.",
  overexposed: "빛이 너무 강해 색이 날아갔습니다. 직접 비치는 조명을 피해 주세요.",
  color_cast:
    "조명 색 때문에 변 색을 판단하기 어렵습니다. 흰색 조명이나 자연광에서 찍어 주세요.",
  partly_hidden: "변이 일부 가려져 있습니다. 기저귀를 활짝 펼쳐 주세요.",
};

/**
 * Why the photo could not be read, and what to change. The parent cannot see
 * the photo, so "take it again" alone gives them nothing to fix.
 */
export function retakeAdvice(a: Assessment): string {
  const issues = Array.from(new Set(a.photoIssues ?? []));
  if (issues.length > 0) {
    return issues.map((i) => ISSUE_SENTENCE_KO[i]).join(" ");
  }
  if (!a.stoolPresent) {
    return "사진에 기저귀나 변이 보이지 않습니다. 휴대폰을 기저귀 바로 위 약 30센티미터에서 바닥과 나란히 들고 찍어 주세요.";
  }
  return "이 사진으로는 변 상태를 판단하기 어렵습니다. 밝은 곳에서 기저귀가 화면을 가득 채우도록 찍어 주세요.";
}

/** The first thing heard: the verdict and what to do, with a time frame. */
const LEAD_KO: Record<Exclude<Severity, "info">, string> = {
  monitor: "지켜볼 점이 있습니다.",
  call_doctor:
    "소아과 연락을 권합니다. 오늘 중으로 소아과에 전화해 지금 상태를 설명하세요.",
  urgent:
    "즉시 진료가 필요합니다. 지금 바로 소아과나 응급 의료기관에 연락하세요. 아기가 축 늘어지거나 반복해서 토하면 즉시 119 또는 응급실로 가세요.",
};

/**
 * Spoken order: verdict and action first, then what was seen, then why.
 * A parent may stop listening after the first sentence; that sentence must
 * carry the decision.
 */
function buildSpoken(
  a: Assessment,
  severity: Severity,
  needsRetake: boolean,
  actionableHits: RuleHit[],
  infoHits: RuleHit[],
): string {
  const parts: string[] = [];
  const hasActionable = actionableHits.length > 0;

  if (needsRetake && !hasActionable) {
    parts.push("판단할 수 없습니다.", retakeAdvice(a), "다시 촬영해 주세요.");
  } else if (needsRetake) {
    // Something worrying was glimpsed in a poor photo: lead with the action,
    // be honest about the uncertainty, then ask for a better photo.
    parts.push(
      LEAD_KO[severity as Exclude<Severity, "info">],
      `사진이 분명하지 않아 확실하지는 않지만, ${joinMessages(actionableHits)}`,
      retakeAdvice(a),
      "가능하면 다시 촬영해 주세요.",
    );
  } else if (severity === "info") {
    parts.push(describeStool(a), "특별한 위험 신호는 보이지 않습니다.");
    if (infoHits.length > 0) parts.push(joinMessages(infoHits));
  } else {
    parts.push(
      LEAD_KO[severity],
      describeStool(a, actionableHits),
      joinMessages(actionableHits),
    );
    if (severity === "monitor") parts.push("다음 한두 번의 배변을 더 확인해 보세요.");
  }

  parts.push(SPOKEN_DISCLAIMER);
  return parts.filter(Boolean).join(" ");
}

function buildNextSteps(
  a: Assessment,
  severity: Severity,
  needsRetake: boolean,
): string[] {
  const steps: string[] = [];
  if (needsRetake) {
    steps.push(`${retakeAdvice(a)} 그다음 다시 촬영해 보세요.`);
    // A photo we could not read tells us nothing, so it must never carry
    // reassurance ("nothing to do here"). Escalation advice for the higher
    // severities below still applies: a worrying sign glimpsed in a poor photo
    // is a reason to act, not a reason to wait for a better one.
    if (severity === "info") return steps;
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
  needsRetake: boolean,
  hits: RuleHit[],
  nextSteps: string[],
): string {
  const lines: string[] = [];
  if (a.objectiveDescription.trim()) lines.push(a.objectiveDescription.trim());

  // Noun forms for "label: value" lines; the summary dictionaries are
  // adjectives meant to sit inside a sentence.
  const colorText =
    a.color === "unknown" ? "판단하기 어려움" : COLOR_LABEL_KO[a.color];
  const consistencyText =
    a.consistency === "unknown"
      ? "판단하기 어려움"
      : `${CONSISTENCY_LABEL_KO[a.consistency]} 상태`;
  lines.push(
    `색: ${colorText}${a.colorDescription ? ` (${a.colorDescription})` : ""}`,
    `묽기: ${consistencyText}${a.consistencyDescription ? ` (${a.consistencyDescription})` : ""}`,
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
  // A confidence figure next to "can't tell" reads as a contradiction (the
  // model can be very sure there is no diaper in the frame), so it is only
  // shown for photos that were actually assessed.
  if (!needsRetake) {
    lines.push(`분석 신뢰도: 약 ${Math.round(a.modelConfidence * 100)}%`);
  }
  if (a.stoolPresent && a.uncertaintyNotes.trim()) {
    lines.push(`불확실한 점: ${a.uncertaintyNotes.trim()}`);
  }

  // "특이 소견 없음" on a photo we could not read would be false reassurance.
  // Only downgrade the label when nothing worrying was seen either; a real
  // warning sign keeps its own severity label even in a poor photo.
  const verdict =
    needsRetake && severity === "info"
      ? "판단 불가 — 이 사진으로는 확인할 수 없습니다"
      : SEVERITY_LABEL_KO[severity];
  lines.push("", `판정: ${verdict}`);
  // The retake advice is already in the next steps; listing image_unclear
  // here too made the same sentence appear three times.
  for (const h of hits) {
    if (h.id !== "image_unclear") lines.push(`- ${h.message}`);
  }

  lines.push("", "다음 단계:");
  for (const s of nextSteps) lines.push(`- ${s}`);

  lines.push("", DISCLAIMER);
  return lines.join("\n");
}
