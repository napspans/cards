const ROOT = 659.25;

function mallet(tone, frequency, at, duration, gain) {
  tone(frequency, at, duration, { gain });
  tone(frequency * 3, at, duration * 0.25, { gain: gain * 0.22, attack: 0.004 });
}

function woodTap(tone, noise, at, frequency, gain) {
  tone(frequency, at, 0.085, { type: "triangle", gain, attack: 0.004 });
  noise(at, 0.035, { freq: 1200, q: 1.2, gain: gain * 0.65 });
}

export default {
  yes: function (shift, { tone, semi }) {
    const pitch = semi(ROOT, shift);
    mallet(tone, pitch, 0, 0.22, 0.42);
    mallet(tone, semi(pitch, 7), 0.07, 0.24, 0.42);
    mallet(tone, semi(pitch, 12), 0.14, 0.5, 0.46);
  },
  direction: function (shift, { tone, semi }) {
    const pitch = semi(ROOT, shift);
    mallet(tone, pitch, 0, 0.16, 0.42);
    mallet(tone, semi(pitch, 9), 0.1, 0.34, 0.4);
  },
  no: function (shift, { tone, semi }) {
    const pitch = semi(196, shift / 2);
    mallet(tone, pitch, 0, 0.24, 0.5);
    mallet(tone, semi(pitch, -3), 0.07, 0.2, 0.4);
  },
  hold: function (shift, { tone, semi }) {
    const pitch = semi(440, shift / 2);
    mallet(tone, pitch, 0, 0.06, 0.44);
    mallet(tone, semi(pitch, -5), 0.07, 0.11, 0.4);
  },
  insert: function (value, { tone, noise }) {
    woodTap(tone, noise, 0, 310, 0.56);
  },
  gather: function (value, { tone, noise, semi }) {
    [0, 1, 2, 3, 4].forEach(function (index) {
      woodTap(tone, noise, 0.12 + index * 0.07, semi(260, index * 2), 0.32);
    });
  },
  stick: function (value, { tone, noise }) {
    woodTap(tone, noise, 0, 390, 0.45);
  }
};
