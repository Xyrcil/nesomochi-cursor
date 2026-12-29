// The UI and the little keyboard on the desk share one physical layout.
// A key is a switch position. Neither text nor a typing history is stored.
(function (F) {
  "use strict";
  const { abs, max, min, sin, cos, PI } = Math;
  const letters = (s) => Array.from(s, (c) => ["Key" + c, c]);
  const layout = [
    [
      ["Escape", "Esc"], ...Array.from("1234567890", (n) => ["Digit" + n, n]),
      ["Minus", "−"], ["Equal", "="], ["Backspace", "⌫", 2],
    ],
    [
      ["Tab", "Tab", 1.5], ...letters("QWERTYUIOP"),
      ["BracketLeft", "["], ["BracketRight", "]"], ["Backslash", "\\", 1.5],
    ],
    [
      ["CapsLock", "Caps", 1.75], ...letters("ASDFGHJKL"),
      ["Semicolon", ";"], ["Quote", "'"], ["Enter", "Enter", 2.25],
    ],
    [
      ["ShiftLeft", "Shift", 2.25], ...letters("ZXCVBNM"),
      ["Comma", ","], ["Period", "."], ["Slash", "/"], ["ShiftRight", "Shift", 1.75], ["ArrowUp", "↑"],
    ],
    [
      ["ControlLeft", "Ctrl", 1.25], ["MetaLeft", "◆", 1.25], ["AltLeft", "Alt", 1.25],
      ["Space", "Space", 6.25], ["AltRight", "Alt"], ["ControlRight", "Ctrl"],
      ["ArrowLeft", "←"], ["ArrowDown", "↓"], ["ArrowRight", "→"],
    ],
  ];
  const keys = [];
  // Physical rows are staggered. In particular 6, Y, H and N are to the
  // right of the typing split, even where their centres are left of x=0.
  const split = ["Digit6", "KeyY", "KeyH", "KeyN", "Space"];
  const rows = layout.map((row, r) => {
    let x = -7.5, hand = 0;
    return row.map(([code, label, width = 1]) => {
      const accent = code === "Escape" ? "peach" : code === "Enter" || code === "Space" ? "blue"
        : code.startsWith("Arrow") ? "mint" : width > 1 || r === 4 ? "ice" : "white";
      if (code === split[r]) hand = 1;
      const modifier = ["Control", "Alt", "Shift", "Meta"].findIndex(prefix => code.startsWith(prefix));
      const key = { index: keys.length, code, label, width, hand, modifier, x: (x + width / 2) * 12, y: (r - 2) * 12.5, accent };
      x += width;
      keys.push(key);
      return key;
    });
  });
  const byCode = new Map(keys.map((k) => [k.code, k]));
  const space = byCode.get("Space");
  const home = [byCode.get("KeyF"), byCode.get("KeyJ")];
  // Synthetic strokes for a desktop activity pulse or the animation viewer.
  const patterns = [["KeyF", "KeyW", "KeyD", "KeyC"], ["KeyJ", "KeyO", "KeyK", "KeyM"]];

  // Six unmodified press edges. A counter and a deadline suffice, even
  // for the desktop overlay. Never store typed text or a list of events.
  class SixSeven {
    constructor() { this.clear(); }
    clear() { this.count = 0; this.until = -Infinity; }
    snapshot(codes, held, seconds) {
      let fresh;
      for (const code of codes) {
        if (code !== "Digit6" && code !== "Digit7") {
          this.clear();
          return false;
        }
        if (held.has(code)) continue;
        if (fresh && fresh !== code) {
          // Two new switches in one sample have no observable order.
          this.clear();
          return false;
        }
        fresh = code;
      }
      return !!fresh && this.press(fresh, seconds);
    }
    press(code, seconds) {
      const expected = this.count % 2 ? "Digit7" : "Digit6";
      if (seconds > this.until || code !== expected) {
        this.clear();
        if (code !== "Digit6") return false;
      }
      this.until = seconds + 0.4;
      if (++this.count < 6) return false;
      this.clear();
      return true;
    }
  }

  class Keys {
    constructor() {
      this.depth = new Float32Array(64);
      this.latch = new Float64Array(keys.length);
      this.held = new Map();
      this.reset();
    }
    reset() {
      this.held.clear();
      this.exact = false;
      this.depth.fill(0);
      this.latch.fill(-Infinity);
      this.lastTime = undefined;
      this.lastHit = this.nudge = -Infinity;
      this.taps = 0;
      this.nudgeSide = 0;
      this.amount = 0;
      this.hands = home.map((key) => ({ x: key.x, y: key.y, hit: 0, key, at: -Infinity }));
    }
    down(code, time, origin = code) {
      const key = byCode.get(code);
      if (!key || this.held.has(origin)) return;
      this.held.set(origin, key);
      this.lastHit = time;
      // Keep brief clicks visible on slow WebViews and through pointer-up.
      this.latch[key.index] = time + 0.115;
      // Space can move to the unoccupied hand even if it was held first.
      if (key === space) return;
      const h = this.hands[key.hand];
      h.key = key;
      h.at = time;
    }
    up(origin, time) {
      if (this.held.delete(origin)) this.lastHit = time;
    }
    // Only the current set of labelled switches crosses the desktop
    // bridge. Diff a frame against the held keys, never accumulate input.
    snapshot(codes, time) {
      if (!this.exact) {
        if (this.taps || this.held.size) this.reset();
        this.exact = true;
      }
      let changed = false;
      for (const key of this.held.keys()) {
        if (codes.includes(key)) continue;
        this.up(key, time);
        this.latch[byCode.get(key).index] = -Infinity;
        this.hands.forEach((hand, i) => {
          if (hand.key.code === key) {
            hand.at = -Infinity;
            hand.key = home[i];
          }
        });
        changed = true;
      }
      for (const code of codes) {
        if (!byCode.has(code) || this.held.has(code)) continue;
        this.down(code, time);
        changed = true;
      }
      return changed;
    }
    wake(time) {
      // An anonymous wake after permission loss must not keep a real key.
      const side = 1 - this.nudgeSide;
      if (this.exact && this.held.size) {
        const amount = this.amount;
        this.reset();
        this.amount = amount;
      }
      this.nudgeSide = side;
      this.lastHit = this.nudge = time;
    }
    pulse(time) {
      if (this.exact) this.reset();
      const index = this.taps++;
      const c = patterns[index % 2][(index >> 1) % 4];
      this.down(c, time, "pulse");
      this.up("pulse", time);
    }
    sample(now, pinned, reduced) {
      const dt = max(0, min(0.1, now - (this.lastTime ?? now - 1 / 60)));
      this.lastTime = now;
      const show = pinned || this.held.size > 0 || now - this.lastHit < 1.25;
      this.amount = pinned || reduced ? Number(show) : F.unit(this.amount + dt * (show ? 7 : -4.6));
      if (!this.amount) {
        if (this.lastHit !== -Infinity) {
          this.depth.fill(0);
          this.lastHit = -Infinity;
        }
        return null;
      }
      const down = new Set(this.held.values());
      for (const k of keys) {
        const i = k.index, pressed = Number(down.has(k) || this.latch[i] > now);
        this.depth[i] = reduced ? pressed : F.mix(this.depth[i], pressed, F.smooth(pressed ? 52 : 22, dt));
        if (!pressed && this.depth[i] < 0.006) this.depth[i] = 0;
      }
      const active = [null, null];
      for (const k of down) if (k !== space) active[k.hand] = k;
      for (let i = 0; i < 2; i++) {
        const k = this.hands[i].key;
        if (!active[i] && this.latch[k.index] > now) active[i] = k;
      }
      if (down.has(space) || this.latch[space.index] > now)
        active[active[1] && !active[0] ? 0 : 1] = space;
      const hands = this.hands.map((h, i) => {
        const held = active[i];
        const dest = held || (now - h.at < 0.27 ? h.key : home[i]);
        const blend = reduced ? 1 : F.smooth(held ? 44 : 15, dt);
        h.x = F.mix(h.x, dest.x, blend);
        h.y = F.mix(h.y, dest.y, blend);
        const lift = F.unit(Math.hypot(h.x - dest.x, h.y - dest.y) / 15);
        h.hit = this.depth[dest.index] * (1 - lift);
        // An activity pulse between samples is useful for a beat only.
        // Start in contact, so it reads even when no second frame arrives.
        const nudge = !held && i === this.nudgeSide && now - this.nudge < 0.17
          ? 6.4 * cos(PI * 0.5 * F.unit((now - this.nudge) / 0.17)) : 0;
        return [h.x, h.y, 24.3 - 7.8 * h.hit + (reduced ? 0 : 5.8 * lift - nudge)];
      });
      // Key badges are physical legends, in layout order. Anonymous pulses
      // animate the mittens but never display a guessed letter.
      const caps = this.taps ? [] : keys.filter(k => down.has(k) || this.latch[k.index] > now);
      return { depth: this.depth.slice(), hands, amount: this.amount, caps };
    }
  }
  function apply(view, board, reduced = false) {
    if (!board) return view;
    // Follower owns its spring state across frames. Props belong to this
    // rendered pose only and must not enter the numeric spring integrator.
    const p = view.pose = { ...view.pose };
    const [left, right] = board.hands;
    const key = left[2] < right[2] ? left : right;
    const beat = F.unit((24.3 - key[2]) / 7.8);
    p.board = board;
    p.lookY = F.mix(p.lookY, 0.52 + beat * 0.21, board.amount);
    p.lookX = F.mix(p.lookX, -key[0] / 108, beat);
    p.pitch = F.mix(p.pitch, 0.185 + beat * 0.04, board.amount);
    if (!reduced) {
      p.nod += (right[2] - left[2]) * 0.009;
      p.squash += 0.032 * beat;
    }
    return view;
  }
  function follow(view, board, reduced) {
    if (!board || (view.act !== "type" && view.act !== "idle")) return;
    apply(view, board, reduced);
    const a = board.amount;
    view.elevation = F.mix(view.elevation || 0, 0.455, a);
    view.headTheta = F.wrap(view.headTheta ?? view.theta) * (1 - a * 0.74);
    view.theta = F.wrap(view.theta) * (1 - a * 0.74);
  }
  // A scrubbed clip has no input events. Use the two home keys and the
  // same contact times as the typing animation, in either leading order.
  function preview(view) {
    const t = view.time % F.clips.type[2];
    const depth = new Float32Array(64);
    const hands = home.map((k, i) => {
      const first = i === Number(view.pose.side < 0);
      const touch = 1 - F.unit(abs(t - (first ? 0.14 : 0.29)) / 0.075);
      depth[k.index] = touch;
      return [k.x, k.y, 24.3 - 7.8 * touch];
    });
    return apply({ ...view, elevation: view.elevation || 0.4 }, { depth, hands, amount: 1 });
  }
  function view(board, time, x, y, size, reduced = false) {
    const t = reduced ? 0 : time;
    return apply({
      x, y, time: t, theta: -0.19, headTheta: -0.15, elevation: 0.52,
      scale: size / 240, form: "plush", act: "type", pose: F.sample("idle", t),
    }, board, reduced);
  }
  // The keyboard faces the doll. Mirror the active legends upright for
  // the viewer, without reading a composed character or building a string.
  function badgeKeys(caps) {
    if (caps.length <= 1) return caps;
    const sorted = [...caps].sort((a, b) => (a.modifier < 0 ? 4 : a.modifier) - (b.modifier < 0 ? 4 : b.modifier));
    if (sorted.length <= 3) return sorted;
    return [...sorted.slice(0, 3), { label: "+" + (sorted.length - 3) }];
  }
  // The compact native panel and carriages translate to tile coordinates.
  // Choose the side while we still know the real screen position.
  function badgeSide(x, width, size) {
    return x > width / 2 && width - x < size * 0.68 ? -1 : 1;
  }
  function badges(c, board, scale, rig, side = 1, night = false) {
    if (!board.caps?.length || board.amount <= 0.12) return;
    const fit = rig.radius / 152;
    const h = F.clamp(24 * scale, 14, 32) / scale * fit;
    const chosen = badgeKeys(board.caps);
    const ink = globalThis.FuwaCharacter.colors.ink;
    const light = globalThis.FuwaCharacter.colors.light;
    const widths = chosen.map(k => h * (k.label.length <= 1 ? 1.15 : 1.95));
    const line = h * 1.16;
    c.save();
    // Put the readable legends beside the hair. Keep the keys and both
    // points of contact visible even on the 44 px cursor.
    c.translate(side * 113 * fit, rig.center - 32 * fit);
    const shrink = min(1, (65 * fit) / max(...widths), (150 * fit) / (line * chosen.length));
    c.scale(shrink, shrink);
    c.globalAlpha *= F.unit(board.amount * 3);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.translate(0, -line * (chosen.length - 1) / 2);
    chosen.forEach((k, i) => {
      const w = widths[i], left = -w / 2;
      c.beginPath();
      c.roundRect(left, -h * 0.58, w, h, h * 0.28);
      c.fillStyle = night ? ink : "#fff6da";
      c.fill();
      c.lineWidth = h * 0.064;
      c.strokeStyle = night ? light : ink;
      c.stroke();
      c.font = "bold " + h * (k.label.length > 1 ? 0.51 : 0.69) + "px sans-serif";
      c.fillStyle = night ? "#fff" : ink;
      c.fillText(k.label, left + w / 2, -h * 0.044, w * 0.86);
      c.translate(0, line);
    });
    c.restore();
  }
  // On the model the user of the keyboard is behind it. Space is closest
  // to the doll, and left/right are the doll's own left/right.
  function pose({ at, X, Y, S }, amount) {
    return { shell: at(0, 185.4 - 3.5 * sin(amount * PI), 66 + amount * 73,
      X(-PI / 2 - 0.066), Y(PI), S(0.26 + 0.74 * amount)) };
  }
  function build({ net, ball, group }) {
    group("shell");
    // Rings form a low-profile, filleted case and tapered, dished keycaps.
    const profile = [[0.01, -1], [0.91, -1], [0.99, -0.77], [1, -0.54],
      [0.96, 0.44], [0.89, 0.83], [0.81, 1], [0.64, 1], [0.003, 0.91]];
    function block(name, material, x, y, z, w, h, d, key) {
      const mesh = net(name, material, key ? 16 : 40, profile.length - 1, (a, v) => {
        const [r, height] = profile[Math.round(v * (profile.length - 1))];
        const corner = (n) => Math.sign(n) * abs(n) ** (key ? 0.35 : 0.2);
        return [x + w * r * corner(cos(a)), y + h * r * corner(sin(a)), z + d * height];
      });
      if (!key) return;
      mesh.key = key.index;
      // One atlas for the entire deck, with gutters between legends.
      for (let i = 0, j = 0; i < mesh.positions.length; i += 3, j += 2) {
        mesh.uv[j] = ((key.index % 8) + 0.5 + (mesh.positions[i] - x) / (w * 2.1)) / 8;
        mesh.uv[j + 1] = (Math.floor(key.index / 8) + 0.5 + (mesh.positions[i + 1] - y) / (h * 2.1)) / 8;
      }
    }
    block("Midnight shell", ["#34446e", 4, 0.74], 0, 0, -2.5, 96, 37.8, 3.4);
    block("Sky seam", ["#74ccff", 5, 0.08], 0, 0, -0.1, 96.2, 38.1, 1.05);
    block("Porcelain rim", ["#e5edff", 3, 0.55], 0, 0, 1.84, 96, 37.9, 1.9);
    block("Switch plate", ["#475789", 4, 0.12], 0, 0, 3.25, 91.8, 32.6, 0.99);
    for (const k of [-1, 1])
      ball("Rubber foot", ["#34446e", 4, 0.21], [k * 76, 15, -5.9], [7, 4, 1.65], null, 12, 6);
    const colors = { white: "#f9fbff", ice: "#c1d5fc", blue: "#658cee", mint: "#73d8d5", peach: "#ff9986" };
    for (const key of keys) {
      block("Key " + key.code, [colors[key.accent], 12, 0.16],
        key.x, key.y, 6.53, key.width * 6 - 0.46, 5.76, 3.45, key);
    }
  }
  function legends() {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const ctx = c.getContext("2d");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const k of keys) {
      ctx.save();
      ctx.translate((k.index % 8) * 64 + 32, Math.floor(k.index / 8) * 64 + 32);
      ctx.scale(1 / k.width, 1);
      ctx.font = "bold " + (k.label.length > 1 ? 20 : 34) + "px sans-serif";
      ctx.fillStyle = k.accent === "blue" ? "#ffffff" : "#253868";
      if (k.code === "Space") ctx.fillRect(-43, 0, 86, 4);
      else ctx.fillText(k.label, 0, 2, k.width * 43);
      ctx.restore();
    }
    return c;
  }
  F.keyboard = { Keys, SixSeven, rows, keys, byCode, apply, view, follow, preview, pose, build, legends, badges, badgeSide, badgeKeys };
})(globalThis.Fuwa);
