// Standard Gamepad layout. Axes use right/down positive coordinates, then
// 17 pressure values in the W3C standard order. The shell uses one mesh
// buffer, shared by all dolls. The two sticks and every cap have transforms.
(function (F) {
  "use strict";
  const { sin, cos, sign, abs, max, min, hypot, PI } = Math;
  const blank = () => Array(21).fill(0);
  const buttons = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "−", "+", "L3", "R3", "↑", "↓", "←", "→", "◆"];
  function read(input) {
    if (!input || input.length !== 21) return null;
    const p = Array.from(input, (n, i) => (Number.isFinite(n) ? F.clamp(n, i < 4 ? -1 : 0, 1) : 0));
    for (const i of [0, 2]) {
      const r = hypot(p[i], p[i + 1]);
      // Radial dead zone preserves diagonals while preventing a wandering gaze.
      const gain = r > 0.115 ? min(1, (r - 0.115) / 0.885) / r : 0;
      p[i] *= gain;
      p[i + 1] *= gain;
    }
    return p;
  }
  function webPad() {
    let pads;
    try {
      pads = navigator.getGamepads?.();
    } catch {
      return null;
    }
    if (!pads) return null;
    let first = null;
    for (const p of pads) {
      if (!p || !p.connected || p.mapping !== "standard") continue;
      const frame = blank();
      for (let j = 0; j < 4; j++) frame[j] = p.axes[j] ?? 0;
      for (let j = 0; j < 17; j++) frame[j + 4] = p.buttons[j]?.value ?? 0;
      if (hardware(frame)) return frame;
      first ??= frame;
    }
    return first;
  }
  // The desktop and the preview have separate clocks. A held control
  // keeps the pad up. Small analogue drift cannot wake it.
  class Pickup {
    reset() {
      this.lastInput = -Infinity;
      this.lastFrame = undefined;
      this.phase = 0;
      this.waitForRelease = false;
    }
    // In Play, give an explicit click or shortcut priority over a held stick.
    // The saved game mode and train never change during this temporary view.
    automatic(raw, now, reduced, interrupt = false) {
      if (!raw || interrupt) {
        this.reset();
        this.waitForRelease = !!hardware(raw);
        return 0;
      }
      if (this.waitForRelease) {
        this.waitForRelease = !!hardware(raw);
        return 0;
      }
      return this.amount(raw, now, true, reduced);
    }
    constructor() {
      this.reset();
    }
    amount(raw, now, auto, reduced) {
      const dt = Math.max(0, now - (this.lastFrame ?? now - 1 / 60));
      this.lastFrame = now;
      if (hardware(raw)) this.lastInput = now;
      const show = !auto || now - this.lastInput < 5;
      if (!auto || reduced) this.phase = Number(show);
      else this.phase = F.unit(this.phase + dt * (show ? 1 / 0.29 : -1 / 0.38));
      return this.phase * this.phase * (3 - 2 * this.phase);
    }
  }
  function view(raw, time, x, y, size, reduced = false, amount = 1) {
    const a = read(raw) || blank(),
      t = reduced ? 0 : time;
    const p = F.sample("idle", t, { lookX: 0, lookY: 0 });
    const left = F.unit(max(a[8], a[10], a[12], ...a.slice(16, 20), 0.52 * hypot(a[0], a[1])));
    const right = F.unit(max(a[9], a[11], a[13], ...a.slice(4, 8), 0.52 * hypot(a[2], a[3])));
    const kick = reduced ? 0 : max(left, right);
    p.pad = amount > 0 ? a : null;
    p.padWeight = amount;
    p.quietPad = reduced;
    p.lookX = F.clamp(a[0] * 0.72 + a[2] * 0.8 + a[19] - 0.99 * a[18], -1, 1);
    p.lookY = F.clamp(0.39 + a[1] * 0.57 + a[3] * 0.64 + 0.44 * (a[17] - a[16]), -1, 1);
    p.lookY *= amount;
    p.pitch = 0.04 * amount + 0.26 * p.lookY;
    p.lift += 2.1 * sin(PI * amount);
    p.squash += 0.034 * kick;
    p.nod += reduced ? 0 : 0.04 * (right - left) + 0.044 * a[0];
    p.tilt += reduced ? 0 : 0.042 * a[2];
    p.fins -= kick * 0.21;
    p.curl += reduced ? 0 : 0.15 * (left - right);
    p.tail += 0.35 * a[0];
    p.mouth = 0.54 * a[4] + 0.24 * a[9];
    p.smile = F.unit(0.84 * a[4] + 0.46 * a[7]);
    p.pout = F.unit(a[5] + 0.7 * max(a[10], a[11]));
    p.leftEye *= 1 - a[6];
    p.starEye = a[7];
    p.heartEye = a[20];
    const theta = 0.205 + 0.16 * amount + (reduced ? 0 : 0.049 * a[0]);
    return {
      pose: p,
      x,
      y,
      elevation: 0.18 + 0.206 * amount,
      time: t,
      theta,
      headTheta: theta + (reduced ? 0 : 0.09 * p.lookX),
      form: "plush",
      act: "game",
      scale: size / 240,
    };
  }
  const keymap = {
    z: 4,
    x: 5,
    c: 6,
    v: 7,
    q: 8,
    e: 9,
    1: 10,
    3: 11,
    "-": 12,
    "=": 13,
    f: 14,
    h: 15,
    ArrowUp: 16,
    ArrowDown: 17,
    ArrowLeft: 18,
    ArrowRight: 19,
    " ": 20,
  };
  const sticks = ["a", "d", "w", "s", "j", "l", "i", "k"];
  function simulate(keys, touch) {
    const frame = touch.slice();
    for (let i = 0; i < 4; i++)
      frame[i] = F.clamp(
        frame[i] + Number(keys.has(sticks[2 * i + 1])) - Number(keys.has(sticks[2 * i])),
        -1,
        1,
      );
    for (const [key, i] of Object.entries(keymap)) if (keys.has(key)) frame[i] = 1;
    return frame;
  }
  const hardware = (a) => a && a.some((v, i) => abs(v) > (i < 4 ? 0.115 : 0.045));
  // Centres measured in the local coordinates of the controller shell.
  const controls = [
    [30, 6.6],
    [38, -1.5],
    [22, -1.5],
    [30, -9.6],
    [-32, -20.1],
    [32, -20.1],
    [-30, -20.3],
    [30, -20.3],
    [-10, -7],
    [10, -7],
    [-14, 8.8],
    [14, 8.8],
    [-30, -8],
    [-30, 5],
    [-36.5, -1.5],
    [-23.5, -1.5],
    [0, -4],
  ];
  function pose({ M, T, X, Y, Z, S, at }, a, t, reduced, amount = 1) {
    const roll = reduced ? 0 : 0.037 * (a[9] - a[8]) + 0.04 * a[0] - 0.04 * a[2] + 0.012 * sin(t * 3);
    const lift = sin(PI * amount);
    const base = at(
      0,
      179.7 - 6.2 * lift + (reduced ? 0 : 0.43 * sin(3 * t)),
      57 + 82 * amount,
      Z(roll),
      X(-PI / 2 - 0.17 * lift),
      Y(PI),
      S(1.61 * (0.32 + 0.68 * amount)),
    );
    const bones = { shell: base };
    controls.forEach(([x, y], i) => {
      const d = a[i + 4],
        s = i === 10 ? 0 : i === 11 ? 2 : null;
      let under = T(x, y, (i === 16 || i === 8 || i === 9 ? 7.4 : 8.36) - 1.75 * d);
      if (s !== null)
        under = M(
          T(x + a[s] * 3.08, y + a[s + 1] * 3.08, 10 - 1.72 * d),
          Y(0.22 * a[s]),
          X(-0.22 * a[s + 1]),
        );
      else if (i >= 4 && i <= 7)
        under = M(T(x, y + 2.53 * d, i < 6 ? 3.1 : -2.55), Z(sign(x) * 0.1), X(i < 6 ? 0 : -0.17 * d));
      bones["button" + i] = M(base, under);
    });
    return bones;
  }
  function build({ net, ball, lock, spline, group }) {
    const dark = ["#22243c", 4, 0.48],
      metal = ["#636d8e", 4, 0.42],
      white = ["#fffcff", 0, 0.21];
    const rubber = ["#34384e", 4, 0.59],
      rim = ["#a1adc6", 0, 0.19],
      paper = ["#f4f6ff", 0, 0.56],
      graphite = ["#414969", 4, 0.41],
      cyan = ["#6de1ff", 5, 0.17];
    const power = (x, n) => sign(x) * abs(x) ** n;
    // Sculpt the grips and bridge from one closed section on each side
    // of the controller. The upper shell overlaps a thin indigo gasket.
    // x, shoulder, grip end, vertical radius and drop. Curving the tips down
    // lets the handles rest on the ground while keeping the bridge thin.
    const arc = [
      [0, -16.2, 8.2, 6.5, 0.25],
      [10, -16.5, 12.1, 7.2, 0.13],
      [16, -17.3, 15.4, 7.9, 0.06],
      [22, -18.8, 14.9, 8.4, 0],
      [26, -19.8, 17.4, 8.85, 0.09],
      [31, -20, 28, 9.06, 0.11],
      [36.5, -18.94, 34, 9.3, 0.47],
      [41, -16.8, 35.5, 9.1, 1.11],
      [45, -13.6, 33.2, 8.6, 1.88],
      [48, -8.4, 30, 7.3, 2.74],
      [50, -1.1, 26.9, 6.1, 3.15],
      [51.3, 6.42, 21.9, 4.3, 3.73],
      [51.84, 14, 14.22, 0.05, 4.1],
    ];
    group("shell");
    function body(name, material, scale, z, depth) {
      net(
        name,
        material,
        40,
        96,
        (a, v) => {
          const k = 2 * v - 1;
          const [x, top, bottom, d, drop] = spline(arc, abs(k));
          const y = (top + bottom) / 2 + (bottom - top) * scale * 0.5 * power(sin(a), 0.73);
          const lip = F.unit((y - 3) / 32);
          return [sign(k) * x * scale, y, z + d * depth * power(cos(a), 0.64) - drop * 0.4 - 3.4 * lip * lip];
        },
        true,
      );
    }
    body("Grip underside", graphite, 1, -1.83, 0.79);
    body("Shell seam", dark, 1.008, -0.59, 0.72);
    body("Pearl shell", paper, 1, 1.17, 0.88);
    const cap = (name, mat, x, y, z, w, h, d, p = 0.78) => {
      net(name, mat, 24, 12, (a, v) => {
        const b = (v - 0.5) * (PI - 0.0005);
        return [
          x + w * power(sin(a) * cos(b), p),
          y + h * power(sin(b), p),
          z + d * power(cos(a) * cos(b), p),
        ];
      });
    };
    // The narrow edge faces out. The grips face the doll, with full
    // travel for both triggers and a recessed charging port in between.
    cap("Port surround", graphite, 0, -16.36, 0.21, 5.52, 0.49, 2.11, 0.47);
    cap("Port", ["#161625", 4, 0.14], 0, -16.79, 0.21, 4.46, 0.47, 1.37, 0.46);
    cap("Tongue", rim, 0, -17.21, 0.27, 2.84, 0.14, 0.23);
    cap("Status recess", dark, 0, -12.85, 5.92, 7.2, 0.98, 1.26, 0.54);
    cap("Status light", cyan, 0, -12.93, 6.89, 6.26, 0.59, 0.79);
    for (let k = -2; k <= 2; k++) {
      cap("Speaker", graphite, k * 1.86, 3.17, 6.91, 0.51, 0.49, 0.52);
      cap("Speaker", graphite, k * 1.86, 4.95, 6.77, 0.51, 0.49, 0.52);
    }
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++)
        cap(
          "Indicator",
          k === 0 && side > 0 ? cyan : rubber,
          side * (8.84 + k * 2.33),
          -16.78,
          1.25,
          0.58,
          0.55,
          0.58,
        );
      const path = (rows) => rows.map(([x, ...tail]) => [x * side, ...tail]);
      lock(
        "Palm rest",
        graphite,
        path([
          [44.4, -8, 0.8, 0.12, 0.16],
          [46.3, -2, 2.42, 2.18, 3.36],
          [47.1, 9, 0.36, 4.45, 5.72],
          [46.9, 20, -1.05, 4.88, 5.84],
          [44.2, 29, -2.64, 4.3, 5.82],
          [40, 34, -4.2, 2.85, 3.38],
          [36.6, 33.82, -4.6, 0.15, 0.1],
        ]),
        { axis: [0, 0, 1], rings: 5 },
      );
      lock(
        "Grip edge",
        rim,
        path([
          [45.5, 2.3, 4.9, 0.1],
          [45.2, 10.26, 5.96, 0.63],
          [44.63, 19.3, 5.3, 0.86],
          [42.4, 28.2, 3.43, 0.69],
          [39.5, 32.6, -0.38, 0.14],
        ]),
        { axis: [0, 0, 1], rings: 4, sides: 8 },
      );
      ball("Analog socket", dark, [14 * side, 8.8, 6.92], [9.32, 9.28, 3.73]);
      ball("Analog bevel", metal, [14 * side, 8.8, 8.57], [8.43, 8.46, 2.81]);
      ball("Stick recess", dark, [14 * side, 8.8, 9.26], [7.52, 7.57, 2.25]);
    }
    ball("Compass well", rim, [-30, -1.5, 7.84], [12.1, 12.1, 1.8]);
    cap("Centre of D-pad", rubber, -30, -1.5, 10.1, 4.55, 4.51, 1.98, 0.44);
    const fills = ["#1eb797", "#ee667b", "#478af7", "#f8ac37"];
    const letters = [
      [
        [
          [-1.8, 1.74],
          [0, -2],
          [1.78, 1.74],
        ],
        [
          [-0.89, 0.5],
          [0.89, 0.5],
        ],
      ],
      [
        [
          [-1.3, -2],
          [-1.3, 2],
          [0.9, 2],
          [1.63, 1],
          [0.8, 0],
          [-1.28, 0],
        ],
        [
          [0.8, 0],
          [1.45, -1],
          [0.76, -2],
          [-1.3, -2],
        ],
      ],
      [
        [
          [-1.57, -1.8],
          [1.57, 1.8],
        ],
        [
          [1.57, -1.8],
          [-1.57, 1.8],
        ],
      ],
      [
        [
          [-1.7, -1.78],
          [0, 0],
          [1.7, -1.78],
        ],
        [
          [0, 0],
          [0, 2],
        ],
      ],
    ];
    for (let i = 0; i < 17; i++) {
      group("button" + i);
      if (i < 4) {
        ball("Button ring", dark, [0, 0, 1.15], [4.29, 4.29, 2.41]);
        cap("Button " + buttons[i], [fills[i], 0, 0.28], 0, 0, 3.21, 3.73, 3.73, 1.84, 0.83);
        for (const path of letters[i])
          lock(
            "Legend",
            white,
            path.map(([x, y]) => [x, y, 5.13, 0.45]),
            { sides: 7, rings: 2 },
          );
      } else if (i < 8) {
        cap(
          "Trigger " + buttons[i],
          i < 6 ? rubber : metal,
          0,
          0,
          0,
          i < 6 ? 10.67 : 8.55,
          i < 6 ? 3.88 : 4.11,
          i < 6 ? 3.07 : 3.36,
          0.52,
        );
        cap("Trigger inlay", i < 6 ? rim : paper, 0, -3.83, -0.12, i < 6 ? 6.41 : 4.06, 0.37, 0.46);
      } else if (i < 10) {
        cap("Options", dark, 0, 0, 1.25, 3.38, 2.17, 1.68);
        cap("Menu stroke", white, 0, 0, 2.92, 1.79, 0.37, 0.34);
        if (i === 9) cap("Plus", white, 0, 0, 2.92, 0.38, 1.57, 0.34);
      } else if (i < 12) {
        cap("Stick", rubber, 0, 0, 1.92, 4.18, 4.18, 3.13, 0.67);
        cap("Thumb rim", rubber, 0, 0, 5.55, 6.96, 6.96, 2.05, 0.78);
        // Dished thumb cap and raised lip share one continuous surface.
        net("Knurled edge", metal, 48, 8, (a, v) => {
          const r = 5.79 + 0.85 * sin(v * PI) + 0.18 * cos(20 * a);
          return [r * sin(a), r * cos(a), 5.96 + 1.72 * v];
        });
        net(
          "Concave pad",
          dark,
          32,
          9,
          (a, v) => {
            const r = 6.09 * (1 - v) + 0.01;
            return [r * sin(a), r * cos(a), 7.78 - 0.98 * sin(PI * v * 0.5)];
          },
          true,
        );
      } else if (i < 16) {
        const vertical = i < 14;
        cap(
          "D-pad " + buttons[i],
          rubber,
          0,
          0,
          2.12,
          vertical ? 3.49 : 4.25,
          vertical ? 4.25 : 3.49,
          2.25,
          0.44,
        );
        cap("Direction", rim, 0, 0, 4.24, vertical ? 1.51 : 0.55, vertical ? 0.55 : 1.51, 0.34);
      } else {
        ball("Centre button", dark, [0, 0, 0.56], [5, 4.92, 2.35]);
        ball("Centre jewel", ["#82d9ff", 5, 0.18], [0, 0, 2.35], [3.31, 3.31, 1.23]);
        ball("Light", white, [-0.86, -0.82, 3.4], [1.18, 0.85, 0.5]);
      }
    }
  }
  F.pad = { Pickup, blank, read, webPad, buttons, view, build, pose, keymap, sticks, simulate, hardware };
})(globalThis.Fuwa);
