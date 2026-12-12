import { swipeTier } from "./cues.js";
import { createRenderer } from "./renderer.js";
import { BPM, seeded } from "./score.js";

const BLACK_PALETTE = { accent: "#f2ad33", rim: "#ffe084", ember: "#e5a62c" };
const WHITE_PALETTE = { accent: "#e4a62b", rim: "#f3c763", ember: "#cb891a" };
const DUST = ["gold", "goldPale", "goldRed"];
const TAU = 2 * Math.PI;
const BEAT_MS = 60000 / BPM;
const TRANSITION_MS = 720;
const SLOW_FRAME_MS = 26;
const SLOW_FRAMES = 3;
const STAGES = [
  { motes: 12, glow: 0, rays: 0, prism: 0, spread: 0, pulse: 0 },
  { motes: 16, glow: 0.65, rays: 0, prism: 0, spread: 0, pulse: 0 },
  { motes: 23, glow: 0.8, rays: 0.48, prism: 0, spread: 0, pulse: 0 },
  { motes: 46, glow: 0.9, rays: 0.61, prism: 0.31, spread: 0.46, pulse: 0.12 },
  { motes: 54, glow: 1, rays: 0.68, prism: 0.73, spread: 1, pulse: 0 }
];

export function backgroundTier({ total, remaining, complete }) {
  return complete ? 5 : Math.min(4, swipeTier(total, remaining));
}

function mixLevels(from, to, progress) {
  return Object.fromEntries(Object.entries(to).map(function ([key, value]) {
    return [key, from[key] + (value - from[key]) * progress];
  }));
}

function scene(width, height, time, phase, levels, motes, budget) {
  const sprites = [];
  const centerX = width * 0.5;
  const centerY = height * 0.56;
  const reach = Math.hypot(width, height);
  const intensity = 1 - levels.pulse * Math.sin(Math.PI * phase) ** 2;

  function place(type, x, y, w, h, alpha, angle = 0) {
    sprites.push({ type, x, y, w, h, alpha: alpha * intensity, angle });
  }

  if (levels.glow > 0) {
    place("bloom", centerX, height * 0.98, width * 1.78, height * 1.6, levels.glow);
  }
  if (levels.rays > 0) {
    const length = reach * 0.96;
    for (let index = 0; index < 10; index += 1) {
      const angle = time * 0.1 + TAU * index / 10;
      const offset = length * 0.46;
      place("ray", centerX + Math.cos(angle) * offset, centerY + Math.sin(angle) * offset,
        length, reach * (index % 2 === 0 ? 0.26 : 0.17), levels.rays, angle);
    }
  }
  if (levels.prism > 0) {
    const length = reach * levels.spread * 1.24;
    for (let index = 0; index < 8; index += 1) {
      const angle = -time * 0.064 + TAU * (index + 0.5) / 8;
      const offset = length * 0.46;
      place("prismRay", centerX + Math.cos(angle) * offset, centerY + Math.sin(angle) * offset,
        length, length * 0.78, levels.prism, angle);
    }
  }
  const count = Math.min(levels.motes, budget);
  for (let index = 0; index < count; index += 1) {
    const mote = motes[index];
    const x = (mote.x * width + time * mote.speed * 0.6) % width;
    const y = ((mote.y * height - time * mote.speed) % height + height) % height;
    const alpha = (0.72 + 0.26 * Math.sin(mote.phase + time * 0.56)) * Math.min(1, count - index);
    place(mote.type, x, y, mote.size, mote.size, alpha);
  }
  return sprites;
}

export function mountBackground({ cardEvents, deckProgress, preferencesEvents, motion, beatPhase }) {
  const controls = new AbortController();
  const options = { signal: controls.signal };
  const layer = document.createElement("div");
  layer.className = "hype-background";
  layer.setAttribute("aria-hidden", "true");
  document.body.prepend(layer);
  const root = document.documentElement;
  const initialPalette = root.dataset.tone === "white" ? WHITE_PALETTE : BLACK_PALETTE;
  const renderer = createRenderer(initialPalette);
  renderer.attach(layer, initialPalette);
  const random = seeded(192);
  const motes = Array.from({ length: STAGES.at(-1).motes }, function (_, index) {
    return {
      type: DUST[index % DUST.length],
      x: random(), y: random(), phase: random() * TAU,
      size: 2 + random() * 5, speed: 4 + random() * 8
    };
  });
  const origin = performance.now();
  let tier = backgroundTier(deckProgress);
  let target = STAGES[tier - 1];
  let from = target;
  let started = origin - TRANSITION_MS;
  let frame;
  let previous = origin;
  let slow = 0;
  let budget = motes.length;
  layer.dataset.tier = tier;

  function levelsAt(now) {
    const progress = Math.min(1, Math.max(0, (now - started) / TRANSITION_MS));
    return motion.matches || progress >= 1 ? target : mixLevels(from, target, 1 - (1 - progress) ** 3);
  }

  function schedule() {
    if (frame === undefined && !document.hidden) {
      frame = requestAnimationFrame(draw);
    }
  }

  function draw(now) {
    frame = undefined;
    if (document.hidden) {
      return;
    }
    const width = layer.clientWidth;
    const height = layer.clientHeight;
    if (width && height) {
      const elapsed = Math.max(0, now - origin);
      const time = motion.matches ? 0 : elapsed / 1000;
      const levels = levelsAt(now);
      const phase = motion.matches || !levels.pulse ? 0 : beatPhase() ?? (elapsed / BEAT_MS) % 1;
      slow = now - previous > SLOW_FRAME_MS ? slow + 1 : 0;
      if (slow === SLOW_FRAMES) {
        budget = Math.max(12, Math.floor(budget / 2));
        slow = 0;
      }
      const sprites = scene(width, height, time, phase, levels, motes, Math.min(budget, renderer.limit));
      const white = root.dataset.tone === "white";
      renderer.draw(sprites, white ? WHITE_PALETTE : BLACK_PALETTE, width, height, !white);
    }
    if (!motion.matches) {
      previous = now;
      schedule();
    }
  }

  cardEvents.addEventListener("deck-progress", function ({ detail }) {
    const next = backgroundTier(detail);
    if (tier !== next) {
      const now = performance.now();
      from = levelsAt(now);
      started = now;
      target = STAGES[next - 1];
      tier = next;
      layer.dataset.tier = tier;
      schedule();
    }
  }, options);

  function refresh() {
    previous = performance.now();
    slow = 0;
    schedule();
  }

  motion.addEventListener("change", function () {
    from = target;
    refresh();
  }, options);
  window.addEventListener("resize", refresh, options);
  document.addEventListener("visibilitychange", refresh, options);
  preferencesEvents.addEventListener("dopagaki-tone", refresh, options);
  layer.addEventListener("webglcontextlost", refresh, { ...options, capture: true });
  schedule();
  return function () {
    controls.abort();
    cancelAnimationFrame(frame);
    renderer.dispose();
    layer.remove();
  };
}
