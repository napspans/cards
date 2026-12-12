import { createAudio } from "./audio.js";
import { mountBackground } from "./background.js";
import { createCoinShower, cueFor, eventWords, titleFor, words } from "./cues.js";
import { makeParticles, sceneLights } from "./lighting.js";
import { createRenderer } from "./renderer.js";

const PARTICLES = [0, 18, 42, 78, 112, 160];
const FLASH_GAP_MS = 400;
const SLOW_FRAME_MS = 26;
const SLOW_FRAMES = 3;
const EVENT_COLORS = { insert: "direction", last: "hold", sticky: "sticky-top", clear: "yes" };
const SWIPE_VOICES = ["yes", "no", "hold", "direction", "edit"];
const GOLD_LIGHT = { accent: "#f2ad33", rim: "#ffe084", ember: "#e5a62c" };
const EFFECT_ACCENTS = {
  yes: "#ffd76a",
  no: "#ff6877",
  direction: "#64b9ff",
  hold: "#52e787",
  "sticky-top": "#f7dc6a"
};
const COMPLETED_PANEL = ".stack .main-cleared";
const titleImages = new Map();
let lastFlash = -Infinity;

function colorsFor(direction) {
  return {
    accent: EFFECT_ACCENTS[direction] ?? EFFECT_ACCENTS.yes,
    flare: "#fff4df",
    shade: "#191518",
    rim: EFFECT_ACCENTS.direction,
    ink: "#000",
    ember: EFFECT_ACCENTS.hold
  };
}

function element(tag, className) {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function loadTitleImage(url) {
  if (!titleImages.has(url)) {
    const loading = new Promise(function (resolve) {
      const image = new Image();
      image.addEventListener("load", function () { resolve(image); }, { once: true });
      image.addEventListener("error", function () { resolve(null); }, { once: true });
      image.src = url;
    });
    titleImages.set(url, loading);
  }
  return titleImages.get(url);
}

async function showTitleImage(node, pack, word, language, images) {
  for (const path of images) {
    const image = await loadTitleImage(new URL(path, pack.base).href);
    if (!node.isConnected) {
      return;
    }
    if (image) {
      const imageLanguage = pack.titles[word][language] === path ? language : "ja";
      node.lang = imageLanguage;
      image.alt = words[word][imageLanguage];
      node.replaceChildren(image);
      return;
    }
  }
}

function makeTitle(pack, cue, locale) {
  const { text, language, images } = titleFor(pack.titles, cue.word, locale);
  const node = element("div", "hype-title");
  node.lang = language;
  const fallback = element("div", "hype-lettering");
  fallback.dataset.text = text;
  const face = element("span", "hype-face");
  face.textContent = text;
  face.dataset.text = text;
  fallback.append(face);
  node.append(fallback);
  showTitleImage(node, pack, cue.word, language, images);
  return node;
}

function makeLayer(pack, cue, locale, reduced, colors) {
  const layer = element("div", "cards-hype");
  layer.dataset.cue = cue.word;
  layer.dataset.tier = cue.tier;
  if (cue.gold) {
    layer.dataset.gold = "";
  }
  if (cue.shower) {
    layer.dataset.shower = "";
  }
  layer.dataset.motion = reduced ? "reduced" : "full";
  layer.dataset.flash = "soft";
  layer.setAttribute("aria-hidden", "true");
  layer.style.setProperty("--hype-duration", cue.duration + "ms");
  for (const [name, color] of Object.entries(colors)) {
    layer.style.setProperty("--hype-" + name, color);
  }
  const stage = element("div", "hype-stage");
  if (cue.word === "clear") {
    layer.append(element("div", "hype-gold-wash"));
  }
  if (!reduced && cue.tier >= 3) {
    const band = element("div", "hype-cutin");
    band.append(element("div", "hype-cutin-rails"));
    stage.append(band);
  }
  if (!reduced && cue.tier >= 4) {
    const prop = element("div", "hype-prop");
    prop.append(element("span", "hype-prop-inset"), element("span", "hype-prop-core"));
    stage.append(prop);
  }
  const title = makeTitle(pack, cue, locale);
  stage.append(title);
  const rim = element("div", "hype-card-rim");
  rim.hidden = true;
  layer.append(rim, stage);
  return { layer, rim, title };
}

function cardGeometry(card, reduced) {
  if (!card?.isConnected) {
    return undefined;
  }
  const rect = card.getBoundingClientRect();
  if (!(rect.width && rect.height)) {
    return undefined;
  }
  const transform = reduced ? "none" : getComputedStyle(card).transform;
  let width = rect.width;
  let height = rect.height;
  let angle = 0;
  if (transform !== "none" && globalThis.DOMMatrixReadOnly) {
    const matrix = new DOMMatrixReadOnly(transform);
    if (matrix.is2D) {
      angle = Math.atan2(matrix.b, matrix.a);
      if (Math.abs(angle) > 0.001) {
        width = card.offsetWidth * Math.hypot(matrix.a, matrix.b);
        height = card.offsetHeight * Math.hypot(matrix.c, matrix.d);
      }
    }
  }
  return {
    x: rect.left + (rect.width - width) / 2,
    y: rect.top + (rect.height - height) / 2,
    width,
    height,
    angle
  };
}

function titleGeometry(title) {
  const rect = title.firstElementChild?.getBoundingClientRect();
  if (!rect || !(rect.width && rect.height)) {
    return undefined;
  }
  return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
}

function drawRim(node, card, progress, flash) {
  if (!card) {
    node.hidden = true;
    return;
  }
  node.hidden = false;
  node.style.width = card.width + "px";
  node.style.height = card.height + "px";
  node.style.transform = "translate(" + card.x + "px," + card.y + "px) rotate(" + card.angle + "rad)";
  node.style.opacity = (flash ? 0.96 : 0.53) * (1 - progress) ** 0.62;
}

function shakeScreen(tier) {
  const distance = tier === 5 ? 7 : 4;
  return document.getElementById("app")?.animate?.([
    { translate: "0 0" },
    { translate: distance + "px -3px" },
    { translate: -distance + "px 2px" },
    { translate: "2px -1px" },
    { translate: "0 0" }
  ], { duration: tier === 5 ? 300 : 180, easing: "ease-out" });
}

export default function mount({ pack, cardEvents, deckProgress, preferencesEvents, read, currentLanguage, sound }) {
  const controls = new AbortController();
  const options = { signal: controls.signal };
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const renderer = createRenderer(colorsFor());
  const audio = createAudio(sound, read);
  const unmountBackground = mountBackground({
    cardEvents, deckProgress, preferencesEvents, motion, beatPhase: audio.beatPhase
  });
  const coinShower = createCoinShower();
  let recentSwipe;
  let pendingVoice;
  const unregisterVoice = sound.registerVoiceOverrides(SWIPE_VOICES, function (kind) {
    if (kind !== pendingVoice) {
      return undefined;
    }
    const cue = recentSwipe;
    pendingVoice = undefined;
    return function () {
      audio.play(cue);
    };
  });
  let layer;
  let frame;
  let shake;
  let lastSwiped;
  let deck;
  let completing = false;
  let completedPanel;
  let budget = 160;
  let slow = 0;
  const completionObserver = new MutationObserver(function () {
    if (!completedPanel?.isConnected) {
      leaveCompletion();
    }
  });

  function clear() {
    cancelAnimationFrame(frame);
    shake?.cancel();
    shake = undefined;
    layer?.remove();
    layer = undefined;
  }

  function leaveCompletion() {
    if (!completing) {
      return false;
    }
    if (layer?.dataset.cue === "clear") {
      clear();
      audio.stopEffects();
    }
    completionObserver.disconnect();
    completedPanel = undefined;
    completing = false;
    audio.musicCue({ word: "reset" });
    return true;
  }

  function play(event) {
    const next = cueFor(event.type, event.detail);
    const swipe = event.type === "card-swiped";
    if (swipe) {
      next.shower = coinShower(next.tier);
      if (next.shower) {
        next.duration = Math.max(next.duration, 650);
      }
      recentSwipe = next;
      pendingVoice = next.direction === "open" ? "edit" : next.direction;
      queueMicrotask(function () {
        if (recentSwipe === next) {
          recentSwipe = undefined;
          pendingVoice = undefined;
        }
      });
    } else if (next.word === "last" && recentSwipe?.shower) {
      next.shower = true;
    }
    const complete = next.word === "clear";
    if (complete) {
      leaveCompletion();
      completing = true;
      completedPanel = document.querySelector(COMPLETED_PANEL);
      if (completedPanel) {
        completionObserver.observe(document.getElementById("app"), { childList: true, subtree: true });
      }
      clear();
    }
    if (complete || swipe) {
      audio.musicCue(next);
    }
    if (document.hidden) {
      return;
    }
    const cue = swipe && next.tier === 5 ? { ...next, tier: 4 } : next;
    if (!complete) {
      clear();
    }
    const reduced = motion.matches;
    const palette = colorsFor(EVENT_COLORS[cue.word]);
    const colors = complete || swipe || cue.shower ? { ...palette, ...GOLD_LIGHT } : palette;
    const top = document.querySelector(".stack .card.top");
    if (swipe) {
      lastSwiped = top;
    }
    const card = cue.word === "clear" ? lastSwiped : top ?? lastSwiped;
    let bounds = cardGeometry(card, reduced);
    const started = performance.now();
    const ready = started - lastFlash >= FLASH_GAP_MS;
    const canFlash = ready || complete || cue.shower;
    let flash = false;
    const elements = makeLayer(pack, cue, currentLanguage(), reduced, colors);
    layer = elements.layer;
    const { title, rim } = elements;
    document.body.append(layer);
    renderer.attach(layer, colors);
    const particles = reduced ? [] : makeParticles(cue.tier,
      Math.min(PARTICLES[cue.tier], renderer.limit, budget), cue.shower);
    let previous = started;
    if (!reduced && cue.tier >= 3) {
      shake = shakeScreen(cue.tier);
    }
    if (!swipe) {
      audio.play(cue);
    }

    function draw(now) {
      const age = Math.max(0, now - started);
      if (age >= cue.duration) {
        clear();
        return;
      }
      if (!flash && canFlash && now - lastFlash >= FLASH_GAP_MS) {
        flash = true;
        lastFlash = now;
        layer.dataset.flash = "strong";
      }
      if (!reduced) {
        slow = now - previous > SLOW_FRAME_MS ? slow + 1 : 0;
        if (slow === SLOW_FRAMES) {
          budget = Math.max(20, Math.floor(Math.min(renderer.limit, budget) / 2));
          slow = 0;
        }
      }
      previous = now;
      const width = layer.clientWidth;
      const height = layer.clientHeight;
      const progress = age / cue.duration;
      if (!reduced) {
        bounds = cardGeometry(card, false) ?? bounds;
      }
      const geometry = titleGeometry(title);
      const sprites = sceneLights({ width, height, tier: cue.tier, progress, flash, reduced,
        particles, limit: Math.min(budget, renderer.limit), card: bounds, title: geometry, gold: cue.gold,
        shower: cue.shower, duration: cue.duration });
      drawRim(rim, bounds, progress, flash);
      renderer.draw(sprites, colors, width, height);
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
  }

  for (const event of ["card-swiped", ...Object.keys(eventWords)]) {
    cardEvents.addEventListener(event, play, options);
  }
  cardEvents.addEventListener("deck-opened", function ({ detail }) {
    const changed = deck?.project !== detail.project || deck?.session !== detail.session;
    deck = detail;
    if (!leaveCompletion() && changed) {
      audio.musicCue({ word: "reset" });
    }
  }, options);
  window.addEventListener("hashchange", function () {
    deck = undefined;
    leaveCompletion();
  }, options);
  preferencesEvents.addEventListener("bgm", audio.sync, options);
  preferencesEvents.addEventListener("language", clear, options);
  motion.addEventListener("change", clear, options);
  sound.soundEvents.addEventListener("change", audio.sync, options);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      clear();
    }
    audio.sync();
  }, options);
  audio.sync();
  return function () {
    controls.abort();
    unregisterVoice();
    leaveCompletion();
    clear();
    audio.dispose();
    unmountBackground();
    renderer.dispose();
  };
}
