// Settings belong to the user, not to the active drawing window. Both
// native windows and the offline page pass through this same boundary.
(function (F) {
  "use strict";
  const actions = Object.keys(F.clips);
  const shortcuts = {
    idle: "1",
    walk: "2",
    run: "3",
    tap: "4",
    wave: "5",
    hug: "6",
    cheer: "7",
    roll: "8",
    nuzzle: "9",
    dizzy: "0",
    sit: "-",
    think: "=",
    sleep: "[",
    wake: "]",
    type: "letters",
    sixseven: "",
  };
  const faces = {
    auto: "跟随动作",
    calm: "平静",
    happy: "弯眼笑",
    wink: "眨一眼",
    heart: "爱心眼",
    star: "星星眼",
    pout: "嘟嘴",
    mellow: "眯眼",
    think: "疑惑",
    dazed: "发懵",
    dizzy: "晕乎",
    nap: "睡颜",
  };
  const clicks = { left: "tap", right: "wave", middle: "cheer", double: "cheer" };
  const reactions = ["tap", "wave", "cheer", "nuzzle", "dizzy", "type", "none"];
  const frameRates = [30, 60, 90, 120, 144, 165, 240];
  const choice = (value, items, def) => (items.includes(value) ? value : def);
  const flag = (value, def = false) => (typeof value === "boolean" ? value : def);
  const range = (value, min, max, def) =>
    Number.isFinite(value) ? F.clamp(Math.round(value), min, max) : def;
  // Store positions in the usable rectangle, not in the pixel space of
  // a particular display. A mode toggle keeps the last manually placed dot.
  const cornerPoint = (corner) => ({ x: +(corner[1] === "r"), y: +(corner[0] === "b") });
  function placement(raw, fallback) {
    const coord = (n, fallback) => Number.isFinite(n) ? F.unit(n) : Number(fallback);
    return {
      x: coord(raw?.x, fallback.x),
      y: coord(raw?.y, fallback.y),
    };
  }
  const unpack = (v) => {
    if (typeof v === "string") {
      try {
        v = JSON.parse(v);
      } catch {
        return {};
      }
    }
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  };
  const mods = [
    ["ctrl", "Control", "⌃"],
    ["alt", "Alt", "⌥"],
    ["shift", "Shift", "⇧"],
    ["meta", "Meta", "⌘"],
  ];
  const apple = /^Mac|iP(hone|ad)/.test(globalThis.navigator?.platform || "");
  const single = /^[a-z0-9,./;'=\[\]\x60\\-]$/i;
  const punctuation = {
    Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'", Backquote: "\x60",
    Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\",
  };
  function keyName(value, aria = false) {
    if (value === "letters") return "A–Z";
    if (!value) return "未设置";
    const parts = value.split("+");
    const main = parts.pop().toUpperCase();
    const names = parts.map(p => {
      const mod = mods.find(m => m[0] === p);
      return aria ? mod[1] : apple ? mod[2] : p === "ctrl" ? "Ctrl" : mod[1];
    });
    return [...names, main].join(apple && !aria ? "" : "+");
  }
  function validKey(value) {
    if (typeof value !== "string" || value.length > 21) return false;
    const parts = value.toLowerCase().split("+"), key = parts.pop();
    if (!single.test(key)) return false;
    // Each modifier appears once, in canonical order. Keep editing commands,
    // window controls and browser navigation available to the host.
    if (parts.join("+") !== mods.filter(([id]) => parts.includes(id)).map(([id]) => id).join("+") ||
        parts.some(p => !p)) return false;
    if (parts.includes("ctrl") || parts.includes("meta")) {
      if (parts.length === 1 && "acflnopqrstuvwxzy0123456789-=[],".includes(key)) return false;
      if (parts.includes("shift") && "nqrtwz".includes(key)) return false;
    }
    return true;
  }
  const modifierKeys = (e) => mods.filter(([id]) => e[id + "Key"]).map(([id]) => id);
  function modifierLabel(e) {
    const flags = modifierKeys(e);
    return flags.length ? keyName([...flags, "…"].join("+")) : "";
  }
  function shortcutOf(e) {
    if (e.isComposing || e.keyCode === 229 || e.getModifierState?.("AltGraph")) return "";
    // Shift+1, Option+letter and non-Latin layouts may have a different
    // printable value. Bind the underlying key, never the composed glyph.
    const code = e.code || "";
    const main = /^(Key[A-Z]|Digit[0-9])$/.test(code) ? code.slice(-1)
      : Object.hasOwn(punctuation, code) ? punctuation[code] : e.key;
    if (!single.test(main)) return "";
    return [...modifierKeys(e), main.toLowerCase()].join("+");
  }
  const normalize = (input, overrides, browser = false) => {
    const o = { ...unpack(input), ...unpack(overrides) };
    const bindings = {},
      expressions = {},
      mouse = {},
      taken = new Set();
    for (const a of actions) {
      let raw = o.bindings?.[a];
      if (validKey(raw)) raw = raw.toLowerCase();
      else if (raw !== "" && !(a === "type" && raw === "letters")) raw = shortcuts[a];
      bindings[a] = taken.has(raw) ? "" : raw;
      taken.add(raw);
      expressions[a] = choice(o.expressions?.[a], Object.keys(faces), "auto");
    }
    // Only store items taken off. Unknown characters and unlisted slots
    // are discarded at the same boundary as the keyboard preferences.
    const wardrobe = {};
    for (const { id, accessories } of F.characters) {
      const off = o.wardrobe?.[id];
      if (!Array.isArray(off)) continue;
      const keys = Object.keys(accessories ?? {}).filter((key) => off.includes(key));
      if (keys.length) wardrobe[id] = keys;
    }
    for (const b of Object.keys(clicks)) mouse[b] = choice(o.mouse?.[b], reactions, clicks[b]);
    const ids = F.characters.map((c) => c.id);
    const character = choice(o.character, ids, ids[0]);
    // A tray change also changes the leader. Moving a passenger to the
    // front keeps the rest of the order. Swapping in a new leader does
    // not silently add or remove a carriage.
    const defaults = [character, "phoebe", "doro", ...ids];
    const selected = Array.isArray(o.trainOrder) ? o.trainOrder : defaults;
    let trainOrder = [...new Set(selected.filter((id) => ids.includes(id)))];
    if (!trainOrder.includes(character)) trainOrder.shift();
    trainOrder = [character, ...trainOrder.filter((id) => id !== character)];
    if (!Array.isArray(o.trainOrder) || trainOrder.length < 2)
      trainOrder = [...new Set([...trainOrder, ...defaults].filter((x) => ids.includes(x)))].slice(0, 3);
    const corner = choice(o.anchor, ["br", "bl", "tr", "tl"], "br");
    const petPlacement = placement(o.petPlacement, cornerPoint(corner));
    const device = (v) => ({ fixed: flag(v?.fixed), ...placement(v, petPlacement) });
    const typing = flag(o.typing);
    return {
      version: 1,
      language: choice(o.language, ["auto", "zh-CN", "en"], "auto"),
      detectPad: flag(o.detectPad, true),
      autoPad: flag(o.autoPad),
      device: choice(o.device, ["pad", "keyboard"], "pad"),
      wardrobe,
      character,
      train: trainOrder.length > 1 && flag(o.train),
      trainOrder,
      linkPaws: flag(o.linkPaws),
      fps: choice(o.fps, frameRates, 0),
      spacing: range(o.spacing, 80, 160, 107),
      paw: flag(o.paw),
      hideArrow: flag(o.hideArrow),
      size: range(o.size, 44, 240, browser ? 144 : 92),
      opacity: range(o.opacity, 20, 100, 100),
      follow: flag(o.follow, true),
      // Older settings only have a corner. Follow owns the on/off state.
      petPlacement,
      padPlacement: device(o.padPlacement),
      keyboardPlacement: device(o.keyboardPlacement),
      idle: choice(o.idle, ["sleep", "fade", "hide"], "sleep"),
      delay: choice(o.delay, [5, 10, 15, 30, 60], 15),
      avoid: choice(o.avoid, ["smart", "fade", "hide", "show"], "smart"),
      reduced: flag(o.reduced),
      fullscreen: flag(o.fullscreen),
      night: flag(o.night),
      typing,
      keycaps: typing && flag(o.keycaps),
      game: flag(o.game),
      shortcuts: flag(o.shortcuts, true),
      mouse,
      bindings,
      expressions,
    };
  };
  function assign(o, action, key) {
    if (
      !actions.includes(action) ||
      !(validKey(key) || key === "" || (key === "letters" && action === "type"))
    )
      throw Error("Invalid action or shortcut");
    const next = key.toLowerCase(),
      old = o.bindings[action];
    const conflict = next && actions.find((a) => a !== action && o.bindings[a] === next);
    if (conflict) o.bindings[conflict] = old === "letters" ? "" : old;
    o.bindings[action] = next;
    return conflict || null;
  }
  function actionFor(o, key) {
    if (!o.shortcuts || !validKey(key)) return null;
    const ch = key.toLowerCase();
    const match = actions.find((a) => o.bindings[a] === ch);
    if (match) return match;
    return o.bindings.type === "letters" && /^(shift\+)?[a-z]$/.test(ch) ? "type" : null;
  }
  // Face-only overrides must not move the hand contact, put the whole
  // skeleton to sleep or change the state of the follow controller.
  function expression(p, name) {
    if (!name || name === "auto") return p;
    const face = {
      ...p,
      leftEye: 1,
      rightEye: 1,
      smile: 0,
      mouth: 0,
      pout: 0,
      joy: 0,
      zzz: 0,
      thought: 0,
      unfocused: 0,
      dazed: 0,
      mellow: 0,
      heartEye: 0,
      starEye: 0,
      spin: 0,
    };
    switch (name) {
      case "happy":
        face.leftEye = face.rightEye = 0;
        face.smile = face.joy = 1;
        face.mouth = 0.68;
        break;
      case "wink":
        face.leftEye = 0;
        face.smile = 0.72;
        break;
      case "heart":
        face.heartEye = 1;
        face.smile = 0.72;
        break;
      case "star":
        face.starEye = 1;
        face.mouth = 0.48;
        break;
      case "pout":
        face.pout = 1;
        break;
      case "mellow":
        face.mellow = 1;
        break;
      case "think":
        face.thought = 1;
        face.lookY = -0.85;
        face.lookX = -0.6;
        face.pout = 0.65;
        break;
      case "dazed":
        face.dazed = 1;
        face.mouth = 0.46;
        break;
      case "dizzy":
        face.spin = face.unfocused = 1;
        break;
      case "nap":
        face.zzz = 1;
        face.leftEye = face.rightEye = 0;
        break;
    }
    return face;
  }
  function decorate(v, o) {
    const face = o.expressions[v.act];
    if (face && face !== "auto") v.pose = { ...v.pose, expression: face };
    return v;
  }
  function anchor(o, w, h, size) {
    return fixedPosition(o.petPlacement || cornerPoint(o.anchor || "br"), deviceBounds(w, h, size), size);
  }
  function fixedPosition(place, b, size) {
    return { x: b.left + place.x * b.width, y: b.top + place.y * b.height - (105 / 240) * size };
  }
  function pointIn(bounds, x, y) {
    const coord = (n, start, span) => span > 0 ? F.unit((n - start) / span) : 0.5;
    return { x: coord(x, bounds.left, bounds.width), y: coord(y, bounds.top, bounds.height) };
  }
  function adjustPoint(point, key, stepX = 0.01, stepY = stepX) {
    switch (key) {
      case "ArrowLeft": return { x: F.unit(point.x - stepX), y: point.y };
      case "ArrowRight": return { x: F.unit(point.x + stepX), y: point.y };
      case "ArrowUp": return { x: point.x, y: F.unit(point.y - stepY) };
      case "ArrowDown": return { x: point.x, y: F.unit(point.y + stepY) };
    }
  }
  function deviceBounds(w, h, size) {
    const margin = Math.min(12, w * 0.025, h * 0.035);
    const left = Math.min(w / 2, size * 0.55 + margin);
    const top = Math.min(h / 2, size * 0.52 + margin);
    return { left, top, width: w - 2 * left, height: h - 2 * top };
  }
  function devicePosition(place, pointer, w, h, size) {
    const b = deviceBounds(w, h, size);
    const fit = (v, start, length) => F.clamp(v, start, start + length);
    // The projected puppet is centred at y = 105 in its 240-unit rig.
    let x, y;
    if (place.fixed) return fixedPosition(place, b, size);
    if (pointer) {
      // Bend around the pointer near the left edge. Swapping sides at a
      // single x coordinate made both devices jump by a full body width.
      const dx = size * 0.54 + 6;
      const d = F.unit((b.left + dx * 1.8 - pointer.x) / (2 * dx));
      const turn = d * d * (3 - 2 * d);
      x = fit(pointer.x + (2 * turn - 1) * dx, b.left, b.width);
      const depth = F.unit((pointer.y - b.top) / (size * 1.4));
      const bend = (0.94 - depth * 1.32) * turn * (1 - turn) * 4;
      y = fit(pointer.y + size * (bend - 0.29), b.top, b.height);
    } else {
      x = w / 2;
      y = h / 2;
    }
    return { x, y: y - (105 / 240) * size };
  }
  function visibility(
    o,
    {
      menu = false,
      text = false,
      fullscreen = false,
      idle = 0,
      press = false,
      held = false,
      game = false,
    } = {},
  ) {
    if (o.fullscreen && fullscreen) return 0;
    let value = o.opacity / 100;
    if (!game && o.idle !== "sleep" && idle >= o.delay) {
      const fade = o.reduced ? 1 : F.unit((idle - o.delay) / 0.27);
      value *= 1 - fade * (o.idle === "hide" ? 1 : 0.76);
    }
    if (o.avoid === "show") return value;
    if (menu || text) {
      if (o.avoid === "hide") return 0;
      if (o.avoid === "fade") return 0.28 * value;
      if (menu) return 0.1 * value;
      value *= 1 - (held ? 0.77 : 0.36) * Number(text);
    }
    return value * (press && o.avoid === "smart" ? 0.78 : 1);
  }
  const trainActive = (o) => o.train && o.follow && !o.game;
  const pawActive = (o) => o.paw && o.follow && !o.game;
  F.prefs = {
    frameRates,
    trainActive,
    pawActive,
    normalize,
    validKey,
    defaultBinding: (action) => shortcuts[action],
    shortcutOf,
    modifierLabel,
    assign,
    actionFor,
    keyName,
    faces,
    reactions,
    decorate,
    expression,
    anchor,
    deviceBounds,
    devicePosition,
    fixedPosition,
    pointIn,
    adjustPoint,
    visibility,
  };
})(globalThis.Fuwa);
