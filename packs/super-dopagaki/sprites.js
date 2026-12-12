
export const SPRITES = [
  "orb", "cross", "cross8", "star", "foil", "gold", "ray", "bloom", "ring",
  "goldFoil", "prismRay", "prismRing", "goldBack", "foilBack", "goldPale", "goldRed", "bokeh", "trail"
];

const PRISM = ["#ff79ab", "#ffad68", "#ffe088", "#9bea9c", "#85e7ff", "#b29bff"];
const PRISM_DOTS = ["accent", "peach", "amber", "green", "rim", "frost"];

const PIXEL_COLORS = {
  flare: "#eee3d9",
  accent: "#d986ae",
  shade: "#633e65",
  rim: "#8ed5e4",
  amber: "#e9c278",
  peach: "#efae92",
  aquaShade: "#38596c",
  violet: "#353458",
  green: "#91d28d",
  frost: "#a8afcb"
};

const DIM_DOTS = {
  flare: "#a8afcb",
  accent: "#633e65",
  rim: "#38596c",
  amber: "#e9c278",
  peach: "#633e65",
  green: "#38596c"
};

const GOLD_DOTS = {
  orb: { rim: "#e9c278", accent: "#efae92" },
  bokeh: { rim: "#e9c278", accent: "#efae92" },
  cross: { rim: "#e9c278" },
  cross8: { rim: "#e9c278", accent: "#efae92" },
  bloom: { aquaShade: "#633e65" },
  ray: { rim: "#e9c278", aquaShade: "#633e65" }
};

function gradient(context, stops) {
  const paint = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  stops.forEach(function ([position, color]) {
    paint.addColorStop(position, color);
  });
  return paint;
}

function polygon(context, points, paint) {
  context.fillStyle = paint;
  context.beginPath();
  for (const [index, [x, y]] of points.entries()) {
    if (index === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  }
  context.closePath();
  context.fill();
}

function rays(context, count, length, width, color) {
  const paint = gradient(context, [[0, "#fff"], [0.22, "#fffaf2"], [0.52, color], [1, "transparent"]]);
  for (let ray = 0; ray < count; ray += 1) {
    context.save();
    context.rotate(ray * Math.PI * 2 / count);
    polygon(context, [[0, -width], [length, 0], [0, width], [-0.12, 0]], paint);
    context.restore();
  }
}

function spectrum(paint) {
  for (const [index, color] of PRISM.entries()) {
    paint.addColorStop(index / PRISM.length, color);
  }
  paint.addColorStop(1, PRISM[0]);
  return paint;
}

function dust(context, core, middle, edge) {
  context.fillStyle = gradient(context, [[0, "#fff"], [0.2, core], [0.44, middle],
    [0.69, edge], [1, "transparent"]]);
  context.fillRect(-1, -1, 2, 2);
}

function foilFace(context, stops, bevel, shadow) {
  const paint = context.createLinearGradient(-0.76, -0.92, 0.76, 0.92);
  for (const [position, color] of stops) {
    paint.addColorStop(position, color);
  }
  const points = [[-0.77, -0.92], [0.61, -0.62], [0.8, 0.92], [-0.6, 0.61]];
  polygon(context, points, paint);
  polygon(context, [points[0], points[1], [0.34, -0.43], [-0.55, -0.71]], bevel);
  polygon(context, [points[1], points[2], points[3], [0.47, 0.52]], shadow);
}

const smooth = {
  orb: function (context, colors) {
    context.fillStyle = gradient(context, [[0, "#fff"], [0.13, "#fff"], [0.32, colors.accent],
      [0.61, colors.accent + "40"], [1, "transparent"]]);
    context.fillRect(-1, -1, 2, 2);
  },
  cross: function (context, colors) {
    rays(context, 4, 0.98, 0.15, colors.rim);
  },
  cross8: function (context, colors) {
    context.save();
    context.rotate(Math.PI / 4);
    rays(context, 4, 0.63, 0.095, colors.accent);
    context.restore();
    rays(context, 4, 0.98, 0.14, colors.rim);
  },
  star: function (context, colors) {
    const points = Array.from({ length: 10 }, function (_, index) {
      const angle = index * Math.PI / 5 - Math.PI / 2;
      const radius = index % 2 ? 0.34 : 0.93;
      return [Math.cos(angle) * radius, Math.sin(angle) * radius];
    });
    polygon(context, points, gradient(context, [[0, "#fffdf5"], [0.39, "#ffe18b"], [1, colors.ember]]));
  },
  foil: function (context, colors) {
    foilFace(context, [[0, colors.rim], [0.22, "#fc8bda"], [0.48, "#fff9e0"], [0.65, "#ffd47c"],
      [1, "#81c5ff"]], "#ffffffb5", "#42316c85");
  },
  foilBack: function (context) {
    foilFace(context, [[0, "#584184"], [0.38, "#9671b9"], [0.68, "#68538e"], [1, "#3d739a"]],
      "#e48dba88", "#25263d85");
  },
  gold: function (context) {
    dust(context, "#fff3a6", "#f4ac33", "#ee941870");
  },
  goldPale: function (context) {
    dust(context, "#fffdeb", "#ffeeb0", "#ffd77b65");
  },
  goldRed: function (context) {
    dust(context, "#ffd193", "#db762c", "#a7471850");
  },
  bokeh: function (context) {
    context.fillStyle = gradient(context, [[0, "#fff1bd9c"], [0.32, "#ffcc6f72"],
      [0.58, "#f4ac3344"], [0.76, "#f9c16b3a"], [1, "transparent"]]);
    context.fillRect(-1, -1, 2, 2);
  },
  trail: function (context) {
    const paint = context.createLinearGradient(-1, 0, 1, 0);
    paint.addColorStop(0, "transparent");
    paint.addColorStop(0.65, "#eaa13554");
    paint.addColorStop(1, "#fff5ba");
    polygon(context, [[-1, 0], [0.9, -0.43], [1, 0], [0.9, 0.43]], paint);
  },
  ray: function (context, colors) {
    const paint = context.createLinearGradient(-0.95, 0, 0.95, 0);
    paint.addColorStop(0, "#fffef4");
    paint.addColorStop(0.22, colors.rim + "d0");
    paint.addColorStop(0.7, colors.accent + "44");
    paint.addColorStop(1, "transparent");
    polygon(context, [[-0.95, 0], [0.99, -0.84], [0.9, 0.63]], paint);
    polygon(context, [[-0.95, 0], [0.93, -0.14], [0.94, 0.13]], paint);
  },
  bloom: function (context, colors) {
    context.fillStyle = gradient(context, [[0, colors.rim + "b0"], [0.28, colors.accent + "72"],
      [0.58, colors.accent + "29"], [1, "transparent"]]);
    context.fillRect(-1, -1, 2, 2);
  },
  ring: function (context, colors) {
    context.fillStyle = gradient(context, [[0, "transparent"], [0.61, "transparent"], [0.73, colors.rim + "30"],
      [0.81, colors.rim + "a0"], [0.85, "#fff6cfb0"], [0.9, colors.accent + "50"], [1, "transparent"]]);
    context.fillRect(-1, -1, 2, 2);
  },
  goldFoil: function (context) {
    foilFace(context, [[0, "#fff6c7"], [0.39, "#ffd05d"], [0.56, "#af650f"], [0.58, "#ffe79c"],
      [1, "#cb8018"]], "#fff9df", "#763d058c");
  },
  goldBack: function (context) {
    foilFace(context, [[0, "#e6a14f"], [0.41, "#915118"], [0.69, "#c57826"], [1, "#632c10"]],
      "#ffcc75", "#512b168a");
  },
  prismRay: function (context) {
    const paint = context.createLinearGradient(0, -0.85, 0, 0.85);
    polygon(context, [[-0.95, 0], [0.65, -0.85], [0.98, 0.7]], spectrum(paint));
  },
  prismRing: function (context) {
    context.strokeStyle = spectrum(context.createConicGradient(0, 0, 0));
    context.lineWidth = 0.048;
    context.beginPath();
    context.arc(0, 0, 0.88, 0, Math.PI * 2);
    context.stroke();
  }
};

const dots = {
  orb: function (x, y, r) {
    return r <= 2 ? "flare" : r <= 4 ? "rim" : r <= 6 ? "accent" : r <= 7 ? "shade" : undefined;
  },
  cross: function (x, y, r) {
    if (r <= 1 || ((x === 0 || y === 0) && r < 8)) {
      return r < 3 ? "flare" : "rim";
    }
  },
  cross8: function (x, y, r) {
    return Math.abs(x) === Math.abs(y) && r > 1 && r < 6 ? "accent" : dots.cross(x, y, r);
  },
  star: function (x, y) {
    const outline = [0, 0, 1, 1, 5, 4, 3, 2, 2, 3, 3, 1];
    if (Math.abs(x) <= (outline[y + 6] ?? -1)) {
      return y < 1 ? "flare" : "amber";
    }
  },
  foil: function (x, y) {
    if (Math.abs(x - Math.round(y / 2)) <= 3 && Math.abs(y) < 6) {
      return ["rim", "accent", "peach", "flare", "green"][Math.floor((y + 5) / 2.25)];
    }
  },
  foilBack: function (x, y) {
    if (Math.abs(x - Math.round(y / 2)) <= 3 && Math.abs(y) < 6) {
      return y < -2 ? "frost" : x < 1 ? "shade" : "aquaShade";
    }
  },
  gold: function (x, y, r) {
    return r < 2 ? "flare" : r < 4 ? "amber" : r < 5 ? "peach" : undefined;
  },
  goldPale: function (x, y, r) {
    return r < 3 ? "flare" : r < 5 ? "amber" : undefined;
  },
  goldRed: function (x, y, r) {
    return r < 2 ? "amber" : r < 3 ? "peach" : r < 5 ? "shade" : undefined;
  },
  bokeh: function (x, y, r) {
    if (r < 8 && (x + y) % 2 === 0) {
      return r < 3 ? "rim" : r < 5.5 ? "accent" : "shade";
    }
  },
  trail: function (x, y) {
    if (Math.abs(y) <= Math.max(0, Math.floor(x / 3))) {
      return x < 0 ? "shade" : x < 6 ? "amber" : "flare";
    }
  },
  ray: function (x, y) {
    if (x > -8 && x < 8 && Math.abs(y) <= Math.floor((x + 7) / 3)) {
      return y === 0 && x < 4 ? "rim" : "aquaShade";
    }
  },
  bloom: function (x, y, r) {
    if ((x + y) % 2 === 0 && r < 8) {
      return r < 3 ? "aquaShade" : r < 5 ? "shade" : "violet";
    }
  },
  ring: function (x, y, r) {
    if (r >= 6 && r < 7.55) {
      return x + y < -2 ? "aquaShade" : "shade";
    }
  },
  goldFoil: function (x, y) {
    if (Math.abs(x) < 5 && Math.abs(y) < 6) {
      return y < -2 ? "flare" : x > 2 || y > 2 ? "peach" : "amber";
    }
  },
  goldBack: function (x, y) {
    if (Math.abs(x) < 5 && Math.abs(y) < 6) {
      return y < -3 ? "amber" : x > 2 || y > 2 ? "shade" : "peach";
    }
  },
  prismRay: function (x, y) {
    if (x > -8 && x < 8 && Math.abs(y) <= Math.floor((x + 7) / 3)) {
      return PRISM_DOTS[(y + 6) % PRISM_DOTS.length];
    }
  },
  prismRing: function (x, y, r) {
    if (r >= 6.5 && r < 7.65) {
      const sector = Math.floor((Math.atan2(y, x) + Math.PI) / (2 * Math.PI) * PRISM_DOTS.length);
      return PRISM_DOTS[sector % PRISM_DOTS.length];
    }
  }
};

function opaqueHex(color) {
  return color.length === 4 ? "#" + [...color.slice(1)].map(function (digit) { return digit.repeat(2); }).join("") : color;
}

export function createSpriteAtlas(canvas, palette, pixel, dim, gold = false) {
  const size = pixel ? 17 : 96;
  const bounds = Object.fromEntries(SPRITES.map(function (name, index) {
    return [name, { x: index % 3 * size, y: Math.floor(index / 3) * size, size }];
  }));
  canvas.width = size * 3;
  canvas.height = size * Math.ceil(SPRITES.length / 3);
  const context = canvas.getContext("2d");
  if (!context) {
    return { canvas, bounds };
  }
  if (pixel) {
    for (const name of SPRITES) {
      const tile = bounds[name];
      for (let y = -8; y <= 8; y += 1) {
        for (let x = -8; x <= 8; x += 1) {
          const dot = dots[name](x, y, Math.hypot(x, y));
          const goldColor = gold && GOLD_DOTS[name]?.[dot];
          const color = (dim && DIM_DOTS[dot]) || goldColor || PIXEL_COLORS[dot];
          if (color) {
            context.fillStyle = color;
            context.fillRect(tile.x + x + 8, tile.y + y + 8, 1, 1);
          }
        }
      }
    }
  } else {
    const colors = Object.fromEntries(Object.entries(palette).map(function ([name, color]) {
      return [name, opaqueHex(color)];
    }));
    const half = size / 2;
    for (const name of SPRITES) {
      const tile = bounds[name];
      context.setTransform(half - 2, 0, 0, half - 2, tile.x + half, tile.y + half);
      smooth[name](context, colors);
    }
  }
  return { canvas, bounds };
}
