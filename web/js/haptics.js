const tickMs = 5;
const snapMs = 14;
let switchLabel;

export function tick() {
  pulse(tickMs);
}

export function snap() {
  pulse(snapMs);
}

function pulse(duration) {
  const device = globalThis.navigator;
  const page = globalThis.document;
  try {
    if (typeof device?.vibrate === "function") {
      device.vibrate(duration);
      return;
    }
    const appleTouch = /iPhone|iPad|iPod/.test(device?.userAgent ?? "") ||
      (device?.platform === "MacIntel" && device.maxTouchPoints > 1);
    if (!appleTouch || !page?.body) {
      return;
    }
    if (!switchLabel) {
      const label = page.createElement("label");
      const input = page.createElement("input");
      input.type = "checkbox";
      input.tabIndex = -1;
      input.setAttribute("switch", "");
      label.setAttribute("aria-hidden", "true");
      label.className = "haptic-switch";
      label.append(input);
      page.body.append(label);
      switchLabel = label;
    }
    switchLabel.click();
    if (duration === snapMs) {
      setTimeout(function () {
        try {
          switchLabel.click();
        } catch {}
      }, 30);
    }
  } catch {}
}
