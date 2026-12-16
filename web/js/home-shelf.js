import { TAP_DISTANCE, TEXT_HOLD_MS, WHY_WAIT_MS } from "./constants.js";
import { countText, t } from "./i18n.js";
import { pileHash } from "./navigation.js";
import { api } from "./network.js";
import { app, state } from "./state.js";
import { el, lineIcon, toast } from "./tools.js";

function button(id, label, run) {
  const node = el("button", id, label);
  node.dataset.testid = id;
  node.addEventListener("click", run);
  return node;
}

function key(pile) {
  return pileHash(pile.project, pile.session);
}

export function createHomeShelf(redraw, refresh) {
  let selection = null;
  let sending = false;
  let menu;
  let hold;
  let suppressClick = false;
  let choices = [];

  function closeMenu() {
    if (menu) {
      menu.trigger.setAttribute("aria-expanded", "false");
      menu.item.remove();
      menu = null;
    }
  }

  function showMenu(trigger, pile) {
    const closing = menu?.trigger === trigger;
    closeMenu();
    if (closing || sending) {
      return;
    }
    const shelved = !pile.shelved_at;
    const item = button("pile-menu-action", t(shelved ? "shelve" : "unshelve"), function () {
      closeMenu();
      submit([pile], shelved);
    });
    trigger.setAttribute("aria-expanded", "true");
    menu = { trigger, item };
    app.append(item);
    const rect = trigger.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = item;
    const left = Math.min(rect.right - offsetWidth, innerWidth - offsetWidth);
    const top = rect.bottom + offsetHeight <= innerHeight ? rect.bottom : rect.top - offsetHeight;
    item.style.left = Math.max(0, left) + "px";
    item.style.top = Math.max(0, top) + "px";
    item.focus({ preventScroll: true });
  }

  function outside(event) {
    if (menu && !menu.trigger.contains(event.target) && !menu.item.contains(event.target)) {
      closeMenu();
    }
  }

  function cancelHold() {
    clearTimeout(hold?.timer);
    hold = null;
  }

  function cancelGesture() {
    if (hold) {
      suppressClick = true;
      cancelHold();
    }
    closeMenu();
  }

  document.addEventListener("pointerdown", function (event) {
    outside(event);
    suppressClick = false;
    if (hold) {
      cancelGesture();
    }
  }, true);
  document.addEventListener("click", outside, true);
  document.addEventListener("pointermove", function (event) {
    if (hold && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) >= TAP_DISTANCE) {
      cancelGesture();
    }
  }, true);
  document.addEventListener("pointerup", cancelHold, true);
  document.addEventListener("pointercancel", cancelGesture, true);
  document.addEventListener("scroll", cancelGesture, true);
  window.addEventListener("resize", cancelGesture);
  window.addEventListener("blur", cancelGesture);
  window.addEventListener("hashchange", function () {
    cancelGesture();
    selection = null;
    choices = [];
  });
  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || state.sheet) {
      return;
    }
    if (menu) {
      menu.trigger.focus({ preventScroll: true });
      closeMenu();
    } else if (selection) {
      finish();
    }
  });

  function start(pile) {
    if (sending || selection) {
      return;
    }
    selection = new Map();
    if (pile) {
      selection.set(key(pile), pile);
    }
    redraw();
  }

  function finish() {
    selection = null;
    redraw();
  }

  function side() {
    return Boolean(selection.values().next().value?.shelved_at);
  }

  function prepare(home, piles) {
    cancelGesture();
    home.addEventListener("pullstart", cancelGesture);
    choices = [];
    if (selection) {
      const fromShelf = side();
      selection = new Map(piles.filter(function (pile) {
        return selection.has(key(pile)) && Boolean(pile.shelved_at) === fromShelf;
      }).map(pile => [key(pile), pile]));
    }
  }

  function update() {
    if (!selection) {
      return;
    }
    const fromShelf = side();
    const count = app.querySelector(".selection-count");
    const action = app.querySelector(".shelf-action");
    if (!count || !action) {
      return;
    }
    count.textContent = countText("selectedPiles", selection.size);
    action.textContent = t(fromShelf ? "unshelve" : "shelve");
    action.disabled = sending || !selection.size;
    for (const { tile, pile, mark } of choices) {
      const chosen = selection.has(key(pile));
      const disabled = selection.size > 0 && Boolean(pile.shelved_at) !== fromShelf;
      tile.setAttribute("aria-pressed", String(chosen));
      tile.setAttribute("aria-disabled", String(disabled));
      mark.textContent = chosen ? "✓" : "";
    }
  }

  function controls(bar, viewButton, piles) {
    if (selection) {
      const exit = button("end-selection", "×", finish);
      exit.classList.add("icon");
      exit.setAttribute("aria-label", t("endSelection"));
      const count = el("b", "selection-count");
      count.dataset.testid = "selection-count";
      count.setAttribute("aria-live", "polite");
      bar.replaceChildren(exit, count);
      return button("shelf-action", "", function () {
        submit([...selection.values()], !side(), true);
      });
    }
    if (piles.length) {
      const select = button("select-piles", t("selectPiles"), function () {
        start();
      });
      viewButton.after(select);
    }
    return null;
  }

  function wrap(tile, pile, open) {
    const wrapper = el("div", "pile-tile");
    wrapper.dataset.testid = "pile-tile";
    tile.dataset.testid = "pile";
    wrapper.append(tile);
    wrapper.addEventListener("contextmenu", function (event) {
      event.preventDefault();
    });
    tile.addEventListener("click", function (event) {
      if (sending || (suppressClick && event.detail) || tile.getAttribute("aria-disabled") === "true") {
        return;
      }
      if (!selection) {
        open();
        return;
      }
      if (!selection.delete(key(pile))) {
        selection.set(key(pile), pile);
      }
      update();
    });
    if (selection) {
      const mark = el("span", "pile-mark");
      mark.dataset.testid = "pile-mark";
      mark.setAttribute("aria-hidden", "true");
      tile.append(mark);
      choices.push({ tile, pile, mark });
    } else {
      const trigger = button("pile-menu", "", function () {
        showMenu(trigger, pile);
      });
      trigger.append(lineIcon([], [[5, 12, 1], [12, 12, 1], [19, 12, 1]]));
      trigger.setAttribute("aria-expanded", "false");
      trigger.setAttribute("aria-label", t("pileMenu", pile));
      wrapper.append(trigger);
      tile.addEventListener("pointerdown", function (event) {
        if (!event.isPrimary || event.button !== 0 || sending) {
          return;
        }
        const timer = setTimeout(function () {
          hold = null;
          if (tile.isConnected && !app.inert) {
            suppressClick = true;
            start(pile);
          }
        }, TEXT_HOLD_MS);
        hold = { x: event.clientX, y: event.clientY, timer };
      });
    }
    return wrapper;
  }

  async function submit(items, shelved, fromSelection = false) {
    if (sending || !items.length) {
      return;
    }
    sending = true;
    update();
    const piles = items.map(({ project, session }) => ({ project, session }));
    let changed;
    try {
      const result = await api("/api/shelf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ piles, shelved })
      });
      if (!Array.isArray(result.piles)) {
        throw new Error("Invalid shelf response");
      }
      changed = result.piles;
    } catch {
      toast(t(shelved ? "shelveFailed" : "unshelveFailed"));
      sending = false;
      update();
      return;
    }
    if (fromSelection) {
      selection = null;
    }
    if (!state.pile) {
      await refresh();
    }
    sending = false;
    update();
    toast(countText(shelved ? "shelved" : "unshelved", changed.length), changed.length ? {
      label: t("undoShelf"),
      duration: WHY_WAIT_MS,
      run: function () {
        submit(changed, !shelved);
      }
    } : undefined);
  }

  return { prepare, controls, wrap, update };
}
