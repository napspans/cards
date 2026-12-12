import { nextSwipeStreak } from "./js/events.js";
import { isArtifact } from "./js/runtime.js";

export const soundEvents = new EventTarget();
const STREAK_STEPS = [0, 2, 4, 7, 9, 12, 14];
const ROOT = 659.25;
const SWEEP_SEC = 0.55;
const SWEEP_MIN_FLICKS = 5;
const SWEEP_MAX_FLICKS = 12;

let ctx = null;
let bus = null;
let direct = null;
let master = null;
let volume = 1;
let overrides = {};
const effectOverrides = new Map();
let noiseBuffer = null;
let enabled = !isArtifact && window.cardsPreferences.read("sound") !== "off";
let primed = false;

function ensure() {
  if (ctx) {
    return ctx;
  }
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  ctx = new Ctor();
  master = ctx.createGain();
  updateGain();
  master.connect(ctx.destination);
  bus = ctx.createGain();
  bus.connect(master);
  direct = ctx.createGain();
  direct.connect(master);
  noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate);
  const samples = noiseBuffer.getChannelData(0);
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = Math.random() * 2 - 1;
  }
  const delay = ctx.createDelay(0.5);
  delay.delayTime.value = 0.11;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.28;
  const wet = ctx.createGain();
  wet.gain.value = 0.22;
  bus.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(wet);
  wet.connect(master);
  return ctx;
}

export function unlock() {
  if (!enabled) {
    return;
  }
  const c = ensure();
  if (!c) {
    return;
  }
  if (c.state !== "running") {
    const resumed = c.resume();
    if (resumed && resumed.catch) {
      resumed.catch(function () {});
    }
  }
  if (!primed) {
    const source = c.createBufferSource();
    source.buffer = c.createBuffer(1, 1, c.sampleRate);
    source.connect(c.destination);
    source.start(0);
    primed = c.state === "running";
  }
}

["touchend", "pointerup", "click", "keydown"].forEach(function (type) {
  document.addEventListener(type, unlock, { capture: true, passive: true });
});
document.addEventListener("visibilitychange", function () {
  if (document.visibilityState === "visible") {
    primed = false;
  }
});

function semi(base, steps) {
  return base * Math.pow(2, steps / 12);
}

function tone(freq, at, dur, opts) {
  const o = opts || {};
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t0 = ctx.currentTime + at;
  osc.type = o.type || "sine";
  osc.frequency.setValueAtTime(freq, t0);
  if (o.glideTo) {
    osc.frequency.exponentialRampToValueAtTime(o.glideTo, t0 + (o.glideTime || dur));
  }
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(o.gain || 0.5, t0 + (o.attack || 0.008));
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(bus);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(at, dur, opts) {
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  const t0 = ctx.currentTime + at;
  source.buffer = noiseBuffer;
  filter.type = opts.type || "bandpass";
  filter.frequency.value = opts.freq;
  filter.Q.value = opts.q || 0.8;
  gain.gain.setValueAtTime(opts.gain, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(direct);
  source.start(t0);
  source.stop(t0 + dur + 0.02);
}

function thud(freq, to, dur, level) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t0 = ctx.currentTime;
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, t0);
  osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  gain.gain.setValueAtTime(level, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(direct);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function bell(freq, at, dur, gain) {
  tone(freq, at, dur, { gain: gain });
  tone(freq * 2, at, dur * 0.6, { type: "triangle", gain: gain * 0.28 });
}

const voices = {
  yes: function (shift) {
    const root = semi(ROOT, shift);
    bell(root, 0, 0.22, 0.5);
    bell(semi(root, 7), 0.07, 0.24, 0.5);
    bell(semi(root, 12), 0.14, 0.5, 0.55);
  },
  direction: function (shift) {
    const root = semi(ROOT, shift);
    tone(root, 0, 0.16, { gain: 0.45, glideTo: semi(root, 5), glideTime: 0.09 });
    bell(semi(root, 9), 0.1, 0.34, 0.4);
  },
  no: function (shift) {
    const root = semi(196, shift / 2);
    tone(root, 0, 0.24, { gain: 0.6, glideTo: semi(root, -3), glideTime: 0.2 });
    tone(root, 0, 0.2, { type: "triangle", gain: 0.14, glideTo: semi(root, -3), glideTime: 0.2 });
  },
  hold: function (shift) {
    const root = semi(440, shift / 2);
    tone(root, 0, 0.06, { type: "triangle", gain: 0.5 });
    tone(semi(root, -5), 0.07, 0.11, { type: "triangle", gain: 0.45 });
  },
  edit: function () {
    bell(semi(ROOT, 5), 0, 0.2, 0.35);
  },
  stick: function () {
    noise(0, 0.035, { type: "highpass", freq: 2200, gain: 1.4 });
    noise(0, 0.06, { type: "bandpass", freq: 900, q: 1.2, gain: 0.9 });
    thud(190, 70, 0.07, 0.9);
  },
  peel: function () {
    noise(0, 0.11, { type: "bandpass", freq: 3200, q: 2.5, gain: 0.5 });
    noise(0.04, 0.08, { type: "bandpass", freq: 4600, q: 3, gain: 0.35 });
  },
  pan: function () {
    noise(0, 0.2, { type: "bandpass", freq: 600, q: 0.7, gain: 0.5 });
    noise(0.05, 0.16, { type: "bandpass", freq: 1500, q: 0.9, gain: 0.25 });
  },
  gather: function () {
    [0, 1, 2, 3, 4].forEach(function (i) {
      noise(0.12 + i * 0.07, 0.04, { type: "highpass", freq: 2400, gain: 0.5 });
      tone(semi(392, i * 2), 0.12 + i * 0.07, 0.07, { type: "triangle", gain: 0.2 });
    });
  },
  sweep: function (count) {
    const flicks = Math.max(SWEEP_MIN_FLICKS, Math.min(SWEEP_MAX_FLICKS, count || 0));
    noise(0, SWEEP_SEC + 0.08, { type: "bandpass", freq: 900, q: 0.6, gain: 0.35 });
    for (let i = 0; i < flicks; i += 1) {
      const at = SWEEP_SEC * Math.pow(i / flicks, 0.8);
      noise(at, 0.045, { type: "bandpass", freq: 2600 + i * 160, q: 1.6, gain: 0.75 });
      noise(at, 0.02, { type: "highpass", freq: 5200, gain: 0.5 });
    }
  },
  fan: function () {
    [0, 3, 7].forEach(function (s, i) {
      tone(semi(523.25, s), i * 0.035, 0.06, { type: "triangle", gain: 0.22 });
    });
  },
  insert: function () {
    tone(semi(ROOT, -12), 0, 0.12, { gain: 0.3, glideTo: semi(ROOT, -5), glideTime: 0.1 });
    bell(semi(ROOT, 2), 0.11, 0.26, 0.32);
  },
  reload: function () {
    [0, 2, 4, 7, 9, 12].forEach(function (s, i) {
      tone(semi(440, s), i * 0.045, 0.07, { type: "triangle", gain: 0.4 });
    });
  },
  stamp: function () {
    thud(125, 49, 0.09, 0.95);
    noise(0, 0.045, { type: "lowpass", freq: 760, gain: 0.6 });
  },
  clear: function () {
    const steps = [0, 4, 7, 12, 16];
    steps.forEach(function (s, i) {
      bell(semi(ROOT, s), i * 0.08, 0.3, 0.45);
    });
    [0, 7, 12, 16].forEach(function (s) {
      bell(semi(ROOT, s), 0.48, 1.0, 0.3);
    });
  }
};

export function play(kind, value) {
  const effect = effectOverrides.get(kind)?.select(kind, value);
  soundEvents.dispatchEvent(new CustomEvent("voice", { detail: { kind, source: effect ? "effect" : "theme" } }));
  if (!enabled) {
    return;
  }
  if (!ensure()) {
    return;
  }
  unlock();
  if (effect) {
    effect();
    return;
  }
  const voice = Object.hasOwn(overrides, kind) ? overrides[kind] : voices[kind];
  if (!voice) {
    return;
  }
  const usesStreak = kind === "yes" || kind === "no" || kind === "direction" || kind === "hold";
  const shift = usesStreak ? STREAK_STEPS[Math.min((value ?? nextSwipeStreak()) - 1, STREAK_STEPS.length - 1)] : value;
  voice(shift, { tone, noise, thud, bell, semi, now: ctx.currentTime, context: ctx, output: master });
}

export function setEnabled(value) {
  enabled = value;
  window.cardsPreferences.write("sound", value ? "on" : "off");
  updateGain();
  soundEvents.dispatchEvent(new Event("change"));
}

export const isEnabled = function () {
  return enabled;
};

function updateGain() {
  if (master) {
    master.gain.value = enabled ? 0.32 * volume : 0;
  }
}

export function setVoices(voices) {
  overrides = voices;
}

export function registerVoiceOverrides(names, select) {
  const registration = { select };
  for (const name of names) {
    effectOverrides.set(name, registration);
  }
  return function () {
    for (const name of names) {
      if (effectOverrides.get(name) === registration) {
        effectOverrides.delete(name);
      }
    }
  };
}

export function setVolume(value) {
  volume = Math.max(0, Math.min(1, value));
  updateGain();
}

export function getOutput() {
  const context = ensure();
  return context ? { context, output: master } : null;
}
