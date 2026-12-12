import { BREAK_HITS, seeded, STEP } from "./score.js";

const MIN_GAIN = 0.0001;
const BREAK_TIME = BREAK_HITS.length * STEP;
const breakCache = new WeakMap();

export function fadeNote(gate, at, now) {
  const start = Math.max(now, at - 0.012);
  if (start < at) {
    gate.gain.cancelScheduledValues(start);
    gate.gain.setValueAtTime(1, start);
    gate.gain.linearRampToValueAtTime(0, at);
  }
}

function noiseBuffer(context, seconds, seed) {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  const random = seeded(seed);
  for (let index = 0; index < data.length; index += 1) {
    data[index] = random() * 2 - 1;
  }
  return buffer;
}

function envelope(gain, at, duration, level, attack = 0.003, sustain = MIN_GAIN) {
  gain.setValueAtTime(MIN_GAIN, at);
  gain.exponentialRampToValueAtTime(level, at + attack);
  if (sustain > MIN_GAIN) {
    gain.exponentialRampToValueAtTime(sustain, at + duration * 0.72);
  }
  gain.exponentialRampToValueAtTime(MIN_GAIN, at + duration);
}

function createSynth(context) {
  const sources = new Set();
  const noise = noiseBuffer(context, 2, 115);
  const groups = new Set();

  function group(part, at, destination) {
    const gate = gainNode(context, 1, destination);
    const note = { gate, part, at, until: at, sources: new Map() };
    groups.add(note);
    return note;
  }

  function cut(at, parts) {
    for (const note of groups) {
      if (note.until <= at || (note.at < at && !parts.includes(note.part))) {
        continue;
      }
      if (note.at < at) {
        fadeNote(note.gate, at, context.currentTime);
      }
      for (const [source, until] of note.sources) {
        if (until > at) {
          source.stop(at);
        }
      }
      note.until = at;
    }
  }

  function track(source, nodes, at, duration, note, offset, sourceDuration) {
    const until = at + duration;
    sources.add(source);
    if (note) {
      note.until = Math.max(note.until, until);
      note.sources.set(source, until);
    }
    source.onended = function () {
      sources.delete(source);
      if (note) {
        note.sources.delete(source);
        if (!note.sources.size) {
          groups.delete(note);
          note.gate.disconnect();
        }
      }
      source.disconnect();
      for (const node of nodes) {
        node.disconnect();
      }
    };
    if (offset === undefined) {
      source.start(at);
    } else {
      source.start(at, offset, sourceDuration);
    }
    source.stop(until);
  }

  function oscillator(type, pitch, at, duration, destination, options) {
    const { level, end, glide = duration, detune = 0, cutoff, attack, sustain, note } = options;
    const source = context.createOscillator();
    const amp = context.createGain();
    source.type = type;
    source.frequency.setValueAtTime(pitch, at);
    if (end) {
      source.frequency.exponentialRampToValueAtTime(end, at + glide);
    }
    source.detune.value = detune;
    source.connect(amp).connect(destination);
    envelope(amp.gain, at, duration, level, attack, sustain);
    track(source, [amp, ...(cutoff ? [cutoff] : [])], at, duration, note);
  }

  function filteredNoise(type, from, to, q, at, duration, level, destination, attack, note) {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const amp = context.createGain();
    source.buffer = noise;
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + duration);
    source.connect(filter).connect(amp).connect(destination);
    envelope(amp.gain, at, duration, level, attack);
    track(source, [filter, amp], at, duration, note, Math.random() * (2 - duration), duration);
  }

  function sample({ buffer, at, duration, offset, available, rate, level, tape, note }) {
    const source = context.createBufferSource();
    const amp = context.createGain();
    source.buffer = buffer;
    source.playbackRate.setValueAtTime(rate, at);
    if (tape) {
      source.playbackRate.exponentialRampToValueAtTime(rate * 0.12, at + duration);
    }
    amp.gain.setValueAtTime(MIN_GAIN, at);
    amp.gain.linearRampToValueAtTime(level, at + 0.002);
    amp.gain.setValueAtTime(level, at + duration - 0.006);
    amp.gain.linearRampToValueAtTime(0, at + duration);
    source.connect(amp).connect(note.gate);
    track(source, [amp], at, duration, note, offset, available);
  }

  return {
    oscillator,
    filteredNoise,
    sample,
    track,
    group,
    cut,
    stop: function () {
      for (const source of sources) {
        source.stop();
      }
      sources.clear();
    }
  };
}

function drum(synth, name, at, destination, scale = 1, pitch = 1, note) {
  function tone(type, from, to, duration, level, glide = duration) {
    synth.oscillator(type, from * pitch, at, duration, destination, { level: level * scale, end: to * pitch, glide, note });
  }

  function noise(type, from, to, q, duration, level) {
    synth.filteredNoise(type, from * pitch, to * pitch, q, at, duration, level * scale, destination, undefined, note);
  }

  switch (name) {
    case "kick":
      tone("sine", 176, 47, 0.18, 0.78, 0.036);
      noise("highpass", 4800, 2800, 0.75, 0.019, 0.23);
      break;
    case "snare":
      tone("triangle", 220, 153, 0.11, 0.34, 0.043);
      tone("sine", 342, 255, 0.037, 0.16);
      noise("bandpass", 1820, 910, 1.15, 0.165, 0.53);
      noise("highpass", 6100, 2900, 0.7, 0.095, 0.48);
      noise("bandpass", 4200, 2300, 2.2, 0.035, 0.42);
      break;
    case "hat":
      noise("highpass", 8900, 5900, 0.7, 0.048, 0.25);
      noise("bandpass", 11500, 8200, 4, 0.034, 0.16);
      break;
    case "ride":
      noise("highpass", 9100, 4800, 0.8, 0.27, 0.24);
      for (const partial of [1273, 2141, 3565]) {
        tone("square", partial, partial * 0.99, 0.16, 0.023);
      }
      break;
    case "tom":
      tone("sine", 223, 87, 0.2, 0.52, 0.077);
      tone("triangle", 334, 130, 0.09, 0.21);
      noise("bandpass", 1220, 620, 1.5, 0.04, 0.13);
      break;
  }
}

function saturate(context, amount) {
  const drive = context.createWaveShaper();
  drive.curve = Float32Array.from({ length: 1025 }, function (_, index) {
    return Math.tanh((index / 512 - 1) * amount);
  });
  drive.oversample = "2x";
  return drive;
}

function gainNode(context, value, destination) {
  const gain = context.createGain();
  gain.gain.value = value;
  gain.connect(destination);
  return gain;
}

async function renderBreak(context) {
  const Offline = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
  if (!Offline) {
    return null;
  }
  const offline = new Offline(1, Math.ceil(context.sampleRate * BREAK_TIME), context.sampleRate);
  const synth = createSynth(offline);
  const drive = saturate(offline, 1.8);
  drive.connect(offline.destination);
  BREAK_HITS.forEach(function (hits, step) {
    for (const name of hits) {
      const accent = step === 0 || step === 4 || step === 8 || step === 12;
      drum(synth, name, step * STEP, drive, accent ? 0.87 : 0.63);
    }
  });
  const straight = await offline.startRendering();
  const reversed = context.createBuffer(1, straight.length, straight.sampleRate);
  const crushed = context.createBuffer(1, straight.length, straight.sampleRate);
  const original = straight.getChannelData(0);
  const held = crushed.getChannelData(0);
  reversed.getChannelData(0).set(original);
  reversed.getChannelData(0).reverse();
  for (let index = 0; index < held.length; index += 1) {
    held[index] = Math.round(original[index - index % 5] * 15) / 15;
  }
  return { straight, reversed, crushed };
}

function breakFor(context) {
  if (!breakCache.has(context)) {
    breakCache.set(context, renderBreak(context).catch(function () { return null; }));
  }
  return breakCache.get(context);
}

function impulse(context) {
  const length = Math.ceil(context.sampleRate * 1.35);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  const random = seeded(192);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    let previous = 0;
    for (let index = 0; index < length; index += 1) {
      previous = previous * 0.63 + (random() * 2 - 1) * 0.37;
      data[index] = previous * (1 - index / length) ** 3.5 * Math.min(1, index / 350);
    }
    for (const [time, level] of [[0.023, 0.55], [0.039, -0.34], [0.067, 0.21]]) {
      data[Math.round((time + channel * 0.007) * context.sampleRate)] += level;
    }
  }
  return buffer;
}

export function createInstruments(context, output) {
  const synth = createSynth(context);
  const mix = context.createDynamicsCompressor();
  mix.threshold.value = -12;
  mix.ratio.value = 4;
  mix.attack.value = 0.004;
  mix.release.value = 0.11;
  mix.connect(output);
  const rhythm = gainNode(context, 0.62, mix);
  const gabber = saturate(context, 10);
  const kickLowpass = context.createBiquadFilter();
  kickLowpass.type = "lowpass";
  kickLowpass.frequency.value = 2700;
  const kickLevel = gainNode(context, 0.26, mix);
  gabber.connect(kickLowpass).connect(kickLevel);
  const sidechain = gainNode(context, 1, mix);
  const harmony = gainNode(context, 0.8, sidechain);
  const room = context.createConvolver();
  room.buffer = impulse(context);
  const wet = gainNode(context, 0.23, sidechain);
  harmony.connect(room).connect(wet);
  let kit;
  let disposed = false;
  breakFor(context).then(function (buffers) {
    if (!disposed) {
      kit = buffers;
    }
  });

  function pump(at, strength) {
    const gain = sidechain.gain;
    if (gain.cancelAndHoldAtTime) {
      gain.cancelAndHoldAtTime(at);
    } else {
      gain.cancelScheduledValues(at);
      gain.setValueAtTime(gain.value, at);
    }
    gain.linearRampToValueAtTime(1 - strength, at + 0.009);
    gain.setTargetAtTime(1, at + 0.016, 0.046);
  }

  function slice(at, steps, start, rate, effect, level, part = "drums") {
    const backwards = rate < 0;
    const speed = Math.abs(rate);
    const available = steps * STEP;
    const duration = effect === "stutter" ? STEP / 3 : Math.min(available, available / speed);
    const repetitions = effect === "stutter" ? 3 : 1;
    for (let hit = 0; hit < repetitions; hit += 1) {
      const time = at + hit * duration;
      const accent = level * (1 - hit * 0.15);
      const note = synth.group(part, time, rhythm);
      if (!kit) {
        const sourceStep = backwards ? start + steps - 1 : start;
        for (const name of BREAK_HITS[sourceStep]) {
          drum(synth, name, time, note.gate, accent * 0.65, speed, note);
        }
      } else {
        const buffer = backwards ? kit.reversed : effect === "crush" ? kit.crushed : kit.straight;
        const offset = backwards ? Math.max(0, buffer.duration - (start + steps) * STEP) : start * STEP;
        synth.sample({
          buffer, at: time, duration, offset, available, rate: speed,
          level: accent, tape: effect === "tape", note
        });
      }
    }
  }

  function hardKick(at, level) {
    const note = synth.group("kick", at, gabber);
    synth.oscillator("sine", 189, at, 0.29, note.gate, {
      level, end: 46, glide: 0.045, sustain: level * 0.11, note
    });
    synth.filteredNoise("bandpass", 3300, 1150, 0.8, at, 0.041, level * 0.31, note.gate, undefined, note);
  }

  function reese(at, pitch, duration, brightness, level) {
    const note = synth.group("bass", at, sidechain);
    for (const detune of [-13, 13]) {
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = 2.6;
      filter.frequency.setValueAtTime(240 + 240 * brightness, at);
      filter.frequency.exponentialRampToValueAtTime(650 + 950 * brightness, at + duration * 0.38);
      filter.frequency.exponentialRampToValueAtTime(185, at + duration);
      filter.connect(note.gate);
      synth.oscillator("sawtooth", pitch, at, duration, filter,
        { level: level * 0.5, detune, sustain: level * 0.21, cutoff: filter, note });
    }
  }

  function sawChord(at, pitches, duration, brightness, level) {
    const note = synth.group("harmony", at, harmony);
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1500 + brightness * 2600, at);
    filter.frequency.exponentialRampToValueAtTime(720, at + duration);
    filter.connect(note.gate);
    const group = context.createGain();
    group.connect(filter);
    const count = pitches.length * 5;
    const amp = group.gain;
    envelope(amp, at, duration, level / count, 0.026, level / count * 0.5);
    let remaining = count;
    for (const pitch of pitches) {
      for (const detune of [-22, -9, 0, 9, 22]) {
        const source = context.createOscillator();
        source.type = "sawtooth";
        source.frequency.value = pitch;
        source.detune.value = detune;
        source.connect(group);
        synth.track(source, [], at, duration, note);
        source.addEventListener("ended", function () {
          remaining -= 1;
          if (!remaining) {
            group.disconnect();
            filter.disconnect();
          }
        }, { once: true });
      }
    }
  }

  function piano(at, pitches, duration, level) {
    const note = synth.group("harmony", at, harmony);
    for (const pitch of pitches) {
      for (const [ratio, gain, tail] of [[1, 0.52, 1], [2.01, 0.31, 0.55], [3.99, 0.17, 0.21]]) {
        synth.oscillator("sine", pitch * ratio, at, duration * tail, note.gate,
          { level: level * gain / pitches.length, attack: 0.002, note });
      }
    }
  }

  function hoover(at, pitch, duration, brightness, level) {
    const note = synth.group("harmony", at, harmony);
    for (const [ratio, detune, type] of [[0.5, -15, "sawtooth"], [1, 18, "sawtooth"], [1, 0, "square"]]) {
      const filter = context.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 1.75;
      filter.frequency.setValueAtTime(450, at);
      filter.frequency.exponentialRampToValueAtTime(1750 + brightness * 1350, at + duration * 0.5);
      filter.frequency.exponentialRampToValueAtTime(580, at + duration);
      filter.connect(note.gate);
      synth.oscillator(type, pitch * 0.77 * ratio, at, duration, filter,
        { level: level / 3, end: pitch * ratio, detune, attack: 0.017, sustain: level * 0.13, cutoff: filter, note });
    }
  }

  function lead(at, pitch, duration, level, glide) {
    const note = synth.group("lead", at, harmony);
    synth.oscillator("triangle", pitch, at, duration, note.gate, { level, end: glide ? pitch * 1.12 : pitch, note });
    synth.oscillator("square", pitch * 0.997, at, duration * 0.7, note.gate, { level: level * 0.21, note });
  }

  return {
    pump, slice, hardKick, reese, sawChord, piano, hoover, lead,
    cut: function (at, parts) {
      synth.cut(at, parts);
      if (!parts.length) {
        const gain = sidechain.gain;
        if (gain.cancelAndHoldAtTime) {
          gain.cancelAndHoldAtTime(at);
        } else {
          gain.cancelScheduledValues(at);
        }
        gain.setTargetAtTime(1, at, 0.046);
      }
    },
    riser: function (at, duration, level) {
      const note = synth.group("effects", at, harmony);
      synth.filteredNoise("bandpass", 440, 9500, 1.15, at, duration, level, note.gate, duration * 0.86, note);
    },
    dispose: function () {
      disposed = true;
      synth.stop();
      for (const node of [mix, rhythm, gabber, kickLowpass, kickLevel, sidechain, harmony, room, wet]) {
        node.disconnect();
      }
    }
  };
}
