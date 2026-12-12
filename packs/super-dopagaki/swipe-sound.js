
const HARMONICS = [0, 4, 7, 12, 16, 19, 24];

function transpose(pitch, semitones) {
  return pitch * 2 ** (semitones / 12);
}

function keen(notes, start, end, at, duration, pixel) {
  const partials = pixel
    ? [["pulse", 1, 0.16], ["triangle", 2.01, 0.085], ["square", 3.02, 0.048]]
    : [["triangle", 1, 0.16], ["sine", 2.01, 0.085], ["sine", 3.02, 0.048]];
  for (const [type, ratio, level] of partials) {
    notes.push([type, start * ratio, at, duration, level, end * ratio]);
  }
}

export function swipeSound(ratio, direction, pixel, shower, random = Math.random) {
  const notes = [];
  const root = transpose(392, ratio * 12 + (random() - 0.5) * 0.3);
  const low = transpose(root, -5);
  const high = transpose(root, 7);
  const [start, end] = direction === "no" ? [high, low] : [low, high];
  const ring = 0.145 + random() * 0.02;
  keen(notes, start, end, 0, ring, pixel);

  const count = Math.min(7, 3 + Math.floor(ratio * 5));
  const orbit = Math.floor(random() * 3);
  for (let index = 0; index < count; index += 1) {
    const at = 0.075 + index * 0.042 + random() * 0.008;
    const duration = 0.022 + random() * 0.012;
    const pitch = transpose(root, 12 + HARMONICS[(index + orbit) % HARMONICS.length]);
    notes.push([pixel ? "noise" : "sine", pixel ? pitch * 1.5 : pitch, at, duration, 0.075]);
    if (!pixel) {
      notes.push(["sine", pitch * 2.76, at, duration, 0.032]);
    }
  }

  if (shower) {
    for (let index = 0; index < 5; index += 1) {
      const at = 0.385 + index * 0.032 + random() * 0.005;
      const pitch = transpose(root, HARMONICS[index] + 12);
      notes.push([pixel ? "square" : "sine", pitch, at, 0.027, 0.065]);
      notes.push(["noise", pitch * 1.4, at, 0.023, 0.056]);
    }
  }
  return notes;
}

export function completionTail(pixel) {
  const notes = [];
  for (const [offset, interval, duration] of [[2.2, 0, 0.14], [2.41, 4, 0.15], [2.64, 7, 0.32]]) {
    const root = transpose(659.25, interval);
    keen(notes, root, root * 2, offset, duration, pixel);
  }
  return notes;
}
