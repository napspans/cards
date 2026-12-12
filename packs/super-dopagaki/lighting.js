
const TAU = Math.PI * 2;
const DUST = ["gold", "goldPale", "goldRed"];
const FOIL_BACK = { foil: "foilBack", goldFoil: "goldBack" };
const BURSTS = [
  [],
  ["cross", "bokeh", "goldPale", "goldFoil", "goldRed", "foil"],
  ["cross", "goldFoil", "cross8", "bokeh", "star", "foil", "gold"],
  ["cross8", "star", "foil", "bokeh", "goldFoil", "goldRed"],
  ["foil", "cross8", "gold", "star", "bokeh", "goldFoil", "goldPale"],
  ["goldFoil", "gold", "foil", "bokeh", "goldPale", "star", "orb", "cross8", "goldRed", "cross"]
];

function sprite(sprites, type, x, y, w, h, alpha, angle = 0) {
  sprites.push({ type, x, y, w, h, alpha, angle });
}

export function makeParticles(tier, count, shower = false) {
  const types = BURSTS[tier];
  return Array.from({ length: count }, function (_, index) {
    const angle = Math.random() * TAU;
    const type = types[(index + Math.floor(index / 6)) % types.length];
    const coin = shower && index % 3 !== 0;
    return {
      path: coin ? 5 : index % 6,
      type: coin ? (index % 2 ? "goldFoil" : "goldPale") : type,
      angle,
      speed: 0.2 + Math.random() * 0.77,
      phase: Math.random(),
      depth: 0.48 + Math.random() * 0.88,
      size: 0.48 + Math.random() * 0.88
    };
  });
}

function edgePoint(rect, phase) {
  const { x, y, width, height, angle = 0 } = rect;
  const perimeter = 2 * (width + height);
  let distance = (phase % 1) * perimeter;
  let dx;
  let dy;
  if (distance < width) {
    dx = distance;
    dy = 0;
  } else if ((distance -= width) < height) {
    dx = width;
    dy = distance;
  } else if ((distance -= height) < width) {
    dx = width - distance;
    dy = height;
  } else {
    dx = 0;
    dy = height - (distance - width);
  }
  const u = dx - width / 2;
  const v = dy - height / 2;
  return [x + width / 2 + u * Math.cos(angle) - v * Math.sin(angle),
    y + height / 2 + u * Math.sin(angle) + v * Math.cos(angle)];
}

function background(sprites, tier, x, y, unit, progress, intensity, pixel, reduced) {
  const spread = reduced ? 0 : progress;
  const radius = unit * (tier === 1 ? 0.53 : 0.62 + tier * 0.12);
  sprite(sprites, "bloom", x, y, radius * (1 + spread * 0.23), radius, intensity * 0.9);
  if (tier < 3) {
    return;
  }
  if (!reduced && (!pixel || progress < 0.82)) {
    const count = pixel ? 4 : 8 + tier * 2;
    for (let i = 0; i < count; i += 1) {
      const angle = TAU * i / count + (pixel ? 0 : spread * 0.21);
      const length = radius * (0.59 + i % 4 * 0.15);
      sprite(sprites, "ray", x + Math.cos(angle) * length * 0.48, y + Math.sin(angle) * length * 0.48,
        length, radius * (i % 3 === 0 ? 0.12 : 0.054), intensity * 0.61, angle >= Math.PI * 1.5 ? angle - TAU : angle);
    }
  }
  sprite(sprites, "orb", x, y, radius * 0.38, radius * 0.27, intensity * 0.57);
  if (tier >= 4) {
    const ring = radius * (0.58 + spread * 0.19);
    sprite(sprites, "ring", x, y, ring, ring * 0.7, intensity * 0.57);
    sprite(sprites, "orb", x - radius * 0.31, y + radius * 0.18, radius * 0.18, radius * 0.18, intensity * 0.56);
  }
}

function particleField(sprites, particles, limit, bounds, progress, duration, alpha, pixel) {
  const { card, title, x, y, unit, width, height, tier } = bounds;
  const falling = tier === 5;
  const time = progress * duration / 1000;
  const end = sprites.length + limit;
  let tails = Math.floor(limit / 5);
  for (let i = 0; i < particles.length && sprites.length < end; i += 1) {
    const { path, type, angle, speed, phase, size, depth } = particles[i];
    if (pixel && progress > 0.59 + phase * 0.39) {
      continue;
    }
    const twinkle = 0.68 + (0.5 + 0.5 * Math.cos(TAU * (time * 2.4 + phase))) ** 3 * 0.32;
    if (!falling && card && (path === 0 || path === 3)) {
      const [px, py] = edgePoint(card, phase + progress * (0.35 + speed * 0.31));
      const dust = (path === 0 ? 13 : 7) * size;
      const color = pixel && twinkle > 0.88 ? "goldPale" : DUST[Math.floor(phase * DUST.length)];
      sprite(sprites, path === 0 && i % 12 === 0 ? "cross" : color, px, py, dust, dust, alpha * twinkle);
    } else if (!falling && title && path === 2) {
      const [px, py] = edgePoint(title, phase + progress * 0.22);
      const gleam = 24 * size;
      sprite(sprites, i % 12 === 2 ? "cross8" : "cross", px, py, gleam, gleam, alpha);
    } else {
      const drag = falling ? 1.1 : 2.4;
      const slowdown = Math.exp(-drag * time);
      const travel = (1 - slowdown) / drag;
      const gravity = (falling ? height * 0.44 : unit * 0.92) * depth / drag;
      const vx = (falling ? 0.17 : 1.75) * unit * speed * depth * Math.cos(angle);
      const vy = (falling ? height * 0.16 : unit * 1.36 * Math.sin(angle)) * speed * depth;
      const px = (falling ? width * angle / TAU : x + unit * 0.05 * Math.cos(angle)) + vx * travel;
      const fall = vy * travel + gravity * (time - travel);
      const py = falling ? (phase * (height + 100) + fall) % (height + 100) - 50 : y + fall;
      const powder = DUST.includes(type);
      const back = FOIL_BACK[type];
      const spin = TAU * (phase + time * (0.75 + speed * 0.9));
      const face = Math.cos(spin);
      const scale = Math.min(1.42, Math.max(0.83, unit / 380));
      const diameter = (type === "bokeh" ? 47 : powder ? 8 : 14 + tier * 2) * size * scale * depth;
      const rotation = pixel || !back ? 0 : angle + spin;
      const breadth = back ? diameter * (0.14 + Math.abs(face) * 0.86) : diameter;
      const light = alpha * (powder ? twinkle : back ? 0.72 + Math.abs(face) * 0.28 : 0.85);
      const paint = back && face < 0 ? back : pixel && powder && twinkle > 0.88 ? "goldPale" : type;
      const dx = vx * slowdown;
      const dy = vy * slowdown + gravity * (1 - slowdown);
      const velocity = Math.hypot(dx, dy);
      if (tails > 0 && sprites.length + 1 < end && velocity > unit * 0.48 && type !== "bokeh") {
        const direction = Math.atan2(dy, dx);
        const length = Math.min(38, velocity * 0.06);
        const tailAngle = pixel ? Math.round(direction / (Math.PI / 2)) * Math.PI / 2 : direction;
        sprite(sprites, "trail", px - Math.cos(direction) * length * 0.42,
          py - Math.sin(direction) * length * 0.42, length, Math.max(4, diameter * 0.31), light * 0.62, tailAngle);
        tails -= 1;
      }
      sprite(sprites, paint, px, py, breadth, diameter, light, rotation);
    }
  }
}

function completionLights({ width, height, progress, flash, pixel, reduced, particles, limit, title, duration }) {
  const sprites = [];
  const x = width / 2;
  const y = height * 0.5;
  const span = Math.hypot(width, height);
  const unit = Math.min(width, height);
  const fade = Math.min(1, progress * 26, (1 - progress) * 5);
  const glow = fade * (flash ? 1 : 0.55);
  sprite(sprites, "bloom", x, y, span * 1.12, height * 1.16, glow * 0.5);
  if (!reduced) {
    const count = pixel ? 12 : 24;
    const turn = progress * Math.PI / 2;
    for (let i = 0; i < count; i += 1) {
      const angle = i * TAU / count + turn;
      const length = span * (0.69 + i % 3 * 0.08);
      sprite(sprites, i % 2 ? "prismRay" : "ray", x + Math.cos(angle) * length * 0.45,
        y + Math.sin(angle) * length * 0.45, length, unit * 0.19, glow * (i % 2 ? 0.24 : 0.55), angle);
    }
  }

  for (let i = 0; i < 3; i += 1) {
    const wave = reduced ? 0.25 + i * 0.18 : (progress - i * 0.065) / 0.7;
    if (wave >= 0 && wave < 1) {
      const diameter = unit * 0.24 + span * 1.04 * wave;
      sprite(sprites, "prismRing", x, y, diameter, diameter, glow * (1 - wave) * 0.72);
    }
  }

  for (const [dx, dy, size] of [[-0.31, -0.22, 0.21], [0.28, 0.19, 0.3], [0.36, -0.26, 0.13]]) {
    sprite(sprites, "orb", x + dx * unit, y + dy * unit, size * unit, size * unit, glow * 0.72);
  }
  if (title) {
    for (let i = 0; i < 8; i += 1) {
      const [px, py] = edgePoint(title, 0.06 + i / 8 + (reduced ? 0 : progress * 0.24));
      const size = unit * (i % 2 ? 0.062 : 0.105);
      sprite(sprites, i % 2 ? "cross" : "cross8", px, py, size, size, glow * 0.78);
    }
  }

  if (!reduced) {
    particleField(sprites, particles, limit, { width, height, unit, tier: 5 }, progress, duration, glow, pixel);
  }
  if (pixel && progress > 0.8) {
    return sprites.filter(function (item) {
      return item.type === "bloom" || item.alpha > (progress - 0.8) * 2;
    });
  }
  return sprites;
}

export function sceneLights({ width, height, tier, progress, flash, pixel, reduced, particles, limit, card, title, gold,
  shower, duration = tier === 5 ? 4500 : 1050 }) {
  if (tier === 5) {
    return completionLights({ width, height, progress, flash, pixel, reduced, particles, limit, title, duration });
  }
  const sprites = [];
  const unit = Math.min(width, height);
  const x = tier < 3 && card ? card.x + card.width / 2 : width / 2;
  const y = tier < 3 && card ? card.y + card.height / 2 : height * 0.49;
  const decay = (1 - progress) ** 0.87;
  const fadeIn = Math.min(1, 0.18 + progress * 20);
  const glint = decay * fadeIn * (flash ? 0.94 : 0.49);
  const glow = decay * fadeIn * (flash ? 0.29 + tier * 0.045 : 0.075 + tier * 0.012);
  background(sprites, tier, x, y, unit, progress, glow, pixel, reduced);
  if (shower) {
    const spread = unit * (reduced ? 0.82 : 0.65 + progress * 0.34);
    sprite(sprites, "bokeh", x, y, spread, spread * 0.72, glow * 1.45);
  }
  if (reduced) {
    const edge = gold ? (title ?? card) : (card ?? title);
    if (edge) {
      for (let i = 0; i < 4; i += 1) {
        const [px, py] = edgePoint(edge, 0.12 + i / 4);
        sprite(sprites, "cross", px, py, 17, 17, glint);
      }
    }
  } else {
    particleField(sprites, particles, limit, { card, title, x, y, unit, width, height, tier },
      progress, duration, glint, pixel);
  }
  return sprites;
}
