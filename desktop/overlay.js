"use strict";
const canvas = document.querySelector("canvas"),
  ctx = canvas.getContext("2d"),
  paint = Fuwa.painter(ctx);
const coaches = new Fuwa.Carriages(document.body);
const pickup = new Fuwa.pad.Pickup();
const keyboard = new Fuwa.keyboard.Keys();
let arrowReady = false;
let keycapsVisible = false;
const numberBeat = new Fuwa.keyboard.SixSeven();
let numbersAt = -Infinity;
function endNumbers() {
  numberBeat.clear();
  if (numbersAt !== -Infinity) pet.relay?.cancel("sixseven");
  numbersAt = -Infinity;
}
// Native input may use the *last completed* frame to decide whether a
// switch snapshot is useful. A pulse can wake a hidden board on its own.
function desktopKeycapsVisible() {
  return keycapsVisible;
}
function desktopClearKeycaps() {
  keycapsVisible = false;
  endNumbers();
  if (keyboard.exact) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    coaches.clear();
  }
  keyboard.reset();
}
function desktopCanHideArrow() {
  return arrowReady;
}
let preferences = Fuwa.prefs.normalize(null);
let pet = new Fuwa.Follower(preferences),
  lastTime = 0,
  lastButtons = 0,
  reading = 0,
  menuUntil = 0;
function desktopChoices() {
  return Fuwa.characters.map(({ id, name, nameEn }) => [id, name, nameEn || name]);
}
function desktopConfigure(input, overrides) {
  const next = Fuwa.prefs.normalize(input, overrides);
  if (next.game !== preferences.game || next.device !== preferences.device ||
      next.autoPad !== preferences.autoPad || next.detectPad !== preferences.detectPad) pickup.reset();
  if (next.game !== preferences.game || next.device !== preferences.device ||
      next.typing !== preferences.typing || next.keycaps !== preferences.keycaps) desktopClearKeycaps();
  if (
    next.train !== preferences.train ||
    next.linkPaws !== preferences.linkPaws ||
    next.paw !== preferences.paw ||
    next.spacing !== preferences.spacing ||
    next.size !== preferences.size ||
    next.trainOrder.join() !== preferences.trainOrder.join() ||
    next.follow !== preferences.follow ||
    next.game !== preferences.game ||
    next.device !== preferences.device ||
    next.character !== preferences.character
  ) {
    lastTime = lastButtons = menuUntil = reading = 0;
    pet = new Fuwa.Follower(next);
  }
  arrowReady = false;
  coaches.clear();
  preferences = next;
  Fuwa.plush.setWardrobe(next.wardrobe);
  pet.options = next;
  return next;
}
function drawSample(
  now,
  x,
  y,
  w,
  h,
  buttons,
  wheel,
  character,
  size,
  reduced,
  reset,
  avoid = 0,
  keyboardPulse = false,
  fullscreenActive = false,
  pad = null,
  panelWidth = innerWidth,
  panelHeight = innerHeight,
  native67,
) {
  if (character !== FuwaCharacter.id) {
    Fuwa.selectCharacter(character);
    reset = true;
  }
  arrowReady = false;
  const train = Fuwa.prefs.trainActive(preferences);
  const ratio = devicePixelRatio || 1;
  canvas.hidden = train;
  // Keep the native panel stable, but only allocate pixels for the
  // visible orbit. Its CSS origin and paint offset must cancel exactly.
  const side = Math.ceil(size * 1.74);
  const cw = Math.min(panelWidth, side), ch = Math.min(panelHeight, side);
  const ox = Math.floor((panelWidth - cw) / 2), oy = Math.floor((panelHeight - ch) / 2);
  if (!train && (canvas.width !== Math.round(cw * ratio) || canvas.height !== Math.round(ch * ratio) ||
    canvas.style.left !== ox + "px" || canvas.style.top !== oy + "px" || canvas.style.width !== cw + "px")) {
    canvas.style.cssText = "position:absolute;left:" + ox + "px;top:" + oy +
      "px;width:" + cw + "px;height:" + ch + "px";
    canvas.width = Math.round(cw * ratio);
    canvas.height = Math.round(ch * ratio);
  }
  if (reset) {
    pickup.reset();
    endNumbers();
    keyboard.reset();
    pet = new Fuwa.Follower(preferences);
    lastButtons = 0;
    lastTime = menuUntil = reading = 0;
  }
  const fresh = buttons & ~lastButtons;
  const dt = lastTime ? Math.max(0.0001, now - lastTime) : 1 / 60;
  lastTime = now;
  let view;
  reduced = reduced || preferences.reduced;
  // Avoidance uses only the cursor kind and menu state. Suppress exact
  // switches before building a pose if the menu opened on this frame.
  if (fresh & 2) menuUntil = now + 1.45;
  if (fresh & 1) menuUntil = 0;
  const readingNow = avoid === 1 && preferences.avoid !== "show";
  const menu = avoid === 2 || (now < menuUntil && menuUntil - now < 1.17);
  const keyboardMode = preferences.game && preferences.device === "keyboard";
  const pointerAction = !preferences.game && (buttons || wheel);
  const suspended = !preferences.typing || (preferences.game && !keyboardMode) ||
    keyboardPulse === null || menu || (fullscreenActive && preferences.fullscreen) ||
    (preferences.avoid === "hide" && avoid) || pointerAction;
  let typing = false;
  // A host that samples between renders owns the sequence. It passes
  // just one completion flag and never has to replay missed keycaps.
  let sixSeven = native67 === true;
  if (suspended) {
    endNumbers();
    if (keyboard.exact || keyboard.amount) keyboard.reset();
  } else if (preferences.keycaps && Array.isArray(keyboardPulse)) {
    if (keycapsVisible && !reset) {
      // Only rising edges from the already opt-in, visible keyboard.
      // Holding a key across many frames never advances the sequence.
      if (native67 === undefined) sixSeven = numberBeat.snapshot(keyboardPulse, keyboard.held, now);
      const changed = keyboard.snapshot(keyboardPulse, now);
      typing = changed && keyboard.held.size > 0;
    }
  } else if (keyboardPulse === true) {
    numberBeat.clear();
    typing = true;
    if (preferences.keycaps) keyboard.wake(now);
    else keyboard.pulse(now);
  } else if (keyboard.exact) {
    endNumbers();
    keyboard.reset();
  }
  if (sixSeven && !suspended && !reset && preferences.keycaps && keycapsVisible) numbersAt = now;
  const autoAmount = !preferences.game && preferences.detectPad
    ? pickup.automatic(pad, now, reduced, pointerAction || typing)
    : 0;
  if (autoAmount && keyboard.amount) keyboard.reset();
  const board = keyboard.sample(now, keyboardMode, reduced);
  const padActive = autoAmount > 0 || (preferences.game && !keyboardMode);
  if (padActive) endNumbers();
  const age = now - numbersAt;
  const dance = age >= 0 && age < Fuwa.clips.sixseven[2];
  const typeActive = !padActive && (!!board || dance);
  const game = padActive || keyboardMode || (typeActive && (!train || preferences.keyboardPlacement.fixed));
  const mouse = { x, y };
  if (padActive) {
    const pos = Fuwa.prefs.devicePosition(preferences.padPlacement, mouse, w, h, size);
    const amount = autoAmount || pickup.amount(pad, now, preferences.autoPad, reduced);
    view = Fuwa.pad.view(pad, now, pos.x, pos.y, size, reduced, amount);
  } else if (typeActive && game) {
    const pos = Fuwa.prefs.devicePosition(preferences.keyboardPlacement, mouse, w, h, size);
    view = dance ? { ...pos, theta: 0, scale: size / 240, time: reduced ? 0 : now }
      : Fuwa.keyboard.view(board, now, pos.x, pos.y, size, reduced);
  } else {
    pet.move(x, y);
    if (fresh) pet.press(x, y, fresh & 1 ? 0 : fresh & 2 ? 2 : 1);
    if (!buttons && lastButtons) pet.release();
    if (wheel) pet.wheel(wheel);
    if (typing && typeActive && !dance) pet.type();
    view = Fuwa.prefs.decorate(pet.advance(dt, w, h, size, reduced), preferences);
    if (!dance) Fuwa.keyboard.follow(view, board, reduced);
  }
  if (dance) {
    pet.idle = 0;
    view.act = "sixseven";
    view.pose = Fuwa.sample(view.act, reduced ? Fuwa.clips.sixseven[3] : age);
    view.preview = { age };
    Fuwa.prefs.decorate(view, preferences);
  }
  if (game) {
    // A temporary device leaves the saved queue, position and user
    // settings untouched. Wake a sleeping companion for the return.
    view.character = character;
    if (!preferences.game) {
      if (pet.down) pet.release();
      pet.idle = 0;
      pet.move(x, y);
    }
  }
  lastButtons = buttons;
  reading = Fuwa.mix(reading, +readingNow, Fuwa.smooth(18, Math.min(dt, 0.12)));
  if (
    !game &&
    preferences.follow &&
    preferences.avoid === "smart" &&
    reading > 0.01 &&
    !buttons &&
    view.pose.hit < 0.01 &&
    view.pose.hold < 0.01
  ) {
    const above = y > size * 1.48;
    const gap = size * (above ? -1.4 : 0.45);
    view.y = Fuwa.mix(view.y, Fuwa.clamp(y + gap, -size * 0.04, h - size * 0.94), reading);
    view.aim.y = (y - view.y) / view.scale;
  }
  const allowPaw = !menu && avoid === 0 && reading < 0.02;
  const views = game ? [view] : Fuwa.travel(pet, view, dt, w, h, reduced, allowPaw);
  const text = preferences.avoid === "smart" ? reading : readingNow;
  const opacity = Fuwa.prefs.visibility(preferences, {
    menu,
    text,
    fullscreen: fullscreenActive,
    idle: pet.idle,
    press: !game && buttons & 1,
    held: !!buttons,
    game,
  });
  keycapsVisible = !!(preferences.typing && preferences.keycaps && !padActive &&
    !menu && !pointerAction && opacity > 0.001);
  if (!keycapsVisible) {
    if (keyboard.exact) desktopClearKeycaps();
    else endNumbers();
  }
  const replaceArrow = !!(
    view.paw &&
    allowPaw &&
    preferences.hideArrow &&
    !fullscreenActive &&
    opacity >= 0.75
  );
  if (train) {
    coaches.draw(views, now, preferences, opacity, ratio);
    arrowReady = replaceArrow;
    return [view.act, 0, 0];
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (opacity > 0.001 || ctx.globalAlpha > 0.001) ctx.clearRect(0, 0, cw, ch);
  ctx.globalAlpha = opacity;
  // Keep the window on the spring-driven body even when the pointer jumps
  // to the opposite corner. Screen coordinates remain unchanged in the solver.
  const left = Math.round(view.x - panelWidth / 2);
  const top = Math.round(view.y + size / 2 - panelHeight / 2);
  const badgeSide = Fuwa.keyboard.badgeSide(view.x, w, size);
  view.x -= left + ox;
  view.y -= top + oy;
  if (ctx.globalAlpha > 0.001) paint.draw(view, { compact: true, badgeSide, night: preferences.night });
  arrowReady = replaceArrow;
  return [view.act, left, top];
}
// Run the same contact, rotation, alpha and rest checks in all three hosts.
// No native input is registered during this test.
function checkRenderer() {
  const saved = preferences;
  desktopConfigure(null);
  let t = 0;
  const mesh = !!Fuwa.plush?.init();
  if (!mesh) throw Error("WebGL 2 unavailable");
  const results = ["3D ready"];
  for (const { id: key } of Fuwa.characters) {
    function sample(x, mask, reset = false) {
      t += 1 / 60;
      const [act, l, h] = drawSample(t, x, 400, 1100, 800, mask, 0, key, 92, false, reset);
      if (
        Math.abs(l + innerWidth / 2 - pet.pos.x) > 0.51 ||
        Math.abs(h + innerHeight / 2 - pet.pos.y - 46) > 0.51
      )
        throw Error("Panel centre detached from the character");
      return act;
    }
    const actions = [sample(550, 0, true), sample(550, 1), sample(572, 1), sample(572, 0)];
    if (actions[0] !== "idle" || actions[1] !== "tap" || actions[2] !== "hug" || actions[3] === "hug")
      throw Error(actions.join(","));
    sample(1090, 0);
    sample(10, 0);
    for (let i = 0; i < 26; i++) sample(610, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let visible = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 48) visible++;
    if (visible < 750 || visible > pixels.length * 0.08 || pixels[3] !== 0)
      throw Error("Unexpected alpha coverage: " + visible);
    if (key === "deepseek") {
      let revolutions = 0,
        last = 0;
      for (let i = 0; i < 54; i++) {
        t += 1 / 60;
        drawSample(t, 560, 400, 1100, 800, 0, i === 0 ? 105 : 0, key, 92, false, i === 0);
        revolutions += Fuwa.wrap(pet.p.roll - last);
        last = pet.p.roll;
      }
      if (Math.abs(revolutions - Fuwa.TAU) > 0.01 || last !== 0 || pet.act !== "idle" || pet.p.mouth > 0.01)
        throw Error("Wheel did not finish upright at rest");
      results.push("roll and rest OK");
    }
    results.push(key + " " + visible + " pixels");
  }
  const text = drawSample(t + 0.03, 540, 400, 1100, 800, 0, 0, "deepseek", 92, false, true, 1);
  if (text[2] + innerHeight / 2 >= 400 || reading <= 0) throw Error("I-beam clearance failed");
  drawSample(t + 0.06, 540, 400, 1100, 800, 0, 0, "deepseek", 92, false, false, 2);
  if (ctx.globalAlpha > 0.11) throw Error("Menu opacity failed");
  results.push("text + menu OK");
  // Exercise a real change of visible geometry on the same cached mesh.
  // The outline and its floor contact must come back after re-equipping it.
  if (Fuwa.characters.some((c) => c.id === "phoebe")) {
    const topEdge = (remove) => {
      const wardrobe = remove ? { phoebe: ["hat"] } : {};
      desktopConfigure({ character: "phoebe", wardrobe });
      drawSample((t += 1 / 60), 540, 400, 1100, 800, 0, 0, "phoebe", 136, true, true);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 92) return Math.floor(i / 4 / canvas.width);
      throw Error("Missing preview after changing accessories");
    };
    const brim = topEdge(false),
      removed = topEdge(true),
      restored = topEdge(false);
    if (removed - brim < 6 || restored !== brim)
      throw Error("Hat toggle: " + [brim, removed, restored].join(","));
    results.push("hat off + on OK");
  }
  const settings = desktopConfigure({
    typing: true,
    follow: false,
    keyboardPlacement: { fixed: true, x: 0, y: 0 },
    anchor: "tl",
    fullscreen: true,
    avoid: "hide",
  });
  const frame = (pulse, full, avoid = 0, pad = null, scroll = 0, step = 1 / 60, native67) =>
    drawSample(
      (t += step),
      700,
      380,
      1100,
      800,
      0,
      scroll,
      settings.character,
      92,
      false,
      false,
      avoid,
      pulse,
      full,
      pad,
      innerWidth,
      innerHeight,
      native67,
    );
  const first = frame(true, false);
  if (first[0] !== "type" || first[1] + innerWidth / 2 > 160) throw Error("No anchored keyboard response");
  frame(false, true);
  if (ctx.globalAlpha !== 0) throw Error("Fullscreen visibility");
  frame(false, false, 1);
  if (ctx.globalAlpha !== 0) throw Error("Text hiding");
  desktopConfigure({ ...settings, game: true, avoid: "show" });
  const press = Fuwa.pad.blank();
  press[4] = 1;
  if (frame(false, false, 2, press)[0] !== "game" || ctx.globalAlpha !== 1) throw Error("Pad visibility");
  if (glitch(ctx.getImageData(0, 0, canvas.width, canvas.height).data)) throw Error("Missing gamepad render");
  function glitch(pixels) {
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 48) return false;
    return true;
  }
  desktopConfigure({ ...settings, game: true, autoPad: true });
  frame(false, false);
  if (pickup.phase !== 0) throw Error("Pad should start stowed");
  frame(false, false, 0, press);
  frame(false, false, 0, press, 0, 0.31);
  if (pickup.phase !== 1) throw Error("Active gamepad was not picked up");
  frame(false, false, 0, null, 0, 5.45);
  if (pickup.phase !== 0) throw Error("Inactive gamepad was not stowed");
  desktopConfigure({ ...settings, game: true, device: "keyboard", typing: true });
  if (frame(true, false, 0, press)[0] !== "type" ||
      !keyboard.depth.some((n) => n > 0) ||
      glitch(ctx.getImageData(0, 0, canvas.width, canvas.height).data))
    throw Error("Typing with a physical keyboard deck");
  desktopConfigure({ ...settings, typing: false, detectPad: false });
  if (frame(false, false, 0, press)[0] === "game")
    throw Error("Controller detection did not switch off");
  results.push("automatic pad OK", "keyboard OK");

  // Only synthetic switches are used here. Verify both the hit positions
  // and the separation between a saved point and the movable mouse.
  const custom = { fixed: true, x: 0.81, y: 0.29 };
  const options = desktopConfigure({
    typing: true, keycaps: true, avoid: "hide", fullscreen: true,
    keyboardPlacement: custom, padPlacement: { fixed: false, x: 0, y: 1 },
  });
  const matchesPosition = (result, position) =>
    Math.abs(result[1] + innerWidth / 2 - position.x) <= 0.51 &&
    Math.abs(result[2] + innerHeight / 2 - 46 - position.y) <= 0.51;
  frame([], false);
  if (!desktopKeycapsVisible()) throw Error("Visible keyboard unavailable");
  const combo = frame(["KeyA", "KeyK"], false);
  if (combo[0] !== "type" || !matchesPosition(combo, Fuwa.prefs.devicePosition(custom, null, 1100, 800, 92)) ||
      !keyboard.held.has("KeyA") || !keyboard.held.has("KeyK"))
    throw Error("Fixed keyboard or chord unavailable");
  frame(["KeyK"], false);
  if (keyboard.held.size !== 1 || !keyboard.held.has("KeyK")) throw Error("Key did not release");
  frame(["KeyK"], true);
  if (desktopKeycapsVisible() || keyboard.held.size || ctx.globalAlpha)
    throw Error("Fullscreen retained keycaps");
  frame(true, false);
  if (keyboard.held.size || keyboard.taps) throw Error("Wake invented a key");
  const picked = frame([], false, 0, press);
  if (picked[0] !== "game" || desktopKeycapsVisible() ||
      !matchesPosition(picked, Fuwa.prefs.devicePosition(options.padPlacement, { x: 700, y: 380 }, 1100, 800, 92)))
    throw Error("Gamepad failed to follow");
  desktopConfigure(options, { padPlacement: { fixed: true, x: 0, y: 1 } });
  const moved = frame(null, false, 0, press);
  if (moved[1] + innerWidth / 2 > 135 || moved[2] + innerHeight / 2 < 600 ||
      preferences.keyboardPlacement.x !== custom.x)
    throw Error("Device positions collided");
  desktopClearKeycaps();
  results.push("device placement + keycaps OK");
  desktopConfigure(options);
  frame([], false);
  const digits = (sequence, native67) => {
    let result;
    for (const digit of sequence) {
      result = frame(["Digit" + digit], false, 0, null, 0, 1 / 60, native67);
      frame([], false);
    }
    return result;
  };
  digits("6767");
  frame(null, false);
  if (digits("67")[0] === "sixseven") throw Error("Blocked sequence survived");
  const dance = digits("6767");
  if (dance[0] !== "sixseven" ||
      !matchesPosition(dance, Fuwa.prefs.devicePosition(custom, null, 1100, 800, 92)))
    throw Error("67 gesture or keyboard placement unavailable");
  frame([], false, 0, null, 0, 0.4);
  if (glitch(ctx.getImageData(0, 0, canvas.width, canvas.height).data))
    throw Error("Missing 67 render");
  if (frame([], false, 0, null, 0, Fuwa.clips.sixseven[2])[0] === "sixseven")
    throw Error("67 gesture did not finish");
  const signaled = () => frame([], false, 0, null, 0, 1 / 60, true)[0] === "sixseven";
  if (digits("676767", false)[0] === "sixseven" || !signaled())
    throw Error("Host-triggered 67 gesture unavailable");
  desktopConfigure(options, { keycaps: false });
  if (digits("676767")[0] === "sixseven" || signaled()) throw Error("67 without opt-in");
  results.push("67 gesture OK");
  const cars = Fuwa.characters.slice(0, 3).map((c) => c.id);
  if (cars.length >= 2) {
    desktopConfigure({ train: true, trainOrder: cars, paw: true, hideArrow: true, fullscreen: true });
    const front = frame(false, false);
    if (
      front[1] !== 0 ||
      front[2] !== 0 ||
      coaches.tiles.length !== cars.length ||
      !desktopCanHideArrow() ||
      coaches.tiles.some((tile, i) => tile.id !== cars[i] || tile.canvas.width > 420)
    )
      throw Error("Train tiles or right-hand hotspot unavailable");
    const restingPad = Fuwa.pad.blank();
    if (frame(false, false, 0, restingPad)[0] === "game")
      throw Error("Merely connecting a gamepad hid the train");
    if (frame(false, false, 0, press)[0] !== "game" || coaches.tiles.length !== 1 ||
        desktopCanHideArrow() || preferences.game || !preferences.train)
      throw Error("Automatic pickup disturbed the saved train");
    frame(false, false, 0, press, 0, 0.4);
    frame(false, false, 0, restingPad, 0, 5.45);
    if (!desktopCanHideArrow() || coaches.tiles.some((tile, i) => tile.id !== cars[i]) ||
        coaches.tiles.length !== cars.length)
      throw Error("Missing train after temporary controller input");
    results.push("controller auto-return OK");
    // Sample the real tiles while the mouse stays still. A wheel tick
    // must reach the last seat even though the path no longer grows.
    for (let tick = 0; tick <= 2 * (cars.length - 1); tick++) {
      frame(false, false, 0, null, tick ? 0 : -120, 0.05);
      coaches.tiles.forEach((tile, i) => {
        if ((tile.act === "roll") !== tick >= 2 * i) throw Error("Roll relay at seat " + (i + 1));
      });
    }
    if (
      coaches.tiles.some((tile) =>
        glitch(tile.ctx.getImageData(0, 0, tile.canvas.width, tile.canvas.height).data),
      )
    )
      throw Error("Empty train during roll");
    results.push("roll relay OK");
    frame(false, true);
    if (desktopCanHideArrow()) throw Error("Hidden train kept cursor");
    frame(false, false, 2);
    if (desktopCanHideArrow()) throw Error("Menu lost cursor");
    results.push("train + paw OK");
    const linked = desktopConfigure({ train: true, trainOrder: cars, linkPaws: true, fps: 90 });
    frame(false, false);
    if (!linked.linkPaws || linked.fps !== 90 ||
        coaches.tiles.length !== cars.length ||
        coaches.tiles.some((tile, i) => tile.id !== cars[i] ||
          glitch(tile.ctx.getImageData(0, 0, tile.canvas.width, tile.canvas.height).data)))
      throw Error("Missing linked train or custom frame rate");
    results.push("linked train OK");
  }
  desktopConfigure(saved);
  if (coaches.tiles.length || desktopCanHideArrow()) throw Error("Train cleanup");
  results.push("pin + typing + fullscreen + controller OK");
  return results.join(" / ");
}

// The hosts load this page in a temporary transparent, focusable window.
// The normal click-through follower never installs these event handlers.
function desktopEditStart(input, target, lang) {
  const $ = (id) => document.getElementById(id);
  const editor = $("positionEditor"), token = $("positionToken"), bar = $("positionBar"), ghost = $("positionGhost");
  const channel = window.webkit?.messageHandlers?.fuwa || window.chrome?.webview;
  if (!editor.hidden || !["pet", "keyboard", "pad"].includes(target) || !channel)
    throw Error("Invalid desktop editor");
  const P = Fuwa.prefs, prefs = P.normalize(input), size = prefs.size;
  const en = lang === "en";
  document.documentElement.lang = en ? "en" : "zh-CN";
  $("positionTitle").textContent = en
    ? { pet: "Place companion", keyboard: "Place keyboard", pad: "Place gamepad" }[target]
    : { pet: "调整人偶位置", keyboard: "调整键盘位置", pad: "调整手柄位置" }[target];
  $("positionTip").textContent = en
    ? "Drag or click to place · Arrow keys to nudge · Esc to cancel"
    : "拖动人偶或点按定位 · 方向键微调 · Esc 取消";
  $("positionSave").textContent = en ? "Save" : "保存";
  $("positionCancel").textContent = en ? "Cancel" : "取消";
  editor.classList.toggle("dark", prefs.night);
  Fuwa.selectCharacter(prefs.character);
  Fuwa.plush.setWardrobe(prefs.wardrobe);
  const span = Fuwa.positionTile(canvas, target, size, devicePixelRatio || 1);
  canvas.style.width = canvas.style.height = span + "px";
  const tokenSide = Math.ceil(size * 1.075);
  token.style.width = token.style.height = tokenSide + "px";
  token.append(canvas);
  const other = target === "keyboard" ? "pad" : "keyboard";
  const reference = prefs[other + "Placement"];
  ghost.hidden = target === "pet" || !reference.fixed;
  if (!ghost.hidden) {
    ghost.textContent = other === "pad" ? (en ? "Gamepad" : "手柄") : (en ? "Keyboard" : "键盘");
    ghost.style.setProperty("--ring", tokenSide + 10 + "px");
  }

  let point = prefs[target + "Placement"], drag = null, done = false;
  function bounds() { return P.deviceBounds(innerWidth, innerHeight, size); }
  function move(next) {
    point = next;
    const b = bounds();
    const x = b.left + point.x * b.width, y = b.top + point.y * b.height;
    token.style.left = x + "px";
    token.style.top = y + "px";
    if (!ghost.hidden) {
      const gx = b.left + reference.x * b.width, gy = b.top + reference.y * b.height;
      ghost.style.left = gx + "px";
      ghost.style.top = gy + "px";
      ghost.classList.toggle("overlap", Math.hypot(x - gx, y - gy) < tokenSide * 0.7 + 32);
    }
    // Leave the entire landing spot clear, including at the top centre.
    if (y < innerHeight * 0.38) bar.classList.add("below");
    else if (y > innerHeight * 0.62) bar.classList.remove("below");
    $("positionValue").textContent = Math.round(point.x * 100) + "% · " + Math.round(point.y * 100) + "%";
  }
  function finish(save) {
    if (done) return;
    done = true;
    channel.postMessage(JSON.stringify(save
      ? { type: "placed", target, x: point.x, y: point.y } : { type: "cancel" }));
  }
  function place(e) {
    move(P.pointIn(bounds(), e.clientX - drag.dx, e.clientY - drag.dy));
  }
  function release() {
    drag = null;
    editor.classList.remove("dragging");
  }
  editor.onpointerdown = (e) => {
    if (drag || e.button !== 0 || !e.isPrimary || bar.contains(e.target)) return;
    e.preventDefault();
    editor.focus({ preventScroll: true });
    const r = token.getBoundingClientRect(), grab = token.contains(e.target);
    drag = {
      id: e.pointerId, before: point,
      dx: grab ? e.clientX - r.left - r.width / 2 : 0,
      dy: grab ? e.clientY - r.top - r.height / 2 : 0,
    };
    editor.setPointerCapture(e.pointerId);
    editor.classList.add("dragging");
    place(e);
  };
  editor.onpointermove = (e) => { if (e.pointerId === drag?.id) place(e); };
  editor.onpointerup = (e) => {
    if (e.pointerId !== drag?.id) return;
    place(e);
    release();
  };
  editor.onpointercancel = editor.onlostpointercapture = (e) => {
    if (e.pointerId !== drag?.id) return;
    move(drag.before);
    release();
  };
  $("positionSave").onclick = () => finish(true);
  $("positionCancel").onclick = () => finish(false);
  window.addEventListener("keydown", (e) => {
    if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") {
      e.preventDefault();
      finish(false);
    } else if (e.key === "Enter" && !e.target.closest?.("button")) {
      e.preventDefault();
      if (!e.repeat && !drag) finish(true);
    } else if (!drag) {
      const b = bounds(), step = e.shiftKey ? 10 : 1;
      const next = P.adjustPoint(point, e.key, step / Math.max(1, b.width), step / Math.max(1, b.height));
      if (next) { e.preventDefault(); move(next); }
    }
  });
  window.addEventListener("resize", () => move(point));
  editor.hidden = false;
  move(point);
  editor.focus({ preventScroll: true });
  return true;
}
