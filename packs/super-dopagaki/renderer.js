
import { createSpriteAtlas, SPRITES } from "./sprites.js";

const VERTEX = `
  attribute vec2 position;
  attribute vec2 uv;
  attribute float alpha;
  varying vec2 textureUV;
  varying float opacity;
  void main() {
    gl_Position = vec4(position.x * 2.0 - 1.0, 1.0 - position.y * 2.0, 0.0, 1.0);
    textureUV = uv;
    opacity = alpha;
  }
`;

const FRAGMENT = `
  precision mediump float;
  uniform sampler2D atlas;
  varying vec2 textureUV;
  varying float opacity;
  void main() {
    vec4 paint = texture2D(atlas, textureUV);
    gl_FragColor = paint * opacity;
  }
`;

const TRIANGLES = [0, 1, 2, 0, 2, 3];
const CORNERS = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];

function shader(gl, type, source) {
  const compiled = gl.createShader(type);
  gl.shaderSource(compiled, source);
  gl.compileShader(compiled);
  if (!gl.getShaderParameter(compiled, gl.COMPILE_STATUS)) {
    gl.deleteShader(compiled);
    return null;
  }
  return compiled;
}

function webGL(canvas) {
  const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: true });
  if (!gl) {
    return null;
  }
  const vertex = shader(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = shader(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const texture = gl.createTexture();

  function dispose() {
    gl.deleteTexture(texture);
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  if (vertex && fragment) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [name, size, offset] of [["position", 2, 0], ["uv", 2, 8], ["alpha", 1, 16]]) {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 20, offset);
  }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.enable(gl.BLEND);
  let activeAtlas;
  let vertices = new Float32Array(0);

  function draw(sprites, atlas, additive = true) {
    const { width, height } = canvas;
    const sheet = atlas.canvas;
    if (activeAtlas !== atlas) {
      activeAtlas = atlas;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    }
    const required = sprites.length * 30;
    if (vertices.length < required) {
      vertices = new Float32Array(Math.max(required, vertices.length * 2));
    }
    let index = 0;
    for (const { type, x, y, w, h, angle, alpha } of sprites) {
      const tile = atlas.bounds[type];
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      for (const corner of TRIANGLES) {
        const [dx, dy] = CORNERS[corner];
        vertices[index++] = (x + dx * w * cosine - dy * h * sine) / width;
        vertices[index++] = (y + dx * w * sine + dy * h * cosine) / height;
        vertices[index++] = (tile.x + (dx + 0.5) * tile.size) / sheet.width;
        vertices[index++] = (tile.y + (dy + 0.5) * tile.size) / sheet.height;
        vertices[index++] = alpha;
      }
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, index), gl.DYNAMIC_DRAW);
    gl.blendFunc(gl.ONE, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, index / 5);
  }

  return { draw, dispose };
}

function canvas2D(canvas) {
  const context = canvas.getContext("2d");

  function draw(sprites, atlas, additive = true) {
    if (!context) {
      return;
    }
    context.resetTransform();
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = additive ? "lighter" : "source-over";
    for (const { type, x, y, w, h, angle, alpha } of sprites) {
      const tile = atlas.bounds[type];
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      context.setTransform(cosine, sine, -sine, cosine, x, y);
      context.globalAlpha = alpha;
      context.drawImage(atlas.canvas, tile.x, tile.y, tile.size, tile.size, -w / 2, -h / 2, w, h);
    }
  }

  return { draw, dispose: function () {} };
}

export function createRenderer(initialColors) {
  let canvas = document.createElement("canvas");
  let renderer = webGL(canvas);
  let limit = 160;
  const atlases = new Map();

  function atlasFor(colors) {
    const key = [colors.accent, colors.rim, colors.ember].join("/");
    if (!atlases.has(key)) {
      const sheet = document.createElement("canvas");
      atlases.set(key, createSpriteAtlas(sheet, colors));
    }
    return atlases.get(key);
  }

  function fallback() {
    canvas.removeEventListener("webglcontextlost", fallback);
    renderer?.dispose();
    const previous = canvas;
    canvas = document.createElement("canvas");
    decorate();
    previous.replaceWith(canvas);
    renderer = canvas2D(canvas);
    limit = 80;
  }

  function decorate() {
    canvas.className = "hype-burst";
    canvas.dataset.sprites = SPRITES.join(" ");
  }

  decorate();
  if (renderer) {
    canvas.addEventListener("webglcontextlost", fallback);
  } else {
    fallback();
  }
  atlasFor(initialColors);

  return {
    attach: function (layer, colors) {
      layer.prepend(canvas);
      renderer.draw([], atlasFor(colors));
    },
    draw: function (sprites, colors, width, height, additive) {
      const scale = Math.min(globalThis.devicePixelRatio || 1, 1.5);
      const bitmapWidth = Math.max(1, Math.round(width * scale));
      const bitmapHeight = Math.max(1, Math.round(height * scale));
      if (canvas.width !== bitmapWidth || canvas.height !== bitmapHeight) {
        canvas.width = bitmapWidth;
        canvas.height = bitmapHeight;
      }
      for (const sprite of sprites) {
        sprite.x *= scale;
        sprite.y *= scale;
        sprite.w *= scale;
        sprite.h *= scale;
      }
      renderer.draw(sprites, atlasFor(colors), additive);
    },
    get limit() {
      return limit;
    },
    dispose: function () {
      canvas.removeEventListener("webglcontextlost", fallback);
      renderer.dispose();
      canvas.remove();
      atlases.clear();
    }
  };
}
