// One 60 Hz clock for the original site's controller, the previous rig and
// the current rig. Positions use screen pixels, not object-local coordinates.
(function (root) {
  "use strict";
  const fps = 60,
    width = 960,
    height = 640,
    size = 110;
  const moves = [
    [0, 250, 342],
    [17, 250, 342],
    [47, 748, 342],
    [77, 252, 342],
    [153, 252, 342],
    [178, 420, 347],
    [189, 420, 347],
    [214, 697, 308],
    [219, 723, 313],
    [244, 500, 355],
    [249, 476, 358],
    [415, 476, 358],
    [435, 697, 358],
    [448, 697, 271],
    [470, 332, 329],
    [521, 332, 329],
  ];
  const buttons = new Map([
    [119, "down"],
    [123, "up"],
    [185, "down"],
    [250, "up"],
    [473, "down"],
    [477, "up"],
  ]);
  const wheels = new Map([
    [294, 50],
    [296, 82],
    [298, 86],
    [300, 68],
    [303, 44],
    [306, 26],
    [309, 11],
    [367, -92],
    [370, -77],
    [373, -50],
    [375, -27],
  ]);
  const sections = [
    [0, "起步"],
    [48, "快速掉头"],
    [78, "急停"],
    [119, "单击"],
    [185, "按下拖动"],
    [250, "松手"],
    [294, "向前翻滚"],
    [367, "反向翻滚"],
    [416, "连续转弯"],
    [473, "追上点按"],
  ];
  const frames = [];
  let slot = 1,
    held = false;
  for (let id = 0; id <= moves.at(-1)[0]; id++) {
    if (id > moves[slot][0]) slot++;
    const [t0, x0, y0] = moves[slot - 1],
      [t1, x1, y1] = moves[slot];
    const u = (id - t0) / (t1 - t0);
    const button = buttons.get(id) || "";
    if (button) held = button === "down";
    frames.push({
      id,
      ms: (id * 1000) / fps,
      x: x0 + (x1 - x0) * u,
      y: y0 + (y1 - y0) * u,
      button,
      held,
      // The second press is a draggable item in the cat playground.
      item: id >= 185 && id <= 250,
      wheel: wheels.get(id) || 0,
    });
  }
  root.FuwaTrace = { fps, width, height, size, frames, sections };
})(globalThis);
