import assert from "node:assert/strict";
import test from "node:test";
import { snap, tick } from "../web/js/haptics.js";

function fakeDevice(device, document) {
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: device });
  globalThis.document = document;
  return function () {
    if (navigatorDescriptor) {
      Object.defineProperty(globalThis, "navigator", navigatorDescriptor);
    } else {
      delete globalThis.navigator;
    }
    delete globalThis.document;
  };
}

test("Vibration API があれば短い振動と強い振動を出す", function (context) {
  const vibrate = context.mock.fn();
  const createElement = context.mock.fn();
  context.after(fakeDevice({ vibrate }, { body: {}, createElement }));
  tick();
  snap();
  assert.deepEqual(vibrate.mock.calls.map(function (call) {
    return call.arguments;
  }), [[5], [14]]);
  assert.equal(createElement.mock.callCount(), 0);
});

test("iPhone では隠したスイッチを使い、snap は続けて二度押す", function (context) {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const input = { setAttribute: context.mock.fn() };
  const label = { setAttribute: context.mock.fn(), append: context.mock.fn(), click: context.mock.fn() };
  const body = { append: context.mock.fn() };
  context.after(fakeDevice({ userAgent: "iPhone" }, {
    body,
    createElement(name) {
      return name === "label" ? label : input;
    }
  }));
  tick();
  assert.equal(label.click.mock.callCount(), 1);
  assert.equal(label.className, "haptic-switch");
  assert.equal(input.type, "checkbox");
  assert.equal(input.tabIndex, -1);
  assert.deepEqual(input.setAttribute.mock.calls[0].arguments, ["switch", ""]);
  assert.deepEqual(label.setAttribute.mock.calls[0].arguments, ["aria-hidden", "true"]);
  assert.deepEqual(label.append.mock.calls[0].arguments, [input]);
  assert.deepEqual(body.append.mock.calls[0].arguments, [label]);
  snap();
  assert.equal(label.click.mock.callCount(), 2);
  context.mock.timers.tick(30);
  assert.equal(label.click.mock.callCount(), 3);
  assert.equal(body.append.mock.callCount(), 1);
});

test("振動とスイッチが使えない環境では処理を続ける", function (context) {
  const createElement = context.mock.fn();
  const restore = fakeDevice({ userAgent: "Desktop" }, { body: {}, createElement });
  context.after(restore);
  assert.doesNotThrow(tick);
  assert.doesNotThrow(snap);
  assert.equal(createElement.mock.callCount(), 0);
  assert.doesNotThrow(function () {
    delete globalThis.document;
    snap();
  });
});
