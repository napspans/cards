import * as CardSound from "../sound.js";
import { cardEvents, deckProgress } from "./events.js";
import { applyLanguage, currentLanguage, loadLanguage } from "./i18n.js";
import { applyPackFont, loadPacks, loadPackEffect, loadPackScene, loadPackStyle, loadVoices } from "./packs.js";

const {
  languages, scheme, read, askReasonEnabled, setAskReason, dopagakiTone, setDopagakiTone,
  migrateTheme, deviceLanguage, deviceTheme, applyTheme
} = window.cardsPreferences;
const defaultColors = { dark: "#0f1115", light: "#f8f4ea" };

export { languages, read, askReasonEnabled, setAskReason, dopagakiTone };
export const preferencesEvents = new EventTarget();

export let packs = [];
let selectedTheme = read("theme");
let selectedLanguage = read("lang");
let activePack;
let unmountScene;
let unmountEffect;
let themeRequest = 0;
let languageRequest = 0;

export function write(key, value) {
  window.cardsPreferences.write(key, value);
  if (key === "bgm" || key === "bgmVolume") {
    preferencesEvents.dispatchEvent(new Event("bgm"));
  }
}

function themePack(id) {
  return packs.find(function (pack) { return pack.id === id; });
}

export function themeChoice() {
  return themePack(selectedTheme) ? selectedTheme : null;
}

export function currentTheme() {
  return document.documentElement.dataset.theme;
}

export function languageChoice() {
  return Object.hasOwn(languages, selectedLanguage) ? selectedLanguage : null;
}

async function updateTheme(choice = selectedTheme) {
  const request = ++themeRequest;
  const fallback = deviceTheme();
  const pack = themePack(choice ?? fallback);
  const [, mountScene, mountEffect] = await Promise.all([
    loadPackStyle(pack),
    loadPackScene(pack).catch(function () {}),
    loadPackEffect(pack)
  ]);
  if (request !== themeRequest) {
    return;
  }
  const mode = pack.scheme ?? fallback;
  unmountScene?.();
  unmountEffect?.();
  selectedTheme = choice;
  activePack = pack;
  write("theme", choice);
  applyPackFont(pack, currentLanguage());
  applyTheme(pack.id, mode, pack.swatch[0] ?? defaultColors[mode]);
  unmountScene = mountScene?.();
  CardSound.setVoices({});
  unmountEffect = mountEffect?.({
    pack, cardEvents, deckProgress, preferencesEvents, read, currentLanguage, sound: CardSound
  });
  preferencesEvents.dispatchEvent(new Event("theme"));
  loadVoices(pack).catch(function () {
    return {};
  }).then(function (voices) {
    if (activePack === pack) {
      CardSound.setVoices(voices ?? {});
    }
  });
}

async function updateLanguage(force = false) {
  const request = ++languageRequest;
  const locale = languageChoice() ?? deviceLanguage();
  if (!force && locale === currentLanguage()) {
    return;
  }
  const dictionary = await loadLanguage(locale);
  if (request === languageRequest) {
    applyPackFont(activePack, locale);
    applyLanguage(locale, dictionary);
    preferencesEvents.dispatchEvent(new Event("language"));
  }
}

export function chooseTheme(id) {
  return updateTheme(id);
}

export function chooseDopagakiTone(tone) {
  setDopagakiTone(tone);
  if (currentTheme() === "super-dopagaki") {
    applyTheme("super-dopagaki");
    preferencesEvents.dispatchEvent(new Event("dopagaki-tone"));
  }
}

export function chooseLanguage(locale) {
  selectedLanguage = locale;
  write("lang", locale);
  return updateLanguage();
}

export async function initializePreferences() {
  try {
    const [installed] = await Promise.all([loadPacks(), updateLanguage(true)]);
    packs = installed;
    selectedTheme = migrateTheme(packs);
    const choice = themeChoice();
    try {
      await updateTheme(choice);
    } catch (error) {
      if (choice === null) {
        throw error;
      }
      await updateTheme(null);
    }
  } finally {
    document.documentElement.removeAttribute("data-theme-pending");
  }
  scheme.addEventListener("change", function () {
    if (!themeChoice()) {
      updateTheme();
    }
  });
  window.addEventListener("languagechange", function () {
    if (!languageChoice()) {
      updateLanguage();
    }
  });
}
