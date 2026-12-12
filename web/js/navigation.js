import { reducedMotion, ZOOM_MS } from "./constants.js";
import { reportDeckProgress } from "./events.js";
import { app, state } from "./state.js";

let navigation = null;
let viewTransition = null;

let routes;

export function registerRoutes(handlers) {
  routes = handlers;
}

export function pileHash(project, session) {
  return "#p=" + encodeURIComponent(project) + "&s=" + encodeURIComponent(session);
}

function parseHash() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.has("p") && params.has("s")) {
    return { project: params.get("p"), session: params.get("s") };
  }
  return null;
}

export function navigate(hash, source, key) {
  if (location.hash === hash) {
    return;
  }
  navigation = { hash: hash, source: source, key: key };
  location.hash = hash;
}

export function route() {
  const number = ++state.routeNumber;
  if (viewTransition) {
    viewTransition.skipTransition();
  }
  const move = navigation && navigation.hash === location.hash ? navigation : null;
  navigation = null;
  routes.flushPending();
  routes.closeSheet();
  clearInterval(state.pollTimer);
  app.inert = true;
  state.deckRefs = null;
  state.dragging = false;
  state.pile = parseHash();
  state.party = false;
  state.lane = null;
  state.laneOrder = [];
  reportDeckProgress();
  if (state.pile) {
    routes.loadDeck(move, number);
  } else {
    routes.loadHome(move, number);
  }
}

export function zoom(move, number, render) {
  const source = move && move.source;
  if (!source || !source.isConnected || reducedMotion.matches) {
    render();
    return;
  }
  if (typeof document.startViewTransition === "function") {
    let target;
    source.classList.add("pile-zoom");
    const transition = document.startViewTransition(function () {
      source.classList.remove("pile-zoom");
      if (number === state.routeNumber) {
        target = render();
        if (target) {
          target.classList.add("pile-zoom");
        }
      }
    });
    viewTransition = transition;
    transition.ready.catch(function () {});
    transition.finished.then(cleanup, cleanup);
    return;

    function cleanup() {
      source.classList.remove("pile-zoom");
      if (target) {
        target.classList.remove("pile-zoom");
      }
      if (viewTransition === transition) {
        viewTransition = null;
      }
    }
  }

  const from = source.getBoundingClientRect();
  const target = render();
  if (!target || typeof target.animate !== "function") {
    return;
  }
  const to = target.getBoundingClientRect();
  if (!from.width || !from.height || !to.width || !to.height) {
    return;
  }
  target.classList.add("pile-zooming");
  const transform = "translate(" + (from.left - to.left) + "px," + (from.top - to.top) + "px) scale(" +
    from.width / to.width + "," + from.height / to.height + ")";
  const animation = target.animate([
    { transform: transform, transformOrigin: "top left" },
    { transform: "none", transformOrigin: "top left" }
  ], { duration: ZOOM_MS, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" });
  animation.finished.then(cleanup, cleanup);

  function cleanup() {
    target.classList.remove("pile-zooming");
  }
}
