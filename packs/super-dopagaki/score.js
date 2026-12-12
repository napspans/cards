export const BPM = 192;
export const STEP = 60 / BPM / 4;
export const STEPS_PER_BAR = 16;
const PHRASE_BARS = 8;
const MINOR = [0, 3, 7, 10];
const MAJOR = [0, 4, 7, 11];
const DOMINANT = [0, 4, 7, 10];
const SUS = [0, 5, 7, 10];

const Cm = [0, MINOR];
const Ab = [-4, MAJOR];
const Eb = [3, MAJOR];
const Bb = [-2, DOMINANT];
const Fm = [5, MINOR];
const G = [-5, DOMINANT];
const Gsus = [-5, SUS];
const Db = [1, MAJOR];

export const PROGRESSIONS = [
  [Cm, Cm, Ab, Ab, Eb, Bb, Fm, G],
  [Cm, Eb, Fm, Ab, Cm, Bb, Ab, Gsus],
  [Ab, Eb, Bb, Cm, Fm, Eb, Db, G],
  [Fm, Ab, Cm, Bb, Ab, Db, Gsus, G]
];

export const MELODIES = [
  [[0, 2, 2], [3, 4, 1], [6, 3, 2], [10, 1, 2], [14, 2, 1]],
  [[2, 4, 3], [7, 1, 1], [8, 2, 2], [12, 5, 3]],
  [[0, 5, 4], [5, 4, 2], [9, 2, 2], [12, 1, 2], [15, 0, 1]],
  [[1, 0, 2], [4, 1, 1], [6, 2, 1], [8, 4, 3], [13, 6, 2]],
  [[0, 3, 5], [7, 2, 1], [10, 0, 3], [14, 1, 2]],
  [[2, 2, 1], [4, 2, 1], [7, 3, 2], [11, 5, 2], [14, 4, 1]],
  [[0, 0, 3], [4, 4, 3], [8, 6, 3], [12, 2, 3]],
  [[3, 5, 2], [6, 3, 1], [8, 1, 4], [13, 3, 1], [15, 4, 1]]
];

export const BREAK_HITS = [
  ["kick", "hat"], ["hat"], ["ride"], ["kick"], ["snare", "hat"], ["hat"], ["hat"], ["tom"],
  ["kick", "ride"], ["hat"], ["kick", "hat"], ["hat"], ["snare", "ride"], ["hat"], ["tom"], ["snare"]
];

export const RHYTHMS = [
  { kicks: [0, 7, 10], slices: [[0, 0, 4], [4, 4, 3], [7, 8, 1], [8, 2, 2], [10, 10, 2], [12, 12, 3], [15, 15, 1]] },
  { kicks: [0, 3, 8, 14], slices: [[0, 8, 3], [3, 3, 1], [4, 12, 2], [6, 4, 1, 1.45], [7, 7, 1], [8, 0, 4], [12, 4, 2], [14, 10, 2]] },
  { kicks: [0, 6, 11], slices: [[0, 0, 2], [2, 6, 2, -1], [4, 4, 2], [6, 8, 2], [8, 15, 1, 1.25, "stutter"], [10, 7, 1], [11, 3, 1], [12, 12, 4]] },
  { kicks: [0, 5, 8, 13], slices: [[0, 0, 4], [4, 4, 1], [5, 10, 2], [7, 4, 1, 1.6, "stutter"], [8, 8, 4], [12, 12, 1], [13, 0, 2], [15, 7, 1, -1]] },
  { kicks: [0, 2, 9, 10], slices: [[0, 3, 2], [2, 8, 2], [4, 12, 3], [7, 2, 2, -0.85], [9, 0, 1], [10, 10, 2], [12, 4, 1], [13, 14, 1], [14, 4, 2, 1.2, "crush"]] },
  { kicks: [0, 6, 8, 15], slices: [[0, 8, 3], [3, 14, 1, 1.45], [4, 15, 1, 1.15, "stutter"], [6, 3, 2], [8, 0, 4], [12, 12, 2], [14, 7, 1], [15, 10, 1]] },
  { kicks: [0, 4, 7, 11], slices: [[0, 0, 2], [2, 4, 2, -0.85], [4, 8, 2], [6, 4, 1], [7, 3, 1], [8, 2, 3], [11, 10, 1], [12, 12, 2], [14, 7, 2, 0.85, "crush"]] },
  { kicks: [0, 3, 9, 14], slices: [[0, 0, 3], [3, 3, 1], [4, 4, 3], [7, 14, 1, 1.3], [8, 12, 1, 1.5, "stutter"], [9, 8, 3], [12, 15, 1, -1], [13, 4, 1], [14, 10, 2]] }
];

export function seeded(seed) {
  let state = seed >>> 0;
  return function () {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}


export const STEPS_PER_BEAT = 4;
export const EFFECT_PATTERNS = ["stutter", "riser", "tape"];
const IDLE_STEPS = 8 * STEPS_PER_BEAT;
const FINALE_STEPS = 2 * STEPS_PER_BAR;

const BASS_PATTERNS = [
  [[0, 0], [8, 0], [12, 7]],
  [[0, 0], [6, 0], [11, 7]],
  [[0, 0], [4, 7], [9, 0], [14, 3]],
  [[0, 0], [3, 0], [8, 3], [12, 7]]
];

const PARTS = {
  drums: { thresholds: [0, 0.25, 0.5], patterns: RHYTHMS },
  kick: { thresholds: [0.5, 0.8], patterns: RHYTHMS },
  bass: { thresholds: [0.1, 0.35, 0.65], patterns: BASS_PATTERNS },
  harmony: { thresholds: [0, 0.4, 0.8], patterns: PROGRESSIONS },
  lead: { thresholds: [0.25, 0.6, 0.8], patterns: MELODIES },
  effects: { thresholds: [0.7, 0.8], patterns: EFFECT_PATTERNS }
};

const NAMES = Object.keys(PARTS);
const SWIPE_PARTS = ["drums", "bass", "harmony", "lead"];

export function partLevels(ratio) {
  return Object.fromEntries(NAMES.map(function (part) {
    return [part, PARTS[part].thresholds.filter(function (threshold) { return ratio >= threshold; }).length];
  }));
}

export function nextBeatStep(origin, now) {
  const length = STEP * STEPS_PER_BEAT;
  const beat = Math.max(0, Math.ceil((now - origin) / length));
  return (origin + beat * length > now ? beat : beat + 1) * STEPS_PER_BEAT;
}

export function initialMusic(seed, step = 0) {
  const levels = partLevels(0);
  const random = seeded(seed);
  const parts = Object.fromEntries(NAMES.map(function (part) {
    return [part, {
      level: levels[part], pattern: Math.floor(random() * PARTS[part].patterns.length), since: step
    }];
  }));
  return {
    seed, parts, ratio: 0, mode: "deck", swipes: 0, lastSwipe: [], shower: null, nextIdle: step + IDLE_STEPS
  };
}

function changeParts(state, levels, changed, step, random, restart = false) {
  return Object.fromEntries(NAMES.map(function (name) {
    const part = state.parts[name];
    const level = levels[name];
    const swap = changed.includes(name);
    if (!restart && !swap && part.level === level) {
      return [name, part];
    }
    const count = PARTS[name].patterns.length;
    const pattern = swap ? (part.pattern + 1 + Math.floor(random() * (count - 1))) % count : part.pattern;
    return [name, { level, pattern, since: step }];
  }));
}

export function applyMusicCue(state, cue, step) {
  if (cue.word === "reset") {
    return initialMusic(state.seed, step);
  }
  if (cue.word === "clear") {
    if (state.mode !== "deck") {
      return state;
    }
    const parts = changeParts(state, partLevels(1), [], step, null, true);
    return { ...state, parts, mode: "finale", ratio: 1, finaleEnd: step + FINALE_STEPS, shower: null };
  }
  const { ratio, shower } = cue;
  const levels = partLevels(ratio);
  const random = seeded(state.seed ^ Math.imul(state.swipes + 1, 0x9e3779b1));
  const eligible = SWIPE_PARTS.filter(function (part) {
    return levels[part] > 0 && !state.lastSwipe.includes(part);
  });
  const first = eligible.splice(Math.floor(random() * eligible.length), 1)[0];
  const changed = [first];
  const second = eligible.filter(function (part) {
    return !(first === "drums" && part === "harmony" || first === "harmony" && part === "drums");
  });
  if (second.length && random() < 0.5) {
    changed.push(second[Math.floor(random() * second.length)]);
  }
  const parts = changeParts(state, levels, changed, step, random, state.mode !== "deck");
  const surprise = shower ? { step, pattern: random() < 0.5 ? "stutter" : "riser" } : null;
  return {
    ...state, parts, ratio, mode: "deck", swipes: state.swipes + 1, lastSwipe: changed,
    shower: surprise, nextIdle: step + IDLE_STEPS
  };
}

export function idleMusic(state, step) {
  if (state.mode === "finale" && step >= state.finaleEnd) {
    const levels = { ...partLevels(-1), harmony: 1 };
    const parts = changeParts(state, levels, [], step, null, true);
    return { ...state, parts, mode: "afterglow" };
  }
  if (state.mode !== "deck" || step < state.nextIdle) {
    return state;
  }
  const sounding = NAMES.filter(function (name) { return state.parts[name].level > 0; });
  const levels = partLevels(state.ratio);
  const random = seeded(state.seed ^ Math.imul(step, 0x85ebca6b));
  const changed = [sounding[Math.floor(random() * sounding.length)]];
  const parts = changeParts(state, levels, changed, step, random);
  return { ...state, parts, nextIdle: step + IDLE_STEPS };
}

export function partPhase(part, step) {
  return (step - part.since) % STEPS_PER_BAR;
}

export function harmonyAt(state, step) {
  const { harmony } = state.parts;
  if (state.mode === "finale") {
    return step - harmony.since < STEPS_PER_BAR ? G : Cm;
  }
  if (state.mode === "afterglow") {
    return Cm;
  }
  const progression = PROGRESSIONS[harmony.pattern];
  const bar = Math.floor((step - harmony.since) / STEPS_PER_BAR);
  return progression[bar % progression.length];
}

export function liftFor(state) {
  return state.mode === "afterglow" || state.parts.harmony.level === 3 ? 2 : 0;
}

export function bassAt(part, step) {
  const phase = partPhase(part, step);
  if (part.level === 1 && phase !== 0 && phase !== 8 && phase !== 9) {
    return undefined;
  }
  return BASS_PATTERNS[part.pattern].find(function ([at]) { return at === phase; });
}
