const READER = 1567.98;
const CHIME = 659.25;
const MELODY_BEAT = 0.32;
const PULSE_HARMONICS = 24;
const PULSE_WIDTH = 0.25;
const pulseWaves = new WeakMap();

function narrowPulse(context) {
  if (!pulseWaves.has(context)) {
    const cosine = new Float32Array(PULSE_HARMONICS + 1);
    const sine = new Float32Array(PULSE_HARMONICS + 1);
    for (let harmonic = 1; harmonic <= PULSE_HARMONICS; harmonic += 1) {
      cosine[harmonic] = 2 * Math.sin(Math.PI * harmonic * PULSE_WIDTH) / (Math.PI * harmonic);
    }
    pulseWaves.set(context, context.createPeriodicWave(cosine, sine));
  }
  return pulseWaves.get(context);
}

function note(audio, voice, frequency, at, length, level, end = frequency) {
  const { context, output, now } = audio;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const start = now + at;
  const stop = start + length;
  if (voice === "pulse") {
    oscillator.setPeriodicWave(narrowPulse(context));
  } else {
    oscillator.type = voice;
  }
  oscillator.frequency.setValueAtTime(frequency, start);
  oscillator.frequency.exponentialRampToValueAtTime(end, stop);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(level, start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, stop);
  oscillator.connect(gain);
  gain.connect(output);
  oscillator.start(start);
  oscillator.stop(stop);
}

function can(audio, frequency, at) {
  note(audio, "triangle", frequency, at, 0.13, 0.42, frequency / 2);
  note(audio, "pulse", frequency * 4, at, 0.045, 0.11, frequency * 2);
  audio.noise(at, 0.045, { type: "bandpass", freq: 1450, q: 1.4, gain: 0.27 });
}

const voices = {
  yes: function (shift, audio) {
    const frequency = audio.semi(READER, shift);
    note(audio, "pulse", frequency, 0, 0.085, 0.24);
    note(audio, "triangle", frequency / 2, 0, 0.06, 0.10);
  },
  no: function (shift, audio) {
    const frequency = audio.semi(330, shift / 2);
    note(audio, "square", frequency, 0, 0.16, 0.22, audio.semi(frequency, -7));
  },
  hold: function (shift, audio) {
    const frequency = audio.semi(220, shift / 2);
    note(audio, "square", frequency, 0, 0.10, 0.18);
    note(audio, "pulse", frequency * 1.035, 0, 0.10, 0.10);
  },
  direction: function (shift, audio) {
    const frequency = audio.semi(CHIME, shift);
    note(audio, "pulse", frequency, 0, 0.075, 0.17);
    note(audio, "pulse", audio.semi(frequency, 7), 0.09, 0.12, 0.20);
  },
  insert: function (_value, audio) {
    const steps = [0, 4, 9, 7];
    steps.forEach(function (step, index) {
      const frequency = audio.semi(CHIME, step);
      const at = index * 0.18;
      note(audio, "pulse", frequency, at, 0.16, 0.15);
      note(audio, "triangle", frequency / 2, at, 0.16, 0.21);
    });
  },
  clear: function (_value, audio) {
    const melody = [
      [0, 0, 1], [2, 4, 1], [3, 7, 1], [4, 9, 2], [6, 7, 1],
      [8, 5, 1], [9, 9, 1], [10, 12, 2], [12, 11, 1],
      [13, 7, 1], [14, 4, 1], [15, 12, 2.5]
    ];
    const bass = [[0, -12], [4, -8], [8, -7], [12, -5], [15, -12]];
    for (const [beat, step, length] of melody) {
      note(audio, "pulse", audio.semi(523.25, step), beat * MELODY_BEAT, length * MELODY_BEAT, 0.18);
    }
    for (const [beat, step] of bass) {
      const at = beat * MELODY_BEAT;
      note(audio, "triangle", audio.semi(523.25, step), at, MELODY_BEAT * 2.5, 0.27);
      note(audio, "square", audio.semi(523.25, step + 19), at, MELODY_BEAT * 0.6, 0.045);
    }
  },
  gather: function (_value, audio) {
    can(audio, 178, 0);
    can(audio, 136, 0.14);
  },
  stamp: function (_value, audio) {
    can(audio, 155, 0);
  },
  stick: function (_value, audio) {
    audio.noise(0, 0.042, { type: "highpass", freq: 2300, gain: 0.28 });
    audio.noise(0.055, 0.063, { type: "highpass", freq: 3100, gain: 0.19 });
    note(audio, "square", 262, 0.055, 0.046, 0.075, 230);
  }
};

export default voices;
