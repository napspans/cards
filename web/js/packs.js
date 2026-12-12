import { api } from "./network.js";
import { isArtifact } from "./runtime.js";

const BUILTIN_PACKS = ["dark", "light"];
const PACK_API = new URL("../api/packs", import.meta.url);

async function packCatalog() {
  if (isArtifact) {
    return api("/api/packs");
  }
  const response = await fetch(PACK_API);
  return response.ok ? response.json() : {};
}

function packWithBase(pack, base) {
  return { ...pack, base, swatch: pack.swatch ?? [] };
}

export async function loadPacks() {
  try {
    const { packs } = await packCatalog();
    const themes = Array.isArray(packs) ? packs.filter(function (pack) { return pack.kind === "theme"; }) : [];
    if (BUILTIN_PACKS.every(function (id) {
      return themes.some(function (pack) { return pack.id === id; });
    })) {
      const base = isArtifact ? new URL("../", import.meta.url) : PACK_API;
      return themes.map(function (pack) {
        return packWithBase(pack, new URL(pack.base, base));
      });
    }
  } catch {
  }
  return Promise.all(BUILTIN_PACKS.map(async function (id) {
    const base = new URL("../packs/" + id + "/", import.meta.url);
    const response = await fetch(new URL("pack.json", base));
    if (!response.ok) {
      throw new Error("Pack unavailable: " + id);
    }
    return packWithBase(await response.json(), base);
  }));
}

export function loadVoices(pack) {
  return pack.voices
    ? import(new URL(pack.voices, pack.base)).then(function (module) { return module.default; })
    : Promise.resolve({});
}

export async function loadPackScene(pack) {
  if (pack.scene) {
    const { default: mount } = await import(new URL(pack.scene, pack.base));
    if (typeof mount === "function") {
      return mount;
    }
  }
}

export async function loadPackEffect(pack) {
  if (pack.effect) {
    const { default: mount } = await import(new URL(pack.effect, pack.base));
    return mount;
  }
}

const styles = new Map();

export function loadPackStyle(pack) {
  if (!pack.css) {
    return Promise.resolve();
  }
  const url = new URL(pack.css, pack.base).href;
  if (styles.has(url)) {
    return styles.get(url);
  }
  if (Array.from(document.styleSheets).some(function (sheet) { return sheet.href === url; })) {
    return Promise.resolve();
  }
  const loading = new Promise(function (resolve, reject) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = url;
    link.addEventListener("load", resolve, { once: true });
    link.addEventListener("error", function () {
      styles.delete(url);
      link.remove();
      reject(new Error("Stylesheet unavailable: " + pack.id));
    }, { once: true });
    document.head.append(link);
  });
  styles.set(url, loading);
  return loading;
}

const fontStyles = new Set();

export function applyPackFont(pack, locale) {
  const font = pack?.fonts?.[locale];
  const root = document.documentElement;
  if (!font) {
    root.style.removeProperty("--pack-font");
    return;
  }
  const url = new URL(font.file, pack.base).href;
  const name = CSS.escape(font.name + " (" + pack.id + " " + locale + ")");
  const key = JSON.stringify([name, url]);
  if (!fontStyles.has(key)) {
    const style = document.createElement("style");
    style.textContent = `@font-face { font-family: ${name}; src: url(${JSON.stringify(url)}); font-display: swap; }`;
    document.head.append(style);
    fontStyles.add(key);
  }
  root.style.setProperty("--pack-font", name + ", var(--font-locale)");
}
