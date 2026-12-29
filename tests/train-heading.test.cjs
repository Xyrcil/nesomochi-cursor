const test = require("node:test");
const assert = require("node:assert/strict");
require("../character.js");
for (const part of ["motion", "settings", "follower", "companions", "plush"]) {
  require("../assets/" + part + ".js");
}
const F = globalThis.Fuwa;
const error = (a, b) => Math.abs(F.wrap(a - b));
const spread = (team, key) => Math.max(...team.map((seat) => error(seat[key], team[0][key])));

function drive(rate, route, paw = false, reduced = false) {
  const options = F.prefs.normalize({
    train: true,
    trainOrder: F.characters.slice(0, 6).map((c) => c.id),
    size: 100,
    spacing: 100,
    paw,
  });
  const pet = new F.Follower(options);
  const dt = 1 / rate;
  let [x, y] = route[0];
  function frame(px = x, py = y) {
    pet.move(px, py);
    const lead = pet.advance(dt, 1320, 780, options.size, reduced);
    return F.travel(pet, lead, dt, 1320, 780, reduced);
  }
  let team = frame();
  for (const [u, v, seconds] of route.slice(1)) {
    const n = Math.round(rate * seconds);
    for (let j = 1; j <= n; j++) team = frame(x + ((u - x) * j) / n, y + ((v - y) * j) / n);
    x = u;
    y = v;
  }
  return { frame, team, pet };
}

test("carriages steer independently in motion, then face the leader without leaving their seats", () => {
  const routes = [
    [[155, 580], [995, 580, 1.2], [995, 370, 0.3], [725, 370, 0.4]],
    [[280, 410], [1070, 410, 1.2], [915, 410, 0.24]],
    [[240, 580], [950, 580, 1.1], [950, 285, 0.41], [760, 285, 0.37], [757, 285, 0.83]],
  ];
  for (const rate of [30, 60, 120]) {
    for (const route of routes) {
      for (const paw of [false, true]) {
        const { frame, team } = drive(rate, route, paw);
        assert.ok(spread(team, "theta") > 1, "the tail is still rounding the corner");
        let previous = team;
        for (let i = 1; i <= 2 * rate; ++i) {
          const now = frame();
          for (let j = 1; j < now.length; j++)
            assert.ok(error(now[j].theta, previous[j].theta) <= 16.5 / rate + 1e-6);
          if (i === rate) assert.ok(spread(now, "theta") < 0.06 && spread(now, "headTheta") < 0.06);
          previous = now;
        }
        assert.deepEqual(previous.map((v) => v.track), team.map((v) => v.track));
        assert.ok(spread(previous, "theta") < 0.005 && spread(previous, "headTheta") < 0.005);
        assert.ok(previous.every((v) => Math.abs(v.pose.lookX - previous[0].pose.lookX) < 0.01));
      }
    }
  }
});

test("crossing the rear seam takes the short arc even while typing keeps the train awake", () => {
  for (const rate of [30, 60, 120]) {
    const { team, frame, pet } = drive(rate, [[618, 720], [680, 350, 0.77], [660, 120, 0.47]]);
    assert.ok(team[0].theta < -2.9 && team[2].theta > 2.9);
    let now;
    for (let i = 0; i < rate; i++) {
      if (i % (rate / 10) === 0) pet.type();
      now = frame();
      assert.ok(Math.cos(now[2].theta) < -0.97, "a rear-facing passenger turned through the front");
    }
    assert.ok(spread(now, "theta") < 0.005);
  }
});

test("the leader's hand stays pinned near the top edge while the train turns", () => {
  for (const reduced of [false, true]) {
    const { frame } = drive(60, [[200, 480], [960, 480, 1.15], [960, 168, 0.44], [953, 55, 0.2]], true, reduced);
    let team;
    for (let i = 0; i < 120; ++i) {
      team = frame();
      const [lead] = team;
      const fit = 152 / lead.rig.radius;
      assert.ok(Math.abs(lead.x + lead.aim.x * fit * lead.scale - 953) < 1e-6);
      assert.ok(Math.abs(lead.y + (105 + (lead.aim.y - lead.rig.center) * fit) * lead.scale - 55) < 1e-6);
    }
    assert.ok(spread(team, "theta") < 0.015);
  }
});
