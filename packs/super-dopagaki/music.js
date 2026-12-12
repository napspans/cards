import { createInstruments } from "./instruments.js";
import {
  applyMusicCue, bassAt, BREAK_HITS, EFFECT_PATTERNS, harmonyAt, idleMusic, liftFor, MELODIES,
  nextBeatStep, partPhase, RHYTHMS, seeded, STEP, STEPS_PER_BAR, STEPS_PER_BEAT
} from "./score.js";

const LOOKAHEAD = 0.06;
const SCHEDULE_MS = 20;
const LEAD_IN = 0.04;

export const musicEvents = new EventTarget();

function frequency(note) {
  return 130.8128 * 2 ** (note / 12);
}

function melodyAt(part, step, intervals, root) {
  if (!part.level) {
    return undefined;
  }
  const phase = partPhase(part, step);
  const bar = Math.floor((step - part.since) / STEPS_PER_BAR);
  const riff = MELODIES[part.pattern];
  const index = riff.findIndex(function ([at], index) {
    const delay = bar % 4 === 2 && index % 2 === 0 ? 1 : 0;
    return (at + delay) % STEPS_PER_BAR === phase;
  });
  if (index === -1 || (part.level === 1 && index >= 3)) {
    return undefined;
  }
  const [at, degree, length] = riff[index];
  const bend = part.level === 3 || bar % 4 === 3;
  const note = degree + (bar % 4 === 3 && at > 7 ? 2 : 0);
  return {
    pitch: frequency(root + 24 + intervals[note % intervals.length] + Math.floor(note / intervals.length) * 12),
    duration: STEP * Math.min(length, STEPS_PER_BAR - phase - 0.1),
    bend
  };
}

function effectAt(state, step) {
  if (state.shower?.step === step) {
    return { type: state.shower.pattern, level: 0.31 };
  }
  const { effects } = state.parts;
  const age = step - effects.since;
  if (state.mode === "finale") {
    if (age === 0 || age === STEPS_PER_BAR * 2 - 2) {
      return { type: age === 0 ? "riser" : "tape", level: 0.47 };
    }
    return undefined;
  }
  const offset = effects.level === 1 ? 20 + effects.pattern * 4 : 24;
  if (!effects.level || age % 32 !== offset) {
    return undefined;
  }
  const type = effects.level === 1 ? "stutter" : EFFECT_PATTERNS[effects.pattern];
  return { type, level: effects.level === 1 ? 0.23 : 0.34 };
}

function material(state, step) {
  const { drums, kick, bass, harmony, lead } = state.parts;
  const [root, intervals] = harmonyAt(state, step);
  const pitch = root + liftFor(state);
  const drumPhase = partPhase(drums, step);
  const hit = drums.level && (drums.level > 1 || drumPhase % 4 === 0)
    ? RHYTHMS[drums.pattern].slices.find(function ([at]) { return at === drumPhase; })
    : undefined;
  const kickPhase = partPhase(kick, step);
  const hard = kick.level && (kick.level === 1
    ? kickPhase === 0 || kickPhase === RHYTHMS[kick.pattern].kicks[1]
    : RHYTHMS[kick.pattern].kicks.includes(kickPhase));
  return {
    hit, hard, kickPhase, pitch, intervals, bassNote: bass.level ? bassAt(bass, step) : undefined,
    chordPhase: partPhase(harmony, step), melody: melodyAt(lead, step, intervals, pitch), effect: effectAt(state, step)
  };
}

function fullStep(instruments, state, step, at) {
  const { drums, kick, bass, harmony, lead } = state.parts;
  const { hit, hard, kickPhase, pitch, intervals, bassNote, chordPhase, melody, effect } = material(state, step);
  const brightness = seeded(state.seed ^ Math.floor(step / STEPS_PER_BAR))();
  if (hit) {
    const [, start, length, rate = 1, technique] = hit;
    instruments.slice(at, length, start, rate, technique, [0, 0.34, 0.58, 0.72][drums.level]);
  }
  if (hard) {
    instruments.hardKick(at, kickPhase === 0 ? (kick.level === 2 ? 0.96 : 0.78) : 0.62);
    instruments.pump(at, kickPhase === 0 ? 0.62 : 0.47);
  } else if (hit && BREAK_HITS[hit[1]].includes("kick")) {
    instruments.pump(at, 0.27);
  }
  if (bassNote) {
    const [phase, interval] = bassNote;
    const duration = STEP * Math.min(phase === 0 ? 5.6 : 4.3, STEPS_PER_BAR - phase);
    instruments.reese(at, frequency(pitch - 12 + interval), duration, brightness, [0, 0.23, 0.3, 0.37][bass.level]);
  }
  if (harmony.level) {
    const chord = intervals.map(function (note, index) {
      return frequency(pitch + note + (index === 0 ? 12 : 0));
    });
    if (state.mode === "afterglow") {
      if ((step - harmony.since) % (2 * STEPS_PER_BAR) === 0) {
        instruments.piano(at, chord, STEP * 13, 0.15);
      }
    } else {
      if (chordPhase === 0 || (chordPhase === 10 && harmony.level !== 2)) {
        instruments.piano(at, chord, STEP * (chordPhase === 0 ? 9 : 5), harmony.level === 3 ? 0.3 : 0.42);
      }
      if (harmony.level >= 2 && (chordPhase === 0 || chordPhase === 8)) {
        instruments.sawChord(at, chord, STEP * 7.3, brightness, harmony.level === 3 ? 0.39 : 0.22);
      }
      if (harmony.level === 3 && chordPhase === 4) {
        instruments.hoover(at, frequency(pitch + 12), STEP * 9.8, brightness, 0.33);
      }
    }
  }
  if (melody) {
    instruments.lead(at, melody.pitch, melody.duration, [0, 0.115, 0.13, 0.145][lead.level], melody.bend);
  }
  if (effect?.type === "riser") {
    instruments.riser(at, STEP * (state.mode === "finale" ? 7.5 : 3.8), effect.level);
  } else if (effect) {
    const tape = effect.type === "tape";
    instruments.slice(at, tape ? 2 : 1, tape ? 4 : 15, tape ? 1.25 : 1.15, effect.type, effect.level, "effects");
  }
}

function chipStep(voice, state, step, at) {
  const { drums, kick, bass, harmony, lead } = state.parts;
  const { hit, hard, pitch, intervals, bassNote, chordPhase, melody, effect } = material(state, step);
  if (effect) {
    const repeats = effect.type === "stutter" ? 3 : effect.type === "riser" ? 4 : 1;
    for (let index = 0; index < repeats; index += 1) {
      voice("effects", "noise", effect.type === "riser" ? 1200 + index * 1650 : 2400,
        at + index * STEP / repeats, STEP / (repeats + 1), effect.level * (0.5 + index * 0.1));
    }
  } else if (hit) {
    const [, start, length, rate = 1, technique] = hit;
    const hits = BREAK_HITS[rate < 0 ? start + length - 1 : start];
    const snare = hits.includes("snare");
    const repeats = technique === "stutter" ? 3 : 1;
    const center = (snare ? 2250 : hits.includes("tom") ? 1050 : 6800) * Math.abs(rate);
    for (let index = 0; index < repeats; index += 1) {
      voice("drums", "noise", center, at + index * STEP / repeats,
        repeats > 1 ? STEP / 4 : snare ? 0.11 : 0.038, (snare ? 0.29 : 0.15) * (0.4 + drums.level * 0.2));
    }
  }
  if (hard) {
    voice("kick", "triangle", 157, at, 0.12, kick.level === 2 ? 0.49 : 0.38, 43);
  } else if (bassNote) {
    voice("bass", "triangle", frequency(pitch - 12 + bassNote[1]), at, STEP * (1 + bass.level * 0.45), 0.19);
  } else if (hit && BREAK_HITS[hit[1]].includes("kick")) {
    voice("drums", "triangle", 122, at, 0.078, 0.29, 43);
  }
  const afterglow = state.mode === "afterglow";
  const arpeggio = afterglow ? (step - harmony.since) % 32 < 8 && chordPhase % 2 === 0
    : chordPhase % (harmony.level === 3 ? 1 : 2) === 0;
  if (harmony.level && arpeggio) {
    const note = intervals[(chordPhase + Math.floor((step - harmony.since) / STEPS_PER_BAR)) % intervals.length];
    const hoover = harmony.level === 3 && chordPhase === 4;
    const tone = frequency(pitch + note + (chordPhase >= 8 ? 24 : 12));
    voice("harmony", "square", hoover ? tone * 0.77 : tone, at, STEP * 0.78,
      afterglow ? 0.027 : 0.04 + harmony.level * 0.014, tone);
  }
  if (melody) {
    voice("lead", "pulse", melody.pitch, at, melody.duration, [0, 0.075, 0.09, 0.105][lead.level],
      melody.bend ? melody.pitch * 1.12 : undefined);
  }
}

function partsToCut(previous, state, step) {
  const changed = Object.keys(state.parts).filter(function (name) {
    return previous.parts[name] !== state.parts[name];
  });
  if (step > 0 && (liftFor(previous) !== liftFor(state) || harmonyAt(previous, step - 1) !== harmonyAt(state, step))) {
    return [...new Set([...changed, "harmony", "bass", "lead"])];
  }
  return changed;
}

function volumeFor(setting) {
  const mix = Number(setting ?? 1);
  return Number.isFinite(mix) ? Math.min(1, Math.max(0, mix)) : 1;
}

export function makeMusic(context, output, chip, pixel, value, resume) {
  const volume = context.createGain();
  const duck = context.createGain();
  let level = volumeFor(value);
  volume.gain.value = level;
  volume.connect(duck).connect(output);

  let { state, step } = resume;
  const instruments = pixel ? undefined : createInstruments(context, volume);
  const origin = context.currentTime + LEAD_IN - step * STEP;
  const cues = new Map();
  let reserved;

  function chipVoice(part, type, pitch, at, duration, level, end) {
    chip.voice("music", type, pitch, at, duration, level, end, volume, part);
  }

  function resolve(beatStep) {
    const actions = cues.get(beatStep);
    return actions ? actions.reduce(function (next, cue) {
      return applyMusicCue(next, cue, beatStep);
    }, state) : idleMusic(state, beatStep);
  }

  function commit(next, at) {
    if (state !== next) {
      state = next;
      musicEvents.dispatchEvent(new CustomEvent("change", { detail: { state, at } }));
    }
  }

  function commitSounded(now) {
    if (reserved && reserved.at <= now) {
      commit(reserved.state, reserved.at);
      cues.delete(reserved.step);
      reserved = undefined;
    }
  }

  function cut(at, changed = []) {
    if (instruments) {
      instruments.cut(at, changed);
    } else {
      chip.cutMusic(at, changed);
    }
  }

  function tick() {
    const now = context.currentTime;
    commitSounded(now);
    while (origin + step * STEP < now) {
      if (step % STEPS_PER_BEAT === 0) {
        commit(resolve(step), origin + step * STEP);
        cues.delete(step);
      }
      step += 1;
    }
    const at = origin + step * STEP;
    if (!reserved && at < now + LOOKAHEAD) {
      const next = step % STEPS_PER_BEAT === 0 ? resolve(step) : state;
      const changed = partsToCut(state, next, step);
      if (changed.length) {
        cut(at, changed);
      }
      if (instruments) {
        fullStep(instruments, next, step, at);
      } else {
        chipStep(chipVoice, next, step, at);
      }
      reserved = { step, at, state: next };
      step += 1;
    }
  }

  const timer = setInterval(tick, SCHEDULE_MS);
  tick();
  return {
    beatPhase: function () {
      if (level > 0 && context.state === "running") {
        const beats = Math.max(0, context.currentTime - origin) / (STEP * STEPS_PER_BEAT);
        return beats % 1;
      }
    },
    cue: function (cue) {
      const now = context.currentTime;
      const target = nextBeatStep(origin, now);
      commitSounded(now);
      const actions = cues.get(target) ?? [];
      actions.push(cue);
      cues.set(target, actions);
      if (reserved?.step === target) {
        cut(reserved.at);
        step = reserved.step;
        reserved = undefined;
      }
      tick();
    },
    setVolume: function (setting) {
      level = volumeFor(setting);
      volume.gain.setTargetAtTime(level, context.currentTime, 0.025);
    },
    duck: function (duration) {
      const now = context.currentTime;
      duck.gain.cancelScheduledValues(now);
      duck.gain.setTargetAtTime(0.6, now, 0.018);
      duck.gain.setTargetAtTime(1, now + duration, 0.11);
    },
    dispose: function () {
      clearInterval(timer);
      commitSounded(context.currentTime);
      chip?.stop("music");
      instruments?.dispose();
      volume.disconnect();
      duck.disconnect();
      const resumeAt = Math.ceil((reserved?.step ?? step) / STEPS_PER_BEAT) * STEPS_PER_BEAT;
      for (const actions of cues.values()) {
        for (const cue of actions) {
          state = applyMusicCue(state, cue, resumeAt);
        }
      }
      return { state, step: resumeAt };
    }
  };
}
