import * as CardSound from "../sound.js";
import { currentLanguage, t } from "./i18n.js";
import { api, checkRegen } from "./network.js";
import {
  askReasonEnabled, chooseDopagakiTone, chooseLanguage, chooseTheme, currentTheme,
  dopagakiTone, languages, packs, preferencesEvents, read, setAskReason, write
} from "./preferences.js";
import { isArtifact } from "./runtime.js";
import { swatchWidths, themesInDisplayOrder } from "./settings-choices.js";
import { el, toast } from "./tools.js";

function swatch(pack) {
  const preview = el("span", "theme-swatch");
  if (pack.id === "super-dopagaki") {
    preview.classList.add("dopagaki-swatch");
  }
  preview.setAttribute("aria-hidden", "true");
  const widths = swatchWidths(pack.swatch.length);
  for (const [index, color] of pack.swatch.entries()) {
    const stripe = el("i");
    stripe.style.backgroundColor = color;
    stripe.style.flexBasis = widths[index] + "%";
    preview.append(stripe);
  }
  return preview;
}

function group(name, choices, selected, onChoice, eventType = "change") {
  const section = el("fieldset", "settings-group");
  const options = el("div", "settings-options");
  for (const choice of choices) {
    const option = el("label", "settings-option");
    const radio = el("input");
    radio.type = "radio";
    radio.name = "settings-" + name;
    radio.value = choice.id ?? "";
    radio.checked = choice.id === selected;
    radio.addEventListener(eventType, function () {
      onChoice(choice.id);
    });
    option.append(radio);
    if (choice.preview) {
      option.append(choice.preview);
    }
    const text = el("span", null, choice.label);
    if (choice.lang) {
      text.lang = choice.lang;
    }
    option.append(text);
    options.append(option);
  }
  section.append(el("legend", null, t(name)), options);
  return section;
}

function toggleGroup(name, enabled, update) {
  return group(name, [
    { id: true, label: t("on") },
    { id: false, label: t("off") }
  ], enabled, update);
}

function volumeControl() {
  const label = el("label", "settings-volume", t("bgmVolume"));
  const range = el("input");
  range.type = "range";
  range.min = "0";
  range.max = "1";
  range.step = "0.01";
  range.value = read("bgmVolume") ?? "1";
  range.addEventListener("input", function () {
    write("bgmVolume", range.value);
  });
  label.append(range);
  return label;
}

function apply(choice, value) {
  choice(value).catch(function () {
    toast(t("loadFailed"));
  });
}

export function renderSettings(sheet, closeSheet) {
  const back = el("button", "icon", "‹");
  back.addEventListener("click", closeSheet);
  const title = el("b");
  title.id = "settings-title";
  const heading = el("div", "title");
  heading.append(title);
  const bar = el("header", "bar");
  bar.append(back, heading);
  const body = el("div", "body");
  let regen;
  let savingRegen = false;
  sheet.classList.add("settings-sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-labelledby", title.id);
  sheet.append(bar, body);

  function paint() {
    const focused = document.activeElement;
    const name = focused?.name;
    const scroll = body.scrollTop;
    back.setAttribute("aria-label", t("back"));
    title.textContent = t("settings");

    const themes = themesInDisplayOrder(packs).map(function (pack) {
      return {
        id: pack.id,
        label: pack.names[currentLanguage()] ?? pack.names.ja,
        preview: swatch(pack)
      };
    });
    const locales = Object.entries(languages).map(function ([id, label]) {
      return { id, label, lang: id };
    });
    const dopagaki = currentTheme() === "super-dopagaki";
    body.replaceChildren(
      group("theme", themes, currentTheme(), function (id) {
        apply(chooseTheme, id);
      }, "click"),
      group("language", locales, currentLanguage(), function (id) {
        apply(chooseLanguage, id);
      }, "click")
    );
    if (dopagaki) {
      body.append(group("dopagakiTone", [
        { id: "white", label: t("toneWhite") },
        { id: "black", label: t("toneBlack") }
      ], dopagakiTone(), chooseDopagakiTone));
    }
    body.append(
      toggleGroup("sound", CardSound.isEnabled(), CardSound.setEnabled),
      toggleGroup("askReason", askReasonEnabled(), setAskReason)
    );
    if (regen !== undefined) {
      const control = group("regenBackend", [
        { id: "none", label: t("regenNone") },
        { id: "sample", label: t("regenSample") }
      ], regen, saveRegeneration);
      control.disabled = savingRegen;
      body.append(control);
    }

    if (dopagaki) {
      body.append(toggleGroup("bgm", read("bgm") === "on", function (value) {
        write("bgm", value ? "on" : "off");
      }), volumeControl());
    }

    if (name) {
      Array.from(body.querySelectorAll("input:checked")).find(function (input) {
        return input.name === name;
      })?.focus();
    } else if (!sheet.contains(document.activeElement)) {
      back.focus();
    }
    body.scrollTop = scroll;
  }

  async function saveRegeneration(value) {
    savingRegen = true;
    body.querySelector('input[name="settings-regenBackend"]').closest("fieldset").disabled = true;
    try {
      const settings = await api("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regen: value })
      });
      regen = settings.regen;
      await checkRegen();
    } catch {
      toast(t("saveFailed"));
    } finally {
      savingRegen = false;
      refresh();
    }
  }

  sheet.addEventListener("keydown", function (event) {
    if (event.key !== "Tab") {
      return;
    }
    const controls = Array.from(sheet.querySelectorAll("button, input:checked, input[type=range]"));
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  function refresh() {
    if (sheet.isConnected) {
      paint();
    }
  }
  preferencesEvents.addEventListener("language", refresh);
  preferencesEvents.addEventListener("theme", refresh);
  CardSound.soundEvents.addEventListener("change", refresh);
  const watcher = new MutationObserver(function () {
    if (!sheet.isConnected) {
      watcher.disconnect();
      preferencesEvents.removeEventListener("language", refresh);
      preferencesEvents.removeEventListener("theme", refresh);
      CardSound.soundEvents.removeEventListener("change", refresh);
    }
  });
  watcher.observe(sheet.parentElement, { childList: true });
  paint();
  if (isArtifact) {
    api("/api/settings").then(function (settings) {
      regen = settings.regen;
      refresh();
    }).catch(function () {
      if (sheet.isConnected) {
        toast(t("loadFailed"));
      }
    });
  }
}
