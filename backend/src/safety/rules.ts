import type { Config } from "../config.js";
import type { Assessment, AnalyzeContext } from "../domain/schema.js";
import { maxSeverity, type Severity } from "../domain/types.js";

export interface RuleHit {
  id: string;
  severity: Severity;
  /** Korean, patient-facing. Shown verbatim in the detailed summary. */
  message: string;
}

export interface Evaluation {
  severity: Severity;
  /** True when the photo is too unclear to trust the description. */
  needsRetake: boolean;
  hits: RuleHit[];
}

const MECONIUM_MAX_AGE_DAYS = 3;

/**
 * Deterministic safety layer. Bias: never miss an established danger sign,
 * accept false positives. Never emits "healthy/normal". When unsure, escalate.
 *
 * Reviewed danger signs (see docs/analysis-model.md):
 *  - white / pale / clay / gray stool
 *  - visible red blood
 *  - black tarry stool (melena), age-gated against newborn meconium
 * Softer flags -> "monitor": watery stool, mucus, hard pebble stool.
 */
export function evaluate(
  assessment: Assessment,
  context: AnalyzeContext,
  config: Config,
): Evaluation {
  const hits: RuleHit[] = [];
  const findings = new Set(assessment.findings);
  const age = context.babyAgeDays;

  const needsRetake =
    !assessment.stoolPresent ||
    assessment.imageQuality === "poor" ||
    assessment.modelConfidence < config.CONFIDENCE_THRESHOLD ||
    (assessment.color === "unknown" && assessment.consistency === "unknown");

  if (needsRetake) {
    hits.push({
      id: "image_unclear",
      severity: "info",
      message:
        "사진이 흐리거나 변이 충분히 보이지 않아 설명의 정확도가 낮습니다. 더 밝은 곳에서 기저귀가 화면을 가득 채우도록 다시 촬영해 주세요.",
    });
  }

  // --- Danger signs -------------------------------------------------------

  if (assessment.color === "white_or_pale" || assessment.color === "gray") {
    hits.push({
      id: "pale_stool",
      severity: "call_doctor",
      message:
        "회백색·흰색 변은 담즙이 잘 나오지 않는다는 신호일 수 있어, 되도록 빨리 소아과 진료를 받는 것이 좋습니다.",
    });
  }

  const looksRed =
    findings.has("visible_red_blood") ||
    assessment.color === "bright_red" ||
    assessment.color === "dark_red";
  if (looksRed) {
    const large = assessment.approxAmount === "large";
    hits.push({
      id: "red_blood",
      severity: large ? "urgent" : "call_doctor",
      message: large
        ? "대변에 붉은 피로 보이는 것이 많이 섞여 있습니다. 바로 진료가 필요합니다."
        : "대변에 붉은 피로 보이는 것이 섞여 있습니다. 소아과의 확인이 필요합니다.",
    });
  }

  if (findings.has("black_tarry_appearance")) {
    // Meconium is black, sticky and tar-like by its nature, so in the first
    // days of life this finding describes the expected newborn stool rather
    // than melena. The age gate has to sit here too, not only on the plain
    // "black" branch below, or every newborn's first nappy reads as urgent.
    if (age !== undefined && age <= MECONIUM_MAX_AGE_DAYS) {
      // "monitor", not "info": the age comes from a date the parent typed
      // without seeing it, and a wrong birth date here must not turn melena
      // into "nothing notable". Meconium is still named first so a real
      // newborn's parent is not frightened.
      hits.push({
        id: "black_meconium_context",
        severity: "monitor",
        message:
          "생후 초기의 검고 끈적한 변은 태변일 수 있습니다. 생년월일이 맞는지 확인해 주세요. 생후 4일이 지나도 계속 검거나, 변이 묽어진 뒤 다시 검어지면 소아과에 문의하세요.",
      });
    } else {
      const large =
        assessment.approxAmount === "moderate" ||
        assessment.approxAmount === "large";
      hits.push({
        id: "black_tarry",
        severity: large ? "urgent" : "call_doctor",
        message:
          "검고 끈적한 타르 같은 변은 소화관 출혈의 신호일 수 있습니다. 소아과 또는 응급 진료가 필요합니다.",
      });
    }
  } else if (assessment.color === "black") {
    if (age !== undefined && age <= MECONIUM_MAX_AGE_DAYS) {
      hits.push({
        id: "black_meconium_context",
        severity: "monitor",
        message:
          "생후 초기의 검은 변은 태변일 수 있습니다. 생년월일이 맞는지 확인해 주세요. 시간이 지나도 계속 검거나 끈적하면 소아과에 문의하세요.",
      });
    } else {
      hits.push({
        id: "black_stool",
        severity: "monitor",
        message:
          "변이 검게 보입니다. 철분 보충제나 특정 음식 때문일 수도 있지만, 원인이 분명하지 않거나 반복되면 소아과에 문의하세요.",
      });
    }
  }

  // --- Softer flags -----------------------------------------------------

  if (assessment.consistency === "watery") {
    hits.push({
      id: "watery_stool",
      severity: "monitor",
      message:
        "물처럼 묽은 변입니다. 반복되거나 6~8시간 넘게 지속되면, 또는 탈수 징후(소변량 감소, 처짐, 입 마름, 우는데 눈물이 적음)가 있으면 소아과에 연락하세요.",
    });
  }

  if (findings.has("mucus")) {
    hits.push({
      id: "mucus",
      severity: "monitor",
      message:
        "점액(콧물 같은 끈적임)이 보입니다. 소량은 흔하지만, 자주 반복되거나 피가 함께 보이면 진료가 필요합니다.",
    });
  }

  if (assessment.consistency === "pebbles") {
    hits.push({
      id: "hard_stool",
      severity: "monitor",
      message:
        "딱딱한 콩알 같은 변입니다. 반복되면 변비일 수 있어 수분·수유에 대해 소아과와 상담하세요.",
    });
  }

  if (assessment.color === "green") {
    hits.push({
      id: "green_stool",
      severity: "info",
      message:
        "녹색 변은 흔하며 대개는 걱정할 일이 아닙니다(수유 패턴, 철분 강화 분유, 이유식 등). 다른 이상이 없으면 지켜보세요.",
    });
  }

  const severity = hits.reduce<Severity>(
    (acc, h) => maxSeverity(acc, h.severity),
    "info",
  );

  return { severity, needsRetake, hits };
}
