let language = document.documentElement.lang;
let messages = {};
const dictionaries = new Map();

function dictionary(locale) {
  if (!dictionaries.has(locale)) {
    const pending = fetch(new URL("../i18n/" + locale + ".json", import.meta.url)).then(function (response) {
      if (!response.ok) {
        throw new Error("Dictionary unavailable");
      }
      return response.json();
    }).catch(function (error) {
      dictionaries.delete(locale);
      throw error;
    });
    dictionaries.set(locale, pending);
  }
  return dictionaries.get(locale);
}

export async function loadLanguage(locale) {
  return dictionary(locale);
}

export function applyLanguage(locale, dictionary) {
  language = locale;
  messages = dictionary;
  document.documentElement.lang = locale;
  document.title = t("service");
  document.querySelector('meta[name="apple-mobile-web-app-title"]').content = t("service");
  document.getElementById("offline").textContent = t("offline");
}

export function currentLanguage() {
  return language;
}

export function t(key, values = {}) {
  return (messages[key] ?? key).replace(/\{(\w+)\}/g, function (match, name) {
    return values[name] ?? match;
  });
}

export function number(value) {
  return new Intl.NumberFormat(language).format(value);
}

export function countText(key, count, values = {}) {
  return t(key, { ...values, count: number(count) });
}

export function countParts(key, values = {}) {
  const marker = "\u0001";
  return t(key, { ...values, count: marker }).split(marker);
}
