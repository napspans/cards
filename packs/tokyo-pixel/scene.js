const WIDTH = 192;
const MIN_HEIGHT = 96;
const MAX_HEIGHT = 480;
const FRAMES_PER_SECOND = 6;
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const TRAIN_PERIOD = FRAMES_PER_SECOND * 24;
const NEON_PERIOD = FRAMES_PER_SECOND * 5;
const COLORS = [
  "ink", "sky", "deep", "facade", "violet", "rail", "muted", "text",
  "pink", "pink-shade", "aqua", "aqua-shade", "peach", "amber"
];
const GLYPHS = {
  営: ["1010101", "1111111", "1000001", "0011100", "0011100", "0001000", "0111110", "0100010", "0111110"],
  業: ["1010101", "0111110", "1111111", "0100010", "1111111", "0011100", "1111111", "0011100", "0101010"],
  中: ["0001000", "0001000", "1111111", "1001001", "1001001", "1111111", "0001000", "0001000", "0001000"],
  ラ: ["0111110", "0000000", "1111111", "0000010", "0000100", "0001000", "0110000"],
  "ー": ["0011000", "0011000", "0011000", "0011000", "0011000", "0011000", "0011000"],
  メ: ["0000010", "1000010", "0110100", "0011000", "0001100", "0010010", "1100001"],
  ン: ["1100000", "0010000", "0000001", "0000010", "0000100", "0011000", "1100000"],
  2: ["111", "001", "111", "100", "111"],
  4: ["101", "101", "111", "001", "001"],
  h: ["100", "100", "111", "101", "101"]
};

const SIGNS = [
  { x: 6, word: "営業中", color: "pink", shade: "pink-shade", vertical: true },
  { x: 175, word: "ラーメン", color: "aqua", shade: "aqua-shade", vertical: true },
  { x: 148, word: "24h", color: "peach", shade: "pink-shade", vertical: false }
];

function pattern(seed) {
  return ((Math.imul(seed, 1664525) + 1013904223) >>> 16) & 255;
}

function rect(context, color, x, y, width, height) {
  context.fillStyle = color;
  context.fillRect(x, y, width, height);
}

function sky(context, colors, height, shore) {
  rect(context, colors.sky, 0, 0, WIDTH, height);
  rect(context, colors.deep, 0, Math.round(shore * 0.39), WIDTH, shore);
  rect(context, colors.violet, 0, Math.round(shore * 0.59), WIDTH, shore);
  for (let i = 0; i < 32; i += 1) {
    const x = pattern(i * 23 + 2) % WIDTH;
    const y = 3 + pattern(i * 47 + 47) % Math.round(shore * 0.4);
    rect(context, i % 9 === 0 ? colors.muted : colors.rail, x, y, i % 9 === 0 ? 2 : 1, 1);
  }
  const moonY = Math.round(shore * 0.2);
  for (let y = -11; y <= 11; y += 1) {
    const span = Math.floor(Math.sqrt(132 - y * y));
    rect(context, colors["pink-shade"], 142 - span, moonY + y, span * 2 + 1, 1);
  }
  for (let y = -8; y <= 8; y += 1) {
    const span = Math.floor(Math.sqrt(74 - y * y));
    const color = y > 3 && y % 2 === 0 ? colors.pink : colors.peach;
    rect(context, color, 142 - span, moonY + y, span * 2 + 1, 1);
  }
}

function block(context, colors, x, top, width, bottom, front) {
  const wall = front ? colors.facade : colors.deep;
  const side = front ? colors.ink : colors.facade;
  rect(context, wall, x, top, width, bottom - top);
  rect(context, side, x + width - 3, top + 2, 3, bottom - top - 2);
  rect(context, front ? colors.rail : colors.violet, x, top, width - 3, 1);
  rect(context, side, x + 3, top - 3, Math.floor(width / 2), 3);
  if (width > 15) {
    rect(context, colors.rail, x + 4, top - 8, 1, 5);
    rect(context, colors["pink-shade"], x + 4, top - 8, 1, 1);
  }
  const windowColors = front
    ? [colors.rail, colors["pink-shade"], colors["aqua-shade"], colors.peach]
    : [colors.facade, colors.violet, colors.rail, colors["aqua-shade"]];
  for (let y = top + 5; y < bottom - 3; y += 6) {
    for (let column = 3; column < width - 5; column += 5) {
      const value = pattern(x * 103 + y * 33 + column * 174);
      if (value % 5 > 1) {
        rect(context, windowColors[value % windowColors.length], x + column, y, front ? 3 : 2, 2);
      }
    }
  }
}

function city(context, colors, shore, track) {
  for (let x = -4; x < WIDTH; x += 9 + pattern(x + 29) % 8) {
    const top = Math.round(shore * 0.41) + pattern(x * 19) % Math.round(shore * 0.25);
    block(context, colors, x, top, 9 + pattern(x * 19 + 17) % 10, shore, false);
  }

  const buildings = [
    [-3, 22, 0.34], [20, 18, 0.49], [34, 15, 0.58], [52, 18, 0.47],
    [76, 20, 0.6], [105, 17, 0.54], [130, 17, 0.64],
    [145, 26, 0.46], [170, 23, 0.31]
  ];
  for (const [x, width, rise] of buildings) {
    block(context, colors, x, Math.round(shore * rise), width, shore, true);
  }

  for (const x of [24, 68, 116, 157]) {
    rect(context, colors.ink, x, track + 5, 7, shore - track - 5);
    rect(context, colors.rail, x, track + 5, 2, shore - track - 5);
    rect(context, colors.facade, x - 2, shore - 3, 11, 3);
  }
}

function sign(context, colors, sign, y, dim) {
  const { x, word, color, shade, vertical } = sign;
  const glyphs = Array.from(word, function (character) { return GLYPHS[character]; });
  const width = vertical ? 11 : 15;
  const height = vertical
    ? glyphs.reduce(function (total, glyph) { return total + glyph.length + 2; }, 2)
    : 9;
  rect(context, colors[shade], x - 1, y + 1, width + 2, height);
  rect(context, colors[dim ? shade : color], x, y, width, height);
  rect(context, colors.ink, x + 1, y + 1, width - 2, height - 2);
  let left = x + 2;
  let top = y + 2;
  for (const glyph of glyphs) {
    for (let row = 0; row < glyph.length; row += 1) {
      for (let column = 0; column < glyph[row].length; column += 1) {
        if (glyph[row][column] === "1") {
          rect(context, colors[dim ? shade : color], left + column, top + row, 1, 1);
        }
      }
    }
    if (vertical) {
      top += glyph.length + 2;
    } else {
      left += glyph[0].length + 1;
    }
  }
}

function railway(context, colors, track, frame) {
  const phase = frame % TRAIN_PERIOD;
  const head = phase * 3 - 8;
  for (let car = 0; car < 4; car += 1) {
    const x = head - 17 - car * 19;
    if (x < -17 || x >= WIDTH) {
      continue;
    }
    rect(context, colors.ink, x, track - 8, 17, 8);
    rect(context, colors.muted, x + 1, track - 7, 16, 5);
    rect(context, colors["aqua-shade"], x, track - 3, 17, 2);
    for (let window = 2; window < 14; window += 4) {
      rect(context, colors.peach, x + window, track - 6, 2, 2);
    }
    if (car === 0) {
      rect(context, colors.amber, x + 16, track - 3, 2, 1);
    }
  }
  rect(context, colors.rail, 0, track, WIDTH, 2);
  rect(context, colors.ink, 0, track + 2, WIDTH, 5);
  rect(context, colors["aqua-shade"], 0, track + 4, WIDTH, 1);
  for (let x = 2; x < WIDTH; x += 7) {
    rect(context, colors.facade, x, track + 2, 3, 1);
  }
}

function river(context, colors, shore, height, frame) {
  rect(context, colors.ink, 0, shore - 1, WIDTH, 2);
  rect(context, colors.deep, 0, shore + 1, WIDTH, height - shore - 1);
  const colorsOnWater = [colors["pink-shade"], colors["aqua-shade"], colors["pink-shade"]];
  for (let y = shore + 3, row = 0; y < height; y += 3, row += 1) {
    const chop = Math.floor(frame / 2);
    for (let i = 0; i < SIGNS.length; i += 1) {
      const ripple = pattern(row * 527 + i * 53);
      const sway = pattern((chop % 120) * 167 + row * 41 + i * 5) % 7 - 3;
      const length = 2 + ripple % (row < 12 ? 13 : 8);
      const x = SIGNS[i].x + 4 + (ripple % 21) - 10 + sway;
      rect(context, colorsOnWater[i], x, y, length, 1);
      if ((row + chop + i * 3) % 7 === 0) {
        rect(context, colors[SIGNS[i].color], x + 2, y, 2, 1);
      }
    }
    const x = pattern(row * 389) % (WIDTH - 16);
    rect(context, row % 4 === 0 ? colors.facade : colors.sky, x, y, 8 + pattern(row * 317) % 15, 1);
  }
}

export function drawScene(context, colors, height, frame) {
  const shore = Math.round(height * 0.75);
  const track = Math.round(height * 0.56);
  sky(context, colors, height, shore);
  city(context, colors, shore, track);
  railway(context, colors, track, frame);
  const signTops = [Math.round(shore * 0.39), Math.round(shore * 0.37), Math.round(shore * 0.51)];
  for (const [i, neon] of SIGNS.entries()) {
    const dim = (frame + i * 9) % NEON_PERIOD === NEON_PERIOD - 1;
    sign(context, colors, neon, signTops[i], dim);
  }
  river(context, colors, shore, height, frame);
}

export default function mountScene() {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) {
    return function () {};
  }
  canvas.className = "tokyo-pixel-scene";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = WIDTH;
  document.body.prepend(canvas);

  const style = getComputedStyle(document.documentElement);
  const colors = Object.fromEntries(COLORS.map(function (name) {
    return [name, style.getPropertyValue("--pixel-" + name).trim()];
  }));
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const stillFrame = TRAIN_PERIOD - 2;
  let frame = stillFrame;
  let timer;

  function draw() {
    drawScene(context, colors, canvas.height, frame);
  }

  function resize() {
    if (document.hidden) {
      return;
    }
    const ratio = canvas.clientHeight / Math.max(1, canvas.clientWidth);
    canvas.height = Math.round(Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, WIDTH * ratio)));
    draw();
  }

  function stop() {
    window.clearInterval(timer);
    timer = undefined;
  }

  function updateMotion() {
    stop();
    if (motion.matches) {
      if (frame !== stillFrame) {
        frame = stillFrame;
        if (!document.hidden) {
          draw();
        }
      }
    } else if (!document.hidden) {
      timer = window.setInterval(function () {
        frame = (frame + 1) % (TRAIN_PERIOD * NEON_PERIOD);
        draw();
      }, FRAME_MS);
    }
  }

  function updateVisibility() {
    resize();
    updateMotion();
  }

  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", updateVisibility);
  motion.addEventListener("change", updateMotion);
  resize();
  if (!motion.matches) {
    updateMotion();
  }

  return function () {
    stop();
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", updateVisibility);
    motion.removeEventListener("change", updateMotion);
    canvas.remove();
  };
}
