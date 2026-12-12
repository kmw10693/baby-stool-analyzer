// Controlled vocabularies shared by the engine output, the safety rules, and
// the Korean summary builder. Keep these in sync with docs/analysis-model.md.

export const STOOL_COLORS = [
  "yellow",
  "green",
  "brown",
  "orange",
  "tan",
  "black",
  "bright_red",
  "dark_red",
  "white_or_pale",
  "gray",
  "unknown",
] as const;
export type StoolColor = (typeof STOOL_COLORS)[number];

export const CONSISTENCIES = [
  "watery",
  "mushy",
  "seedy",
  "pasty",
  "formed_soft",
  "formed_hard",
  "pebbles",
  "unknown",
] as const;
export type Consistency = (typeof CONSISTENCIES)[number];

export const FINDINGS = [
  "visible_red_blood",
  "black_tarry_appearance",
  "mucus",
  "undigested_food",
  "foam",
  "none",
] as const;
export type Finding = (typeof FINDINGS)[number];

export const AMOUNTS = [
  "trace",
  "small",
  "moderate",
  "large",
  "unknown",
] as const;
export type Amount = (typeof AMOUNTS)[number];

export const IMAGE_QUALITIES = ["good", "fair", "poor"] as const;

/** Why a photo is hard to read. Drives the spoken retake advice. */
export const PHOTO_ISSUES = [
  "too_dark",
  "blurry",
  "too_far",
  "overexposed",
  "color_cast",
  "partly_hidden",
] as const;
export type PhotoIssue = (typeof PHOTO_ISSUES)[number];
export type ImageQuality = (typeof IMAGE_QUALITIES)[number];

export const FEEDINGS = [
  "breast_milk",
  "formula",
  "mixed",
  "solids",
] as const;
export type Feeding = (typeof FEEDINGS)[number];

export const LOCALES = ["ko", "en"] as const;
export type Locale = (typeof LOCALES)[number];

// Ordered from least to most concerning; index is the comparable rank.
export const SEVERITIES = [
  "info",
  "monitor",
  "call_doctor",
  "urgent",
] as const;
export type Severity = (typeof SEVERITIES)[number];

export function severityRank(s: Severity): number {
  return SEVERITIES.indexOf(s);
}

export function maxSeverity(a: Severity, b: Severity): Severity {
  return severityRank(a) >= severityRank(b) ? a : b;
}

// --- Korean labels (used by the summary builder) ---------------------------

export const COLOR_LABEL_KO: Record<StoolColor, string> = {
  yellow: "노란색",
  green: "녹색",
  brown: "갈색",
  orange: "주황색",
  tan: "옅은 갈색",
  black: "검은색",
  bright_red: "선명한 붉은색",
  dark_red: "짙은 붉은색",
  white_or_pale: "흰색 또는 회백색",
  gray: "회색",
  unknown: "판단하기 어려운 색",
};

export const CONSISTENCY_LABEL_KO: Record<Consistency, string> = {
  watery: "물처럼 묽은",
  mushy: "죽처럼 무른",
  seedy: "알갱이가 섞인 무른",
  pasty: "된 반죽 같은",
  formed_soft: "무르지만 형태가 있는",
  formed_hard: "단단한",
  pebbles: "딱딱한 콩알 같은",
  unknown: "묽기를 판단하기 어려운",
};

export const FINDING_LABEL_KO: Record<Finding, string> = {
  visible_red_blood: "붉은 피로 보이는 것",
  black_tarry_appearance: "검고 끈적한 타르 같은 양상",
  mucus: "점액(콧물 같은 끈적임)",
  undigested_food: "소화되지 않은 음식물",
  foam: "거품",
  none: "특이 사항 없음",
};

export const AMOUNT_LABEL_KO: Record<Amount, string> = {
  trace: "아주 소량",
  small: "소량",
  moderate: "보통",
  large: "많음",
  unknown: "판단하기 어려움",
};

export const QUALITY_LABEL_KO: Record<ImageQuality, string> = {
  good: "양호",
  fair: "보통",
  poor: "나쁨",
};

export const SEVERITY_LABEL_KO: Record<Severity, string> = {
  info: "특이 소견 없음",
  monitor: "지켜볼 점 있음",
  call_doctor: "소아과 연락 권장",
  urgent: "즉시 진료 필요",
};
