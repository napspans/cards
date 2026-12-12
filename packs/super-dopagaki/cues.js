export const words = {
  yes: { ja: "承認", en: "APPROVED", "zh-CN": "批准", ko: "승인" },
  no: { ja: "否認", en: "REJECTED", "zh-CN": "否决", ko: "거절" },
  hold: { ja: "保留", en: "ON HOLD", "zh-CN": "暂缓", ko: "보류" },
  direction: { ja: "方向OK", en: "ON TRACK", "zh-CN": "方向OK", ko: "방향OK" },
  open: { ja: "戻した", en: "RETURNED", "zh-CN": "已退回", ko: "복귀" },
  insert: { ja: "追加", en: "NEW CARDS", "zh-CN": "新增", ko: "추가" },
  last: { ja: "残り1枚", en: "1 LEFT", "zh-CN": "剩1张", ko: "1장 남음" },
  sticky: { ja: "ペタッ" },
  clear: { ja: "完了", en: "COMPLETE", "zh-CN": "完成", ko: "완료" }
};

const SWIPE_THRESHOLDS = [0.25, 0.5, 0.8, 1];
const DURATIONS = [0, 350, 760, 1050, 1450, 4500];

function answeredRatio(total, remaining) {
  return total > 0 ? Math.max(0, Math.min(1, (total - remaining) / total)) : 0;
}

export function swipeTier(total, remaining) {
  const ratio = answeredRatio(total, remaining);
  return SWIPE_THRESHOLDS.findLastIndex(function (threshold) {
    return ratio >= threshold;
  }) + 2;
}

export function createCoinShower(random = Math.random) {
  let cooldown = 0;
  return function (tier) {
    if (cooldown > 0) {
      cooldown -= 1;
      return false;
    }
    if (tier === 5 || random() >= 1 / 8) {
      return false;
    }
    cooldown = 3;
    return true;
  };
}

export const eventWords = {
  "cards-inserted": "insert",
  "last-card": "last",
  "sticky-added": "sticky",
  "deck-cleared": "clear"
};

export function cueFor(type, detail) {
  if (type === "card-swiped") {
    const tier = swipeTier(detail.total, detail.remaining);
    const direction = detail.destination;
    return {
      tier,
      word: direction,
      direction,
      ratio: answeredRatio(detail.total, detail.remaining),
      duration: DURATIONS[Math.min(tier, 4)],
      gold: tier < 3
    };
  }
  const word = eventWords[type];
  const tier = word === "clear" ? 5 : 2;
  return { word, tier, duration: DURATIONS[tier], gold: tier === 5 };
}

export function titleFor(titles, word, locale) {
  const language = Object.hasOwn(words[word], locale) ? locale : "ja";
  const text = words[word][language];
  const variants = titles?.[word];
  const images = [variants?.[language], variants?.ja];
  return { text, language, images: [...new Set(images.filter(Boolean))] };
}
