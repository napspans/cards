import { makeMusic } from "./music.js";
import { applyMusicCue, initialMusic } from "./score.js";
import { completionTail, swipeSound } from "./swipe-sound.js";

const EVENT_STEPS = { insert: 7, last: 4, sticky: -7 };

function frequency(note) {
  return 220 * 2 ** (note / 12);
}

function makeSynth(context, output) {
  const sources = new Set();
  const noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.5), context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = Math.random() * 2 - 1;
  }
  function voice(type, pitch, at, duration, level, end = pitch) {
    const isNoise = type === "noise";
    const source = isNoise ? context.createBufferSource() : context.createOscillator();
    const gain = context.createGain();
    let filter;
    if (isNoise) {
      source.buffer = noise;
      filter = context.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = pitch;
      filter.Q.value = 0.65;
      source.connect(filter);
      filter.connect(gain);
    } else {
      source.type = type;
      source.frequency.setValueAtTime(pitch, at);
      source.frequency.exponentialRampToValueAtTime(end, at + duration);
      source.connect(gain);
    }
    gain.connect(output);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    sources.add(source);
    source.onended = function () {
      sources.delete(source);
      source.disconnect();
      filter?.disconnect();
      gain.disconnect();
    };
    source.start(at);
    source.stop(at + duration);
  }

  return {
    voice,
    stop: function () {
      for (const source of sources) {
        source.stop();
      }
      sources.clear();
    }
  };
}

function playFanfare(voice, now) {
  const notes = [0, 4, 7, 12, 16, 19, 24, 28];
  for (const [index, note] of notes.entries()) {
    const at = now + 0.08 + index * 0.105;
    const pitch = frequency(note + 12);
    voice("triangle", pitch, at, 0.19, 0.105, pitch * 1.025);
    voice("sine", pitch * 2.01, at + 0.044, 0.24, 0.071);
    voice("sine", pitch * 3.97, at + 0.028, 0.15, 0.038);
  }

  for (const [offset, note] of [[0, 0], [0.42, 7], [0.94, 12]]) {
    const at = now + offset;
    const pitch = frequency(note);
    for (const [ratio, duration, level] of [[1, 1.12, 0.2], [2.76, 0.78, 0.15], [4.08, 0.53, 0.097],
      [5.43, 0.34, 0.074]]) {
      voice("sine", pitch * ratio, at, duration, level);
    }
  }
  const resolve = now + 1.04;
  for (const [index, note] of [12, 16, 19].entries()) {
    voice("triangle", frequency(note), resolve, 1.12, index === 0 ? 0.19 : 0.105);
  }
}

function playCue(voice, now, cue) {
  if (cue.word === "clear") {
    playFanfare(voice, now);
    playNotes(voice, now, completionTail(false));
    return;
  }
  const pitch = frequency(9 + EVENT_STEPS[cue.word]);
  voice("sawtooth", pitch, now, 0.16, 0.15, pitch * 2);
  voice("sine", pitch * 2.5, now + 0.055, 0.29, 0.16);
  voice("triangle", pitch * 1.5, now + 0.055, 0.19, 0.23);
  if (cue.word === "sticky") {
    voice("noise", 2750, now, 0.07, 0.21);
  }
}

function playNotes(voice, now, notes) {
  let end = now;
  for (const [type, pitch, at, duration, level, target] of notes) {
    voice(type, pitch, now + at, duration, level, target);
    end = Math.max(end, now + at + duration);
  }
  return end;
}

export function createAudio(sound, read) {
  let audio;
  let effects;
  let music;
  let resume = { state: initialMusic(Math.floor(Math.random() * 4294967296)), step: 0 };
  let swipeEnd = 0;

  function stopEffects() {
    swipeEnd = 0;
    effects?.stop();
  }

  function stopMusic() {
    if (music) {
      resume = music.dispose();
      music = undefined;
    }
  }

  function getAudio() {
    if (!audio) {
      audio = sound.getOutput();
      audio?.context.addEventListener("statechange", sync);
    }
    return audio;
  }

  function sync() {
    if (!sound.isEnabled() || document.hidden) {
      stopEffects();
      stopMusic();
      return;
    }
    if (read("bgm") !== "on") {
      stopMusic();
      return;
    }
    const engine = getAudio();
    if (engine?.context.state === "running") {
      const volume = read("bgmVolume");
      music ??= makeMusic(engine.context, engine.output, null, false, volume, resume);
      music.setVolume(volume);
    } else {
      stopMusic();
    }
  }

  return {
    sync,
    stopEffects,
    beatPhase: function () {
      return music?.beatPhase();
    },
    musicCue: function (cue) {
      if (music) {
        music.cue(cue);
      } else {
        resume = { ...resume, state: applyMusicCue(resume.state, cue, resume.step) };
      }
    },
    play: function (cue) {
      if (!sound.isEnabled() || document.hidden) {
        return;
      }
      const engine = getAudio();
      if (!engine) {
        return;
      }
      const { context, output } = engine;
      if (context.state !== "running") {
        return;
      }
      const now = context.currentTime;
      const afterSwipe = swipeEnd > now && (cue.word === "last" || cue.word === "clear");
      const start = afterSwipe ? swipeEnd : now;
      if (!afterSwipe) {
        stopEffects();
      }
      music?.duck(cue.word === "clear" ? 2.16 : 0.42);
      effects ??= makeSynth(context, output);
      if (cue.direction) {
        swipeEnd = playNotes(effects.voice, start, swipeSound(cue.ratio, cue.direction, false, cue.shower));
      } else {
        playCue(effects.voice, start, cue);
      }
    },
    dispose: function () {
      audio?.context.removeEventListener("statechange", sync);
      stopEffects();
      stopMusic();
    }
  };
}
