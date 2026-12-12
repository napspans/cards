const STREAK_WINDOW_MS = 4000;
let lastSwipe = -Infinity;
let streak = 0;

export const cardEvents = new EventTarget();
export let deckProgress = { total: 0, remaining: 0, complete: false };

export function emitCardEvent(type, detail) {
  cardEvents.dispatchEvent(new CustomEvent(type, { detail }));
}

export function reportDeckProgress(total = 0, remaining = 0, complete = false) {
  if (deckProgress.total === total && deckProgress.remaining === remaining && deckProgress.complete === complete) {
    return;
  }
  deckProgress = { total, remaining, complete };
  emitCardEvent("deck-progress", deckProgress);
}

export function nextSwipeStreak(now = Date.now()) {
  streak = now - lastSwipe < STREAK_WINDOW_MS ? streak + 1 : 1;
  lastSwipe = now;
  return streak;
}

export function reportSwipe(kind, destination = kind, total, remaining) {
  const count = nextSwipeStreak();
  emitCardEvent("card-swiped", { kind, destination, streak: count, total, remaining });
  return count;
}
