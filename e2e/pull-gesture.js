export async function pullDown(page, target, distance, duringPull) {
  const { x, y, width, height } = await target.boundingBox();
  const point = { x: Math.round(x + width / 2), y: Math.round(y + Math.min(height / 2, 20)) };
  const touch = await page.context().newCDPSession(page);
  const at = Date.now() / 1000;
  try {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point], timestamp: at });
    for (const [i, offset] of [Math.round(distance / 3), distance].entries()) {
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ ...point, y: point.y + offset }],
        timestamp: at + (i + 1) * 0.04
      });
    }
    await duringPull?.();
  } finally {
    try {
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: at + 0.09 });
    } finally {
      await touch.detach();
    }
  }
}
