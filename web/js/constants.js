import { t } from "./i18n.js";
export const KINDS = {
  yes: { get label() { return t("yes"); }, side: "right" },
  no: { get label() { return t("no"); }, side: "left" },
  direction: { get label() { return t("direction"); }, side: "up" },
  hold: { get label() { return t("hold"); }, side: "down" }
};
export const KIND_ORDER = ["yes", "direction", "no", "hold"];
export const OPPOSITE_KIND = { yes: "no", no: "yes", direction: "hold", hold: "direction" };
export const OPEN_TAB = { get label() { return t("deck"); }, color: "var(--muted)" };
export const KEY_KINDS = { ArrowRight: "yes", ArrowLeft: "no", ArrowUp: "direction", ArrowDown: "hold" };

export const HOME_VIEWS = [
  { key: "all", get label() { return t("all"); } },
  { key: "project", get label() { return t("project"); } },
  { key: "date", get label() { return t("date"); } }
];
export const HOME_VIEW_STORAGE_KEY = "cards.homeView";
export const SAMPLE_PROJECT = "見本";
export const JST_OFFSET_MS = 9 * 3600 * 1000;
export const DAY_MS = 24 * 3600 * 1000;

export const POLL_MS = 4000;
export const HEALTH_POLL_MS = 4000;
export const TOAST_MS = 3200;
export const WHY_WAIT_MS = 6000;
export const MAX_REGENERATIONS = 3;
export const MAX_EXPLANATIONS = 2;
export const UNCLEAR_REASON = "何の話か分からない";

export const SWIPE_DISTANCE = 84;
export const SWIPE_PREVIEW_DISTANCE = 18;
export const FLICK_SPEED = 0.6;
export const FLICK_DISTANCE = 30;
export const FLICK_SAMPLE_COUNT = 5;
export const TAP_DISTANCE = 8;
export const TEXT_HOLD_MS = 450;
export const TEXT_ARM_DISTANCE = 10;
export const SELECTABLE_TEXT = ".card-title, .q, .yes-means, .reasons li, .struck, .card-back p, .card-back li, .card-back h3";

export const MAX_LAYERS = 4;
export const STACK_DEPTH_PX = 12;
export const STACK_SHRINK = 0.05;
export const CARD_FOOT_PX = 16;
export const MAX_MINI_CARDS = 8;
export const VERSION_STYLES = 4;
export const EDGE_STEP = 9;
export const MAX_NOTE_LENGTH = 2000;
export const STAMP_GAP_PX = 6;
export const STAMP_GAP_TRIES = 30;

export const FLY_MS = 300;
export const GATHER_MS = 600;
export const CONFETTI_COUNT = 26;
export const CONFETTI_DELAY_SEC = 0.12;
export const WRAP_MS = 500;
export const STAMP_MS = 300;
export const STAMP_IMPACT_MS = 120;
export const CLEAR_DELAY_MS = 90;
export const RETURN_MS = 300;
export const ZOOM_MS = 350;

export const FAN_PEEK = 96;
export const FAN_SCROLL_DELAY_MS = 300;
export const FAN_SCROLL_MS = 450;
export const FAN_GATHER_MS = 620;
export const PAN_OUT_MS = 170;
export const PAN_IN_MS = 280;
export const LANE_TAB_FADE_MS = 200;

export const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
