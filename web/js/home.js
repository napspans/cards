import { countText, number, t } from "./i18n.js";
import * as CardSound from "../sound.js";
import { pileFace, pileSeed, wrappedBundle } from "./cleared.js";
import { DAY_MS, HOME_VIEWS, HOME_VIEW_STORAGE_KEY } from "./constants.js";
import { createHomeShelf } from "./home-shelf.js";
import { settingsButton } from "./sheets.js";
import { navigate, pileHash, zoom } from "./navigation.js";
import { api, flushArtifactUpdates } from "./network.js";
import { isArtifact } from "./runtime.js";
import { appendLayers } from "./stacks.js";
import { app, state } from "./state.js";
import { dateText, el, nowString, soundButton, toast } from "./tools.js";

const savedHomeView = localStorage.getItem(HOME_VIEW_STORAGE_KEY);
const shelf = createHomeShelf(redrawHome, refreshHomePiles);
let shelfOpen = false;
let homeScroll = 0;
let homePiles = null;
let homeRefreshNumber = 0;
let homeView = Math.max(0, HOME_VIEWS.findIndex(function (view) {
  return view.key === savedHomeView;
}));

export function refreshHomePiles(options) {
  homeScroll = app.querySelector(".home")?.scrollTop ?? homeScroll;
  return loadHome(undefined, state.routeNumber, options);
}

export async function loadHome(move, number = state.routeNumber, options) {
  const refreshNumber = ++homeRefreshNumber;
  let data;
  try {
    data = await api("/api/piles", options);
  } catch (error) {
    if (options) {
      throw error;
    }
    if (number === state.routeNumber && refreshNumber === homeRefreshNumber) {
      app.replaceChildren(homeBar(), el("div", "empty-home", t("loadFailed")));
      app.inert = state.sheet === "settings";
      flushArtifactUpdates();
    }
    return;
  }
  if (number === state.routeNumber && refreshNumber === homeRefreshNumber && !state.pile) {
    if (options) {
      homeScroll = app.querySelector(".home")?.scrollTop ?? homeScroll;
    }
    zoom(move, number, function () {
      return renderHome(data.piles, move && move.key);
    });
    return true;
  }
  return false;
}

function homeGroups(piles, view) {
  if (view === "all") {
    return [[null, piles]];
  }
  const groups = new Map();
  piles.forEach(function (pile) {
    const key = view === "project" ? pile.project : pile.last_pushed_at.slice(0, 10);
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(pile);
  });
  if (view === "project") {
    return Array.from(groups);
  }

  const days = Array.from(groups.keys()).sort().reverse();
  const now = Date.now();
  const today = nowString(now).slice(0, 10);
  const yesterday = nowString(now - DAY_MS).slice(0, 10);
  return days.map(function (day) {
    return [dateHeading(day, today, yesterday), groups.get(day)];
  });
}

function dateHeading(day, today, yesterday) {
  if (day === today) {
    return t("today");
  }
  if (day === yesterday) {
    return t("yesterday");
  }
  return dateText(day, day.slice(0, 4) !== today.slice(0, 4));
}

function homeBar() {
  const bar = el("header", "bar");
  const title = el("div", "title");
  title.append(el("b", null, t("service")));
  title.style.paddingLeft = "8px";
  bar.append(title, soundButton(), settingsButton());
  return bar;
}

function sampleButton() {
  const button = el("button", "chip", t("loadSample"));
  button.addEventListener("click", async function () {
    button.disabled = true;
    try {
      await api("/api/sample/reload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}"
      });
    } catch {
      toast(t("reloadFailed"));
    } finally {
      button.disabled = false;
    }
  });
  return button;
}

export { redrawHome as refreshHomeLanguage };

function redrawHome() {
  if (app.querySelector(".home") && homePiles) {
    homeScroll = app.querySelector(".home")?.scrollTop ?? homeScroll;
    renderHome(homePiles);
  } else if (app.querySelector(".empty-home")) {
    app.replaceChildren(homeBar(), el("div", "empty-home", t("loadFailed")));
  }
}

function renderHome(piles, selectedKey) {
  homePiles = piles;
  state.deckRefs = null;
  clearInterval(state.pollTimer);
  const active = piles.filter(pile => !pile.shelved_at);
  const shelved = piles.filter(pile => pile.shelved_at);
  const home = el("div", "home");
  shelf.prepare(home, piles);
  const bar = homeBar();
  const viewButton = el("button", "icon view-button", HOME_VIEWS[homeView].label);
  viewButton.addEventListener("click", function () {
    homeView = (homeView + 1) % HOME_VIEWS.length;
    const view = HOME_VIEWS[homeView];
    localStorage.setItem(HOME_VIEW_STORAGE_KEY, view.key);
    viewButton.textContent = view.label;
    renderPiles();
  });
  bar.querySelector(".title").after(viewButton);

  const action = shelf.controls(bar, viewButton, piles);
  const total = active.reduce(function (sum, pile) {
    return sum + pile.open;
  }, 0);
  home.append(el("p", "total", total > 0 ? countText("homeTotal", total) : t("noneToAnswer")));

  const list = el("div");
  home.append(list);
  const selected = renderPiles(selectedKey);
  app.replaceChildren(bar, home);
  if (action) {
    app.append(action);
    shelf.update();
  }
  app.inert = state.sheet === "settings";
  home.scrollTop = homeScroll;
  if (selected) {
    selected.scrollIntoView({ block: "nearest" });
  }
  flushArtifactUpdates();
  return selected;

  function renderPiles(targetKey) {
    if (piles.length === 0) {
      const empty = el("div", "empty-home", t("noDecks"));
      if (isArtifact) {
        const actions = el("div", "chips");
        actions.append(sampleButton());
        empty.append(actions);
      }
      list.replaceChildren(empty);
      return null;
    }

    let target = null;
    function pileGrid(items) {
      const grid = el("div", "pile-grid");
      items.forEach(function (pile) {
        const tile = pileTile(pile);
        if (pileHash(pile.project, pile.session) === targetKey) {
          target = tile.querySelector(".pile-picture");
        }
        grid.append(tile);
      });
      return grid;
    }

    const groups = homeGroups(active, HOME_VIEWS[homeView].key).map(function ([heading, items]) {
      const grid = pileGrid(items);
      if (heading === null) {
        return grid;
      }
      const section = el("section", "pile-group");
      section.append(el("h2", null, heading), grid);
      return section;
    });
    if (shelved.length) {
      const toggle = el("button", "shelf-toggle", countText("shelfCount", shelved.length));
      toggle.dataset.testid = "shelf-toggle";
      const grid = pileGrid(shelved);
      grid.dataset.testid = "shelf-piles";
      function showShelf() {
        toggle.setAttribute("aria-expanded", String(shelfOpen));
        grid.hidden = !shelfOpen;
      }
      toggle.addEventListener("click", function () {
        shelfOpen = !shelfOpen;
        showShelf();
      });
      showShelf();
      groups.push(toggle, grid);
    }
    list.replaceChildren(...groups);
    return target;
  }
}

function pileTile(pile) {
  const tile = el("button", "pile");
  const picture = el("div", "pile-picture");
  if (pile.open === 0) {
    picture.append(wrappedBundle(pile, pile));
  } else {
    const seed = pileSeed(pile);
    appendLayers(picture, pile.open, function () {
      return el("div", "layer under-layer");
    });
    picture.querySelectorAll(".layer").forEach(function (layer, index) {
      const spin = (seed * (index + 3) * 7) % 23;
      layer.classList.add("loose");
      layer.style.setProperty("--tilt", (spin - 11) * 0.9 + "deg");
      layer.style.setProperty("--shift", ((seed + index * 5) % 9 - 4) * 3 + "px");
    });
    picture.append(pileFace(pile, pile, el("div", "pile-number", number(pile.open))));
  }
  tile.append(picture);
  return shelf.wrap(tile, pile, function () {
    CardSound.unlock();
    homeScroll = tile.closest(".home").scrollTop;
    navigate(pileHash(pile.project, pile.session), picture);
  });
}
