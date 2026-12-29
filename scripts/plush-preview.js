// These off-screen renders call the live puppet and use its public pose bookmarks.
function plushSheet() {
  surface.width = 1536;
  surface.height = 1024;
  c.fillStyle = "#d2e5ff";
  c.fillRect(0, 0, 1536, 1024);
  for (let i = 0; i < 5; i++) {
    c.save();
    c.translate((i % 3) * 512, Math.floor(i / 3) * 512);
    brush.draw(Fuwa.plush.study(i), { effects: false });
    c.restore();
  }
  c.fillStyle = "#243968";
  c.textAlign = "center";
  c.font = "600 24px system-ui";
  c.fillText("指针尺寸", 1280, 613);
  const sizes = [48, 72, 96, 144];
  for (let i = 0; i < 4; i++) {
    const size = sizes[i],
      x = 1160 + (i % 2) * 222,
      y = 695 + Math.floor(i / 2) * 164;
    const v = Fuwa.plush.study([0, 1, 3, 4][i]);
    brush.draw({ ...v, x, y: y - size * 0.44, scale: size / 240 });
    c.font = "500 17px system-ui";
    c.fillText(size + " px", x, y + 75);
  }
}
// The renderer and the exporter share one contact sheet. Two columns keep
// both texture dimensions under 4096 even with all 13 expression prints.
Fuwa.faceAtlas = {
  columns: 2,
  cells: [
    ["Neutral", "idle", 0.31],
    ["Blink", "idle", 3],
    ["Wink", "tap", 0.18],
    ["Sleep", "sleep", 1.1],
    ["Pout", "hug", 1.12],
    ["Smile", "run", 0.12],
    ["Dizzy", "dizzy", 0.8],
    ["Think", "think", 1.37],
    ["Cheer", "cheer", 0.38],
    ["Dazed", "dizzy", 0.17],
    ["Mellow", "sit", 1.05],
    ["Hearts", "hug", 0.46],
    ["Stars", "wake", 0.49],
  ],
};
function facePaint() {
  const face = Fuwa.plush.features(),
    { columns, cells } = Fuwa.faceAtlas;
  const { width: w, height: h } = face.page;
  surface.width = w * columns;
  surface.height = h * Math.ceil(cells.length / columns);
  cells.forEach(([, clip, t], i) => {
    face.update(Fuwa.sample(clip, t, { side: 1 }), 0, t);
    c.save();
    c.translate((i % columns) * w, Math.floor(i / columns) * h);
    const g = c.createLinearGradient(0, 60, 0, 225);
    g.addColorStop(0, "#ffcfc3");
    g.addColorStop(1, "#fff2eb");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.drawImage(face.page, 0, 0);
    c.restore();
  });
}
function plushFrame(frame, total) {
  surface.width = 720;
  surface.height = 434;
  c.fillStyle = "#d3e6ff";
  c.fillRect(0, 0, 720, 434);
  const t = (frame / total) * 9,
    ease = (u) => {
      u = Fuwa.unit(u);
      return u * u * (3 - 2 * u);
    };
  const pulse = (a, b, d, e) => ease((t - a) / (b - a)) * (1 - ease((t - d) / (e - d)));
  const sample = (act, time, angle) =>
    Fuwa.sample(act, time, { vx: Math.sin(angle), vy: Math.cos(angle), dir: 1, side: 1 });
  const yaw =
    ease((t - 0.35) / 1.8) * 1.57 +
    ease((t - 2.15) / 1.6) * 0.9 -
    ease((t - 3.8) / 1.22) * 1.753 -
    ease((t - 6.1) / 1.25) * 1.277 +
    ease((t - 8.36) / 0.64) * 0.56;
  const pose = sample("idle", (3.6 * t) / 9, yaw);
  const blend = (p, w) => {
    for (const k in pose) pose[k] = Fuwa.mix(pose[k], p[k], w);
  };
  blend(sample("walk", t - 0.45, yaw), pulse(0.36, 0.62, 1.28, 1.54));
  blend(sample("run", t - 4.35, yaw), pulse(3.94, 4.41, 5.35, 5.83));
  blend(sample("sleep", t - 6.25, yaw), pulse(6.43, 7.25, 8.34, 8.9));
  if (t >= 1.54 && t < 2.18) {
    const rolling = sample("roll", t - 1.54, yaw);
    // The phase wraps only after the landing frame.
    Object.assign(pose, rolling);
  }
  if (t >= 5.83 && t < 6.2) Object.assign(pose, sample("tap", t - 5.83, yaw));
  const hs = yaw + 0.1 * pulse(0.35, 0.91, 1.21, 2) - 0.15 * pulse(3.8, 4.25, 4.77, 5);
  const x = 348 + 15 * Math.sin(yaw);
  brush.draw({ pose, form: "plush", time: t, scale: 1.65, theta: yaw, headTheta: hs, x, y: 48 });
}

// A square-margin contact sheet made only of live geometry. No reference
// art, imported screenshots, or external fonts are required.
function lineUp(mode) {
  const expressions = mode === "--expressions",
    icon = mode === "--icon",
    poster = mode === "--cast";
  const cast = icon || expressions ? [FuwaCharacter] : Fuwa.characters;
  const samples = expressions
    ? [
        ["idle", 0.2, 0],
        ["wave", 0.42, -0.12],
        ["hug", 0.46, 0.22],
        ["cheer", 0.39, 0.09],
        ["sit", 1.05, 0.06],
        ["think", 1.37, -0.16],
        ["sleep", 1.67, -0.25],
        ["wake", 0.49, 0.07],
        ["dizzy", 0.17, 0.04, "发懵"],
        ["dizzy", 0.8, -0.12],
        ["nuzzle", 0.88, 0.02],
        ["type", 0.21, 0.15],
      ]
    : poster || icon
      ? [["idle", 0.3, 0]]
      : [0, 0.785, 1.57, 2.35, Math.PI, -2.35, -1.57, -0.785].map((t) => ["idle", 0.41, t]);
  const cols = poster
    ? cast.length >= 8
      ? 5
      : Math.min(3, cast.length)
    : icon
      ? 1
      : expressions
        ? 4
        : samples.length;
  const width = icon ? 1024 : poster ? 416 : expressions ? 406 : 272;
  const height = icon ? 1024 : poster ? 448 : expressions ? 396 : 270;
  surface.width = cols * width;
  const titleCells = poster && cast.length % cols === cols - 2 && cols === 5 ? 2 : 0;
  surface.height = Math.ceil((cast.length * samples.length + titleCells) / cols) * height;
  if (titleCells) {
    c.fillStyle = "#f3f6ff";
    c.fillRect(0, 0, surface.width, surface.height);
    c.fillStyle = "#23345b";
    c.textAlign = "left";
    c.font = "bold 64px system-ui";
    c.fillText("NesoMochi", 75, 165);
    c.fillStyle = "#486fe6";
    c.fillText("Cursor", 75, 235);
    c.font = "500 31px system-ui";
    c.fillStyle = "#647397";
    c.fillText("趴趴伙伴合照", 78, 315);
    for (const [dx, dy, r] of [
      [657, 211, 42],
      [716, 129, 22],
      [633, 96, 12],
    ]) {
      c.lineWidth = 6;
      c.strokeStyle = "#94b6fe";
      c.beginPath();
      c.arc(dx, dy, r, 0, Math.PI * 2);
      c.stroke();
    }
  }
  cast.forEach((model, i) => {
    Fuwa.selectCharacter(model.id);
    samples.forEach(([a, t, yaw, label], j) => {
      const cell = i * samples.length + j + titleCells;
      c.save();
      c.translate((cell % cols) * width, Math.floor(cell / cols) * height);
      const colors = [
        "#daeaff",
        "#efeafd",
        "#ffe9dc",
        "#e1e1ff",
        "#f8dfeb",
        "#fff0d2",
        "#e2e8f7",
        "#ffe4d8",
        "#e7e6ff",
        "#e0e6ff",
        "#e3e6f2",
        "#d7eff6",
        "#ffe1ec",
      ];
      if (icon) {
        c.beginPath();
        c.roundRect(0, 0, width, height, 224);
        c.clip();
      }
      const sky = c.createLinearGradient(0, 0, width * 0.22, height);
      sky.addColorStop(0, poster || icon ? colors[i] || "#daeaff" : "#d8e8ff");
      sky.addColorStop(1, "#f5f9ff");
      c.fillStyle = sky;
      c.fillRect(0, 0, width, height);
      const scale = icon ? 4.17 : poster ? 1.555 : expressions ? 1.32 : 0.98;
      const base = icon ? 892 : poster ? 337 : expressions ? 323 : 212;
      brush.draw({
        pose: Fuwa.sample(a, t, { side: 1 }),
        act: a,
        time: t,
        scale,
        x: width * 0.5,
        y: base - 194 * scale,
        form: "plush",
        theta: yaw,
        headTheta: yaw,
      });
      if (!icon) {
        c.fillStyle = "#233052";
        c.textAlign = "center";
        c.font = poster ? "bold 27px system-ui" : "600 19px system-ui";
        c.fillText(
          poster
            ? model.name
            : expressions
              ? (label ?? Fuwa.clips[a][0])
              : Math.round((yaw * 180) / Math.PI) + "°",
          width / 2,
          height - (poster ? 57 : 18),
        );
        if (poster) {
          c.fillStyle = "#637097";
          c.font = "500 16px system-ui";
          c.fillText(model.theme, width / 2, height - 26);
        }
      }
      c.restore();
    });
  });
}

// Keep the head centre fixed so profile changes do not hide behind the
// lateral displacement of the torso. All three views use the same instant.
function profileSheet() {
  const side = 512,
    scale = 2.315;
  surface.width = side * 3;
  surface.height = side;
  const t = 0.31;
  for (const [i, theta] of [0, Math.PI / 4, Math.PI / 2].entries()) {
    const pose = Fuwa.sample("idle", t, { lookX: 0, lookY: 0 });
    const r = Fuwa.rig(pose, null, theta, theta, "plush", t);
    const head = Fuwa.plush.point(r.bones.head);
    c.save();
    c.beginPath();
    c.rect(i * side, 0, side, side);
    c.clip();
    brush.draw(
      {
        pose,
        scale,
        time: t,
        theta,
        headTheta: theta,
        x: side * (i + 0.5) - scale * head.x,
        y: side * 0.57 - scale * head.y,
      },
      { effects: false, shadow: false },
    );
    c.restore();
  }
}

// Exercise the same controller paths as the physical pad with fixed readings.
function controllerSheet() {
  const inputs = [
    ["双手握持", {}],
    ["按下 A", { 4: 1 }],
    ["拨动摇杆", { 0: -0.96, 1: 0.5, 3: 0.76 }],
    ["手柄俯视图", {}],
    ["按下方向键", { 16: 1, 19: 1 }],
    ["按下 B", { 5: 1, 13: 1 }],
    ["按下 X", { 6: 1 }],
    ["扣动右扳机", { 11: 1, 0: 1 }],
    ["按下 Y", { 7: 1, 19: 1 }],
    ["双摇杆", { 0: 0.88, 1: 0.6, 2: -0.8, 3: -0.5 }],
    ["扣动左扳机", { 5: 1, 10: 1 }],
    ["右摇杆", { 2: 0.88, 3: -0.97 }],
    ["方向左", { 18: 1, 15: 1 }],
    ["右肩键", { 9: 1 }],
    ["左摇杆", { 0: 0.8, 1: -0.9 }],
    ["中央键", { 20: 1 }],
  ];
  const width = 456,
    height = 454,
    cols = 4;
  surface.width = width * cols;
  surface.height = height * 4;
  inputs.forEach(([name, press], i) => {
    const x = (i % cols) * width,
      y = Math.floor(i / cols) * height;
    c.fillStyle = ["#d9eaff", "#eaeaff", "#ffebdb", "#e2f3ff", "#fbe6f0", "#fff1d4", "#e2e8f7", "#ffe4d8"][
      (i + Math.floor(i / 4)) % 8
    ];
    c.fillRect(x, y, width, height);
    Fuwa.selectCharacter(Fuwa.characters[Math.max(0, i - 3) % Fuwa.characters.length].id);
    const view = Fuwa.pad.view(Object.assign(Fuwa.pad.blank(), press), 0.35, x + width / 2, y + 24, 382);
    if (i < 4) {
      view.theta = view.headTheta = [0, 0.73, 1.42, 0.06][i];
      view.elevation = [0.37, 0.36, 0.26, 0.89][i];
      if (i === 3) {
        view.scale *= 0.83;
        view.y += 43;
      }
    }
    brush.draw(view);
    c.textAlign = "center";
    c.fillStyle = "#23365b";
    c.font = "bold 21px system-ui";
    c.fillText(name, x + width / 2, y + 426);
  });
}
// Front and rear checks include attachments that only show in profile.
function wardrobeSheet() {
  const hero = Fuwa.characters.find((c) => c.id === "phoebe") ?? FuwaCharacter;
  const cells = [
    [hero, 0, [], "原装"],
    [hero, 0, ["hat"], "摘下宽檐帽"],
    [hero, 1.52, ["hat"], "侧面"],
    [hero, 2.74, ["hat"], "斜后方"],
  ];
  for (const m of Fuwa.characters) {
    if (m === hero) continue;
    const keys = Object.keys(m.accessories ?? {});
    cells.push([
      m,
      m.id === "claude" || m.id === "qwen" ? 2.5 : m.id === "doro" ? -0.64 : -0.08,
      keys,
      m.name + " · 简装",
    ]);
  }
  const w = 391,
    h = 361;
  surface.width = 4 * w;
  surface.height = Math.ceil(cells.length / 4) * h;
  cells.forEach(([model, theta, off, label], i) => {
    const x = (i % 4) * w,
      y = Math.floor(i / 4) * h;
    const p = Fuwa.plush;
    Fuwa.selectCharacter(model.id);
    p.setWardrobe({ [model.id]: off });
    c.fillStyle =
      i < 4 ? "#fff1dc" : ["#e2f0ff", "#fff0f4", "#ebebfb", "#e6f7f4"][(i + Math.floor(i / 4)) % 4];
    c.fillRect(x, y, w, h);
    brush.draw({ pose: Fuwa.sample("idle", 0.35), theta, time: 0.35, x: x + w / 2, y: y + 21, scale: 1.4 });
    c.textAlign = "center";
    c.fillStyle = "#23365b";
    c.font = "bold 20px system-ui";
    c.fillText(label, x + w / 2, y + h - 22);
  });
  Fuwa.plush.setWardrobe({});
}

// README loops use the same live 3D renderer and action clocks as the app.
// Two passes across the viewport let each companion cross the loop boundary
// without resetting a visible walk cycle or stopping the train.
// Keep the README examples small and consistent. The character picker
// and --cast still include the entire installed roster.
const demoCast = ["deepseek", "gpt", "claude", "gemini", "qwen"];
let parade;
function recordTrain(frames) {
  const ids = demoCast;
  const size = 179,
    spacing = 122,
    gap = (size * spacing) / 100,
    step = (ids.length * gap) / frames;
  const options = Fuwa.prefs.normalize({ train: true, trainOrder: ids, character: ids[0], size, spacing });
  const leader = new Fuwa.Follower(options);
  const shots = Array.from({ length: frames }, () => []);
  const dx = 2840;
  Fuwa.selectCharacter(ids[0]);
  for (let k = -frames * 2; k < frames * 4; k++) {
    const n = k / 2;
    const x = dx - 121 + step * n;
    const y = 190 + 9 * Math.sin((n / frames) * 4 * Math.PI);
    leader.move(x, y);
    if (k % (frames * 2) === 142) leader.wheel(115);
    const lead = leader.advance(0.025, 8500, 405, size, false);
    const team = Fuwa.travel(leader, lead, 0.025, 8500, 405, false);
    if (k < 0 || k % 2) continue;
    for (const view of team) {
      const x = view.x - dx;
      if (x < -100 || x > 1124) continue;
      shots[n % frames].push({ ...view, x, pose: { ...view.pose } });
    }
  }
  return shots;
}
function trainFrame(i, frames) {
  parade ??= recordTrain(frames);
  surface.width = 832;
  surface.height = 194;
  c.scale(0.8125, 0.8125);
  c.fillStyle = "#e9f2ff";
  c.fillRect(0, 0, 1024, 239);
  c.fillStyle = "#d2e3fc";
  for (let x = 8; x < 1024; x += 24) for (let y = 11; y < 239; y += 24) c.fillRect(x, y, 2, 2);
  for (const v of parade[(i + 53) % frames]) {
    Fuwa.selectCharacter(v.character);
    // A three-quarter camera keeps the near eye in view along this straight track.
    brush.draw({ ...v, theta: v.theta - 0.58, headTheta: v.headTheta - 0.58 });
  }
}
// Use the live contact solver, including release and reattachment, so
// changing a mitten or a shoe can also be checked in the short README loop.
let chain;
function chainFrame(i) {
  const ids = demoCast;
  const size = 207;
  chain ??= new Fuwa.Follower(Fuwa.prefs.normalize({
    character: ids[0], trainOrder: ids, train: true, linkPaws: true, size,
  }));
  Fuwa.selectCharacter(ids[0]);
  let views;
  for (let j = i ? 0 : -100; j < 2; j++) {
    const mouse = 1640;
    chain.move(mouse, 235);
    if (i === 19 && j === 0) chain.wheel(115);
    const lead = chain.advance(0.025, 2400, 500, size, false);
    views = Fuwa.travel(chain, lead, 0.025, 2400, 500, false);
  }
  surface.width = 832;
  surface.height = 214;
  c.fillStyle = "#e7efff";
  c.fillRect(0, 0, surface.width, surface.height);
  c.scale(0.8125, 0.8125);
  c.translate(-655, -10);
  for (const v of views) {
    Fuwa.selectCharacter(v.character);
    brush.draw(v);
  }
}
function actionFrame(i, n) {
  surface.width = 840;
  surface.height = 179;
  c.scale(0.875, 0.875);
  const cast = [
    ["deepseek", "sleep", "#e2edff", 0.25],
    ["gpt", "wave", "#efeafe", 0.17],
    ["claude", "hug", "#ffeddf", 0.1],
    ["gemini", "dizzy", "#e9e8ff", 0.25],
    ["qwen", "cheer", "#def3f3", 0.86],
  ];
  cast.forEach(([id, act, color, start], j) => {
    const x = j * 192,
      u = (i / n + start) % 1;
    Fuwa.selectCharacter(id);
    c.fillStyle = color;
    c.fillRect(x, 0, 192, 204);
    const t = act === "sleep" ? u * 3.8 : act === "dizzy" ? u * 2.1 : (u * 4) % 2;
    const p = Fuwa.sample(act, t, { side: 1, dir: 1 });
    brush.draw({
      pose: p,
      act,
      time: t,
      scale: 0.675,
      x: x + 96,
      y: 45,
      theta: 0.11 * (j - 2),
      form: "plush",
    });
  });
}
function sixSevenFrame(i) {
  surface.width = 384;
  surface.height = 272;
  c.fillStyle = "#e5efff";
  c.fillRect(0, 0, surface.width, surface.height);
  Fuwa.selectCharacter("deepseek");
  // Six keystrokes, 150 ms apart. Start the actual clip on the final 7.
  const age = (i - 17) / 20;
  const act = age >= 0 && age < Fuwa.clips.sixseven[2] ? "sixseven" : "idle";
  const time = act === "sixseven" ? age : i / 20;
  brush.draw({ x: 192, y: 13, theta: 0, scale: 1.045, act, time, pose: Fuwa.sample(act, time) });
  c.font = "bold 17px system-ui";
  c.textAlign = "center";
  for (let j = 0; j < 6; j++) {
    const step = i - 2 - j * 3;
    const x = 192 + (Math.floor(j / 2) - 1) * 76 + (j % 2 ? 16 : -16);
    const y = step >= 0 && step < 2 ? 234 : 231;
    const hit = step >= 0 && age < 2.5;
    c.fillStyle = "#b9cdec";
    c.beginPath();
    c.roundRect(x - 14, 234, 28, 27, 7);
    c.fill();
    c.fillStyle = hit ? (j % 2 ? "#eb6247" : "#2580e8") : "#fff";
    c.beginPath();
    c.roundRect(x - 14, y, 28, 27, 7);
    c.fill();
    c.fillStyle = hit ? "#fff" : "#46658c";
    c.fillText(j % 2 ? "7" : "6", x, y + 20);
  }
}
let gamePickup;
function controllerFrame(i, n) {
  surface.width = 384;
  surface.height = 250;
  c.scale(384 / 458, 250 / 298);
  c.fillStyle = "#edeaff";
  c.fillRect(0, 0, 458, 298);
  gamePickup ??= new Fuwa.pad.Pickup();
  const a = Fuwa.pad.blank(),
    t = i / 20;
  if (i >= 3 && i <= 35) {
    a[0] = Math.cos(t * 6);
    a[1] = Math.sin(t * 6);
    a[4] = Number(i >= 12 && i < 20);
    a[6] = Number(i >= 22 && i <= 27);
    a[7] = Number(i >= 29);
  }
  const amount = gamePickup.automatic(a, t, false);
  Fuwa.selectCharacter("gemini");
  const v = Fuwa.pad.view(a, t, 229, 25, 286, false, amount);
  v.theta += 0.46 * Math.sin((i * Math.PI * 2) / n);
  v.elevation += 0.095 * (1 - Math.cos((i * Math.PI * 2) / n));
  v.headTheta = v.theta;
  brush.draw(v);
}

// Feed the keyboard the same current-switch snapshots as the desktop
// bridge. These are staged gestures, never a recording of real keystrokes.
let demoKeys;
function keyboardFrame(i, n) {
  surface.width = 384;
  surface.height = 250;
  c.scale(384 / 458, 250 / 298);
  c.fillStyle = "#fff0df";
  c.fillRect(0, 0, 458, 298);
  Fuwa.selectCharacter("claude");
  const t = i / 20;
  if (!demoKeys) demoKeys = new Fuwa.keyboard.Keys();
  const taps = [
    [4, "KeyF"], [12, "KeyU"], [20, "KeyW"], [28, "KeyA"], [36, "Space"],
    [45, "KeyW"], [45, "Space"], [56, "ArrowLeft"], [65, "ArrowRight"], [76, "Enter"],
  ];
  demoKeys.snapshot(taps.filter(([start]) => i >= start && i < start + 6).map(([, code]) => code), t);
  const state = demoKeys.sample(t, true, false);
  const camera = Math.sin((i * Math.PI * 2) / n);
  const v = Fuwa.keyboard.view(state, t, 232, 13, 284);
  v.theta += 0.25 * camera;
  v.headTheta = v.theta;
  v.elevation += 0.055 * camera;
  brush.draw(v);
}

// Reuse the live right-hand solver. The rings mark actual clicks, not
// positions estimated from a sprite or from the animated model bounds.
let demoCursor;
function pawFrame(i, n) {
  const id = "gpt", F = Fuwa;
  F.selectCharacter(id);
  const w = surface.width = 384, h = surface.height = 250, size = 157;
  c.fillStyle = "#f1edff";
  c.fillRect(0, 0, w, h);
  demoCursor ??= new F.Follower(F.prefs.normalize({ character: id, paw: true, hideArrow: true, size }));
  const phase = i / n;
  let focus;
  for (let j = i ? 0 : -52; j < 3; j++) {
    const u = phase + Math.max(j, 0) / (3 * n);
    const travel = F.clamp(1.55 * Math.cos((u - 0.08) * Math.PI * 2), -1, 1);
    const x = 170 - 94 * travel;
    const y = 189 + 12 * travel - 31 * (1 - travel * travel);
    demoCursor.move(x, y);
    if (j === 0 && (i === 4 || i === 48)) demoCursor.press(x, y, 0);
    if (j === 0 && (i === 10 || i === 54)) demoCursor.release();
    const lead = demoCursor.advance(1 / 60, w, h, size, false);
    focus = F.travel(demoCursor, lead, 1 / 60, w, h, false)[0];
  }
  for (const [x, y, click] of [[76, 201, 4], [264, 177, 48]]) {
    const age = (i + n - click) % n;
    const hit = age < 19;
    c.beginPath();
    c.arc(x, y, 17, 0, Math.PI * 2);
    c.fillStyle = hit ? "#7666db" : "#ffffffc9";
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = "#ab9ee9";
    c.stroke();
    if (hit) {
      c.beginPath();
      c.arc(x, y, 18 + age * 1.5, 0, Math.PI * 2);
      c.globalAlpha = 1 - age / 19;
      c.stroke();
      c.globalAlpha = 1;
    }
  }
  brush.draw(focus);
}

function studioFrame(i, n) {
  Fuwa.selectCharacter("deepseek");
  surface.width = 384;
  surface.height = 250;
  c.fillStyle = "#e4efff";
  c.fillRect(0, 0, 384, 250);
  const angle = i * 2 * Math.PI / n;
  const time = (i / n) * 3.6;
  const pose = Fuwa.sample("idle", time, { vx: Math.sin(angle), vy: Math.cos(angle), side: 1 });
  brush.draw({ act: "idle", x: 192, y: 25, scale: 0.99, theta: angle, time, pose },
    { bones: i >= 24 && i < 62 });
}

// The two panes sample exactly the same pointer path. Only the saved
// position mode differs. Use the application's real projection and props.
let positionPad, positionKeys;
function positionFrame(i, n) {
  surface.width = 832;
  surface.height = 216;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, surface.width, surface.height);
  const F = Fuwa, w = 414, h = 216, size = 146;
  const a = (i / n) * F.TAU, time = i / 20;
  const pointer = { x: 292 + 85 * Math.sin(a), y: 153 - 31 * Math.cos(a) };
  const prefs = F.prefs.normalize({ keyboardPlacement: { fixed: true, x: 0.0625, y: 0.5 } });
  positionPad ??= new F.pad.Pickup();
  positionKeys ??= new F.keyboard.Keys();
  const axes = F.pad.blank();
  axes[0] = Math.sin(a * 2);
  axes[1] = Math.cos(a * 2);
  axes[4 + Math.floor(i / 10) % 4] = i % 10 < 5 ? 1 : 0;
  const keys = ["KeyF", "KeyU", "KeyW", "KeyA", "Space"];
  positionKeys.snapshot(i % 10 < 7 ? [keys[Math.floor(i / 10) % keys.length]] : [], time);
  for (const [field, id, start, color] of [
    ["padPlacement", "gemini", 0, "#eeeaff"], ["keyboardPlacement", "claude", 418, "#fff0e3"],
  ]) {
    F.selectCharacter(id);
    c.save();
    c.translate(start, 0);
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#696ca526";
    for (let y = 12; y < h; y += 22)
      for (let x = 10; x < w; x += 22) c.fillRect(x, y, 1.55, 1.55);
    const pos = F.prefs.devicePosition(prefs[field], pointer, w, h, size);
    const actor = field === "padPlacement"
      ? F.pad.view(axes, time, pos.x, pos.y, size, false, positionPad.automatic(axes, time, true))
      : F.keyboard.view(positionKeys.sample(time, true, false), time, pos.x, pos.y, size);
    brush.draw(actor);
    c.translate(pointer.x, pointer.y);
    const arrow = new Path2D("M0 0 L3 23 L9 17 L14 26 L18 24 L13 15 L21 14 Z");
    c.lineWidth = 3.6;
    c.lineJoin = "round";
    c.strokeStyle = "#fff";
    c.stroke(arrow);
    c.fillStyle = "#203467";
    c.fill(arrow);
    c.restore();
  }
}

// Capture the real settings panel in a separate local WebView. Synthetic
// pointer events don't have an OS capture target. The same drag handlers
// still do all coordinate conversion, painting and preference updates.
function placementFrame(i, n, english) {
  const el = (id) => document.getElementById(id);
  const host = el("keyboardPlacement");
  const map = el("keyboardPlacementMap");
  if (i === 0) {
    Fuwa.controls.commit({
      character: "claude", language: english ? "en" : "zh-CN", night: false,
      keyboardPlacement: { fixed: true, x: 0.14, y: 0.24 },
    });
    el("settingsButton").click();
    el("inputsTab").click();
    for (const a of document.getAnimations()) a.finish();
    map.setPointerCapture = () => {};
    const cursor = document.createElement("canvas");
    cursor.width = cursor.height = 88;
    cursor.id = "sampleCursor";
    cursor.style.cssText = "width:44px;height:44px;position:absolute;pointer-events:none;z-index:3";
    map.append(cursor);
  }
  const box = host.getBoundingClientRect();
  const field = map.querySelector(".positionArea").getBoundingClientRect();
  const rect = map.getBoundingClientRect();
  const cursor = el("sampleCursor");
  const progress = (a, b) => {
    const t = Fuwa.unit((i - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const f = progress(9, 33) - progress(50, n - 7);
  const x = field.left + field.width * (0.14 + 0.72 * f) + 6;
  const y = field.top + field.height * (0.24 + 0.51 * f + 0.13 * Math.sin(2 * Math.PI * f)) + 2;
  const start = i === 9 || i === 50, stop = i === 33 || i === n - 7;
  const held = (i >= 9 && i < 33) || (i >= 50 && i < n - 7);
  if (start || held || stop) {
    const type = start ? "pointerdown" : stop ? "pointerup" : "pointermove";
    (start ? map.querySelector(".positionArea canvas") : map).dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerType: "mouse", pointerId: 1,
      isPrimary: true, button: 0, buttons: stop ? 0 : 1, clientX: x, clientY: y,
    }));
    if (stop && Math.abs(Fuwa.controls.prefs.keyboardPlacement.x - (i === 33 ? 0.86 : 0.14)) > 0.01)
      throw Error("Placement drag failed");
  }
  drawPointer(cursor, x - rect.left, y - rect.top, held);
  return [Math.floor(box.x - 10), Math.floor(box.y), Math.ceil(box.width + 20), Math.ceil(box.height)];
}

function drawPointer(cursor, x, y, held) {
  cursor.style.left = x - 15 + "px";
  cursor.style.top = y - 15 + "px";
  const pen = cursor.getContext("2d");
  pen.setTransform(2, 0, 0, 2, 28, 28);
  pen.clearRect(-14, -14, 44, 44);
  if (held) {
    pen.beginPath();
    pen.arc(0, 0, 11, 0, Math.PI * 2);
    pen.fillStyle = "#ffc36fb0";
    pen.fill();
  }
  const outline = new Path2D("M0 0 L3 21 L8 15 L13 24 L17 22 L12 13 L19 12 Z");
  pen.strokeStyle = "white";
  pen.lineWidth = 3.2;
  pen.lineJoin = "round";
  pen.stroke(outline);
  pen.fillStyle = "#343656";
  pen.fill(outline);
}

// Reuse the native editor and a synthetic desktop. No display capture,
// keyboard state or real application content is needed for the README.
function desktopFrame(i, n, english) {
  const el = id => document.getElementById(id);
  const editor = el("positionEditor"), token = el("positionToken");
  if (!i) {
    window.chrome = { webview: { postMessage() {} } };
    editor.style.backgroundImage =
      "radial-gradient(ellipse 76% 67% at 105% 117%, #8bade6 99.6%, transparent 100%)," +
      "radial-gradient(ellipse 99% 90% at 7% 143%, #b3c9ff 99.6%, transparent 100%)," +
      "radial-gradient(circle at 81% 39%, #fff5db 0 6%, transparent 6.2%)," +
      "linear-gradient(150deg, #d3e5ff, #edf0ff 55%, #ffedd9)";
    desktopEditStart({ character: "deepseek", size: 130, petPlacement: { x: 0.15, y: 0.79 } },
      "pet", english ? "en" : "zh-CN");
    editor.setPointerCapture = () => {};
    const cursor = document.createElement("canvas");
    cursor.id = "sampleCursor";
    cursor.width = cursor.height = 88;
    cursor.style.cssText = "width:44px;height:44px;position:absolute;pointer-events:none;z-index:3";
    editor.append(cursor);
  }
  const f = t => {
    const a = Fuwa.unit(t);
    return a * a * (3 - 2 * a);
  };
  const progress = f((i - 8) / 26) - f((i - 49) / (n - 57));
  const b = Fuwa.prefs.deviceBounds(innerWidth, innerHeight, 130);
  const x = b.left + b.width * (0.15 + 0.70 * progress) + 23;
  const y = b.top + b.height * (0.79 + 0.10 * progress - 0.43 * Math.sin(Math.PI * progress)) + 26;
  const start = i === 8 || i === 49, end = i === 34 || i === n - 8;
  const held = (i >= 8 && i < 34) || (i >= 49 && i < n - 8);
  if (start || held || end) {
    (start ? token : editor).dispatchEvent(new PointerEvent(start ? "pointerdown" : end ? "pointerup" : "pointermove", {
      bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, pointerType: "mouse",
      button: 0, buttons: held ? 1 : 0, clientX: x, clientY: y,
    }));
    if (end && Math.abs(parseFloat(token.style.left) - (x - 23)) > 2)
      throw Error("Desktop placement drag failed");
  }
  drawPointer(el("sampleCursor"), x, y, held);
  return [0, 0, innerWidth, innerHeight];
}
