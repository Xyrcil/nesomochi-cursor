const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
require("../character.js");
for (const file of ["motion", "settings", "gamepad", "keyboard", "follower", "companions", "plush"])
  require("../assets/" + file + ".js");
const F = globalThis.Fuwa;
const { Keys, byCode } = F.keyboard;

test("automatic controller pickup respects drift, holds, release, interruption and disconnect", () => {
  const old = F.prefs.normalize({ autoPad: false, train: true });
  assert.equal(old.detectPad, true);
  assert.equal(old.game, false);
  assert.equal(old.device, "pad");
  const changed = F.prefs.normalize(old, { detectPad: false, device: "keyboard" });
  assert.equal(changed.detectPad, false);
  assert.equal(changed.typing, false);
  assert.equal(F.prefs.trainActive(changed), true);
  assert.equal(F.prefs.normalize({ device: "invalid" }).device, "pad");
  const pad = new F.pad.Pickup(), raw = F.pad.blank();
  raw[1] = 0.05;
  assert.equal(pad.automatic(raw, 0, false), 0);
  raw[4] = 1;
  assert.ok(pad.automatic(raw, 0.1, false) > 0);
  assert.equal(pad.automatic(raw, 7, false), 1);
  raw[4] = 0;
  assert.equal(pad.automatic(raw, 11.9, false), 1);
  assert.equal(pad.automatic(raw, 12.5, false), 0);
  raw[1] = -0.8;
  assert.equal(pad.automatic(raw, 13, true), 1);
  assert.equal(pad.automatic(raw, 13.1, true, true), 0);
  assert.equal(pad.automatic(raw, 14, true), 0);
  raw[1] = 0;
  pad.automatic(raw, 14.2, true);
  raw[1] = 0.9;
  assert.equal(pad.automatic(raw, 14.3, true), 1);
  assert.equal(pad.automatic(null, 14.4, true), 0);
});

test("keycaps support overlapping switches, brief taps, holds and loss of focus", () => {
  const keys = new Keys();
  assert.equal(keys.sample(0, false, false), null);
  keys.down("KeyA", 0.1);
  keys.down("Enter", 0.11, 4);
  keys.up(4, 0.12);
  const short = keys.sample(0.16, false, false);
  const a = byCode.get("KeyA").index, enter = byCode.get("Enter").index;
  assert.ok(short.depth[a] > 0.8 && short.depth[enter] > 0.8);
  const later = keys.sample(2, false, true);
  assert.equal(later.depth[a], 1);
  assert.equal(later.depth[enter], 0);
  assert.ok(short.depth[enter] > 0.8, "delayed train gestures retain the original contact");
  keys.up("KeyA", 2.1);
  assert.equal(keys.sample(4, false, true), null);
  keys.pulse(5);
  assert.equal(keys.sample(5.02, true, true).depth.filter((d) => d).length, 1);
  keys.reset();
  assert.ok(keys.sample(6, true, true).depth.every((d) => d === 0));
  assert.equal(keys.sample(6.1, false, true), null);
});

test("67 counts alternating presses, not held keys, ambiguous chords or interrupted pairs", () => {
  const beat = new F.keyboard.SixSeven();
  const keys = new Keys();
  let t = 0;
  const frame = (codes, dt = 0.05) => {
    t += dt;
    const hit = beat.snapshot(codes, keys.held, t);
    keys.snapshot(codes, t);
    return hit;
  };
  const play = (s) => [...s].map(d => {
    const hit = frame(["Digit" + d]);
    assert.equal(frame(["Digit" + d]), false);
    frame([]);
    return hit;
  });
  for (const interrupt of [() => frame([], 0.45), () => frame(["KeyA"]),
      () => frame(["Digit6", "Digit7"]), () => frame(["ShiftLeft", "Digit6"])]) {
    beat.clear();
    play("6767");
    interrupt();
    frame([]);
    assert.ok(!play("67").includes(true));
  }
  beat.clear();
  assert.deepEqual(play("6676767"), [false, false, false, false, false, false, true]);
  assert.ok(!play("6767").includes(true));
  // Overlapping releases are fine when the press order is observable.
  assert.equal(frame(["Digit6"]), false);
  assert.equal(frame(["Digit6", "Digit7"]), true);
});

test("67 alternates two signs attached to the solved wrists, then stows both", () => {
  const rig = t => F.rig(F.sample("sixseven", t), null, 0, 0, "plush", t);
  for (const id of ["deepseek", "penguin", "doro", "zani"]) {
    F.selectCharacter(id);
    assert.equal(rig(0).numbers, null);
    for (let i = 0; i < 8; i++) {
      const r = rig(0.4 + i * 0.25);
      const [six, seven] = [r.numbers.six, r.numbers.seven].map((m, index) => {
        const p = F.plush.point(m), hand = r.arms[index][2];
        assert.ok(Math.hypot(p.x - hand.x, p.y - hand.y, p.z - hand.z) < 0.01, id);
        return F.plush.point(m, 0, -39, 0);
      });
      assert.ok(six.x < seven.x);
      assert.ok((seven.y - six.y) * (i % 2 ? -1 : 1) > 38, id + " beat " + i);
    }
    assert.equal(rig(F.clips.sixseven[2]).numbers, null);
  }
  F.selectCharacter("deepseek");
});

test("each keyboard switch is a separate mesh with a matching position on the interactive deck", () => {
  const parts = F.plush.sculpt("deepseek", { keyboard: true }).filter((part) => part.key !== undefined);
  assert.equal(parts.length, F.keyboard.keys.length);
  assert.equal(byCode.size, parts.length);
  assert.ok(parts.length <= 64);
  for (const k of byCode.values()) {
    const cap = parts.find((p) => p.key === k.index);
    assert.equal(cap.name, "Key " + k.code);
    assert.ok(cap.positions.every(Number.isFinite));
    assert.ok(cap.normals.every(Number.isFinite));
    assert.ok(cap.uv.every((n) => n >= 0 && n <= 1));
  }
});

test("typing before the first mousemove keeps the head, paws and deck in the same camera", () => {
  const keys = new Keys();
  keys.down("KeyW", 0);
  keys.down("Enter", 0);
  const state = keys.sample(0.12, true, true);
  for (const id of ["zani", "penguin", "doro"]) {
    F.selectCharacter(id);
    const parts = F.plush.sculpt(id);
    for (const side of ["L", "R"]) {
      assert.ok(parts.some((m) => m.group === "paw" + side && m.secondary === "thumb" + side &&
        m.weights.some((n) => n > 0)), id + " " + side);
    }
    for (const angle of [0, 0.79, -1.57]) {
      const pose = F.sample("type", 0.14);
      const v = { act: "type", pose, theta: angle, time: 0.14, elevation: 0 };
      F.keyboard.follow(v, state, false);
      assert.equal(pose.board, undefined, "leave the follower's numeric state intact");
      const r = F.rig(v.pose, null, v.theta, v.headTheta, "plush", 0.14, v.elevation);
      assert.ok(Object.values(r.bones).every((matrix) => matrix.every(Number.isFinite)), id);
      for (const [i, code] of ["KeyW", "Enter"].entries()) {
        const k = byCode.get(code), tip = r.arms[1 - i][2];
        const cap = F.plush.point(r.board.shell, k.x, k.y, 7.4);
        assert.ok(Math.hypot(tip.x - cap.x, tip.y - cap.y, tip.z - cap.z) < 12, id + " missed " + code);
      }
    }
  }
});

test("consent is off by default and cannot survive disabling typing", () => {
  const initial = F.prefs.normalize({ keycaps: true });
  assert.equal(initial.keycaps, false);
  assert.equal(F.prefs.normalize({ typing: true }).keycaps, false);
  const on = F.prefs.normalize({ typing: true, keycaps: true });
  assert.equal(on.keycaps, true);
  const off = F.prefs.normalize(on, { typing: false });
  assert.equal(F.prefs.normalize(off, { typing: true }).keycaps, false);
});

test("one physical snapshot highlights the corresponding caps, holds them and discards releases", () => {
  const k = new Keys();
  for (const key of byCode.values()) {
    const t = key.index * 0.1;
    k.snapshot([key.code, key.code, "Unknown"], t);
    const state = k.sample(t, true, true);
    assert.equal(state.depth[key.index], 1);
    assert.equal(state.depth.filter(Boolean).length, 1);
    assert.deepEqual(state.caps, [key]);
  }
  k.snapshot(["ShiftLeft", "KeyA", "KeyK"], 7);
  assert.equal(k.snapshot(["KeyA", "KeyK", "ShiftLeft"], 8), false);
  assert.equal(k.sample(8, false, true).caps.length, 3);
  k.snapshot(["KeyA"], 8.01);
  assert.deepEqual(k.sample(8.01, true, false).caps.map(c => c.label), ["A"]);
  k.snapshot([], 8.05);
  assert.deepEqual(k.sample(8.05, true, true).caps, []);
  assert.equal(k.sample(10, false, true), null);
  k.snapshot(["KeyP"], 10.9);
  k.wake(11);
  assert.equal(k.held.size, 0);
  assert.deepEqual(k.sample(11, false, true).caps, []);
  k.pulse(12);
  assert.deepEqual(k.sample(12, false, true).caps, []);
});

test("input placements are independent and stay within the usable area on resize", () => {
  const P = F.prefs, point = { x: 600, y: 250 };
  const defaults = P.normalize({ follow: false, anchor: "tl" });
  assert.ok(!defaults.keyboardPlacement.fixed && !defaults.padPlacement.fixed);
  const next = P.normalize(defaults, {
    padPlacement: { fixed: true, x: 0.7, y: 0.25 },
    keyboardPlacement: { fixed: false, x: -2, y: Infinity },
  });
  const restored = P.normalize(JSON.stringify(next));
  assert.deepEqual(restored.keyboardPlacement, { fixed: false, x: 0, y: 0 });
  assert.deepEqual(restored.padPlacement, { fixed: true, x: 0.7, y: 0.25 });
  for (const [w, h, size] of [[1470, 956, 92], [700, 400, 140], [310, 210, 120], [150, 105, 240]]) {
    const b = P.deviceBounds(w, h, size);
    const a = P.devicePosition(restored.padPlacement, point, w, h, size);
    assert.deepEqual(a, P.devicePosition(restored.padPlacement, { x: 46, y: 99 }, w, h, size));
    assert.equal(a.x, b.left + 0.7 * b.width);
    assert.equal(a.y, b.top + 0.25 * b.height - (105 / 240) * size);
    const m = P.devicePosition(restored.keyboardPlacement, point, w, h, size);
    assert.ok(m.x >= b.left && m.x <= w - b.left + 1e-6);
    assert.ok(m.y + 105 * size / 240 >= b.top - 1e-6);
    assert.ok(m.y + 105 * size / 240 <= h - b.top + 1e-6);
  }
  const track = (x) => P.devicePosition(defaults.padPlacement, { x, y: 200 }, 1000, 600, 120);
  for (let i = 1; i <= 999; i++) {
    const a = track(i - 1), b = track(i);
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < 4, "No side-switch jump");
  }
});

test("space uses the free paw regardless of which key is held first", () => {
  for (const letter of ["KeyW", "KeyA", "KeyS", "KeyD", "Digit6", "Digit7", "KeyY", "KeyH", "KeyN"]) {
    const right = !["KeyW", "KeyA", "KeyS", "KeyD"].includes(letter);
    for (const chord of [[letter, "Space"], ["Space", letter]]) {
      const keys = new Keys();
      keys.snapshot([chord[0]], 0);
      keys.sample(0, true, true);
      keys.snapshot(chord, 0.3);
      const v = keys.sample(0.3, true, true);
      for (const [i, name] of (right ? ["Space", letter] : [letter, "Space"]).entries()) {
        const k = byCode.get(name);
        assert.deepEqual(v.hands[i].slice(0, 2), [k.x, k.y], chord.join("+"));
      }
      keys.snapshot([letter], 0.5);
      const released = keys.sample(0.5, true, true);
      assert.deepEqual(released.caps.map(k => k.code), [letter]);
      assert.equal(released.depth[byCode.get("Space").index], 0);
    }
  }
});

test("an unsampled tap moves one paw, shows no guessed legend and keeps the keyboard visible", () => {
  const keys = new Keys();
  keys.snapshot(["KeyP"], 0);
  const pressed = keys.sample(0, true, false);
  keys.wake(0.04);
  const tap = keys.sample(0.04, false, false);
  assert.equal(tap.amount, pressed.amount);
  assert.ok(tap.hands.some(hand => hand[2] < 22));
  assert.ok(!tap.depth.some(Boolean) && !tap.caps.length && !keys.held.size);
  keys.snapshot([], 0.05);
  keys.wake(0.115);
  const repeat = keys.sample(0.115, false, false);
  assert.ok(repeat.hands.some((hand, i) => hand[2] < 22 && tap.hands[i][2] >= 22));
  keys.snapshot([], 0.2);
  assert.equal(keys.sample(2, false, true), null);
});

test("chords at the right edge keep modifiers, reveal overflow and paint toward the screen", () => {
  const keys = new Keys();
  keys.snapshot(["KeyS", "KeyA", "ShiftLeft", "ControlLeft"], 1);
  const board = keys.sample(1, true, true);
  const labels = [], offset = [];
  const ctx = {
    globalAlpha: 1, save() {}, restore() {}, beginPath() {}, roundRect() {}, stroke() {}, fill() {},
    translate(x) { if (x !== 0) offset.push(x); }, scale() {}, fillText(label) { labels.push(label); },
  };
  const { badges, badgeSide } = F.keyboard;
  const b = F.prefs.deviceBounds(1280, 720, 240);
  assert.equal(badgeSide(b.left, 1280, 240), 1);
  const side = badgeSide(1280 - b.left, 1280, 240);
  badges(ctx, board, 1, { radius:152, center:105 }, side);
  assert.ok(offset[0] < 0);
  assert.deepEqual(labels, ["Ctrl", "Shift", "A", "+1"]);
});

test("desktop placement shows a fixed peer in the same bounds and drops its label near the token", () => {
  const path = require.resolve("../desktop/overlay.js");
  const script = readFileSync(path, "utf8");
  function open(input, target, language) {
    const nodes = {}, events = {};
    function get(id) {
      if (nodes[id]) return nodes[id];
      const classes = new Set();
      const classList = {
        add: (name) => classes.add(name), remove: (name) => classes.delete(name),
        contains: (name) => classes.has(name),
        toggle: (name, on) => on ? classes.add(name) : classes.delete(name),
      };
      return nodes[id] = { hidden: true, style: { setProperty() {} }, classList, append() {}, focus() {} };
    }
    const window = {
      chrome: { webview: { postMessage: () => assert.fail("Unexpected desktop editor message") } },
      addEventListener: (type, fn) => { events[type] = fn; },
    };
    const env = {
      window, innerWidth: 1180, innerHeight: 720, devicePixelRatio: 2,
      document: { querySelector: () => ({ style: {}, getContext() {} }), getElementById: get, documentElement: {} },
      Fuwa: { ...F, painter: () => ({}), Carriages: class {}, positionTile: () => 151 },
    };
    const start = runInNewContext(script + "\ndesktopEditStart", env, { filename: path });
    assert.equal(start(input, target, language), true);
    return { ghost: get("positionGhost"), editor: get("positionEditor"), env, resize: events.resize };
  }
  const pad = { fixed: true, x: 0.25, y: 0.3 }, keyboard = { fixed: true, x: 0.75, y: 0.7 };
  const prefs = { size: 112, night: true, padPlacement: pad, keyboardPlacement: keyboard };
  const { ghost, editor, env, resize } = open(prefs, "keyboard", "en");
  assert.equal(ghost.hidden, false);
  assert.equal(ghost.textContent, "Gamepad");
  assert.ok(editor.classList.contains("dark"));
  for (const [w, h, overlap] of [[1180, 720, false], [112, 96, true], [900, 610, false]]) {
    env.innerWidth = w;
    env.innerHeight = h;
    resize();
    const b = F.prefs.deviceBounds(w, h, prefs.size);
    assert.equal(ghost.style.left, b.left + pad.x * b.width + "px");
    assert.equal(ghost.style.top, b.top + pad.y * b.height + "px");
    assert.equal(ghost.classList.contains("overlap"), overlap);
  }
  assert.equal(open({ ...prefs, night: false }, "pad", "zh-CN").ghost.textContent, "键盘");
  assert.equal(open(prefs, "pet", "en").ghost.hidden, true);
  assert.equal(open({ ...prefs, padPlacement: { ...pad, fixed: false } }, "keyboard", "en").ghost.hidden, true);
});

test("desktop placement round trips through each screen and keeps legacy corners", () => {
  const P = F.prefs;
  const legacy = P.normalize({ follow: false, anchor: "bl" });
  assert.deepEqual(legacy.petPlacement, { x: 0, y: 1 });
  const next = P.normalize(legacy, { petPlacement: { x: 0.7, y: 0.25 } });
  assert.deepEqual(next.keyboardPlacement, legacy.keyboardPlacement);
  assert.deepEqual(next.padPlacement, legacy.padPlacement);
  const restored = P.normalize(JSON.stringify(P.normalize(next, { follow: true })), { follow: false });
  for (const [w, h] of [[1470, 956], [1160, 720]]) {
    const size = 112;
    const b = P.deviceBounds(w, h, size);
    const pos = P.anchor(restored, w, h, size);
    const saved = P.pointIn(b, pos.x, pos.y + 105 / 240 * size);
    assert.ok(Math.hypot(saved.x - 0.7, saved.y - 0.25) < 1e-12);
    const moved = P.adjustPoint(saved, "ArrowUp", 1 / b.width, 1 / b.height);
    assert.ok(Math.abs(P.fixedPosition(moved, b, size).y - pos.y + 1) < 1e-8);
    assert.deepEqual(P.pointIn(b, -40, h + 5), { x: 0, y: 1 });
  }
});
