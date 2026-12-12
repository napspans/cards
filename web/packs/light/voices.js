const ROOT = 659.25;
const ATTACK = 0.018;

function mallet(tone, freq, at, duration, gain) {
  tone(freq, at, duration, { gain, attack: ATTACK });
  tone(freq * 2, at, duration * 0.5, { gain: gain * 0.1, attack: ATTACK });
}

export default {
  yes: function (shift, { tone, semi }) {
    const root = semi(ROOT, shift);
    mallet(tone, root, 0, 0.22, 0.42);
    mallet(tone, semi(root, 7), 0.07, 0.24, 0.42);
    mallet(tone, semi(root, 12), 0.14, 0.5, 0.46);
  },
  edit: function (value, { tone, semi }) {
    mallet(tone, semi(ROOT, 5), 0, 0.2, 0.3);
  },
  clear: function (value, { tone, semi }) {
    [0, 4, 7, 12, 16].forEach(function (step, index) {
      mallet(tone, semi(ROOT, step), index * 0.08, 0.3, 0.38);
    });
    [0, 7, 12, 16].forEach(function (step) {
      mallet(tone, semi(ROOT, step), 0.48, 1, 0.25);
    });
  }
};
