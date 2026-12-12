(function () {
  const languages = { ja: "日本語", en: "English", "zh-CN": "简体中文", ko: "한국어" };
  const scheme = window.matchMedia("(prefers-color-scheme: dark)");
  let askReasonOverride;
  let dopagakiToneOverride;

  function read(key) {
    try {
      return localStorage.getItem("cards." + key);
    } catch {
      return null;
    }
  }

  function write(key, value) {
    try {
      if (value === null) {
        localStorage.removeItem("cards." + key);
      } else {
        localStorage.setItem("cards." + key, value);
      }
      return true;
    } catch {
      return false;
    }
  }

  function migrateTheme(packs) {
    const legacy = read("hype");
    const installed = packs.some(function (pack) { return pack.id === "super-dopagaki"; });
    if (legacy === "on" && installed && !write("theme", "super-dopagaki")) {
      return read("theme");
    }
    if (legacy !== null) {
      write("hype", null);
    }
    return read("theme");
  }

  function askReasonEnabled() {
    return askReasonOverride ?? (read("askReason") !== "off");
  }

  function setAskReason(enabled) {
    askReasonOverride = write("askReason", enabled ? "on" : "off") ? undefined : enabled;
  }

  function dopagakiTone() {
    return (dopagakiToneOverride ?? read("dopagakiTone")) === "black" ? "black" : "white";
  }

  function setDopagakiTone(tone) {
    if (tone === "white" || tone === "black") {
      dopagakiToneOverride = write("dopagakiTone", tone) ? undefined : tone;
    }
  }

  function deviceLanguage() {
    for (const locale of navigator.languages || [navigator.language]) {
      const base = locale.toLowerCase().split("-")[0];
      if (base === "zh") {
        return "zh-CN";
      }
      if (Object.hasOwn(languages, base)) {
        return base;
      }
    }
    return "en";
  }

  function deviceTheme() {
    return scheme.matches ? "dark" : "light";
  }

  function applyTheme(id, mode, color) {
    const root = document.documentElement;
    root.dataset.theme = id;
    if (id === "super-dopagaki") {
      const tone = dopagakiTone();
      root.dataset.tone = tone;
      mode = tone === "white" ? "light" : "dark";
      color = tone === "white" ? "#fbf5e6" : "#100e10";
    } else {
      delete root.dataset.tone;
    }
    root.style.colorScheme = mode;
    document.querySelector('meta[name="theme-color"]').content = color;
    document.querySelector('meta[name="color-scheme"]').content = mode;
  }

  const savedTheme = read("theme");
  const builtin = savedTheme === "dark" || savedTheme === "light";
  const legacyHype = read("hype") === "on";
  const theme = builtin ? savedTheme : deviceTheme();
  if ((savedTheme && !builtin) || legacyHype) {
    document.documentElement.setAttribute("data-theme-pending", "");
  }
  const savedLanguage = read("lang");
  document.documentElement.lang = Object.hasOwn(languages, savedLanguage) ? savedLanguage : deviceLanguage();
  if (savedTheme === "super-dopagaki" || legacyHype) {
    applyTheme("super-dopagaki");
  } else {
    applyTheme(theme, theme, theme === "dark" ? "#0f1115" : "#f8f4ea");
  }

  window.cardsPreferences = {
    languages, scheme, read, write, askReasonEnabled, setAskReason, dopagakiTone, setDopagakiTone,
    migrateTheme, deviceLanguage, deviceTheme, applyTheme
  };
})();
