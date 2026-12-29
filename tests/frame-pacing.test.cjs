const test = require("node:test");
const assert = require("node:assert/strict");
require("../character.js");
for (const file of ["motion", "follower", "plush"]) require("../assets/" + file + ".js");
const F = globalThis.Fuwa;
const seats = ["deepseek", "zani", "penguin", "doro"];
const patterns = [
  ...[15, 30, 60, 120, 144].map((fps) => [1000 / fps]),
  [8, 43, 7, 37, 12, 26, 6, 58, 13, 24],
  [9, 9, 9, 9, 76, 39, 55],
  [5, 7, 70, 6, 9, 12, 8, 5, 73, 8, 7],
  [73, 8, 7, 5, 7, 70, 6, 9, 12, 8, 5],
];

function play(pattern, seconds, input, check) {
  const pet = new F.Follower({ follow: true, train: true, trainOrder: seats, spacing: 100 });
  const step = (dt) => F.travel(pet, pet.advance(dt, 1440, 920, 120), dt, 1440, 920, false);
  pet.move(450, 450);
  for (let i = 0; i < 30; ++i) step(1 / 60);
  for (let i = 0, time = 0; time < seconds; ++i) {
    const dt = pattern[i % pattern.length] / 1000;
    input(pet, time, dt);
    const views = step(dt);
    assert.equal(views.length, seats.length);
    check(views, time + dt, dt);
    time += dt;
  }
}

test("each seat rolls smoothly across skipped frames and the upright phase wrap", () => {
  for (const pattern of patterns) {
    for (const continuous of [false, true]) {
      const states = seats.map(() => ({ phase: 0, travel: 0 }));
      play(pattern, 2, (pet, t, dt) => {
        if (continuous && t < 0.6) pet.wheel(-2300 * Math.min(dt, 0.6 - t));
        if (!continuous && t === 0) pet.wheel(120);
      }, (views, t, dt) => {
        views.forEach((view, i) => {
          const s = states[i];
          const delta = F.wrap(view.pose.roll - s.phase) * (continuous ? -1 : 1);
          const label = pattern.join("/") + " ms, seat " + i + " at " + t;
          // The fastest unforced landing is 3.35 revolutions per second.
          assert.ok(delta >= -1e-7 && delta <= dt * 3.35 * F.TAU + 1e-6, label);
          if (s.phase && view.act === "roll") assert.ok(delta > 0, "stalled " + label);
          s.travel += delta;
          s.phase = view.pose.roll;
        });
      });
      for (const s of states) {
        assert.equal(s.phase, 0);
        assert.ok(Math.abs(s.travel - (continuous ? 2 : 1) * F.TAU) < 1e-6);
      }
    }
  }
});

test("a short tap and both typing beats survive an uneven 100 ms relay", () => {
  for (const pattern of patterns) {
    const peaks = seats.map(() => ({ hit: 0, keyL: 0, keyR: 0 }));
    let typed = false;
    play(pattern, 1.75, (pet, t) => {
      if (t === 0) {
        pet.press(450, 450);
        pet.release();
      }
      if (!typed && t >= 0.62) {
        pet.type();
        typed = true;
      }
    }, (views, t) => {
      views.forEach(({ pose }, i) => {
        for (const key of ["hit", "keyL", "keyR"]) {
          assert.ok(pose[key] >= 0 && pose[key] <= 1);
          peaks[i][key] = Math.max(peaks[i][key], pose[key]);
          if (t > 1.65) assert.ok(pose[key] < 0.01);
        }
      });
    });
    for (const peak of peaks) {
      assert.ok(peak.hit > 0.72, JSON.stringify({ pattern, peak }));
      assert.ok(Math.min(peak.keyL, peak.keyR) > 0.55, JSON.stringify({ pattern, peak }));
    }
  }
});

test("a fast U-turn stays on the front arc and preserves the exact contact pixel through braking", () => {
  for (const pattern of patterns) {
    let angle, x;
    play(pattern, 1.55, (pet, t, dt) => {
      x = 450 + 800 * Math.max(0, 0.52 - Math.abs(t + dt - 0.52));
      pet.move(x, 450);
    }, ([v], t, dt) => {
      if (angle != null) assert.ok(Math.abs(F.wrap(v.theta - angle)) <= 16.5 * dt + 1e-6);
      assert.ok(Math.abs(v.theta) < 1.61);
      assert.ok(Math.abs(v.x + v.scale * v.aim.x - x) < 1e-6);
      assert.ok(Math.abs(v.y + v.scale * v.aim.y - 450) < 1e-6);
      if (t > 0.36 && t < 0.52) assert.ok(v.theta > 1.4);
      if (t > 0.93 && t < 1.04) assert.ok(v.theta < -1.4);
      if (t > 1.5) assert.equal(v.act, "idle");
      angle = v.theta;
    });
  }
});
