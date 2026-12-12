import { snap, tick } from "./haptics.js";
import { t } from "./i18n.js";
import { app, state } from "./state.js";
import { el, toast } from "./tools.js";

const threshold = 70;
const notch = 14;
const limit = 92;

export function attachPullRefresh(refresh) {
  let gesture;
  let refreshing = false;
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
    const surface = state.pile ? state.deckRefs?.bar : event.target.closest(".home");
    if (!surface?.contains(event.target) || (!state.pile && surface.scrollTop > 0)) {
      return;
    }
    const touch = event.touches[0];
    gesture = {
      id: touch.identifier, x: touch.clientX, y: touch.clientY,
      surface, pulling: false, reached: 0, distance: 0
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
    const dx = Math.abs(touch.clientX - x);
    const dy = touch.clientY - y;
    if (!event.cancelable) {
      reset();
      return;
    }
    if (!gesture.pulling) {
      if (Math.max(dx, Math.abs(dy)) < 6) {
        return;
      }
      if (dy <= dx || (!state.pile && surface.scrollTop > 0)) {
        reset();
        return;
      }
      gesture.pulling = true;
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
    show(surface, distance);
  }, { passive: false });

  app.addEventListener("touchend", async function (event) {
    if (!gesture?.pulling) {
      reset();
      return;
    }
    event.preventDefault();
    const { distance, surface } = gesture;
    gesture = undefined;
    if (distance <= threshold || blocked() || !surface.isConnected) {
      reset();
      return;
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
      reset();
    }
  }, { passive: false });
  app.addEventListener("touchcancel", reset);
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

  function show(surface, distance) {
    const at = surface.getBoundingClientRect().top;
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
