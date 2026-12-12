import * as CardSound from "./sound.js";
import { registerCardInteractions } from "./js/card.js";
import { KEY_KINDS } from "./js/constants.js";
import { loadDeck, refreshDeckLanguage, updateDeck, updateNotice } from "./js/deck.js";
import { registerDeckUpdates } from "./js/deck-updates.js";
import { loadHome, refreshHomeLanguage, refreshHomePiles } from "./js/home.js";
import { setLane } from "./js/lane.js";
import { registerRoutes, route } from "./js/navigation.js";
import { flushArtifactUpdates, flushPending, observeArtifact, refreshView } from "./js/network.js";
import { initializePreferences, preferencesEvents } from "./js/preferences.js";
import { attachPullRefresh } from "./js/pull-refresh.js";
import { isArtifact } from "./js/runtime.js";
import { closeSheet, openDetail, openHistory, openPremise } from "./js/sheets.js";
import { app, laneItems, state } from "./js/state.js";
import { attachDrag, commit } from "./js/swipe.js";

registerRoutes({ flushPending, closeSheet, loadHome, loadDeck });
registerDeckUpdates(updateDeck, updateNotice);
registerCardInteractions({ attachDrag, openHistory, openPremise, openDetail });
attachPullRefresh(function () {
  return refreshView(refreshHomePiles);
});

document.addEventListener("keydown", function (event) {
  if (event.key === "Escape" && ["fan", "detail", "premise", "settings"].includes(state.sheet)) {
    closeSheet();
    return;
  }
  if (event.key === "Escape" && state.lane && !state.sheet) {
    setLane(null);
    return;
  }
  if (!state.deckRefs || state.sheet || state.offline || state.dragging) {
    return;
  }
  if (event.target.closest && event.target.closest("textarea")) {
    return;
  }
  const kind = KEY_KINDS[event.key];
  if (!kind) {
    return;
  }
  const node = state.deckRefs.stack.querySelector(".card.top");
  const items = laneItems();
  if (!node || items.length === 0 || node.classList.contains("flipped")) {
    return;
  }
  event.preventDefault();
  CardSound.unlock();
  commit(items[0], kind, node);
});

document.addEventListener("visibilitychange", function () {
  if (document.visibilityState === "hidden") {
    flushPending();
    return;
  }
  if (isArtifact) {
    flushArtifactUpdates();
    return;
  }
  if (app.inert || state.sheet || state.dragging || state.pending || state.sending.size > 0) {
    return;
  }
  if (state.pile) {
    const typing = document.activeElement && document.activeElement.tagName === "TEXTAREA" && document.activeElement.value;
    if (!typing) {
      loadDeck();
    }
  } else {
    loadHome();
  }
});

await initializePreferences();

preferencesEvents.addEventListener("language", function () {
  document.getElementById("toast").hidden = true;
  if (state.pile) {
    refreshDeckLanguage();
  } else {
    refreshHomeLanguage();
  }
});
window.addEventListener("hashchange", route);
if (isArtifact) {
  observeArtifact(function () {
    if (state.pile) {
      loadDeck();
    } else {
      refreshHomePiles();
    }
  });
}
route();
