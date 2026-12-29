const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
require("../character.js");
for (const script of ["motion", "settings", "gamepad", "keyboard", "follower", "companions", "plush"]) {
  require("../assets/" + script + ".js");
}
const F = globalThis.Fuwa;
const P = F.prefs;

function desktop(input, rate = 60) {
  const options = P.normalize(input);
  F.selectCharacter(options.character);
  const pet = new F.Follower(options);
  const dt = 1 / rate;
  const step = () => pet.advance(dt, 1100, 760, options.size, false);
  const frame = (allowPaw = true) => F.travel(pet, step(), dt, 1100, 760, false, allowPaw);
  return { pet, step, frame };
}

test("the right-hand pin stays over the actual pixel at the edges, on press and during drag", () => {
  for (const character of ["deepseek", "phoebe", "zani", "penguin", "doro"]) {
    for (const size of [44, 144, 240]) {
      const { pet, frame } = desktop({ character, size, paw: true });
      pet.move(550, 380);
      frame();
      pet.press(550, 380);
      for (const [x, y] of [
        [550, 380],
        [0, 0],
        [1099.5, 0],
        [0, 759],
        [1099, 759],
        [489.25, 41.5],
      ]) {
        pet.move(x, y);
        for (let i = 0; i < 16; i++) {
          const [v] = frame();
          assert.ok(v.paw);
          const hand = v.rig.arms[0][2];
          // Include the same camera fit as the drawing surface at steep pitch.
          const fit = 152 / v.rig.radius;
          const px = v.x + v.aim.x * fit * v.scale;
          const py = v.y + (105 + (v.aim.y - v.rig.center) * fit) * v.scale;
          assert.ok(Math.hypot(px - x, py - y) < 1e-6, character);
          assert.ok(Math.hypot(v.aim.x - hand.x, v.aim.y - hand.y) < 11);
        }
      }
      pet.release();
      assert.ok(!frame(false)[0].paw, "a menu gets the system pointer back");
      assert.ok(frame()[0].paw);
    }
  }
});

test("the queue follows each corner by distance even when samples arrive between frames", () => {
  const roles = ["deepseek", "penguin", "doro"];
  const { pet, frame } = desktop({ train: true, trainOrder: roles, size: 100, spacing: 100, paw: true });
  pet.move(111, 111);
  assert.equal(frame().length, 3);
  pet.move(421, 111);
  pet.move(421, 245);
  const views = frame();
  assert.deepEqual(
    views.map((v) => v.character),
    roles,
  );
  assert.deepEqual(
    views.slice(1).map((v) => v.track),
    [
      { x: 421, y: 145 },
      { x: 355, y: 111 },
    ],
  );
  assert.ok(views[0].paw && !views[1].paw);
  pet.move(421, 185);
  for (let i = 0; i < 30; i++) {
    const [, second, third] = frame();
    assert.deepEqual(second.track, { x: 421, y: 205 });
    assert.deepEqual(third.track, { x: 415, y: 111 });
  }
  const promoted = P.normalize(pet.options, { character: "doro" });
  assert.deepEqual(promoted.trainOrder, ["doro", "deepseek", "penguin"]);
  for (const change of [{ game: true }, { follow: false }]) {
    const single = P.normalize(promoted, change);
    assert.ok(!P.trainActive(single) && !P.pawActive(single));
    assert.deepEqual(single.trainOrder, promoted.trainOrder);
  }
});

test("letter shortcuts take priority over typing and face choices do not change a gesture", () => {
  const o = P.normalize({});
  assert.equal(P.assign(o, "tap", "J"), null);
  assert.equal(P.actionFor(o, "j"), "tap");
  assert.equal(P.actionFor(o, "k"), "type");
  assert.equal(P.assign(o, "wave", "j"), "tap");
  assert.equal(P.actionFor(o, "5"), "tap");
  assert.equal(P.actionFor({ ...o, shortcuts: false }, "j"), null);
  const tap = F.sample("tap", 0.16);
  const face = P.expression(tap, "nap");
  assert.equal(face.leftEye, 0);
  assert.equal(face.zzz, 1);
  assert.equal(face.hit, tap.hit);
  assert.equal(face.sleep, tap.sleep);
  assert.equal(tap.zzz, 0);
  const { pet, step } = desktop({ mouse: { left: "wave" } });
  pet.press(325, 240);
  assert.equal(step().act, "wave");
});

test("idle hiding, activity, reading and fullscreen respect visibility priority", () => {
  const o = P.normalize({ fullscreen: true, idle: "hide", delay: 5, opacity: 80 });
  assert.equal(P.visibility(o, { idle: 6 }), 0);
  assert.equal(P.visibility(o, { idle: 0 }), 0.8);
  assert.equal(P.visibility(o, { idle: 6, game: true }), 0.8);
  assert.equal(P.visibility(o, { fullscreen: true, game: true }), 0);
  assert.ok(P.visibility(o, { text: true, held: true }) < P.visibility(o, { text: true }));
  assert.equal(P.visibility({ ...o, avoid: "show" }, { menu: true }), 0.8);
});

test("half-pixel movements wake the eyes before the head turns, including split events", () => {
  for (const rate of [30, 60, 120]) {
    for (const split of [true, false]) {
      const { pet, step } = desktop({ size: 120 }, rate);
      pet.move(520, 380);
      for (let n = 0; n < rate * 16; n++) step();
      if (split) {
        pet.move(520.25, 380);
        assert.equal(step().act, "sleep");
      }
      const heading = pet.heading;
      pet.move(520.5, 380);
      let v = step();
      assert.equal(v.act, "wake");
      for (let n = 0; n < rate * 0.23; n++) v = step();
      assert.ok(v.pose.leftEye > v.pose.rightEye + 0.2 && v.pose.leftEye > 0.7);
      assert.ok(Math.abs(v.theta - heading) < 0.03);
    }
  }
});

test("controller dead zone, simultaneous stick and button motion, and release", () => {
  const pad = F.pad;
  const dead = pad.blank();
  dead[0] = 0.09;
  assert.equal(pad.read(dead)[0], 0);
  const pressed = pad.simulate(new Set(["w", "d", "j", "z", "3"]), pad.blank());
  const state = (input) => {
    const v = pad.view(input, 1, 0, 0, 144, true);
    return F.rig(v.pose, null, v.theta, v.headTheta, v.form, v.time, v.elevation).pad;
  };
  const rest = state(pad.blank());
  const active = state(pressed);
  assert.deepEqual(active.shell, rest.shell);
  assert.deepEqual(active.button3, rest.button3);
  assert.ok(Math.abs(Math.hypot(...pad.read(pressed).slice(0, 2)) - 1) < 1e-6);
  for (const key of ["button0", "button7", "button10", "button11"]) {
    assert.notDeepEqual(active[key], rest[key]);
  }
  assert.deepEqual(state(null), rest);
});

test("only modelled accessories are removable and tails are optional", () => {
  const migrated = P.normalize({ wardrobe: { phoebe: ["hat", "hat", "face"], unknown: ["bow"] } });
  assert.deepEqual(migrated.wardrobe, { phoebe: ["hat"] });
  F.plush.setWardrobe(migrated.wardrobe);
  try {
    assert.equal(F.plush.wearing("phoebe", "hat"), false);
    assert.ok(F.plush.wearing("phoebe", "clip") && F.plush.wearing("qwen", "hat"));
    for (const c of F.characters) {
      F.selectCharacter(c.id);
      const parts = F.plush.sculpt();
      const slots = new Set(parts.map((m) => m.slot).filter(Boolean));
      assert.deepEqual(slots, new Set(Object.keys(c.accessories || {})), c.id);
      assert.equal(
        parts.some((m) => m.group === "tail"),
        !!c.tail,
        c.id,
      );
      const rig = F.plush.pose(F.sample("idle", 0), 0, 0, 0);
      assert.ok(
        parts.every((m) => rig.bones[m.group] && (!m.secondary || rig.bones[m.secondary])),
        c.id,
      );
      if (c.id !== "zani") continue;
      const horns = parts.filter((m) => m.name === "Folded horn");
      assert.equal(horns.length, 2);
      for (const { positions } of horns) {
        const tip = Math.min(...positions.filter((_, i) => i % 3 === 1));
        assert.ok(tip < positions[1] - 35 && tip < positions.at(-2) - 35);
      }
    }
  } finally {
    F.plush.setWardrobe({});
    F.selectCharacter(F.characters[0].id);
  }
});

test("a wheel tick rolls every seat in order even after the pointer stops", () => {
  for (const [rate, sign] of [
    [30, 1],
    [60, -1],
    [120, 1],
  ]) {
    const trainOrder = F.characters.map((c) => c.id);
    const { pet, frame } = desktop({ train: true, trainOrder, size: 70, paw: true }, rate);
    pet.move(1012, 290);
    frame();
    pet.wheel(120 * sign);
    const starts = [],
      phases = [];
    for (let i = 0; i < 2.4 * rate; i++) {
      const views = frame();
      assert.equal(views.length, trainOrder.length);
      phases.push(views[0].pose.roll);
      for (const [j, v] of views.entries()) {
        if (v.act === "roll" && starts[j] == null) starts[j] = i;
        assert.equal(v.pose.roll, phases[i - (j * rate) / 10] ?? 0);
        if (j) assert.ok(!v.paw);
      }
    }
    assert.deepEqual(
      starts,
      trainOrder.map((_, i) => (i * rate) / 10),
    );
    assert.ok(Math.max(...phases.map((p) => sign * p)) > 5.8);
    assert.ok(frame().every((v) => v.act === "idle" && v.pose.tuck < 0.01));
  }
});

test("the queue honours interruptions, released drags, custom clicks and keyboard pulses", () => {
  const trainOrder = ["phoebe", "doro", "zani", "deepseek"];
  const { pet, frame } = desktop({
    train: true,
    character: trainOrder[0],
    trainOrder,
    mouse: { right: "nuzzle" },
  });
  pet.move(830, 400);
  frame();
  const live = [];
  const actions = new Set();
  const peak = trainOrder.map(() => 0);
  for (let n = 0; n < 260; n++) {
    if (n === 2 || n === 5) pet.wheel(240);
    if (n === 8 || n === 10) pet.wheel(-200);
    if (n === 13 || n === 27) pet.press(830, 400);
    if (n === 14 || n === 28) pet.release();
    if (n === 44) pet.press(830, 400);
    if (n === 47) pet.move(890, 405);
    if (n === 88) pet.release();
    if (n === 117) {
      pet.press(890, 405, 2);
      pet.release();
    }
    if (n === 144 || n === 148) pet.type();
    const views = frame();
    const gesture = (v) => (["idle", "walk", "run"].includes(v.act) ? null : v.act);
    live.push(gesture(views[0]));
    if (live[n]) actions.add(live[n]);
    views.forEach((v, i) => {
      assert.equal(gesture(v), live[n - i * 6] ?? null, "frame " + n + " seat " + i);
      peak[i] = Math.max(peak[i], v.pose.hold);
    });
  }
  assert.deepEqual([...actions], ["roll", "tap", "cheer", "hug", "nuzzle", "type"]);
  assert.ok(peak.every((v) => v > 0.95));
  assert.ok(frame().every((v) => v.act === "idle" && v.pose.hold < 0.001));
});

test("a 67 relay brings both signs forward, frees the hotspot and gives it back", () => {
  for (const linkPaws of [false, true]) {
    const { pet, step, frame } = desktop({ train: true, trainOrder: ["deepseek", "gpt", "claude"], paw: true, linkPaws });
    const dt = 1 / 60;
    pet.move(700, 380);
    assert.ok(frame()[0].paw);
    const arrivals = [];
    for (let tick = 0; tick <= 42; tick++) {
      const age = dt * tick;
      const lead = { ...step(), act: "sixseven", pose: F.sample("sixseven", age), preview: { age } };
      const views = F.travel(pet, lead, dt, 1100, 760, false);
      assert.ok(!views[0].paw);
      views.forEach((v, i) => {
        if (v.act === "sixseven") arrivals[i] ??= tick;
        if (tick === 42) {
          assert.ok(v.pose.numbers > 0.99);
          assert.ok(Math.abs(v.theta) < 0.01 && Math.abs(v.headTheta) < 0.01);
          if (linkPaws) assert.ok(v.rig.numbers);
        }
      });
    }
    assert.deepEqual(arrivals, [0, 6, 12]);
    pet.relay.cancel("sixseven");
    const cleared = frame();
    assert.ok(cleared[0].paw);
    assert.ok(cleared.every(v => v.act !== "sixseven" && !v.pose.numbers));
  }
});

test("changing locale retains character, bindings, outfit, and train IDs", () => {
  require("../assets/i18n.js");
  const { t, set, nameOf, resolve } = F.i18n;
  assert.equal(resolve("auto", "zh-TW"), "zh-CN");
  assert.equal(resolve("auto", "en-GB"), "en");
  assert.equal(resolve("auto", "fr-FR"), "en");
  const previous = P.normalize({
    character: "phoebe",
    train: true,
    wardrobe: { phoebe: ["hat"] },
    bindings: { wave: "j" },
  });
  const changed = P.normalize(JSON.stringify(previous), { language: "en" });
  assert.deepEqual(changed, { ...previous, language: "en" });
  assert.equal(P.normalize({ language: "unrecognised" }).language, "auto");
  set("en", "zh-CN");
  const all = [...Object.values(F.clips).flatMap((row) => row.slice(0, 2)), ...Object.values(P.faces)];
  for (const c of F.characters) {
    assert.equal(nameOf(c), c.nameEn);
    all.push(...Object.values(c.accessories || {}));
  }
  for (const text of all) assert.doesNotMatch(t(text), /\p{Script=Han}/u, text);
  assert.equal(t(F.clips.hug[0]), "Grip");
  assert.equal(t("移出{name}", { name: "A {name} $&" }), "Remove A {name} $&");
  set("zh-CN", "en");
  assert.equal(t(F.clips.hug[0]), "抓握");
  assert.equal(nameOf(F.characters[0]), F.characters[0].name);
});

test("the optional gamepad responds to input, ignores drift, and stows without leaving game mode", () => {
  const { Pickup, blank, view } = F.pad;
  const prop = new Pickup(),
    drift = blank(),
    press = blank();
  drift[0] = 0.05;
  press[4] = 1;
  assert.equal(prop.amount(drift, 0, true, false), 0);
  assert.equal(prop.amount(null, 1, true, false), 0);
  const mid = prop.amount(press, 1.13, true, false);
  assert.ok(mid > 0 && mid < 1);
  assert.equal(prop.amount(press, 1.4, true, false), 1);
  assert.equal(prop.amount(press, 7, true, false), 1);
  assert.equal(prop.amount(drift, 11.99, true, false), 1);
  const lowering = prop.amount(null, 12.12, true, false);
  assert.ok(lowering > 0 && lowering < 1);
  assert.ok(prop.amount(press, 12.18, true, false) > lowering);
  assert.equal(prop.amount(null, 18, true, false), 0);
  assert.equal(prop.amount(press, 18.01, true, true), 1);
  assert.equal(prop.amount(null, 23.02, true, true), 0);
  assert.equal(prop.amount(null, 23.03, false, false), 1);
  prop.reset();
  assert.equal(prop.amount(null, 24, true, false), 0);
  for (const amount of [0, 0.25, 0.5, 0.75, 1]) {
    const v = view(blank(), 0, 0, 0, 128, false, amount);
    const r = F.rig(v.pose, null, v.theta, v.headTheta, v.form, v.time, v.elevation);
    assert.equal(v.act, "game");
    assert.equal(Boolean(r.pad), amount > 0);
    assert.ok(r.arms.flat().every((q) => Number.isFinite(q.x + q.y + q.z)));
  }
});

test("refresh cap and hand-to-foot mode survive saving without replacing free spacing", () => {
  for (const fps of [0, 30, 60, 90, 120, 144, 165, 240]) {
    const p = P.normalize({ fps, spacing: 135, linkPaws: true, train: true });
    const restored = P.normalize(JSON.stringify(p));
    assert.equal(restored.fps, fps);
    assert.equal(restored.linkPaws, true);
    assert.equal(P.normalize(restored, { linkPaws: false }).spacing, 135);
    assert.ok(!P.trainActive(P.normalize(p, { game: true })));
  }
  assert.equal(P.normalize({ fps: 9999 }).fps, 0);
  assert.equal(P.normalize(null).linkPaws, false);
});

function project(v, q) {
  const fit = (152 / v.rig.radius) * v.scale;
  return [v.x + q.x * fit, v.y + 105 * v.scale + (q.y - v.rig.center) * fit];
}
function checkHands(team) {
  for (const [i, v] of team.entries()) {
    if (!i) continue;
    for (const [k, tag] of ["footL", "footR"].entries()) {
      const prev = team[i - 1];
      const [x, y] = project(prev, F.plush.point(prev.rig.bones[tag], 0, -16, 14));
      const [px, py] = project(v, v.rig.arms[k][2]);
      assert.ok(Math.hypot(x - px, y - py) < 1, v.character + " lost " + tag);
    }
  }
}

test("mixed carriages meet both shoes on level, diagonal and vertical paths, including a pinned leader", () => {
  const trainOrder = ["penguin", "zani", "doro", "deepseek", "gpt", "phoebe"];
  for (const [dx, dy, paw] of [[1, 0, false], [-1, 0, true], [0, 1, true], [1, -1, false], [-1, 1, true]]) {
    const { frame, pet } = desktop({ trainOrder, character: trainOrder[0], size: 72, train: true, linkPaws: true, paw });
    let team;
    for (let j = -50; j <= 114; j++) {
      const d = Math.min(50, j) * 4.5;
      const x = 550 + dx * d, y = 380 + dy * d;
      pet.move(x, y);
      team = frame();
      if (paw) {
        const [u, v] = project(team[0], team[0].aim);
        assert.ok(Math.hypot(u - x, v - y) < 1e-6);
      }
    }
    assert.deepEqual(team.map(v => v.character), trainOrder);
    assert.equal(globalThis.FuwaCharacter.id, trainOrder[0]);
    checkHands(team);
    const x = 550 + dx * 225, y = 380 + dy * 225;
    pet.press(x, y);
    for (let i = 0; i < 22; i++) {
      const [lead] = frame();
      if (lead.pose.ripple > 0.05 || paw) {
        const [u, v] = project(lead, lead.aim);
        assert.ok(Math.hypot(u - x, v - y) < 1e-6);
      }
    }
    pet.move(x + 30, y);
    for (let i = 0; i < 24; i++) frame();
    const [dragging] = frame();
    for (const arm of dragging.rig.arms) {
      if (paw && arm === dragging.rig.arms[1]) continue;
      const [u, v] = project(dragging, arm[2]);
      assert.ok(Math.hypot(u - x - 30, v - y) < 7);
    }
  }
});

test("rolling breaks the contact in order and restores it without dragging stationary seats", () => {
  const trainOrder = ["deepseek", "penguin", "doro", "zani"];
  const { frame, pet } = desktop({ trainOrder, size: 92, train: true, linkPaws: true });
  pet.move(786, 434);
  for (let j = 0; j < 100; j++) frame();
  const before = frame();
  checkHands(before);
  const seen = new Map();
  pet.wheel(120);
  for (let j = 0; j < 94; j++) {
    frame().forEach((v, i) => {
      if (v.act !== "roll") return;
      if (!seen.has(i)) seen.set(i, j);
      if (i && j > seen.get(i) + 5) assert.ok((v.pose.grip || 0) < 0.05);
      assert.ok(Math.hypot(v.x - before[i].x, v.y - before[i].y) < 5);
    });
  }
  assert.deepEqual([...seen.keys()], [0, 1, 2, 3]);
  checkHands(frame());
  pet.press(786, 434);
  for (let i = 0; i < 6; i++) frame();
  assert.ok((frame()[1].pose.grip || 0) < 0.05);
  pet.move(903, 364);
  assert.equal(frame()[0].act, "hug");
  pet.release();
  for (let i = 0; i < 110; i++) frame();
  checkHands(frame());
});

test("67 shares physical switch codes across translated keys and numeric fallbacks", () => {
  require("../assets/i18n.js");
  const Fuwa = { ...F };
  const querySelectorAll = () => [];
  const path = require.resolve("../assets/controls.js");
  runInNewContext(readFileSync(path, "utf8"), {
    Fuwa,
    document: { getElementById: () => ({ querySelectorAll }), querySelectorAll },
    window: { chrome: { webview: {} } },
  }, { filename: path });
  const { switchCode, numberPress } = Fuwa.controls;
  const sequence = [..."676767"].map((digit, i) => {
    const event = { code: "Digit" + digit, key: i % 2 ? "è" : "-", timeStamp: 1000 + i * 60 };
    assert.equal(switchCode(event), event.code);
    return numberPress(event);
  });
  assert.deepEqual(sequence, [false, false, false, false, false, true]);
  assert.equal(switchCode({ code: "KeyQ", key: "6" }), "KeyQ");
  assert.equal(switchCode({ code: "Numpad7", key: "7" }), "Digit7");
  assert.equal(switchCode({ key: "6" }), "Digit6");
});

test("desktop pause is capability-gated, translated and confirmed by the host", () => {
  const scripts = ["i18n", "controls"].map((name) => require.resolve("../assets/" + name + ".js"));
  const noop = () => {};
  function open(native) {
    const nodes = new Map(), sent = [];
    const element = () => ({
      attributes: {}, dataset: {}, children: [], lastElementChild: {}, lastChild: {}, style: { setProperty: noop },
      querySelectorAll: () => [], querySelector: () => ({}), closest: () => ({}),
      classList: { toggle: noop }, append: noop, replaceChildren: noop, add: noop, addEventListener: noop,
      setAttribute(name, value) { this.attributes[name] = value; },
    });
    const get = (id) => {
      if (!nodes.has(id)) nodes.set(id, element());
      return nodes.get(id);
    };
    const window = { addEventListener: noop };
    if (native) window.chrome = { webview: { postMessage: (raw) => sent.push(JSON.parse(raw)) } };
    const env = {
      window, Fuwa: { ...F }, FuwaCharacter: { id: F.characters[0].id },
      document: {
        ...element(), documentElement: {}, getElementById: get, createElement: element,
        querySelector: () => null, createTreeWalker: () => ({ nextNode: () => false }),
      },
      NodeFilter: { SHOW_TEXT: 4 }, Option: class {}, clearTimeout, matchMedia: () => ({ matches: false }),
      localStorage: { getItem: () => null }, URLSearchParams, location: { search: "" },
    };
    for (const path of scripts) runInNewContext(readFileSync(path, "utf8"), env, { filename: path });
    env.Fuwa.controls.start({ apply: noop });
    return { button: get("desktopState"), load: window.fuwaDesktopLoad, sent };
  }

  const web = open(false);
  assert.equal(web.button.hidden, true);
  assert.equal(web.load, undefined);
  web.button.onclick();
  assert.deepEqual(web.sent, []);

  const { button, load, sent } = open(true);
  assert.equal(button.hidden, true);
  const check = (language, paused, label, action) => {
    load({ language }, { desktopPause: true, paused });
    assert.equal(button.hidden, false);
    assert.equal(button.attributes["aria-pressed"], String(!!paused));
    assert.equal(button.lastElementChild.textContent, label);
    assert.equal(button.title, action);
    assert.equal(button.attributes["aria-label"], action);
  };
  check("zh-CN", false, "桌面跟随中", "点击暂停桌面跟随");
  button.onclick();
  assert.equal(button.attributes["aria-pressed"], "false");
  check("zh-CN", true, "桌面已暂停", "点击继续桌面跟随");
  check("en", true, "Desktop paused", "Click to resume desktop companion");
  button.onclick();
  check("en", false, "Desktop active", "Click to pause desktop companion");
  load({ language: "en" }, { desktopPause: false });
  assert.equal(button.hidden, true);
  button.onclick();
  assert.deepEqual(sent, [{ type: "ready" }, { type: "togglePause" }, { type: "togglePause" }]);
});

test("action chords use physical keys, preserve system commands, and swap without losing the other binding", () => {
  const key = P.shortcutOf({ ctrlKey: true, shiftKey: true, code: "KeyK", key: "K" });
  assert.equal(key, "ctrl+shift+k");
  assert.equal(P.keyName(key, true), "Control+Shift+K");
  const prefs = P.normalize({});
  P.assign(prefs, "wave", key);
  assert.equal(P.assign(prefs, "roll", key), "wave");
  assert.equal(P.actionFor(prefs, "5"), null);
  assert.equal(P.actionFor(prefs, "8"), "wave");
  const next = P.normalize(JSON.stringify(prefs));
  assert.equal(P.actionFor(next, key), "roll");
  assert.equal(P.actionFor(next, "shift+k"), "type");
  assert.equal(P.actionFor(next, "k"), "type");
  assert.equal(P.actionFor({ ...next, shortcuts: false }, key), null);
  P.assign(next, "roll", P.defaultBinding("roll"));
  assert.equal(P.actionFor(next, key), "wave");
  assert.equal(P.shortcutOf({ code: "Digit1", key: "!", shiftKey: true }), "shift+1");
  assert.equal(P.shortcutOf({ code: "KeyF", isComposing: true }), "");
  for (const chord of ["meta+c", "ctrl+v", "meta+w", "shift+shift+a", "ctrl+", "alt+escape", "a+b", "ctrl+ "]) {
    assert.equal(P.validKey(chord), false, chord);
    assert.throws(() => P.assign(next, "cheer", chord), /Invalid/);
  }
});
