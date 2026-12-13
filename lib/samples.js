export const SAMPLE_LANGUAGES = ["ja", "en", "zh-CN", "ko"];

export function sampleCardId(language, order) {
  const prefix = language === "ja" ? "sample-" : "sample-" + language + "-";
  return prefix + (order + 1);
}
