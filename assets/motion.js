// Local space is 240 units high. X goes right and Y goes down. All times are seconds.
(function (F) {
  "use strict";
  const { sin, cos, PI, exp, hypot, abs, sign, max, min } = Math,
    TAU = 2 * PI;
  const clamp = (v, a, b) => max(a, min(b, v)),
    unit = (v) => clamp(v, 0, 1),
    mix = (a, b, w) => a + (b - a) * w;
  function ease(t) {
    t = unit(t);
    return t * t * (3 - 2 * t);
  }
  const pulse = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)));
  const smooth = (rate, dt) => 1 - exp(-rate * dt);
  const clips = {
    idle: ["待机", "停下鼠标", 3.6, 0.42],
    walk: ["慢走", "缓慢移动", 0.84, 0.21],
    run: ["快跑", "快速移动", 0.48, 0.12],
    tap: ["轻点", "按下左键", 0.37, 0.17],
    wave: ["招手", "按下右键", 0.95, 0.33],
    hug: ["抓握", "按住拖动", 1.5, 0.36],
    cheer: ["欢呼", "双击或按中键", 0.96, 0.36],
    roll: ["翻滚", "滚动滚轮", 0.64, 0.215],
    nuzzle: ["蹭蹭", "左右轻摇", 1.65, 0.34],
    dizzy: ["晕乎", "快速摇晃", 2.1, 0.54],
    sit: ["休息", "静止 6 秒", 3.6, 1],
    think: ["思考", "静止 8 秒", 5.8, 1.25],
    sleep: ["打盹", "静止 14 秒", 3.8, 1.1],
    wake: ["醒来", "从打盹中移动", 0.82, 0.49],
    type: ["敲键", "按字母键", 0.44, 0.14],
    sixseven: ["67 摇摆", "连按 67 三次", 2.64, 0.4],
  };
  // Each channel is a joint DOF or an expression weight. The inspector samples this
  // same function directly, without feeding synthetic pointer events to the browser.
  function sample(act, t, opt = {}) {
    const time = opt.time ?? t,
      side = opt.side ?? -1,
      dir = opt.dir ?? 1;
    const breath = sin((time * TAU) / 3.6),
      sway = sin((time * TAU) / 2.8);
    const blink = pulse(time % 3.6, 2.91, 2.985, 3.02, 3.12);
    const p = {
      dx: 0,
      surge: 0,
      sway: 0,
      trailYaw: 0,
      lift: 0,
      tilt: 0.019 * sway,
      nod: -0.037 + 0.04 * sin(time * 1.83),
      yaw: 0,
      pitch: 0,
      lookX: 0,
      lookY: 0,
      squash: breath * 0.012,
      sit: 0,
      foot: 0,
      stride: 0,
      rush: 0,
      flop: 0,
      tail: 0.18 * sin(time * 2.8),
      hair: 2.7 * sway,
      curl: 0.062 * sin(time * 3.8),
      fins: 0.052 * sway,
      lx: -42,
      rx: 42,
      ly: 166 + 2 * breath,
      ry: 166 - 2 * breath,
      leftEye: 1 - blink,
      rightEye: 1 - blink,
      smile: 0,
      mouth: 0,
      pout: 0,
      joy: 0,
      heart: 0,
      stars: 0,
      zzz: 0,
      bubbles: 0,
      thought: 0,
      keyL: 0,
      keyR: 0,
      numbers: 0,
      seesaw: 0,
      dream: 0,
      unfocused: 0,
      dazed: 0,
      mellow: 0,
      heartEye: 0,
      starEye: 0,
      spin: 0,
      ripple: 0,
      hold: 0,
      hit: 0,
      ready: 0,
      side,
      wind: 0,
      roll: 0,
      tuck: 0,
    };
    const hand = (s, x, y) => {
      if (s < 0) {
        p.lx = x;
        p.ly = y;
      } else {
        p.rx = x;
        p.ry = y;
      }
    };
    const both = (x, y) => {
      hand(-1, -x, y);
      hand(1, x, y);
    };
    const closed = (w) => {
      p.leftEye = p.rightEye = 1 - w;
    };
    if (act === "idle") {
      p.lookX = opt.lookX ?? 0.18;
      p.lookY = opt.lookY ?? 0.06;
      p.yaw = p.lookX * 0.28;
      p.pitch = p.lookY * 0.32;
    } else if (act === "run" || act === "walk") {
      const running = act === "run",
        ang = opt.phase ?? (t * TAU) / clips[act][2];
      const step = sin(ang),
        bounce = step * step,
        w = running ? 1 : 0.4;
      const y = opt.vy ?? 0,
        x = opt.vx ?? dir;
      p.stride = step * w;
      p.foot = cos(ang) * w;
      p.rush = w;
      p.yaw = x * (0.55 + 0.4 * w);
      p.pitch = 0.53 * y;
      p.lookX = x * 0.94;
      p.lookY = 0.8 * y;
      p.tilt = x * (0.06 + w * 0.27) + step * 0.052;
      p.nod = 0.06 * sin(ang - 0.45) + x * (0.042 * w - 0.04);
      p.dx = 4 * x * w;
      p.lift = (running ? 15 : 5) * bounce;
      p.squash = (bounce - 0.42) * 0.084 * w;
      p.wind = -x * w;
      p.hair = -x * (11 + 21 * w) + 6 * sin(ang - 0.6);
      p.fins = -0.2 * w + 0.1 * cos(ang * 2);
      p.tail = w * (0.29 * sin(ang - 1.3) - 0.64 * x);
      p.curl = -0.41 * x * w + 0.08 * cos(2 * ang);
      for (const s of [-1, 1]) {
        const forward = -s * step;
        hand(s, s * (38 + 3 * w) + x * (forward * 28 + 6) * w, 159 - w * (11 + forward * 14) + s * step * 3);
      }
      p.mouth = running ? 0.57 * ease((step - 0.4) / 0.59) : 0;
      p.leftEye = p.rightEye = 1;
    } else if (act === "tap") {
      // Keep the paw by the cheek during anticipation. The downstroke is
      // shorter than either the lift or the release, even on a quick click.
      const a = pulse(t, 0.104, 0.143, 0.19, 0.239),
        prep = pulse(t, 0, 0.064, 0.101, 0.141);
      p.ready = prep;
      p.hit = a;
      p.tilt = side * (0.27 * a - 0.065 * prep);
      p.dx = 9 * side * a;
      p.yaw = side * 0.76 * a;
      p.nod = 0.09 * side * a;
      p.pitch = 0.24 * a;
      p.lookX = side * a;
      p.lookY = a * 0.46;
      p.squash = 0.064 * prep - 0.13 * a + 0.045 * pulse(t, 0.2, 0.26, 0.29, 0.38);
      p.tail = 0.51 * a - 0.18 * prep;
      p.hair = -12 * side * a;
      p.fins = -0.14 * a;
      hand(side, side * mix(42, 69, a), 166 - 6 * a - 39 * prep);
      hand(-side, -side * (42 + 7 * a), 166 - 24 * a);
      p[side < 0 ? "rightEye" : "leftEye"] = 1 - a;
      p.smile = a;
      p.mouth = 0;
      p.ripple = pulse(t, 0.132, 0.155, 0.167, 0.247);
    } else if (act === "wave") {
      const a = pulse(t, 0, 0.16, 0.67, 0.94);
      p.yaw = side * 0.28 * a;
      p.nod = -side * 0.22 * a;
      p.tilt = -side * 0.08 * a;
      p.lookX = side * 0.38 * a;
      hand(side, side * (42 + (13 + 9 * sin(t * TAU * 3.5)) * a), 166 - 53 * a);
      p.smile = a;
      p.mouth = 0.68 * a;
      p[side < 0 ? "leftEye" : "rightEye"] = 1 - a;
      p.stars = a;
      p.tail = 0.4 * sin(t * 7);
    } else if (act === "hug") {
      const b = sin(time * 6);
      p.hold = 1;
      // One delighted glance when catching the target. A sustained drag
      // settles into the normal focused face rather than looping this cue.
      p.heartEye = pulse(t, 0.085, 0.205, 0.56, 0.84);
      p.nod = -0.07 + 0.045 * b;
      p.pitch = 0.25;
      p.lookY = 0.55;
      p.lookX = 0;
      p.lift = 9 + 3 * b;
      p.stride = 0.23 + 0.23 * b;
      p.sit = 0.37;
      p.tilt = -0.08 * dir;
      p.tail = 0.28 * sin(6 * time);
      p.hair = 7 * dir + 5 * b;
      p.curl = 0.23 * dir;
      p.fins = 0.21;
      p.pout = 1;
      p.mouth = 0;
      both(10, 155);
    } else if (act === "wake" && opt.softWake) {
      // A small nudge opens the eyelids before lifting the chin. Large
      // strokes keep the short wake-and-pounce response below.
      const rising = ease((t - 0.174) / 0.43);
      const peek = ease((t - 0.025) / 0.218);
      p.zzz = 1 - rising;
      p.bubbles = 1 - ease(t / 0.19);
      p.sit = 1 - ease((t - 0.32) / 0.45);
      p.leftEye = 0.9 * peek + 0.1 * rising;
      p.rightEye = 0.75 * ease((t - 0.088) / 0.26) + 0.25 * rising;
      p.tilt = -0.12 * (1 - rising);
      p.nod = -0.18 * (1 - rising) + 0.08 * sin(PI * rising);
      p.lookX = (opt.vx ?? side) * peek;
      p.lookY = 0.22 * (1 - rising);
      p.pitch = 0.7 * (1 - rising);
      p.smile = 0.4 * sin(PI * rising);
      p.squash = -0.07 * (1 - rising);
      p.tail = 0.8 * (1 - rising) + 0.24 * sin(PI * rising);
      p.fins = 0.3 * (1 - rising) - 0.13 * sin(PI * rising);
      p.curl = -0.11 * (1 - rising) + 0.215 * sin(PI * rising);
      both(24 + 18 * rising, 130 + 36 * rising);
    } else if (act === "cheer" || act === "wake") {
      const wake = act === "wake",
        a = pulse(t, 0.06, 0.26, 0.49, wake ? 0.77 : 0.89);
      const air = unit((t - 0.115) / 0.52),
        up = 4 * air * (1 - air);
      p.lift = (wake ? 19 : 32) * up;
      p.squash =
        -0.13 * pulse(t, 0, 0.078, 0.101, 0.19) + 0.06 * up - 0.128 * pulse(t, 0.53, 0.65, 0.68, 0.84);
      p.tilt = 0.052 * a;
      p.nod = (wake ? 0.1 : -0.17) * a;
      p.dx = 2 * up;
      p.tail = 0.55 * sin(8 * t);
      p.hair = 6 * a;
      p.curl = 0.26 * sin(t * 10);
      p.fins = -0.24 * a;
      p.stride = 0.29 * up;
      p.flop = 0.21 * up;
      both(42 - 3 * a, mix(166, wake ? 102 : 115, a));
      p.ly += 5 * a;
      p.ry -= 4 * a;
      p.joy = wake ? 0 : a;
      p.heart = wake ? 0 : a;
      p.smile = a;
      p.starEye = wake ? pulse(t, 0.29, 0.413, 0.575, 0.753) : 0;
      p.mouth = (wake ? 0.65 : 1) * a;
      closed(wake ? 1 - ease((t - 0.15) / 0.3) : a);
    } else if (act === "roll") {
      const u = unit(t / clips.roll[2]);
      const spin = ease((u - 0.03) / 0.9);
      const tuck = opt.tuck ?? pulse(u, 0, 0.22, 0.75, 1);
      p.roll = opt.roll ?? dir * TAU * spin;
      p.tuck = tuck;
      p.squash = -0.096 * tuck;
      p.pitch = 0.43 * tuck;
      p.hair = -5 * sin(p.roll) * tuck;
      p.curl = -0.54 * tuck;
      p.fins = -0.35 * tuck;
      p.sit = 0.63 * tuck;
      p.smile = 0.8 * tuck;
      p.tail = 0.48 * tuck;
      both(mix(42, 21, tuck), mix(166, 135, tuck));
      closed(tuck);
    } else if (act === "nuzzle") {
      const a = pulse(t, 0, 0.19, 1.3, 1.64),
        s = sin(7 * t) * a;
      p.tilt = -0.08 * s;
      p.nod = 0.27 * s;
      p.dx = 6 * s;
      p.yaw = 0.32 * s;
      p.squash = -0.06 * a;
      both(42 - 14 * a, 166 - 41 * a);
      p.tail = 0.53 * s;
      p.fins = 0.24 * s;
      p.hair = -12 * s;
      closed(a);
      p.smile = a;
      p.mouth = 0;
      p.heart = a;
    } else if (act === "sixseven") {
      // Wind up, lift the six first, then trade places on eight beats.
      // The gaze leads each exchange and the loose parts lag behind.
      const phase = TAU * (t - 0.4) / 0.5;
      const lift = pulse(t, 0.05, 0.31, 2.29, 2.6);
      const beat = Math.tanh(1.26 * cos(phase)) / Math.tanh(1.26);
      const spring = sin(phase * 2 - 0.22);
      const dip = pulse(t, 0, 0.07, 0.09, 0.21) + pulse(t, 2.36, 2.5, 2.51, 2.64);
      p.numbers = lift;
      p.seesaw = beat * lift;
      p.lift = lift * (5 + 2.7 * spring);
      p.squash += lift * 0.032 * spring - 0.09 * dip;
      p.tilt = lift * 0.085 * cos(phase - 0.37);
      p.nod += 0.11 * lift * cos(phase - 0.5);
      p.yaw = -0.095 * lift * beat;
      p.lookX = -0.5 * lift * cos(phase + 0.52);
      p.lookY = -0.23 * lift;
      p.hair += 8 * lift * sin(phase - 0.44);
      p.fins += 0.17 * lift * cos(phase - 0.95);
      p.tail += 0.49 * lift * sin(phase - 0.64);
      p.curl += 0.12 * lift * cos(phase);
      p.smile = 0.9 * lift;
      p.mouth = 0.49 * pulse(t, 0.16, 0.33, 0.47, 0.64) + 0.68 * pulse(t, 1.82, 2.0, 2.17, 2.38);
      p.leftEye *= 1 - pulse(t, 1.2, 1.31, 1.43, 1.52);
      const grin = pulse(t, 1.87, 2.01, 2.18, 2.36);
      p.leftEye *= 1 - grin;
      p.rightEye *= 1 - grin;
      p.joy = grin;
    } else if (act === "type") {
      // One half-beat for each paw. The requested side leads the pair.
      const first = pulse(t, 0, 0.075, 0.09, 0.15);
      const second = pulse(t, 0.135, 0.212, 0.23, 0.295);
      const contact = pulse(t, 0.092, 0.14, 0.16, 0.235) - pulse(t, 0.232, 0.29, 0.31, 0.4);
      p.keyL = side < 0 ? first : second;
      p.keyR = side < 0 ? second : first;
      p.nod = side * 0.135 * contact;
      p.dx = side * 3 * contact;
      p.pitch = 0.2 * pulse(t, 0, 0.1, 0.27, 0.42);
      p.lookY = 0.7;
      p.lookX = 0.72 * contact * side;
      p.curl = 0.21 * contact;
      p.squash = -0.056 * abs(contact);
      p.tail = -0.38 * contact;
      p.hair = side * 6 * contact;
      p.smile = 0.5 * pulse(t, 0, 0.08, 0.28, 0.41);
      p.fins = 0.105 * contact;
    } else if (act === "think") {
      const w = pulse(t, 0, 0.42, 4.85, 5.78);
      const blinkSlow = pulse(t, 1.84, 1.96, 2.05, 2.2) + pulse(t, 4.04, 4.31, 4.48, 4.83);
      p.sit = 1;
      p.thought = w;
      p.pitch = -0.44 * w;
      p.nod = 0.26 * w + 0.045 * breath;
      p.tilt = 0.09 * w;
      p.yaw = -0.38 * w;
      p.curl = 0.34 * w + 0.09 * sin(time * 5);
      p.tail = 0.36 + 0.19 * sin(t * 4);
      p.fins = -0.18 * w;
      p.lookX = -0.92 * w;
      p.lookY = -0.84 * w;
      p.pout = 0.72 * w;
      p.leftEye = p.rightEye = unit(1 - 0.24 * w - 0.2 * ease((t - 3.9) / 1.9) - blinkSlow);
      both(35, 162);
      if (opt.entering) {
        const heavy = ease((t - 5.12) / 0.84);
        p.leftEye *= 1 - 0.45 * heavy;
        p.rightEye *= 1 - 0.45 * heavy;
        p.nod -= 0.092 * heavy;
      }
    } else if (act === "dizzy") {
      // A stagger and a counter-swing, then the eyes refocus a beat later.
      const a = pulse(t, 0, 0.14, 1.49, 1.96),
        v = sin(15.4 * t - 2.24 * t * t) * a * (1 - 0.37 * unit(t / 1.9));
      p.spin = a;
      p.dazed = pulse(t, 0.022, 0.089, 0.239, 0.326);
      p.unfocused = pulse(t, 0.198, 0.315, 1.52, 1.89);
      const refocus = pulse(t, 1.72, 1.84, 1.94, 2.09);
      p.leftEye = 1 - refocus;
      p.rightEye = 1 - pulse(t, 1.78, 1.89, 1.96, 2.1);
      p.sit = 0.78 * pulse(t, 0.2, 0.45, 1.5, 1.99);
      p.tilt = 0.64 * v;
      p.nod = 0.33 * sin(14.5 * t - 2 * t * t - 0.38) * a;
      p.pitch = 0.22 * a;
      p.dx = 12 * v;
      p.lookX = v;
      p.yaw = -0.64 * v;
      p.tail = 0.76 * sin(12 * t - 1.2) * a;
      p.curl = -0.47 * v;
      p.hair = 27 * v;
      p.lift = 13 * pulse(t, 0, 0.12, 0.16, 0.42);
      p.fins = 0.42 * a;
      both(45, 160);
      p.ly += 17 * v;
      p.ry -= 17 * v;
      p.mouth = 0.17 * a;
    } else if (act === "sleep" || act === "sit") {
      const sleep = act === "sleep";
      p.sit = 1;
      p.lift = 0;
      p.tilt = sleep ? -0.12 : 0;
      p.nod = sleep ? -0.18 + 0.029 * breath : 0.1 + 0.032 * breath;
      p.pitch = sleep ? 0.7 : 0.08;
      p.tail = 0.74 + 0.05 * sway;
      p.hair = 2 * sway;
      p.fins = 0.3;
      p.squash = -0.055 + 0.018 * breath;
      both(sleep ? 24 : 26, sleep ? 130 : 169);
      p.mellow = sleep ? 0 : pulse(t, 0.075, 0.34, 1.56, 1.97);
      if (sleep) {
        p.ry -= 6;
        const rest = opt.entering ? ease((t - 0.105) / 0.465) : 1;
        p.zzz = rest;
        p.bubbles = opt.entering ? ease((t - 0.48) / 0.255) : 1;
        p.dream = 0.5 - 0.5 * cos((time * TAU) / 3.8);
        p.nod += 0.036 * p.dream;
        p.squash -= 0.023 * p.dream;
        p.fins += 0.052 * p.dream;
        p.tail += 0.1 * sin((time * TAU) / 3.8 - 1.32);
        p.curl -= 0.115 * p.dream;
        if (opt.entering) {
          const settle = 1 - rest;
          p.tilt *= rest;
          p.nod += 0.088 * settle;
          p.pitch *= rest;
          p.ly = mix(162, p.ly, rest);
          p.ry = mix(162, p.ry, rest);
          p.fins *= rest;
          p.tail = mix(0.23, p.tail, rest);
          p.squash *= rest;
          closed(0.56 + 0.44 * ease(t / 0.29));
        } else closed(1);
        p.mouth = 0;
      }
    }
    return p;
  }

  const pt = (x, y) => ({ x, y });
  const wrap = (a) => Math.atan2(sin(a), cos(a));
  const forms = { plush: "趴姿" };
  const contact = (p, theta = 0) => F.plush.handOffset(theta, p.side, p.hold > 0.1);
  // The rig consumes a pose, never a character-specific animation timeline.
  function rig(p, aim, theta = 0, headTheta = theta, form = "plush", time = 0, elevation = 0) {
    return F.plush.pose(p, theta, headTheta, time, aim, elevation);
  }
  Object.assign(F, { clips, forms, sample, rig, pt, clamp, mix, unit, smooth, TAU, wrap, contact });
})((globalThis.Fuwa ||= {}));
