(function (F) {
  "use strict";
  const { hypot, abs, sign, min, max, ceil } = Math;
  const { clamp, unit, mix, pt, smooth, TAU, sample, clips } = F;
  const groundDepth = 0.46;
  const maxFrame = 0.08;
  const fastAccents = new Set(["tap", "type", "roll", "wake", "cheer"]);
  // Moving overshoot belongs on the doll. The hotspot always uses the original event.
  class Follower {
    constructor(options = {}) {
      this.options = options;
      this.activity = null;
      this.lastTravel = 0;
      this.softWake = false;
      this.typeSide = 1;
      this.typeQueued = false;
      this.t = 0;
      this.age = 0;
      this.idle = 0;
      this.act = "idle";
      this.phase = 0;
      this.pos = null;
      this.pointer = null;
      this.pending = null;
      this.down = null;
      this.side = -1;
      this.dir = 1;
      this.p = sample("idle", 0);
      this.v = {};
      this.speed = 0;
      this.vx = 0;
      this.vy = 0;
      this.lastClick = null;
      this.cool = 0;
      this.resetRoll();
      this.reversals = [];
      this.stroke = 0;
      this.strokeStart = 0;
      this.heading = 0;
      this.target = 0;
      this.hitDirection = 0;
      this.trail = null;
      this.bank = 0;
      this.yawRate = 0;
      this.lookAhead = 0;
      this.trailTurn = 0;
      this.massX = 0;
      this.massY = 0;
      this.stance = 1;
      this.pace = 0;
      this.quiet = 0;
    }
    play(act, again = false) {
      if (this.act === act && !again) return;
      if (this.act === "run" && act === "idle") this.v.squash = -1.35;
      if (act === "run" || act === "wake") this.v.curl = -2 * this.dir;
      this.act = act;
      this.age = 0;
    }
    move(x, y) {
      const prev = this.pointer;
      this.pointer = pt(x, y);
      this.route?.add(x, y);
      if (this.down && hypot(x - this.down.x, y - this.down.y) > 4 && this.down.button === 0) {
        this.down.drag = true;
        this.lastClick = null;
      }
      // Keep subpixel motion in the pointer even when it is below the
      // activity slop. Splitting a move into small events cannot lose it.
      if (!this.activity || hypot(x - this.activity.x, y - this.activity.y) >= 0.45) {
        this.activity = this.pointer;
        this.lastTravel = this.t;
        this.idle = 0;
      }
      if (this.cue || !prev) return;
      if (this.down || this.cool > 0) return;
      const dx = x - prev.x;
      if (abs(dx) < 0.6) return;
      if (dx * this.stroke < 0) {
        const t = max(1 / 120, this.t - this.strokeStart);
        if (abs(this.stroke) > 16 && t < 0.52) this.reversals.push([this.t, abs(this.stroke) / t]);
        this.reversals = this.reversals.filter((a) => this.t - a[0] < 1.42);
        this.stroke = 0;
        if (this.reversals.length >= 5) {
          const mean = this.reversals.reduce((a, v) => a + v[1], 0) / this.reversals.length;
          this.pending = mean > 960 ? "dizzy" : "nuzzle";
          this.cool = 2.25;
          this.reversals = [];
        }
      }
      if (!this.stroke) this.strokeStart = this.t;
      this.stroke += dx;
    }
    type() {
      if (this.down || this.spinning) return;
      this.idle = 0;
      if (this.act === "type" && this.age < 0.146) {
        this.typeQueued = true;
        return;
      }
      this.typeSide *= -1;
      this.pending = "type";
    }
    press(x, y, button = 0) {
      this.move(x, y);
      const double =
        button === 0 &&
        this.lastClick &&
        this.t - this.lastClick.t < 0.34 &&
        hypot(x - this.lastClick.x, y - this.lastClick.y) < 9;
      this.down = { x, y, button, drag: false };
      const event = double ? "double" : button === 1 ? "middle" : button === 2 ? "right" : "left";
      const action =
        this.options.mouse?.[event] ??
        { left: "tap", middle: "cheer", right: "wave", double: "cheer" }[event];
      this.pending = action === "none" ? null : action;
      this.typeQueued = false;
      if (action === "type") this.typeSide *= -1;
      this.idle = 0;
      this.stroke = 0;
      this.reversals = [];
      this.scrollTime = 0;
      if (this.spinning) this.landing = Math.round(this.rollPhase);
      this.lastClick = button === 0 && !double ? { t: this.t, x, y } : null;
    }
    release() {
      this.down = null;
      this.idle = 0;
    }
    cancel() {
      this.release();
      this.pending = null;
      this.typeQueued = false;
      this.lastClick = null;
      this.resetRoll();
      this.reversals = [];
      this.stroke = 0;
      this.play("idle");
    }
    resetRoll() {
      this.scrollTime = 0;
      this.wheelSum = 0;
      this.wheelRate = 0;
      this.rollSpeed = 0;
      this.rollPhase = 0;
      this.landing = null;
      this.spinning = false;
    }
    wheel(amount) {
      if (!Number.isFinite(amount) || !amount || this.down) return;
      this.scrollTime = 0.16;
      this.dir = sign(amount);
      this.wheelSum += min(abs(amount), 600);
      this.landing = null;
      this.spinning = true;
      this.idle = 0;
    }
    rollStep(dt, reduced) {
      if (!this.spinning) return;
      this.scrollTime -= dt;
      if (reduced) {
        this.wheelSum = 0;
        this.rollPhase = 0;
        this.rollSpeed = 0;
        if (this.scrollTime <= 0) this.resetRoll();
        return;
      }
      // Integrate revolutions, never a spring between a wrapped angle and zero.
      // An isolated tick completes one turn. Coasting always finds an upright
      // pose, even if the last wheel packet reversed direction.
      this.wheelRate = mix(this.wheelRate, this.wheelSum / dt, smooth(14, dt));
      this.wheelSum = 0;
      if (this.scrollTime > 0) {
        const speed = 1.15 + 1.85 * unit((this.wheelRate - 260) / 4200) ** 1.45;
        this.rollSpeed = mix(this.rollSpeed, this.dir * speed, smooth(14, dt));
        this.rollPhase += this.rollSpeed * dt;
      } else {
        const dir = sign(this.rollSpeed) || this.dir;
        if (this.landing === null) {
          this.landing = dir > 0 ? Math.ceil(this.rollPhase) : Math.floor(this.rollPhase);
          if (abs(this.rollPhase) < 0.02) this.landing = dir;
        }
        const dist = this.landing - this.rollPhase;
        const state = this.down ? 4.8 : 3.35;
        this.rollSpeed = mix(this.rollSpeed, sign(dist) * state, smooth(this.down ? 60 : 15, dt));
        const step = this.rollSpeed * dt;
        if (abs(dist) < 0.005 || (step * dist > 0 && abs(step) >= abs(dist))) this.resetRoll();
        else this.rollPhase += step;
      }
    }
    finishingAccent() {
      return (
        ["cheer", "tap", "wave", "nuzzle", "dizzy", "wake", "type"].includes(this.act) &&
        this.age < clips[this.act][2] &&
        !(this.act === "wake" && this.speed > 480 && this.age > 0.16)
      );
    }
    // Measure the line from the grounded body to the pointer. A reversal can
    // move the target across the pet without carrying the whole pet with it.
    tow(m, dx, dy, dt, z, heading, reach) {
      const length = (98 + 17 * this.stance) * z;
      const foot = (194 + 12 * this.stance) * z;
      const desiredX = Math.sin(heading) * length,
        desiredY = Math.cos(heading) * length;
      if (!this.pos) return pt(m.x - desiredX, m.y - foot - desiredY * groundDepth);
      let x = this.pos.x,
        y = (this.pos.y + foot) / groundDepth;
      const parts = ceil(dt * 180),
        h = dt / parts;
      for (let i = 1; i <= parts; i++) {
        const qx = m.x - dx * (1 - i / parts),
          qy = (m.y - dy * (1 - i / parts)) / groundDepth;
        const ax = qx - x,
          ay = qy - y,
          dist = hypot(ax, ay);
        if (dist > length) {
          const extra = dist - length;
          const step = (extra - min(extra * Math.exp(-h / 0.019), 0.53 * length)) / dist;
          x += ax * step;
          y += ay * step;
        }
        const settle = unit(1 - this.speed / 600);
        const snap = smooth(2 + settle * 14, h);
        x += (qx - desiredX - x) * snap;
        y += (qy - desiredY - y) * snap;
      }
      // The character approaches the active hand anchor. The hotspot never
      // receives this smoothing, including the very first press after a turn.
      const amount = unit(reach.weight);
      const grip = smooth(reach.grab ? 62 : 78, dt);
      return pt(
        mix(x, this.pos.x + (m.x - z * reach.x - this.pos.x) * grip, amount),
        mix(y * groundDepth - foot, this.pos.y + (m.y - z * reach.y - this.pos.y) * grip, amount),
      );
    }
    advance(elapsed, width, height, size, reduced = false) {
      // Keep the idle delay on wall time. Simulate only the last 80 ms
      // after a desktop suspension, without replaying a backlog of input.
      const dt = clamp(elapsed, 0.0001, maxFrame);
      if (this.idle && elapsed > dt) this.idle += elapsed - dt;
      const m = this.pointer ?? pt(width / 2, height / 2);
      // A long frame can span the entire downswing. Sample the motion
      // target along the path too, rather than springing to its last value.
      // Gait already integrates yaw and towing at 180 Hz. Fast accents
      // need finer sampling because their contact window can be < 50 ms.
      const accent = this.spinning || fastAccents.has(this.cue?.act || this.pending || this.act);
      const steps = reduced ? 1 : max(1, Math.round(dt * (accent ? 60 : 30)));
      const h = dt / steps;
      if (steps > 1) {
        const from = this.last ?? m;
        const wheel = this.wheelSum / steps;
        const cue = this.cue;
        const age = cue?.act === this.act && cue.age >= this.age ? this.age : 0;
        for (let i = 1; i < steps; ++i) {
          const t = i / steps;
          const point = pt(mix(from.x, m.x, t), mix(from.y, m.y, t));
          this.wheelSum = wheel;
          const delayed = cue?.act && cue.age > age ? { ...cue, age: mix(age, cue.age, t) } : cue;
          this.integrate(h, width, height, size, reduced, point, delayed);
        }
        this.wheelSum = wheel;
      }
      return this.integrate(h, width, height, size, reduced, m, this.cue);
    }
    integrate(dt, width, height, size, reduced, m, cue) {
      this.t += dt;
      this.cool -= dt;
      this.idle += dt;
      this.rollStep(dt, reduced);
      const z = size / 240;
      const pinned = this.options.follow === false;
      const prone = !reduced;
      if (prone && !this.last) this.heading = this.target = -0.68;
      const dx = m.x - (this.last?.x ?? m.x),
        dy = m.y - (this.last?.y ?? m.y);
      this.last = m;
      if (!this.trail) this.trail = m;
      const f = smooth(prone ? 21 : 13, dt),
        rate = min(2500, 1 / (dt * max(0.36, z)));
      this.vx = mix(this.vx, clamp(dx * rate, -2200, 2200), f);
      this.vy = mix(this.vy, clamp(dy * rate, -2200, 2200), f);
      this.speed = hypot(this.vx, this.vy);
      if (this.down) this.idle = 0;
      if (this.typeQueued && this.age >= 0.146 && !this.pending) {
        this.typeQueued = false;
        this.typeSide *= -1;
        this.pending = "type";
      }
      const action = cue?.act && (cue.act !== this.act || cue.age < this.age) ? cue.act : this.pending;
      this.pending = null;
      // A held tap lingers on its contact frame. Drag and a new press interrupt
      // immediately. Short accents can finish even after the button is released.
      const held = this.down && !this.down.drag;
      const running = this.act === "run";
      const runSpeed = prone ? (running ? 425 : 575) : running ? 440 : 620;
      const walkSpeed = this.act !== "walk" ? 42 : prone ? 14 : 24;
      // A reversal briefly cancels vector velocity. Only settle after a quiet
      // interval, so the gait can pass through the turn without a frozen step.
      this.quiet = this.speed < walkSpeed ? this.quiet + dt : 0;
      this.age += dt;
      // A passenger uses its own velocity, heading, reach and secondary
      // motion. A delayed cue supplies only the leader's current action.
      let gait = false;
      if (cue) {
        if (cue.act) {
          if (action === "wake") this.wakeAngle = this.heading;
          this.softWake = cue.softWake;
          this.play(cue.act);
          this.age = cue.age;
        } else gait = true;
      } else if (this.down?.drag) this.play("hug");
      else if (action) this.play(action, true);
      else if (this.act === "tap" && held) this.age = min(this.age, 0.18);
      else if (this.spinning && !this.down && (this.scrollTime > 0 || this.act === "roll")) this.play("roll");
      else if (this.finishingAccent()) {
        /* Let the one-shot gesture finish. */
      } else if (this.act === "sleep" && this.idle < 0.15) {
        this.softWake = hypot(dx, dy) < size * 0.15 && this.speed < 380;
        this.wakeAngle = this.heading;
        this.play("wake");
      } else if (this.idle > 14) this.play("sleep");
      else if (this.idle > 8) this.play("think");
      else if (this.idle > 6) this.play("sit");
      else gait = true;
      if (gait) {
        if (pinned) this.play("idle");
        else if (prone && this.p.hold > 0.06 && !this.down && hypot(dx, dy) < 2) this.play("walk");
        else if ((prone ? this.pace : this.speed) > runSpeed) this.play("run");
        else if (this.speed > walkSpeed || (prone && this.act === "walk" && this.quiet <= 0.05))
          this.play("walk");
        else this.play("idle");
      }
      const alignment = this.alignment;
      if (alignment) this.side = alignment.side;
      else if (!this.down) {
        if (abs(this.vx) > 240 && abs(this.vx) > abs(this.vy) * 0.52) this.side = sign(this.vx);
        if (m.x < min(size * 0.86, width * 0.32)) this.side = -1;
        else if (m.x > width - min(size * 0.86, width * 0.32)) this.side = 1;
      }
      const pullX = m.x - this.trail.x,
        pullY = m.y - this.trail.y,
        d = hypot(pullX, pullY);
      const slack = clamp(12 * z, 4, 13);
      if (d > slack) {
        this.trail = pt(m.x - (pullX * slack) / d, m.y - (pullY * slack) / d);
        if (prone && this.speed > 180) this.target = Math.atan2(this.vx, this.vy / 0.65);
        else if (!prone || hypot(dx, dy) < max(2, dt * 280)) this.target = Math.atan2(pullX, pullY / 0.72);
      }
      if (prone && !this.down) {
        const stand = this.idle > 0.14 || (this.stance > 0.95 && !dx && !dy);
        this.stance = mix(this.stance, +stand, smooth(stand ? 9 : 21, dt));
      }
      const resting = this.idle > (prone ? 0.52 : 0.34) && !this.down;
      if (resting && !alignment) {
        if (prone) {
          const look = this.side * (this.idle > 5 ? 0.27 : 0.85);
          this.target = F.wrap(this.heading + clamp(F.wrap(look - this.heading), -0.12, 0.12));
        } else this.target = this.side * (this.idle > 5 ? 0.09 : 0.31);
      }
      // Resolve near-180 reversals through the front when either route is short.
      if (action === "tap") {
        // Bring a paw around from behind the head before the contact frame.
        const s = Math.sin(this.heading);
        const side = Math.abs(s) > 0.05 ? sign(s) : this.side;
        this.hitDirection = Math.abs(this.heading) > 1.57 ? side * 1.53 : this.heading;
      }
      let goal = this.target;
      if (this.act === "tap") goal = this.hitDirection;
      if (this.act === "hug" && this.speed < 32) goal = this.heading;
      if (["wave", "cheer", "nuzzle"].includes(this.act)) goal = this.side * 0.12;
      if (this.act === "dizzy") goal = 0.38 * Math.sin(this.age * 9) * Math.exp(-this.age * 1.6);
      if (this.act === "think") goal = this.side * 0.16;
      if (this.act === "sleep") goal = this.side * 0.3;
      if (this.act === "wake" && this.softWake) {
        if (this.speed > 520 && this.age < 0.16) this.softWake = false;
        else goal = F.wrap(this.wakeAngle + F.wrap(goal - this.wakeAngle) * unit((this.age - 0.24) / 0.38));
      }
      // At rest the head can look around, but the contact train's torso
      // must still point away from its first passenger. Otherwise the tow
      // spring can put the leader on the wrong side of a stationary mouse.
      const linked = this.options.linkPaws && this.links?.get(this.options.character);
      if (linked && !this.down && this.speed < 32) goal = this.target = linked.angle;
      if (pinned) goal = clamp((m.x / width - 0.5) * 0.7, -0.35, 0.35);
      if (alignment) {
        // Feed a bounded arc into the same yaw spring used while moving.
        // A turn across the rear seam must not send the carriage the long way round.
        goal = this.target = this.heading + clamp(F.wrap(alignment.angle - this.heading), -0.56, 0.56);
      }
      const direct = F.wrap(goal) - this.heading;
      // Only override the shortest arc when it actually crosses the rear seam.
      // Otherwise a vertical stroke from rest reverses itself every second frame.
      const throughFront = abs(direct) > Math.PI && abs(direct) < TAU - 2.68 && abs(Math.sin(goal)) > 0.26;
      const turn = throughFront ? direct : F.wrap(direct);
      let step = clamp(turn * smooth(14, dt), -dt * 13, dt * 13);
      if (prone) {
        // Bounded angular inertia, with a faster independent eye/head response.
        step = 0;
        const parts = ceil(dt * 180),
          h = dt / parts;
        for (let i = 0; i < parts; i++) {
          this.yawRate = clamp(this.yawRate + (400 * (turn - step) - 39 * this.yawRate) * h, -16.5, 16.5);
          step += this.yawRate * h;
        }
        const preview = clamp(0.665 * turn, -0.65, 0.65) * unit((Math.PI - abs(turn)) * 1.4);
        this.lookAhead = mix(this.lookAhead, preview, smooth(20, dt));
      } else this.yawRate = this.lookAhead = 0;
      this.heading = reduced ? (alignment?.angle ?? 0) : F.wrap(this.heading + step);
      this.bank = mix(this.bank, reduced ? 0 : step / dt, smooth(13, dt));
      const headTheta = this.heading + (prone ? this.lookAhead : clamp(this.bank * 0.022, -0.29, 0.29));
      const speed = max(1, this.speed),
        x = this.vx / speed,
        y = this.vy / speed;
      const a = this.act;
      if ((a === "run" || a === "walk") && abs(x) > 0.19) this.dir = sign(x);
      const cadence = prone
        ? clamp(0.91 + this.speed / 465, 1, 4.25)
        : clamp(0.92 + this.speed / 740, 1, 3.38);
      this.phase = (this.phase + TAU * dt * cadence) % TAU;
      const armSide =
        a === "tap" && Math.abs(Math.sin(this.hitDirection)) > 0.82
          ? -sign(Math.sin(this.hitDirection))
          : this.side;
      const target = sample(a, reduced ? clips[a][3] : this.age, {
        time: reduced ? 0 : this.t,
        side: a === "type" ? (cue?.side ?? this.typeSide) : armSide,
        softWake: this.softWake,
        entering: !reduced,
        dir: this.dir,
        vx: x,
        vy: y,
        lookX: pinned ? clamp((m.x / width - 0.5) * 2, -1, 1) : this.side * 0.91,
        lookY: pinned ? clamp((m.y / height - 0.5) * 2, -1, 1) : 0.55,
        phase: reduced ? 0 : this.phase,
        roll: cue?.roll ?? TAU * this.rollPhase,
        tuck: reduced ? 0.24 : 1,
      });
      if (cue?.roll && a !== "roll") {
        target.roll = cue.roll;
        target.tuck = cue.tuck;
      } else if (this.spinning && a !== "roll") {
        target.roll = TAU * this.rollPhase;
        target.tuck = unit(abs(this.rollPhase - (this.landing ?? this.rollPhase)) * 6);
      }
      if (prone) {
        const lagX = this.massX - this.vx,
          lagY = this.massY - this.vy;
        this.massX = mix(this.massX, this.vx, smooth(10, dt));
        this.massY = mix(this.massY, this.vy, smooth(10, dt));
        this.trailTurn = mix(this.trailTurn, this.bank, smooth(11, dt));
        const side = Math.sin(this.heading),
          front = Math.cos(this.heading);
        const flex = abs(this.bank) / 16.5;
        target.surge = clamp((lagX * side + lagY * front) / 1160, -1, 1);
        target.sway = clamp((lagX * front - lagY * side) / 1200, -1, 1);
        target.trailYaw = clamp(-this.trailTurn * 0.055, -0.73, 0.73);
        target.squash -= 0.115 * max(0, target.surge) + 0.056 * flex;
        target.nod -= 0.14 * target.sway;
        target.lookX = clamp(this.lookAhead * 1.4 + 0.46 * target.lookX, -1, 1);
        target.lookY *= 0.65;
      }
      target.hair -= this.bank * 0.83;
      target.tail += this.bank * 0.027;
      target.nod += this.bank * 0.008;
      if (reduced) {
        Object.assign(target, {
          dx: 0,
          tilt: 0,
          lift: 0,
          nod: 0,
          curl: 0,
          hair: 0,
          tail: 0,
          stride: 0,
          foot: 0,
          flop: 0,
          fins: 0,
          squash: 0,
          roll: 0,
          wind: 0,
          spin: 0,
          zzz: 0,
          thought: 0,
          dream: 0,
          unfocused: 0,
          dazed: 0,
          starEye: 0,
          heartEye: 0,
          heart: 0,
          joy: 0,
          ripple: 0,
          stars: 0,
        });
      }
      const bodyFrequency = a === "tap" || a === "cheer" ? 56 : prone ? 46 : 33;
      const n = ceil(dt * 150),
        h = dt / n;
      for (const k in target) {
        if (prone && k === "hold") {
          // A grip converges from either side without overshooting. Carry its
          // remaining weight into the first strides after releasing the object.
          this.p.hold = mix(this.p.hold, target.hold, smooth(13.4, dt));
          if (abs(this.p.hold - target.hold) < 0.001) this.p.hold = target.hold;
          this.v.hold = 0;
          continue;
        }
        // Hand props use explicit entrance/exit curves. A spring here would
        // keep a sign visible after the keyboard was switched off.
        if (k === "side" || k === "roll" || k === "numbers" || k === "seesaw" || reduced) {
          this.p[k] = target[k];
          this.v[k] = 0;
          continue;
        }
        let v = this.v[k] ?? 0,
          q = this.p[k] ?? 0;
        if (v === 0 && q === target[k]) continue;
        const loose = k === "hair" || k === "tail" || k === "curl" || k === "fins";
        const precise =
          k === "hit" ||
          k === "ready" ||
          k === "hold" ||
          k.endsWith("Eye") ||
          ["lx", "rx", "ly", "ry"].includes(k);
        let freq = bodyFrequency;
        if (k === "tuck") freq = target.tuck > 0 ? 34 : 21;
        else if (k === "surge" || k === "sway") freq = 58;
        else if (loose) freq = 16;
        else if (precise) freq = 78;
        const damp = loose ? 0.5 : precise ? 0.85 : k === "squash" ? 0.54 : 0.74;
        for (let i = 0; i < n; i++) {
          v = (v + freq * freq * h * (target[k] - q)) / (1 + 2 * damp * freq * h);
          q += h * v;
        }
        if (
          (q < 0 || q > 1) &&
          (k === "hit" || k === "mouth" || k === "ready" || k === "tuck" || k === "keyL" || k === "keyR")
        ) {
          q = unit(q);
          v = 0;
        }
        this.p[k] = q;
        this.v[k] = v;
      }
      // Delayed acceleration is expressed in the body's local frame.
      // Integrate it at the same substep as the primary pose. At rest and
      // under reduced motion both channels converge to zero.
      if (reduced) this.p.inertia = this.p.tassel = this.v.inertia = this.v.tassel = 0;
      else {
        for (const k of ["inertia", "tassel"]) {
          let v = this.v[k] ?? 0,
            q = this.p[k] ?? 0;
          const freq = k === "inertia" ? 17 : 13;
          const goal =
            k === "inertia"
              ? clamp(0.73 * this.p.trailYaw + 0.8 * this.p.sway, -1, 1)
              : clamp(-0.8 * this.p.surge + 0.48 * this.p.inertia + 0.33 * this.p.foot, -1, 1);
          for (let i = 0; i < n; i++) {
            v = (v + freq * freq * h * (goal - q)) / (1 + 1.24 * freq * h);
            q += h * v;
          }
          this.p[k] = q;
          this.v[k] = v;
        }
      }
      // Keep the pointer clear at rest. Only come this close for contact.
      const s = Math.sin(this.heading);
      const near = F.contact(this.p, this.heading);
      const touch = unit(max(this.p.hit, this.p.hold));
      const bounded = (u, lo, hi) => (lo > hi ? (lo + hi) / 2 : clamp(u, lo, hi));
      if (prone) {
        const to = this.tow(m, dx, dy, dt, z, this.heading, {
          ...near,
          weight: touch,
          grab: this.p.hold > 0.1,
        });
        const next = pt(
          bounded(to.x, 118 * z, width - 118 * z),
          bounded(to.y, (-14 + this.p.lift) * z, height - 222 * z),
        );
        // Feet follow actual ground travel. A change of heading may move the
        // cursor past a stationary body, and stepping sideways needs less reach.
        if (this.pos && (a === "walk" || a === "run")) {
          const c = Math.cos(this.heading);
          const ux = (next.x - this.pos.x) / (dt * z);
          const uz = (next.y - this.pos.y) / (dt * z * groundDepth);
          const along = max(0, ux * s + uz * c);
          const across = (ux * c - uz * s) * 0.45;
          const pace = hypot(along, across) * hypot(s, c * 0.74);
          this.pace = mix(this.pace, min(2200, pace), smooth(22, dt));
        } else this.pace = 0;
        this.pos = next;
      } else {
        this.pace = 0;
        // Reduced motion uses a fixed offset, with the wrist solving contact.
        const offsetX = mix(this.side * 117, near.x, touch);
        const offsetY = mix(176, near.y, touch);
        this.pos = pt(
          bounded(m.x - z * offsetX, 118 * z, width - 118 * z),
          bounded(m.y - z * offsetY, -14 * z, height - 222 * z),
        );
      }
      if (pinned) {
        this.pos = F.prefs.anchor(this.options, width, height, size);
        this.pace = 0;
      }
      return {
        pose: this.p,
        x: this.pos.x,
        y: this.pos.y,
        scale: z,
        time: reduced ? 0 : this.t,
        theta: this.heading,
        headTheta: headTheta + (prone ? 0.245 * this.p.rush * s : 0),
        form: "plush",
        aim: pinned ? F.contact(this.p, this.heading) : pt((m.x - this.pos.x) / z, (m.y - this.pos.y) / z),
        act: a,
      };
    }
  }
  // The 100 ms offset seldom lands on a display tick. Interpolate only
  // inside the same gesture. A held tap has a stationary age, while a
  // queued keystroke resets its age instead of running the old one backwards.
  function delayedCue(left, right, when) {
    const a = left?.cue,
      b = right?.cue;
    // The first rendered turn may already contain several physics steps.
    // Reconstruct the short ramp from its own onset, never before the event.
    if (!a && b?.act === "roll" && !b.preview && b.age > 0 && b.age <= maxFrame) {
      const age = b.age - (right.time - when);
      if (age > 0) return { ...b, age, roll: b.roll * (age / b.age), tuck: b.tuck * (age / b.age) };
    }
    if (!a || !right || when - left.time < 1e-7 || a.age == null) return a;
    const u = (when - left.time) / (right.time - left.time);
    const same = b?.act === a.act && b.age >= a.age;
    // Landing stores zero, even after several whole turns. Follow the
    // shortest angular distance to upright, also when a press interrupts.
    const roll = a.roll ? a.roll + F.wrap((b?.roll ?? 0) - a.roll) * u : 0;
    const cue = {
      ...a,
      age: same ? mix(a.age, b.age, u) : a.age,
      roll,
      tuck: mix(a.tuck, b?.tuck ?? 0, u),
    };
    if (same && a.preview && b.preview) {
      cue.preview = { ...a.preview };
      for (const key in a.preview)
        if (key !== "side" && typeof a.preview[key] === "number" && typeof b.preview[key] === "number")
          cue.preview[key] = mix(a.preview[key], b.preview[key], u);
      cue.preview.roll = roll;
    }
    return cue;
  }

  // Actions travel in time while seats travel in distance. Store the
  // resolved gesture and its clock once, never raw keys or pointer events.
  // Retain just enough history for the current tail, one beat per seat.
  class ActionRelay {
    constructor() {
      this.frames = [];
    }
    cancel(action) {
      for (const f of this.frames) if (f.cue?.act === action) f.cue = null;
    }
    advance(time, count, cue) {
      const frames = this.frames;
      if (cue || frames.at(-1)?.cue) frames.push({ time, cue });
      if (!frames.length) return [];
      const out = [cue];
      let j = frames.length - 1;
      for (let i = 1; i < count; i++) {
        const when = time - i * 0.1;
        while (j >= 0 && frames[j].time > when + 1e-7) j--;
        out.push(delayedCue(frames[j], frames[j + 1], when));
      }
      if (j > 0) frames.splice(0, j);
      if (frames.length === 1 && !frames[0].cue) frames.length = 0;
      return out;
    }
  }

  const strideOnly = new Set(["idle", "walk", "run"]);
  const noGesture = {};
  function relayActions(f, lead) {
    const relay = (f.relay ??= new ActionRelay());
    const cue =
      lead.preview || !strideOnly.has(lead.act) || f.spinning
        ? {
            act: lead.act,
            age: lead.preview?.age ?? f.age,
            roll: lead.pose.roll,
            tuck: lead.pose.tuck,
            side: lead.pose.side,
            softWake: f.softWake,
            preview: lead.preview ? lead.pose : null,
          }
        : null;
    return relay.advance(f.t, f.options.trainOrder.length, cue);
  }
  // Arc-length history. No event timestamps or absolute screen coordinates
  // are persisted. Crossings keep their original order on the polyline.
  class Trail {
    constructor() {
      this.points = [];
      this.start = 0;
      this.distance = 0;
    }
    add(x, y) {
      const p = this.points,
        b = p[p.length - 1],
        d = b ? hypot(x - b.x, y - b.y) : 0;
      if (b && d < 0.35) return;
      const a = p[p.length - 2];
      // Coalesce exactly collinear points, never a reversal or a corner.
      if (a && b && abs(hypot(x - a.x, y - a.y) - (b.s - a.s + d)) < 0.00001) p.pop();
      this.distance += d;
      p.push({ x, y, s: this.distance });
    }
    trim(length) {
      const p = this.points,
        cut = this.distance - length;
      while (this.start + 1 < p.length - 1 && p[this.start + 1].s <= cut) this.start++;
      if (this.start >= 96) {
        this.points = p.slice(this.start);
        this.start = 0;
      }
    }
    at(gap) {
      const p = this.points,
        s = this.distance - gap;
      if (!p.length || s < p[this.start].s) return null;
      let lo = this.start,
        hi = p.length - 1;
      while (lo + 1 < hi) {
        const j = (lo + hi) >> 1;
        if (p[j].s < s) lo = j;
        else hi = j;
      }
      const a = p[lo],
        b = p[hi],
        t = lo === hi ? 0 : unit((s - a.s) / (b.s - a.s));
      return pt(mix(a.x, b.x, t), mix(a.y, b.y, t));
    }
  }

  // Until there is enough real track, extend the initial position in
  // rows toward the open side of the display. Every synthetic segment
  // expires as soon as the last passenger passes the start point.
  function seedTrack(x, y, w, h, gap, length) {
    const route = [pt(x, y)];
    const pad = Math.min(gap * 0.5, w * 0.31, h * 0.33);
    let left = x > w / 2,
      up = y > h / 2,
      remaining = length;
    for (let n = 0; n < 48 && remaining > 0; n++) {
      const end = left ? pad : w - pad;
      route.push(pt(end, y));
      remaining -= abs(x - end);
      if (remaining <= 0) break;
      if (up && y - gap < pad) up = false;
      else if (!up && y + gap > h - pad) up = true;
      const row = clamp(y + (up ? -gap : gap), pad, h - pad);
      route.push(pt(end, row));
      remaining -= abs(row - y);
      x = end;
      y = row;
      left = !left;
    }
    const path = new Trail();
    for (const p of route.reverse()) path.add(p.x, p.y);
    return path;
  }
  // Keep the hand in model space. The stage moves under its projected
  // contact point. A shallow overhead view at the top keeps the back
  // on screen and leaves the pointer in the exact OS coordinate.
  function aimPaw(f, v, m, w, h, dt, reduced, next) {
    const z = v.scale,
      edge = unit(1 - m.y / (z * 199)),
      left = unit(1 - m.x / (z * 112)),
      right = unit(1 - (w - m.x) / (z * 112));
    const turn = 0.5 - 0.5 * Math.cos(Math.PI * edge);
    // Approach the rail from the side with space for the body. Keep
    // the pointing arm outside the brim, even when viewed from above.
    const front = 0.08 + Math.sin(v.theta) * 0.24 - 0.96 * left + 1.36 * right;
    const reverse = -Math.PI + 0.31 + 0.83 * left - 0.89 * right;
    // Select a turning side on entry. Re-evaluating the shortest arc at
    // every pixel here would flip the whole body halfway up the screen.
    if (!turn) f.approach = 0;
    if (turn && !f.approach) f.approach = m.x > w * 0.72 ? 1 : -1;
    if (turn && left > 0.46) f.approach = -1;
    if (turn && right > 0.46) f.approach = 1;
    let target = mix(front, reverse + (f.approach === 1 ? TAU : 0), turn);
    // In the interior the front hand can point along the track. Near
    // edges keep the existing safe orbit and let the first join open.
    const room = next ? unit((min(m.x, m.y, w - m.x, h - m.y) / z - 205) / 63) : 0;
    if (room) target += room * F.wrap(F.plush.chainAngle(m.x - next.x, m.y - next.y) - target);
    const angle = (f.pawYaw =
      !reduced && f.pawYaw !== undefined
        ? F.wrap(f.pawYaw + F.wrap(target - f.pawYaw) * smooth(26, dt))
        : target);
    v.headTheta = angle + clamp(F.wrap(v.headTheta - v.theta) * 0.45, -0.18, 0.18);
    v.theta = angle;
    v.elevation = room ? room * F.plush.chainOrbit(angle) : 1.19 * turn;
    v.pose = { ...v.pose, pointing: true, edge: turn, side: -1 };
    const rig = F.rig(v.pose, null, v.theta, v.headTheta, "plush", v.time, v.elevation);
    const hand = rig.arms[0][2];
    const dx = hand.x + Math.sin(angle - 0.41) * 9.3,
      dy = hand.y + 9.8 * Math.cos(angle - 0.41);
    const fit = 152 / rig.radius;
    v.x = m.x - dx * z * fit;
    v.y = m.y - (105 + (dy - rig.center) * fit) * z;
    v.aim = pt(dx, dy);
    v.rig = rig;
    v.paw = true;
    return v;
  }
  function travel(f, lead, dt, w, h, reduced, allowPaw = true) {
    const o = f.options,
      m = f.pointer;
    lead.character = o.character;
    if (!m || !o.follow || o.game) return [lead];
    // Capture before pinning the right hand. Only the leader points.
    const cues = o.train ? relayActions(f, lead) : null;
    // The two-hand trick needs both wrists. Restore the real cursor for its duration.
    const pointing = o.paw && allowPaw && lead.act !== "sixseven";
    if (!o.train) {
      if (pointing) aimPaw(f, lead, m, w, h, dt, reduced);
      else if (lead.pose.numbers) F.plush.faceNumbers(lead);
      return [lead];
    }
    const size = lead.scale * 240,
      gap = o.linkPaws ? F.plush.chainSpacing * size : (o.spacing * size) / 100;
    const start = pointing && !o.linkPaws ? 0 : 0.44 * size;
    const maxGap = gap * (o.trainOrder.length - 1) + start;
    const path = (f.route ??= seedTrack(m.x, m.y, w, h, gap, maxGap + gap));
    path.trim(maxGap + gap * 1.8);
    if (pointing) aimPaw(f, lead, m, w, h, dt, reduced, o.linkPaws && path.at(start + gap));
    const views = [lead];
    // A fixed distance along the pointer track, independent of speed and
    // sample rate. Only the leader receives real input.
    const passengers = (f.passengers ??= new Map());
    // A click, wheel tick or key pulse resets idle time without moving the track.
    // The head leads a normal turn. With a pinned hand the projected body
    // already faces the pointer, even when the model is viewed from above.
    const alignment =
      reduced || f.t - f.lastTravel >= 0.2
        ? { angle: lead.paw ? lead.theta : lead.headTheta, side: f.side }
        : null;
    let distance = start;
    for (let i = 1; i < o.trainOrder.length; i++) {
      const id = o.trainOrder[i];
      // A pitched, end-on view foreshortens the projected distance between
      // each pair of feet and hands. Avoid accumulating that error along a
      // vertical line, while sampling the same ordered track through a bend.
      let step = gap;
      if (o.linkPaws) {
        const a = path.at(distance);
        const b = path.at(distance + gap);
        if (a && b) step = size * F.plush.chainInterval(a.x - b.x, a.y - b.y);
      }
      distance += step;
      const target = path.at(distance);
      if (!target) continue;
      let rider = passengers.get(id);
      if (!rider) {
        rider = new Follower();
        rider.t = i * 0.319;
        rider.phase = i * 1.73;
        passengers.set(id, rider);
      }
      rider.cue = cues[i] ?? noGesture;
      rider.alignment = alignment;
      rider.move(target.x, target.y);
      const view = rider.advance(dt, w, h, size, reduced);
      const limit = (n, lo, hi) => (hi < lo ? (lo + hi) / 2 : clamp(n, lo, hi));
      if (rider.cue.preview) view.pose = rider.cue.preview;
      view.character = id;
      view.x = limit(target.x, size * 0.455, w - size * 0.455);
      view.y = limit(target.y - size * 0.76, -0.03 * size, h - 0.88 * size);
      view.aim = F.contact(view.pose, view.theta);
      view.track = target;
      views.push(view);
    }
    if (o.linkPaws && views.length > 1) F.plush.attachTrain(f, views, w, h, dt, reduced);
    else for (const v of views) if (v.pose.numbers) F.plush.faceNumbers(v);
    return views;
  }
  F.ActionRelay = ActionRelay;
  F.Trail = Trail;
  F.travel = travel;
  F.Follower = Follower;
})(globalThis.Fuwa);
