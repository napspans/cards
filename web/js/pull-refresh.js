import { snap, tick } from "./haptics.js";
import { t } from "./i18n.js";
import { app, state } from "./state.js";
import { el, toast } from "./tools.js";

const threshold = 70;
const notch = 14;
const limit = 92;
const holdDistance = 48;

export function attachPullRefresh(refresh) {
  let gesture;
  let refreshing = false;
  let baseTop;
  const indicator = el("div", "pull-refresh");
  const ring = el("span", "pull-refresh-ring");
  const label = el("span", "pull-refresh-label");
  ring.setAttribute("aria-hidden", "true");
  indicator.setAttribute("role", "status");
  indicator.append(ring, label);

  app.addEventListener("touchstart", function (event) {
    reset();
    if (refreshing || event.touches.length !== 1 || blocked()) {
      return;
    }
    const home = !state.pile;
    const surface = home ? app.querySelector(".home") : state.deckRefs?.bar;
    if (!surface || (!home && !surface.contains(event.target))) {
      return;
    }
    const touch = event.touches[0];
    if (!surface.style.transform) {
      baseTop = surface.getBoundingClientRect().top;
    }
    gesture = {
      id: touch.identifier, x: touch.clientX, y: touch.clientY,
      surface, home, pulling: false, reached: 0, distance: 0
    };
  }, { passive: true });

  app.addEventListener("touchmove", function (event) {
    if (!gesture) {
      return;
    }
    const { surface, x, y, id } = gesture;
    const touch = event.touches[0];
    if (event.touches.length !== 1 || touch.identifier !== id || blocked() || !surface.isConnected) {
      reset();
      return;
    }
    if (!gesture.pulling && gesture.home && surface.scrollTop > 0) {
      gesture.x = touch.clientX;
      gesture.y = touch.clientY;
      return;
    }
    const dx = Math.abs(touch.clientX - x);
    const dy = touch.clientY - y;
    if (!event.cancelable) {
      if (!gesture.home || gesture.pulling) {
        reset();
      }
      return;
    }
    if (!gesture.pulling) {
      if (Math.max(dx, Math.abs(dy)) < 6) {
        return;
      }
      if (dy <= dx) {
        if (gesture.home && dy > 0) {
          return;
        }
        reset();
        return;
      }
      gesture.pulling = true;
      if (gesture.home) {
        surface.dispatchEvent(new Event("pullstart"));
      }
    }
    event.preventDefault();
    const distance = Math.min(limit, Math.max(0, dy / 2));
    gesture.distance = distance;
    if (distance > threshold && gesture.reached <= threshold) {
      snap();
    } else if (Math.floor(distance / notch) > Math.floor(gesture.reached / notch)) {
      tick();
    }
    gesture.reached = Math.max(gesture.reached, distance);
    if (gesture.home) {
      follow(surface, distance);
    }
    show(surface, distance);
  }, { passive: false });

  app.addEventListener("touchend", async function (event) {
    if (!gesture?.pulling) {
      reset();
      return;
    }
    event.preventDefault();
    const { distance, surface, home } = gesture;
    gesture = undefined;
    if (distance <= threshold || blocked() || !surface.isConnected) {
      settle(surface, 0);
      reset();
      return;
    }
    if (home) {
      settle(surface, holdDistance);
      show(surface, holdDistance);
    }
    const route = state.routeNumber;
    refreshing = true;
    indicator.classList.add("refreshing");
    label.textContent = "";
    try {
      const updated = await refresh();
      if (updated && route === state.routeNumber) {
        tick();
      }
    } catch {
      if (route === state.routeNumber) {
        toast(t("pullRefreshFailed"));
      }
    } finally {
      refreshing = false;
      settle(app.querySelector(".home"), 0);
      reset();
    }
  }, { passive: false });
  app.addEventListener("touchcancel", function () {
    if (gesture?.home) {
      settle(gesture.surface, 0);
    }
    reset();
  });
  window.addEventListener("hashchange", reset);

  function blocked() {
    return app.inert || state.sheet || state.pending?.sheet || state.dragging ||
      document.activeElement?.matches(".sticky .note");
  }

  function reset() {
    gesture = undefined;
    if (!refreshing) {
      indicator.remove();
      indicator.classList.remove("refreshing");
    }
  }

  function follow(surface, distance) {
    surface.style.transition = "none";
    surface.style.transform = distance ? "translateY(" + distance + "px)" : "";
  }

  function settle(surface, distance) {
    if (!surface?.isConnected || !surface.style.transform) {
      return;
    }
    surface.style.transition = "transform 0.22s cubic-bezier(0.2, 0.85, 0.3, 1)";
    surface.style.transform = distance ? "translateY(" + distance + "px)" : "";
    if (!distance) {
      surface.addEventListener("transitionend", function () {
        if (!surface.style.transform) {
          surface.style.transition = "";
        }
      }, { once: true });
    }
  }

  function show(surface, distance) {
    const at = baseTop ?? surface.getBoundingClientRect().top;
    indicator.style.top = at + "px";
    indicator.style.setProperty("--pull-distance", distance + "px");
    ring.style.setProperty("--pull-fill", Math.min(1, distance / threshold) + "turn");
    const message = t(distance > threshold ? "pullRefreshRelease" : "pullRefreshPrompt");
    if (label.textContent !== message) {
      label.textContent = message;
    }
    if (!indicator.isConnected) {
      app.append(indicator);
    }
  }
}
