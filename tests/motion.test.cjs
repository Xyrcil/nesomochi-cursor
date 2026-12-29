const test = require("node:test");
const assert = require("node:assert/strict");
require("../character.js");
require("../assets/motion.js");
require("../assets/follower.js");
require("../assets/plush.js");

function device(rate = 60, form = "plush") {
  const pet = new Fuwa.Follower();
  pet.move(520, 380);
  const step = () => pet.advance(1 / rate, 1100, 760, 120, false, form);
  const wait = (seconds) => {
    let v;
    for (let n = 0; n < Math.round(seconds * rate); n++) v = step();
    return v;
  };
  return { pet, step, wait };
}

test("held contact, drag priority, release, double click and cancellation", () => {
  for (const form of Object.keys(Fuwa.forms)) {
    const { pet, step, wait } = device(60, form);
    wait(1);
    pet.press(520, 380);
    assert.equal(step().act, "tap");
    const v = wait(0.7);
    assert.equal(v.act, "tap");
    assert.ok(v.pose.hit > 0.94);
    const r = Fuwa.rig(v.pose, v.aim, v.theta, v.headTheta, form, v.time);
    const hit = r.arms[v.pose.side < 0 ? 0 : 1][2];
    assert.ok(Math.hypot(hit.x - v.aim.x, hit.y - v.aim.y) <= 15, form);
    pet.move(522, 382);
    assert.equal(step().act, "tap");
    pet.move(555, 380);
    assert.equal(step().act, "hug");
    pet.wheel(200);
    assert.equal(step().act, "hug");
    pet.release();
    assert.notEqual(step().act, "hug");
    wait(0.6);
    pet.press(555, 380);
    pet.release();
    assert.equal(step().act, "tap");
    wait(0.12);
    pet.press(555, 380);
    pet.release();
    assert.equal(step().act, "cheer");
    pet.cancel();
    assert.equal(step().act, "idle");
    pet.press(555, 380, 2);
    assert.equal(step().act, "wave");
    pet.release();
    pet.press(555, 380, 1);
    assert.equal(step().act, "cheer");
    pet.release();
  }
});
test("scroll, rest, sleep and wake at different frame rates", () => {
  for (const fps of [30, 60, 120]) {
    const { pet, step, wait } = device(fps);
    pet.wheel(-100);
    assert.equal(step().act, "roll");
    assert.equal(wait(1).act, "idle");
    assert.equal(wait(5.4).act, "sit");
    assert.equal(wait(8).act, "sleep");
    pet.move(523, 382);
    assert.equal(step().act, "wake");
    assert.equal(wait(1).act, "idle");
  }
});
test("the same running phase projects through every heading, without any nonfinite joint", () => {
  for (const form of Object.keys(Fuwa.forms)) {
    for (const [act, [, , duration]] of Object.entries(Fuwa.clips)) {
      for (let i = 0; i < 16; i++) {
        const angle = (i * Math.PI) / 8;
        for (let j = 0; j < 12; j++) {
          const t = (duration * j) / 12;
          const p = Fuwa.sample(act, t, { vx: Math.sin(angle), vy: Math.cos(angle) });
          const rig = Fuwa.rig(p, Fuwa.contact(p, angle, form), angle, angle, form, t);
          const points = [
            rig.hip,
            rig.chest,
            rig.neck,
            rig.head,
            ...rig.tail,
            ...rig.arms.flat(),
            ...rig.legs.flat(),
          ];
          assert.ok(
            points.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)),
            form + " " + act,
          );
          for (const [shoulder, , wrist] of rig.arms)
            assert.ok(Math.hypot(wrist.x - shoulder.x, wrist.y - shoulder.y) <= 52.01);
        }
      }
    }
  }
  const pose = Fuwa.sample("run", 0.12);
  const front = Fuwa.rig(pose, null, 0),
    rear = Fuwa.rig(pose, null, Math.PI);
  assert.ok(front.front > 0 && rear.front < 0);
  assert.ok(front.arms[0][0].x < front.arms[1][0].x);
  assert.ok(rear.arms[0][0].x > rear.arms[1][0].x);
});
test("on a reversal yaw stays bounded and phase continues through the turn", () => {
  for (const fps of [30, 60, 120]) {
    const { pet, step } = device(fps);
    let last = step();
    for (let i = 1; i <= fps; i++) {
      pet.move(520 + Math.round(600 * Math.min(i / fps, 1 - i / fps)), 380);
      const phase = pet.phase;
      const v = step();
      // Full-motion plush yaw integrates a spring in substeps with a
      // 16.5 rad/s cap. A turn through the front must not cross the back.
      assert.ok(Math.abs(Fuwa.wrap(v.theta - last.theta)) <= 16.5 / fps + 1e-6);
      assert.ok(Math.abs(v.theta) <= 1.59);
      assert.ok(Fuwa.wrap(pet.phase - phase) > 0);
      assert.ok(Math.abs(v.x + v.scale * v.aim.x - pet.pointer.x) < 1e-6);
      if (i === fps / 2) assert.ok(v.theta > 1.44);
      last = v;
    }
    assert.ok(last.theta < -1.44);
  }
});
test("edge clamping cannot redirect the pointer, and reduced motion disables spinning", () => {
  const p = new Fuwa.Follower();
  for (const [x, y] of [
    [0, 0],
    [318, 0],
    [0, 270],
    [318, 270],
  ]) {
    p.move(x, y);
    const v = p.advance(1 / 60, 318, 270, 152, true, "plush");
    assert.ok(v.x > 0 && v.x < 318);
    assert.equal(v.theta, 0);
    assert.ok(Math.abs(v.x + v.scale * v.aim.x - x) < 1e-6);
    assert.ok(Math.abs(v.y + v.scale * v.aim.y - y) < 1e-6);
  }
});
test("gentle and abrupt repeated strokes yield distinct reactions", () => {
  for (const [period, span, act] of [
    [0.2, 62, "nuzzle"],
    [0.115, 190, "dizzy"],
  ]) {
    const { pet, step } = device();
    const states = new Set();
    const count = Math.round(60 * period);
    for (let i = 0; i < 7; i++) {
      for (let j = 1; j <= count; j++) {
        pet.move(520 + span * (i % 2 ? 1 - j / count : j / count), 380);
        states.add(step().act);
      }
    }
    assert.ok(states.has(act), JSON.stringify([...states]));
  }
});

test("an upward stroke reaches the back, then a tap brings a visible paw to the pointer", () => {
  for (const rate of [30, 60, 120]) {
    for (const dx of [0, 0.04, -0.04]) {
      const { pet, step, wait } = device(rate, "plush");
      let frame = step();
      for (let j = 1; j <= rate / 2; j++) {
        pet.move(520 + dx * j, 380 - (410 * j) / rate);
        frame = step();
      }
      assert.ok(Math.cos(frame.theta) < -0.99, "upward stroke stuck at " + frame.theta);
      pet.press(pet.pointer.x, pet.pointer.y);
      frame = wait(0.32);
      const r = Fuwa.rig(frame.pose, frame.aim, frame.theta, frame.headTheta, frame.form, frame.time);
      const hand = r.arms[frame.pose.side < 0 ? 0 : 1][2];
      assert.ok(r.front >= -0.01 && hand.z > 0, "contact hidden behind head");
      assert.ok(Math.hypot(hand.x - frame.aim.x, hand.y - frame.aim.y) < 15);
    }
  }
});
test("the mesh is fully bound and the same pair of hands exchanges depth during rotation", () => {
  const parts = Fuwa.plush.sculpt();
  const view = Fuwa.plush.study(0);
  const sample = (theta) => Fuwa.plush.pose(view.pose, theta, theta, view.time);
  const rig = sample(0);
  const groups = new Set(parts.flatMap((m) => (m.secondary ? [m.group, m.secondary] : [m.group])));
  assert.deepEqual(groups, new Set(Object.keys(rig.bones)));
  for (const part of parts) {
    const num = part.positions.length / 3;
    assert.ok(part.positions.every(Number.isFinite) && part.normals.every(Number.isFinite), part.name);
    if (part.secondary) {
      assert.equal(part.weights.length, num);
      assert.ok(
        part.weights.every((w) => Number.isFinite(w) && w >= 0 && w <= 1),
        part.name,
      );
      assert.ok(
        part.weights.some((w) => w > 0),
        part.name,
      );
      assert.equal(Fuwa.plush.parentOf(part.secondary), part.group);
    }
    if (part.vertexColors) {
      assert.equal(part.vertexColors.length, part.positions.length, part.name);
      assert.ok(
        part.vertexColors.every((v) => v >= 0 && v <= 1),
        part.name,
      );
    }
    assert.ok(
      part.indices.every((i) => i >= 0 && i < num),
      part.name,
    );
  }
  const left = sample(-Math.PI / 2),
    right = sample(Math.PI / 2),
    rear = sample(Math.PI);
  assert.ok(left.arms[0][2].z < left.arms[1][2].z && right.arms[0][2].z > right.arms[1][2].z);
  assert.ok(rig.arms[0][2].x < rig.arms[1][2].x && rear.arms[0][2].x > rear.arms[1][2].x);
  const at = (i) => {
    const v = Fuwa.plush.study(i);
    return Fuwa.plush.pose(v.pose, v.theta, v.theta, v.time);
  };
  assert.ok(at(3).head.y < rig.head.y - 15);
  assert.ok(Math.abs(at(3).legs[0][2].y - at(3).legs[1][2].y) > 15);
  assert.ok(at(4).head.y > rig.head.y && Fuwa.plush.study(4).pose.leftEye === 0);
});

test("plush rolls directionally about its body, settles upright, and permits interruption", () => {
  for (const fps of [30, 60, 120]) {
    for (const dir of [-1, 1]) {
      const { pet, step, wait } = device(fps, "plush");
      wait(0.25);
      pet.wheel(dir * 100);
      let last = 0,
        travel = 0,
        inverted = false;
      for (let n = 0; n < fps; n++) {
        const v = step();
        const increment = Fuwa.wrap(v.pose.roll - last);
        travel += increment;
        last = v.pose.roll;
        assert.ok(Math.abs(increment) < 0.8, "wheel rotation jumped");
        if (Math.cos(v.pose.roll) < -0.93) {
          const r = Fuwa.rig(v.pose, v.aim, v.theta, v.headTheta, v.form, v.time);
          assert.ok(r.bones.head[5] < 0 && r.bones.torso[5] < 0, "head and torso must invert in model space");
          assert.ok(r.legs.every((leg) => leg[2].y < r.hip.y));
          inverted = true;
        }
      }
      assert.ok(inverted);
      assert.ok(Math.abs(travel - dir * Fuwa.TAU) < 1e-6);
      assert.equal(last, 0);
      assert.equal(pet.act, "idle");
    }
    const { pet, step, wait } = device(fps, "plush");
    pet.wheel(120);
    wait(0.22);
    pet.press(520, 380);
    assert.equal(step().act, "tap");
    const held = wait(0.35);
    assert.equal(held.act, "tap");
    assert.equal(held.pose.roll, 0);
    const r = Fuwa.rig(held.pose, held.aim, held.theta, held.headTheta, held.form, held.time);
    const hand = r.arms[held.pose.side < 0 ? 0 : 1][2];
    assert.ok(Math.hypot(held.aim.x - hand.x, held.aim.y - hand.y) < 15);
    pet.release();
    wait(0.5);
    let sum = 0,
      prev = 0;
    for (let n = 0; n < 2 * fps; n++) {
      if (n < Math.round(0.58 * fps)) pet.wheel(2300 / fps);
      const v = step();
      sum += Fuwa.wrap(v.pose.roll - prev);
      prev = v.pose.roll;
    }
    assert.ok(sum > 1.5 * Fuwa.TAU);
    assert.equal(prev, 0);
    assert.equal(pet.act, "idle");
    pet.wheel(-130);
    for (let n = 0; n < fps; n++) {
      const v = pet.advance(1 / fps, 1100, 760, 120, true, "plush");
      assert.equal(v.pose.roll, 0);
    }
  }
});
test("closed smile at rest, expressive beats and drag release without a false dash", () => {
  for (const name of ["idle", "walk", "sit", "sleep", "hug"]) {
    for (let j = 0; j < 18; j++)
      assert.equal(Fuwa.sample(name, (j / 17) * Fuwa.clips[name][2]).mouth, 0, name);
  }
  assert.ok(Fuwa.sample("cheer", 0.34).mouth > 0.8);
  const { pet, step, wait } = device(60, "plush");
  wait(0.9);
  pet.press(520, 380);
  for (let i = 1; i <= 20; i++) {
    pet.move(520 + i * 10, 380);
    step();
  }
  pet.release();
  let grip = pet.p.hold;
  assert.ok(grip > 0.95);
  for (let i = 0; i < 20; i++) {
    const v = step();
    assert.notEqual(v.act, "run");
    assert.ok(v.pose.hold >= 0 && v.pose.hold <= grip);
    grip = v.pose.hold;
  }
  assert.ok(grip < 0.05);
});
test("the plush changes gait without a frame of idle during a reversal", () => {
  for (const fps of [30, 60, 120]) {
    const { pet, step, wait } = device(fps, "plush");
    wait(0.3);
    const transitions = [];
    for (let i = 1; i <= fps; i++) {
      const t = i / fps;
      pet.move(520 + 800 * Math.min(t, 1 - t), 380);
      const v = step();
      if (v.act !== transitions.at(-1)) transitions.push(v.act);
    }
    assert.deepEqual(transitions, ["walk", "run", "walk", "run"]);
    assert.equal(wait(0.36).act, "idle");
    pet.press(520, 380);
    pet.release();
    step();
    const lift = wait(0.1);
    assert.ok(lift.pose.ready > 0.75 && lift.pose.hit < 0.2);
    const strike = wait(0.067);
    assert.ok(strike.pose.hit > 0.88);
    assert.ok(wait(0.13).pose.hit < 0.1);
  }
});
test("the current rig matches all 522 WebKit frames and preserves the real hotspot", () => {
  require("../assets/trace.js");
  // Independent WebKit recording, one row per input frame. Coordinates are
  // stored as x,y pairs in tenths of a screen pixel, in the order below.
  const { frames, width, height, size, fps } = FuwaTrace;
  const recorded = require("./plush-trace.json");
  const pet = new Fuwa.Follower();
  assert.equal(recorded.length, frames.length);
  for (const f of frames) {
    pet.move(f.x, f.y);
    if (f.button === "down") pet.press(f.x, f.y);
    if (f.button === "up") pet.release();
    if (f.wheel) pet.wheel(f.wheel);
    const v = pet.advance(1 / fps, width, height, size, false, "plush");
    assert.ok(Math.hypot(v.x + v.scale * v.aim.x - f.x, v.y + v.scale * v.aim.y - f.y) < 1e-5);
    const r = Fuwa.rig(v.pose, v.aim, v.theta, v.headTheta, v.form, v.time);
    const points = [
      r.hip,
      r.chest,
      Fuwa.plush.point(r.bones.head),
      ...r.arms.flat(),
      ...r.legs.flat(),
      ...r.tail,
    ];
    const [action, ...coords] = recorded[f.id];
    assert.equal(v.act, action, "action mismatch at frame " + f.id);
    assert.equal(2 * points.length, coords.length);
    points.forEach((pt, i) => {
      const dx = v.x + pt.x * v.scale - coords[i * 2] / 10;
      const dy = v.y + pt.y * v.scale - coords[i * 2 + 1] / 10;
      assert.ok(Math.hypot(dx, dy) < 0.075, "joint " + i + " at frame " + f.id);
    });
  }
});

test("a keystroke alternates the lead hand and settles before returning to follow", () => {
  for (const side of [-1, 1]) {
    const lead = side < 0 ? 0 : 1;
    const hands = (t) => {
      const pose = Fuwa.sample("type", t, { side });
      return Fuwa.rig(pose, null, 0, 0, "plush", t).arms.map((arm) => arm[2].y);
    };
    const a = hands(0.075),
      b = hands(0.212),
      resting = hands(Fuwa.clips.type[2]);
    assert.ok(a[lead] < a[1 - lead] - 15);
    assert.ok(b[1 - lead] < b[lead] - 15);
    assert.ok(Math.abs(resting[0] - resting[1]) < 2);
  }
});

test("idle thoughts lead into sleep and a pointer movement wakes the puppet", () => {
  const { pet, wait, step } = device();
  assert.equal(wait(6.4).act, "sit");
  const thinking = wait(2.6);
  assert.equal(thinking.act, "think");
  assert.ok(thinking.pose.thought > 0.9);
  const nap = wait(5.8);
  assert.equal(nap.act, "sleep");
  assert.ok(nap.pose.zzz > 0.94 && nap.pose.leftEye < 0.05 && nap.pose.rightEye < 0.05);
  pet.move(532, 385);
  assert.equal(step().act, "wake");
  const awake = wait(0.95);
  assert.equal(awake.act, "idle");
  assert.ok(awake.pose.zzz < 0.05 && awake.pose.leftEye > 0.9 && awake.pose.rightEye > 0.9);
});

test("forehead, nose and chin keep their profile at rest and under acceleration", () => {
  const { positions: vertices } = Fuwa.plush.sculpt().find((m) => m.name === "Cheeks");
  for (const direction of [-1, 1])
    for (const rush of [0, 1]) {
      const theta = (direction * Math.PI) / 2;
      const p = Fuwa.sample(rush ? "run" : "idle", 0.12, { vx: direction, vy: 0 });
      p.surge = -rush;
      const { head } = Fuwa.plush.pose(p, theta, theta + 0.245 * direction * rush, 0.12).bones;
      // Use the visible outline of each horizontal band, independent of topology.
      const leading = (low, high) => {
        let edge = -Infinity;
        for (let j = 0; j < vertices.length; j += 3) {
          const y = vertices[j + 1];
          if (y < low || y > high) continue;
          const point = Fuwa.plush.point(head, vertices[j], y, vertices[j + 2]);
          edge = Math.max(edge, direction * point.x);
        }
        assert.ok(Number.isFinite(edge));
        return edge;
      };
      const brow = leading(-10, 12),
        eyes = leading(19, 27),
        nose = leading(29, 39),
        lips = leading(45, 49),
        chin = leading(55, 62);
      assert.ok(brow > eyes && nose > brow && nose > lips && lips > chin, "inverted facial contour");
    }
});
