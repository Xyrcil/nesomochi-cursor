(function (F) {
  "use strict";
  const $ = (id) => document.getElementById(id),
    root = document.documentElement;
  const world = $("world"),
    ctx = world.getContext("2d");
  const { t: T, nameOf } = F.i18n;
  let model, paint;
  const cars = new F.Carriages();
  const pickup = new F.pad.Pickup();
  const detected = $("detectedPad");
  function resumePointer() {
    if (detected.hidden) return;
    detected.hidden = true;
    intro.hidden = tracking || !!shot || game() || isStudio();
  }
  function interruptPad() {
    if (mode !== "live" || !prefs.detectPad) return;
    pickup.automatic(ui.physicalPad(), now, motion.matches, true);
    resumePointer();
  }
  let previewRelay = new F.ActionRelay();
  const strip = $("strip"),
    dialog = $("guide");
  let previewPaused = false;
  const ui = F.controls,
    prefs = ui.prefs,
    blocked = () => previewPaused || dialog.open || ui.dialog.open;
  const game = () => mode === "game";
  let padAngle = 0,
    padElevation = 0;
  const intro = $("intro"),
    legend = $("legend"),
    slider = $("sizeInput"),
    scrub = $("scrub");
  const reduceQuery = matchMedia("(prefers-reduced-motion: reduce)"),
    motion = {
      get matches() {
        return reduceQuery.matches || prefs.reduced;
      },
    },
    touch = matchMedia("(pointer: coarse)");
  const description = () =>
    F.prefs.trainActive(prefs)
      ? T("移动鼠标带队 · 滚动滚轮，大家依次翻滚")
      : prefs.paw && prefs.follow
        ? T("右前手的小圆点就是点击位置")
        : !prefs.follow
          ? T("位置已固定 · 移动鼠标试试")
          : touch.matches
            ? T("滑动屏幕，让{pet}跟着你", { pet: nameOf(model) })
            : T("移动鼠标，让{pet}跟着你", { pet: nameOf(model) }) +
              (prefs.shortcuts && prefs.bindings.type === "letters" ? " · " + T("按字母键一起敲键") : "");
  const form = "plush";
  const roles = new Map();
  const liveLabel = world.getAttribute("aria-label");
  F.i18n.set(prefs.language);
  function worldLabel() {
    const label = isStudio()
      ? "拖动旋转视角，双击恢复正面。左右键逐帧查看，空格播放或暂停。"
      : game()
        ? prefs.device === "keyboard"
          ? "拖动查看键盘。按键或点击下方键帽，让人偶跟着敲键。"
          : "拖动查看手柄。WASD 和 IJKL 控制双摇杆，Z X C V 对应四个面键。"
        : liveLabel;
    world.setAttribute("aria-label", T(label));
  }
  const previewAngle = {
    walk: -0.76,
    run: 0.72,
    tap: -0.23,
    roll: 1.12,
    sit: -0.4,
    sleep: -0.53,
    think: 0.18,
  };
  const { clips, clamp } = F;
  let shot = null,
    typingSide = 1;
  let width = 1,
    height = 1,
    dpr = 1,
    now = 0,
    last = 0,
    act = "idle",
    displayed = "",
    elapsed = 0,
    rate = 1;
  let mode = "live",
    tracking = false,
    bones = false,
    running = true,
    manual = false,
    sizing = false,
    activePointer = null;
  let follow = new F.Follower(prefs),
    drawId = 0,
    inset = 0,
    gridInk = "",
    failed = false;
  const setPressed = (node, b) => node.setAttribute("aria-pressed", String(b));
  const icon = (node, key) => node.querySelector("use").setAttribute("href", "#" + key);
  const speedSteps = [1, 0.5, 0.25];
  const items = {},
    directions = [];
  let elevation = 0,
    angle = 0,
    wanted = 0,
    turning = false,
    grid = false,
    drag = null;
  const views = [
    [-135, "左后", "↖"],
    [180, "后", "↑"],
    [135, "右后", "↗"],
    [-90, "左", "←"],
    [null, "环绕", "⟳"],
    [90, "右", "→"],
    [-45, "左前", "↙"],
    [0, "前", "↓"],
    [45, "右前", "↘"],
  ];
  const viewsInOrder = [7, 8, 5, 2, 1, 0, 3, 6].map((i) => views[i]);
  const radians = (deg) => (deg * Math.PI) / 180;
  const turns = document.querySelector(".turns");
  const isStudio = () => mode === "studio";
  const poseAt = (key, t, theta) =>
    F.sample(key, t, {
      vx: Math.sin(theta),
      vy: Math.cos(theta),
      dir: Math.sin(theta) < 0 ? -1 : 1,
      side: key === "type" ? typingSide : -1,
    });
  const frame = (act, t, z, x, y, theta = 0, pitch = 0) => ({
    pose: poseAt(act, t, theta),
    scale: z,
    x,
    y,
    time: t,
    theta,
    form,
    elevation: pitch,
  });
  function updateDirections() {
    for (const [v, button] of directions) {
      setPressed(
        button,
        !grid && (v === null ? turning : !turning && Math.abs(F.wrap(wanted - radians(v))) < 0.065),
      );
    }
    setPressed($("all"), grid);
    $("orbitHelp").hidden = !isStudio() || grid;
    world.classList.toggle("grid", grid && isStudio());
    world.classList.toggle("spin", !grid && isStudio());
    requestDraw();
  }
  function chooseAngle(deg) {
    grid = false;
    elevation = 0;
    turning = deg === null;
    if (!turning) wanted = radians(deg);
    if (motion.matches) angle = wanted;
    updateDirections();
  }
  function chooseCharacter(character) {
    model = F.selectCharacter(character.id);
    paint = F.painter(ctx);
    root.dataset.character = model.id;
    cars.clear();
    document.title = "NesoMochi Cursor · " + nameOf(model);
    for (const [id, button] of roles) setPressed(button, id === model.id);
    revealCharacter();
    for (const key in items) {
      const tile = items[key].firstChild,
        c = tile.getContext("2d");
      c.clearRect(0, 0, tile.width, tile.height);
      F.painter(c).draw(
        F.prefs.decorate(
          { ...frame(key, clips[key][3], 0.72, 108, 36, previewAngle[key] ?? 0), act: key },
          prefs,
        ),
        { shadow: false },
      );
    }
    intro.hidden = game() || isStudio();
    // Keep the clip, angle and paused frame when comparing characters.
    releaseTracking();
    displayed = "";
    setAct(act);
    setBones(bones);
    if (!manual) intro.lastElementChild.textContent = description();
    updatePalette();
    requestDraw();
  }
  function updatePalette() {
    const style = getComputedStyle(root);
    gridInk = style.getPropertyValue("--sub");
    document.querySelector("meta[name=theme-color]").content = style.getPropertyValue("--sky").trim();
  }
  function portrait(character) {
    const icon = roles.get(character.id).firstChild;
    const c = icon.getContext("2d");
    c.clearRect(0, 0, icon.width, icon.height);
    F.painter(c).draw(frame("idle", 0.45, 0.607, 78, 15, 0.12), { shadow: false });
  }
  function revealCharacter() {
    const list = $("characters"), button = roles.get(model.id);
    if (!button || list.scrollWidth <= list.clientWidth + 1) return;
    const r = button.getBoundingClientRect(), b = list.getBoundingClientRect();
    if (r.left < b.left || r.right > b.right)
      list.scrollLeft += r.left - b.left - (b.width - r.width) / 2;
  }
  function makeCharacters() {
    const list = $("characters");
    list.addEventListener("wheel", (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX) ||
          list.scrollWidth <= list.clientWidth + 1) return;
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? list.clientWidth : 1);
      if (delta < 0 ? list.scrollLeft < 1 : list.scrollLeft + list.clientWidth >= list.scrollWidth - 1) return;
      e.preventDefault();
      list.scrollLeft += delta;
    }, { passive: false });
    F.plush.setWardrobe(prefs.wardrobe);
    for (const character of F.characters) {
      const b = document.createElement("button"),
        icon = document.createElement("canvas"),
        label = document.createElement("span"),
        tag = document.createElement("small");
      b.type = "button";
      b.dataset.character = character.id;
      icon.width = icon.height = 156;
      icon.setAttribute("aria-hidden", "true");
      label.append(document.createTextNode(""), tag);
      b.append(icon);
      if (F.characters.length > 1 && (character.shortName || character.shortNameEn)) {
        const short = document.createElement("span");
        short.className = "alias";
        b.append(short);
      }
      b.append(label);
      roles.set(character.id, b);
      $("characters").append(b);
      F.selectCharacter(character.id);
      portrait(character);
      b.onclick = () => {
        if (model.id !== character.id) ui.commit({ character: character.id });
      };
    }
    chooseCharacter(F.characters.find((c) => c.id === prefs.character));
  }
  function refreshLanguage() {
    document.title = "NesoMochi Cursor · " + nameOf(model);
    for (const c of F.characters) {
      const button = roles.get(c.id),
        label = button.lastElementChild;
      const full = nameOf(c);
      button.setAttribute("aria-label", full);
      button.title = full === c.theme ? full : full + " · " + c.theme;
      label.firstChild.nodeValue = full;
      label.lastElementChild.textContent = full === c.theme ? "" : c.theme;
      const alias = button.querySelector(".alias");
      if (alias) {
        const compact = F.i18n.language === "en" ? c.shortNameEn : c.shortName;
        alias.textContent = compact || full;
      }
    }
    for (const [i, [deg, button]] of directions.entries()) {
      button.title = deg === null ? T("自动环绕") : T("朝{side}", { side: T(views[i][1]) });
      button.setAttribute("aria-label", button.title);
    }
    const selected = displayed || act;
    displayed = "";
    setAct(selected);
    worldLabel();
    $("go").setAttribute("aria-label", running ? T("暂停") : T("播放"));
    $("theme").setAttribute("aria-label", prefs.night ? T("切换浅色背景") : T("切换深色背景"));
    requestDraw();
  }
  function makeCompass() {
    for (const [deg, , arrow] of views) {
      const button = document.createElement("button");
      if (deg === null) button.innerHTML = '<svg aria-hidden="true"><use href="#orbit"/></svg>';
      else button.textContent = arrow;
      button.onclick = () => chooseAngle(deg);
      directions.push([deg, button]);
      $("compass").append(button);
    }
    $("all").onclick = () => {
      grid = !grid;
      turning = false;
      wanted = angle;
      updateDirections();
    };
    updateDirections();
  }
  function layout() {
    const available = width - inset;
    const usable = height - (bones && inset ? 27 : 0);
    const cols = available < usable * 0.92 ? 2 : 4;
    return { left: inset, w: available / cols, h: usable / (8 / cols), cols };
  }
  function renderGrid() {
    const { left, w, h, cols } = layout();
    const size = Math.min(w * 0.81, (h - 20) * 0.89, 246);
    ctx.font = "600 12px system-ui";
    ctx.textAlign = "center";
    ctx.fillStyle = gridInk;
    viewsInOrder.forEach(([deg, name, arrow], i) => {
      const x = left + ((i % cols) + 0.5) * w,
        y = h * (0.5 + Math.floor(i / cols));
      const v = frame(act, elapsed, size / 240, x, y - size * 0.46 - 9, radians(deg));
      paint.draw(F.prefs.decorate({ ...v, act }, prefs), { bones });
      ctx.fillText(arrow + "  " + T(name), x, y + Math.min(h * 0.5 - 4, size * 0.51 + 9));
    });
  }

  function updateBrowse() {
    const end = strip.scrollWidth - strip.clientWidth;
    const back = $("prevActions"),
      next = $("moreActions");
    back.hidden = next.hidden = end <= 2;
    back.disabled = strip.scrollLeft < 1;
    next.disabled = strip.scrollLeft >= end - 1;
  }
  function browse(side) {
    strip.scrollBy({
      left: side * strip.clientWidth * 0.82,
      behavior: motion.matches ? "instant" : "smooth",
    });
  }
  $("prevActions").onclick = () => browse(-1);
  $("moreActions").onclick = () => browse(1);
  strip.addEventListener("scroll", updateBrowse, { passive: true });

  function makeButtons() {
    for (const [key, [name, gesture]] of Object.entries(clips)) {
      const button = document.createElement("button"),
        canvas = document.createElement("canvas"),
        caption = document.createElement("small");
      button.type = "button";
      caption.textContent = T(gesture);
      button.append(canvas, document.createTextNode(name), caption);
      strip.append(button);
      canvas.width = 216;
      canvas.height = 216;
      canvas.setAttribute("aria-hidden", "true");

      items[key] = button;
      button.addEventListener("click", () => select(key));
      const entry = document.createElement("button"),
        title = document.createElement("strong"),
        label = document.createElement("span");
      title.textContent = name;
      title.append(document.createElement("kbd"));
      label.textContent = gesture;
      entry.append(title, label);
      entry.onclick = () => {
        dialog.close();
        if (game()) setMode("live");
        select(key);
      };
      $("guideActions").append(entry);
    }
  }
  function refreshBindings() {
    const guide = $("guideActions").children;
    const gestures = { left: "按下左键", right: "按下右键", middle: "按下中键", double: "双击" };
    const mapped = {};
    for (const [button, action] of Object.entries(prefs.mouse))
      (mapped[action] ??= []).unshift(T(gestures[button]));
    let i = 0;
    for (const [key, [name, original]] of Object.entries(clips)) {
      const value = prefs.shortcuts ? prefs.bindings[key] : "";
      const shortcut = value ? F.prefs.keyName(value) : "";
      const entry = guide[i++],
        button = items[key];
      const gesture =
        mapped[key]?.join(T("或")) ||
        ((key === "sixseven" && !prefs.shortcuts) || ["tap", "wave", "cheer"].includes(key)
          ? T("点击预览")
          : key === "type"
            ? shortcut === "A–Z"
              ? T("按字母键")
              : shortcut
                ? T("按 {key}", { key: shortcut })
                : T("点击预览")
            : T(original));
      button.childNodes[1].nodeValue = T(name);
      entry.firstChild.firstChild.nodeValue = T(name);
      button.lastChild.textContent = mapped[key]?.[0] ?? gesture;
      button.title = gesture;
      button.setAttribute("aria-label", T(name) + " · " + gesture);
      if (value) {
        button.dataset.key = shortcut;
        const list =
          value === "letters"
            ? [..."abcdefghijklmnopqrstuvwxyz"].filter((k) => F.prefs.actionFor(prefs, k) === key)
            : [F.prefs.keyName(value, true)];
        button.setAttribute("aria-keyshortcuts", list.join(" "));
      } else {
        delete button.dataset.key;
        button.removeAttribute("aria-keyshortcuts");
      }
      entry.querySelector("kbd").textContent = shortcut;
      entry.querySelector("kbd").hidden = !shortcut;
      entry.lastChild.textContent = gesture;
    }
    $("cue").textContent = items[displayed]?.title || "";
    if (model)
      intro.lastElementChild.textContent =
        manual && !sizing ? items[act].lastChild.textContent + " · " + T(clips[act][0]) : description();
    $("guideText").textContent = prefs.shortcuts
      ? T("点击动作循环预览。按键在主界面生效，拆解时可切换动作。")
      : T("动作快捷键已关闭，点击下方动作可循环预览。");
  }
  function resize() {
    width = world.clientWidth;
    height = world.clientHeight;
    dpr = Math.min(3, devicePixelRatio || 1);
    // The direction pad sits beside the stage on desktop and below it on touch layouts.
    inset =
      isStudio() && getComputedStyle(turns).display === "grid"
        ? turns.offsetLeft + turns.offsetWidth + 12
        : 0;
    const widthPx = Math.round(width * dpr),
      heightPx = Math.round(height * dpr);
    if (world.width !== widthPx || world.height !== heightPx) {
      world.width = widthPx;
      world.height = heightPx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (tracking) releaseTracking();
    revealCharacter();
    updateBrowse();
    requestDraw();
  }
  function setAct(key) {
    if (displayed === key) return;
    displayed = key;
    for (const k in items) setPressed(items[k], key === k);
    $("status").textContent = nameOf(model) + " · " + T(clips[key][0]);
    $("cue").textContent = items[key].title;
  }
  function setBones(show) {
    bones = show;
    setPressed($("skeleton"), bones);
    legend.hidden = !(bones && isStudio());
    legend.lastElementChild.hidden = !model.tail;
    requestDraw();
  }
  function setRunning(value) {
    running = value;
    icon($("go"), running ? "pause" : "play");
    $("go").setAttribute("aria-label", running ? T("暂停") : T("播放"));
    requestDraw();
  }
  function updateTime() {
    scrub.value = elapsed;
    $("clock").firstElementChild.textContent = elapsed.toFixed(2);
    $("clock").lastElementChild.textContent = " / " + clips[act][2].toFixed(2);
  }
  function releaseTracking() {
    previewRelay = new F.ActionRelay();
    deviceAt = null;
    world.classList.remove("noArrow", "relocatable", "relocating");
    for (const id of [activePointer, drag?.id]) {
      if (id != null && world.hasPointerCapture(id)) world.releasePointerCapture(id);
    }
    drag = null;
    activePointer = null;
    if (tracking || shot) {
      shot = null;
      follow.cancel();
      tracking = false;
      setAct(act);
      intro.hidden = isStudio() || game();
      requestDraw();
    }
  }
  function home() {
    releaseTracking();
    act = "idle";
    manual = sizing = false;
    elapsed = 0;
    setAct(act);
    intro.hidden = isStudio() || game();
    intro.lastElementChild.textContent = description();
    setRunning(!motion.matches);
  }
  function select(key) {
    interruptPad();
    releaseTracking();
    act = key;
    manual = true;
    sizing = false;
    intro.hidden = isStudio() || game();
    setAct(act);
    setRunning(!motion.matches);
    elapsed = motion.matches ? clips[key][3] : 0;
    scrub.max = clips[key][2];
    updateTime();
    intro.lastElementChild.textContent = items[key].lastChild.textContent + " · " + T(clips[key][0]);
    reveal(key);
  }
  function reveal(key) {
    const target = items[key].getBoundingClientRect(),
      rail = strip.getBoundingClientRect();
    if (target.left < rail.left + 16 || target.right > rail.right - 16)
      strip.scrollLeft += target.left + target.width / 2 - (rail.left + rail.width / 2);
  }
  function playKey(key) {
    interruptPad();
    if (isStudio()) {
      if (key === "type") typingSide *= -1;
      select(key);
      return;
    }
    // Coalesce rapid repeats into a single next tap so a paw always makes contact.
    if (key === "type" && shot?.key === "type" && shot.age < clips.type[3]) {
      shot.queued = true;
      return;
    }
    if (key === "type") typingSide *= -1;
    if (tracking) follow.cancel();
    else if (manual) home();
    if (!game() && shot?.key !== key) reveal(key);
    shot = { key, age: 0, queued: false };
    setAct(key);
    intro.hidden = true;
    requestDraw();
  }
  // Preview a clip on the live pose without replacing the pointer or its position.
  function applyShot(v, dt) {
    if (!shot) return;
    shot.age += dt;
    const { key, age, queued } = shot;
    const [, , duration, still] = clips[key];
    if (queued && age >= still) {
      typingSide *= -1;
      shot.queued = false;
      shot.age -= still;
    } else if (age >= duration) {
      shot = null;
      intro.hidden = tracking || game();
      setAct(v.act ?? act);
      return;
    }
    const pose = poseAt(key, motion.matches ? still : shot.age, v.theta);
    if (!motion.matches) {
      const w = F.unit(Math.min(shot.age, duration - shot.age) / 0.075);
      if (w < 1)
        for (const k in pose) {
          if (k !== "side" && k !== "roll") pose[k] = F.mix(v.pose[k], pose[k], w);
        }
    }
    v.pose = pose;
    v.act = key;
    v.preview = shot;
  }
  function setMode(m) {
    if (prefs.game !== (m === "game")) {
      ui.commit({ game: m === "game" });
      if (mode === m) return;
    }
    switchMode(m);
  }
  function switchMode(m) {
    if (mode === m && isStudio()) return;
    const chosen = displayed;
    releaseTracking();
    ui.clearPad();
    ui.syncDevice(false);
    mode = m;
    pickup.reset();
    resumePointer();
    $("controllerBar").hidden = !game();
    document.querySelector(".console").hidden = game();
    setPressed($("game"), game());
    root.classList.toggle("gaming", game());
    root.classList.toggle("editing", isStudio());
    setPressed($("live"), mode === "live");
    setPressed($("studio"), isStudio());
    document.querySelector(".size").hidden = isStudio();
    document.querySelector(".transport").hidden = !isStudio();
    turns.hidden = !isStudio();
    setBones(bones);
    worldLabel();
    resize();
    updateDirections();
    if (isStudio()) select(chosen);
    else if (game()) {
      intro.hidden = true;
      requestDraw();
    } else home();
  }
  // A placement drag is explicitly over a fixed device. Keep free-space
  // drags available for camera rotation and ordinary pointer gestures.
  let deviceAt = null;
  function nearDevice(e) {
    if (!deviceAt || !prefs[deviceAt.field].fixed || (game() && !ui.placementView)) return false;
    const r = world.getBoundingClientRect();
    return Math.abs(e.clientX - r.left - deviceAt.x) < deviceAt.size * 0.52 &&
      Math.abs(e.clientY - r.top - deviceAt.y) < deviceAt.size * 0.48;
  }
  function moveDevice(e) {
    const r = world.getBoundingClientRect();
    const limits = F.prefs.deviceBounds(width, height, drag.size);
    drag.point = { fixed: true, ...F.prefs.pointIn(limits, e.clientX - r.left - drag.dx, e.clientY - r.top - drag.dy) };
    requestDraw();
  }
  function exitPlacement() {
    drag = null;
    world.classList.remove("relocating", "relocatable");
    requestDraw();
  }
  function showDevice(v, field) {
    const size = v.scale * 240;
    const place = drag?.field === field ? drag.point : prefs[field];
    if (!game() || ui.placementView)
      Object.assign(v, F.prefs.devicePosition(place, tracking ? follow.pointer : null, width, height, size));
    else {
      v.x = width / 2;
      v.y = height / 2 - 105 * v.scale;
    }
    deviceAt = { field, x: v.x, y: v.y + 105 * v.scale, size };
    world.classList.remove("noArrow");
    ctx.save();
    if (!game()) ctx.globalAlpha = prefs.opacity / 100;
    paint.draw(F.prefs.decorate(v, prefs), { compact: !game() || ui.placementView, night: prefs.night });
    ctx.restore();
  }
  function move(e) {
    if (mode !== "live" || !e.isPrimary || blocked() || failed) return;
    const rect = world.getBoundingClientRect();
    if (!tracking) {
      tracking = true;
      intro.hidden = true;
      follow = new F.Follower(prefs);
    }
    const x = clamp(e.clientX - rect.left, 0, width),
      y = clamp(e.clientY - rect.top, 0, height);
    follow.move(x, y);
    requestDraw();
    return { x, y };
  }
  world.addEventListener("pointermove", (e) => {
    if (drag?.field && drag.id === e.pointerId) return moveDevice(e);
    world.classList.toggle("relocatable", nearDevice(e));
    if (drag?.id === e.pointerId && game()) {
      padAngle = F.wrap(drag.a + (e.clientX - drag.x) * 0.012);
      padElevation = clamp(drag.e + (drag.y - e.clientY) * 0.006, -0.36, 0.54);
      return;
    }
    if (drag?.id === e.pointerId && isStudio()) {
      angle = wanted = F.wrap(drag.a + (e.clientX - drag.x) * 0.012);
      elevation = clamp(drag.e + (drag.y - e.clientY) * 0.005, -0.33, 0.96);
      updateDirections();
      return;
    }
    if (e.pointerType === "mouse" && activePointer !== null && !e.buttons) {
      activePointer = null;
      follow.release();
    }
    move(e);
  });
  world.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary) return;
    world.focus({ preventScroll: true });
    if (e.button === 0 && nearDevice(e)) {
      const r = world.getBoundingClientRect();
      drag = { ...deviceAt, id: e.pointerId, point: prefs[deviceAt.field],
        dx: e.clientX - r.left - deviceAt.x, dy: e.clientY - r.top - deviceAt.y };
      world.setPointerCapture(e.pointerId);
      world.classList.add("relocating");
      e.preventDefault();
      return;
    }
    shot = null;
    if (game()) {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, a: padAngle, e: padElevation };
      world.setPointerCapture(e.pointerId);
      return;
    }
    if (isStudio()) {
      if (grid) {
        const { left, w, h, cols } = layout();
        const i = Math.floor(e.offsetY / h) * cols + Math.floor((e.offsetX - left) / w);
        if (e.offsetX >= left && viewsInOrder[i]) chooseAngle(viewsInOrder[i][0]);
      } else {
        turning = false;
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, e: elevation, a: angle };
        world.setPointerCapture(e.pointerId);
      }
      return;
    }
    interruptPad();
    const p = move(e);
    if (!p) return;
    activePointer = e.pointerId;
    world.setPointerCapture(e.pointerId);
    follow.press(p.x, p.y, e.button);
    e.preventDefault();
  });
  world.addEventListener("pointerup", (e) => {
    if (drag?.field && drag.id === e.pointerId) {
      moveDevice(e);
      ui.commit({ [drag.field]: drag.point });
      exitPlacement();
      return;
    }
    drag = null;
    if (e.pointerId !== activePointer) return;
    activePointer = null;
    follow.release();
    if (e.pointerType === "mouse" && !world.matches(":hover")) releaseTracking();
  });
  world.addEventListener("pointerleave", (e) => {
    if (tracking && !drag?.field && activePointer === null && e.pointerType === "mouse") releaseTracking();
  });
  world.addEventListener("lostpointercapture", (e) => {
    if (drag?.field && drag.id === e.pointerId) return exitPlacement();
    drag = null;
    if (e.pointerId === activePointer) releaseTracking();
  });
  world.addEventListener("pointercancel", () => {
    releaseTracking();
  });
  world.addEventListener("dblclick", () => {
    if (game()) $("centerPad").click();
    else if (isStudio() && !grid) chooseAngle(0);
  });
  world.addEventListener("contextmenu", (e) => {
    e.preventDefault();
  });
  world.addEventListener(
    "wheel",
    (e) => {
      if (mode !== "live" || e.ctrlKey) return;
      shot = null;
      interruptPad();
      move({ clientX: e.clientX, clientY: e.clientY, isPrimary: true });
      const pixels = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1;
      follow.wheel((Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * pixels);
      e.preventDefault();
    },
    { passive: false },
  );
  $("live").onclick = () => { interruptPad(); setMode("live"); };
  $("studio").onclick = () => setMode("studio");
  $("game").onclick = () => setMode("game");
  $("previewPosition").onclick = () => {
    releaseTracking();
    padAngle = padElevation = 0;
    ui.syncDevice(!ui.placementView);
    world.focus({ preventScroll: true });
    requestDraw();
  };
  $("centerPad").onclick = () => {
    padAngle = padElevation = 0;
    ui.clearPad();
    requestDraw();
  };
  $("skeleton").onclick = () => setBones(!bones);
  slider.oninput = () => {
    ui.commit({ size: +slider.value });
    if (!isStudio()) {
      home();
      manual = sizing = true;
    }
  };
  $("theme").onclick = () => ui.commit({ night: !prefs.night });
  function applyTheme(dark) {
    root.classList.toggle("night", dark);
    icon($("theme"), dark ? "sun" : "moon");
    setPressed($("theme"), dark);
    $("theme").setAttribute("aria-label", dark ? T("切换浅色背景") : T("切换深色背景"));
    updatePalette();
    requestDraw();
  }
  $("help").onclick = () => {
    releaseTracking();
    stopDraw();
    dialog.showModal();
  };
  $("close").onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target === dialog) {
      const b = dialog.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
        dialog.close();
    }
  };
  dialog.onclose = () => {
    last = 0;
    requestDraw();
  };
  $("go").onclick = () => setRunning(!running);
  $("speed").onclick = () => {
    rate = speedSteps[(speedSteps.indexOf(rate) + 1) % speedSteps.length];
    $("speed").textContent = rate + "×";
  };
  function seek(t) {
    elapsed = clamp(t, 0, clips[act][2]);
    setRunning(false);
    updateTime();
  }
  const step = (s) => seek(elapsed + s / 60);
  $("back").onclick = () => step(-1);
  $("next").onclick = () => step(1);
  scrub.oninput = () => seek(Number(scrub.value));
  // A pointer choice returns shortcuts to the stage. Tab and Enter keep native button focus.
  document.addEventListener("click", (e) => {
    if (e.detail > 0 && !blocked() && !failed && e.target.closest?.("button"))
      world.focus({ preventScroll: true });
  });
  // Action bindings are local to Play and Studio. Leave unassigned
  // chords, text editing, navigation and device input to their owners.
  document.addEventListener("keydown", (e) => {
    if (
      failed ||
      blocked() ||
      document.hidden ||
      e.defaultPrevented ||
      e.isComposing ||
      e.keyCode === 229 ||
      e.target.isContentEditable ||
      e.target.closest?.("input,textarea,select,[contenteditable],[role=textbox]")
    )
      return;
    const modified = e.altKey || e.ctrlKey || e.metaKey || e.shiftKey;
    if (!modified && e.key === "Escape") {
      if (drag?.field) {
        world.releasePointerCapture(drag.id);
        exitPlacement();
        return;
      }
      if (!detected.hidden) {
        interruptPad();
        requestDraw();
        return;
      }
      setMode("live");
      return;
    }
    if (game() || activePointer !== null || drag || e.target.closest?.("button,a,summary")) return;
    if (prefs.shortcuts && shot?.key === "sixseven" && !modified &&
        ["Digit6", "Digit7"].includes(ui.switchCode(e))) {
      e.preventDefault();
      return;
    }
    if (ui.numberPress(e)) {
      e.preventDefault();
      playKey("sixseven");
      return;
    }
    if (!modified && isStudio() && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
      step(e.key === "ArrowLeft" ? -1 : 1);
      e.preventDefault();
      return;
    }
    if (!prefs.shortcuts && !isStudio()) return;
    if (!modified && e.key === " ") {
      if (!e.repeat) isStudio() ? setRunning(!running) : playKey("cheer");
      e.preventDefault();
      return;
    }
    const key = F.prefs.actionFor(prefs, F.prefs.shortcutOf(e));
    if (!key) return;
    e.preventDefault();
    if (e.repeat && (isStudio() || key !== "type")) return;
    if (key === "type") ui.typeKey(e);
    playKey(key);
  });
  window.addEventListener("gamepadconnected", requestDraw);
  window.addEventListener("gamepaddisconnected", requestDraw);
  window.addEventListener("blur", () => {
    releaseTracking();
    // The native overlay now owns the live interaction. Don't keep the
    // large studio mesh repainting behind another app as well.
    if (ui.native) {
      previewPaused = true;
      stopDraw();
    }
  });
  window.addEventListener("focus", () => {
    if (!previewPaused) return;
    previewPaused = false;
    requestDraw();
  });
  document.addEventListener("visibilitychange", () => {
    last = 0;
    if (document.hidden) {
      releaseTracking();
      stopDraw();
    } else requestDraw();
  });
  function stopDraw() {
    if (drawId) cancelAnimationFrame(drawId);
    drawId = last = 0;
  }
  function requestDraw() {
    if (!drawId && !blocked() && !document.hidden && !failed) drawId = requestAnimationFrame(tick);
  }
  let deadline = 0, lastRate = 0;
  function tick(stamp) {
    drawId = 0;
    if (blocked() || document.hidden || failed) return;
    const orbit = isStudio() && !grid && turning;
    const physical = mode === "live" && prefs.detectPad ? ui.physicalPad() : null;
    const autoAmount = mode === "live" && prefs.detectPad
      ? pickup.automatic(physical, stamp / 1000, motion.matches, activePointer !== null)
      : 0;
    if (!autoAmount) resumePointer();
    // A paused comparison has no reason to repaint between user actions.
    const active =
      physical ||
      game() ||
      shot ||
      tracking ||
      running ||
      orbit ||
      (isStudio() && Math.abs(F.wrap(wanted - angle)) > 0.0003);
    if (active) requestDraw();
    // Keep the fractional phase across refreshes (e.g. 90 FPS on 120 Hz).
    // The display supplies the upper bound. Never replay a backlog of frames.
    const idle = !game() && !autoAmount && !tracking && !shot && !drag && running &&
      ((!isStudio() && act === "idle") || (isStudio() && grid));
    const rateLimit = idle ? 30 : prefs.fps || 120;
    const period = 1000 / rateLimit;
    if (last && active && lastRate === rateLimit && stamp < deadline - 0.65) return;
    if (!last || lastRate !== rateLimit || stamp - deadline > period) deadline = stamp;
    deadline += period;
    lastRate = rateLimit;
    const dt = last ? Math.min(0.08, (stamp - last) / 1000) : 1 / 60;
    last = active ? stamp : 0;
    now += dt;
    ctx.clearRect(0, 0, width, height);
    const keyboardMode = game() && prefs.device === "keyboard";
    const board = isStudio() ? null : ui.sampleKeys(now, keyboardMode || drag?.field === "keyboardPlacement", motion.matches);
    const showKeys = board && mode === "live" && !autoAmount && !manual &&
      (!shot || shot.key === "type") && activePointer === null &&
      (!F.prefs.trainActive(prefs) || prefs.keyboardPlacement.fixed);
    if (board && !keyboardMode) requestDraw();
    if (game() || autoAmount || showKeys || drag?.field) {
      const keyboard = keyboardMode || showKeys || drag?.field === "keyboardPlacement";
      const field = keyboard ? "keyboardPlacement" : "padPlacement";
      // Inspect each prop up close by default, independently of the
      // saved desktop position. Position preview uses the real pet size.
      const size = game() && !ui.placementView
        ? Math.max(20, Math.min(height * 0.9, width * 0.72, 586))
        : Math.min(prefs.size, width * 0.72, height * 0.8);
      let v;
      if (keyboard) {
        v = F.keyboard.view(board, now, width / 2, 0, size, motion.matches);
        if (keyboardMode && shot?.key === "sixseven") {
          applyShot(v, dt);
          F.plush.faceNumbers(v);
        } else if (showKeys) {
          if (shot) {
            applyShot(v, dt);
            if (!v.pose.board) F.keyboard.apply(v, board, motion.matches);
          }
          setAct("type");
          intro.hidden = true;
        }
      } else {
        const raw = autoAmount ? physical : ui.samplePad();
        const amount = autoAmount || pickup.amount(raw, stamp / 1000, prefs.autoPad, motion.matches);
        v = F.pad.view(raw, now, width / 2, 0, size, motion.matches, amount);
      }
      if (autoAmount) {
        intro.hidden = true;
        detected.hidden = false;
        world.classList.remove("noArrow");
      } else if (game()) {
        v.theta += padAngle;
        v.headTheta += padAngle;
        v.elevation += padElevation;
      }
      v.scale *= 1 - 0.122 * F.unit((v.elevation - 0.51) / 0.38);
      showDevice(v, field);
      return;
    }
    if (deviceAt) {
      deviceAt = null;
      world.classList.remove("relocatable");
      intro.hidden = tracking || !!shot || isStudio();
      if (!tracking) setAct(shot?.key ?? act);
    }
    if (tracking) {
      const size = Math.min(+slider.value, width * 0.74, height * 0.86);
      const v = follow.advance(dt, width, height, size, motion.matches, form);
      applyShot(v, dt);
      F.keyboard.follow(v, board, motion.matches);
      setAct(v.act);
      ctx.save();
      ctx.globalAlpha = F.prefs.visibility(prefs, {
        idle: shot ? 0 : follow.idle,
      });
      const team = F.travel(follow, v, dt, width, height, motion.matches);
      world.classList.toggle("noArrow", Boolean(v.paw && prefs.hideArrow && ctx.globalAlpha >= 0.7));
      if (team.length > 1) cars.draw(team, now, prefs, ctx.globalAlpha, dpr, ctx, bones);
      else paint.draw(F.prefs.decorate(v, prefs), { bones, compact: true, night: prefs.night });
      ctx.restore();
    } else {
      if (running && (isStudio() || !motion.matches)) {
        elapsed = (elapsed + dt * (isStudio() ? rate : 1)) % clips[act][2];
        if (isStudio()) updateTime();
      }
      if (orbit) wanted = angle = F.wrap(angle + dt * 1.24);
      else angle = F.wrap(angle + F.wrap(wanted - angle) * F.smooth(20, dt));
      if (isStudio() && grid) {
        renderGrid();
        return;
      }
      // Leave a band for the hint/legend; tracking hides the hint entirely.
      const band = isStudio() ? (bones && inset ? 28 : 0) : 38;
      const available = height - band;
      let size = Math.min(available * 0.8, width * 0.76, 446);
      if (!isStudio() && sizing) size = Math.min(+slider.value, size);
      const x = Math.max(width * 0.5, inset + size * 0.57),
        y = available * 0.52 - size * 0.435;
      const theta = isStudio() ? angle : manual ? (previewAngle[act] ?? 0) : -0.07;
      const v = frame(act, elapsed, size / 240, x, y, theta, isStudio() ? elevation : 0);
      applyShot(v, dt);
      v.act ??= act;
      F.keyboard.follow(v, board, motion.matches);
      if (!prefs.follow && !isStudio() && !manual) {
        const pinned = Math.min(prefs.size, size);
        Object.assign(v, F.prefs.anchor(prefs, width, available, pinned), { scale: pinned / 240 });
      }
      ctx.save();
      if (!isStudio()) ctx.globalAlpha = prefs.opacity / 100;
      if (F.prefs.trainActive(prefs) && !isStudio()) {
        // While the pointer is outside the stage, give every selected
        // character a seat in the preview instead of stacking at (0,0).
        const n = prefs.trainOrder.length;
        const linked = prefs.linkPaws;
        const cols = linked ? n : Math.min(n, Math.max(2, Math.ceil(Math.sqrt((n * width) / Math.max(1, available)))));
        const rows = Math.ceil(n / cols);
        const spacing = linked ? F.plush.chainSpacing : prefs.spacing / 100;
        const size = Math.max(
          12,
          Math.min(prefs.size, width / (cols * spacing + (linked ? 0.48 : 0.2)), available / (rows + 0.1)),
        );
        const performing = shot || manual ? { ...v, act: v.act ?? act } : null;
        const cues = motion.matches ? Array(n).fill(performing) : previewRelay.advance(now, n, performing);
        const team = prefs.trainOrder.map((character, i) => {
          const row = Math.floor(i / cols),
            count = Math.min(n - row * cols, cols);
          const column = linked ? count - i - 1 : i % cols;
          const x = width / 2 + (column - (count - 1) / 2) * size * spacing;
          const y = available * 0.5 + (row - (rows - 1) / 2) * size - size * 0.435;
          const offset = motion.matches ? 0 : 0.21 * i;
          const seat = cues[i] ?? frame("idle", elapsed + offset, size / 240, x, y, 0);
          const view = { ...seat, x, y, scale: size / 240, act: seat.act ?? "idle", character };
          if (linked) {
            view.theta = Math.PI / 2;
            view.headTheta = 1.14;
            view.aim = F.contact(view.pose, view.theta);
          }
          return view;
        });
        if (linked) F.plush.attachTrain(previewRelay, team, width, available, dt, motion.matches);
        cars.draw(team, now, prefs, ctx.globalAlpha, dpr, ctx, bones);
      } else paint.draw(F.prefs.decorate({ ...v, act: v.act ?? act }, prefs), { bones });
      ctx.restore();
    }
  }
  function unavailable(text) {
    failed = true;
    stopDraw();
    $("failure").hidden = false;
    $("failure").querySelector("p").textContent = text;
    $("retry").onclick = () => location.reload();
    for (const node of document.querySelectorAll(
      "nav,#help,.console,#world,#characters,#intro,.turns,#legend",
    ))
      node.hidden = true;
  }
  try {
    if (!ctx || !F.plush?.init())
      return unavailable(T("此页面需要 WebGL 2。请开启浏览器的图形加速，或用支持 WebGL 2 的浏览器打开。"));
    makeButtons();
    makeCharacters();
    makeCompass();
    home();
    resize();
    new ResizeObserver(resize).observe(world);
    ui.start({
      time: () => now,
      draw: requestDraw,
      sixseven: () => playKey("sixseven"),
      portrait(id) {
        return roles.get(id).firstChild;
      },
      apply(changes) {
        if (changes.includes("language")) refreshLanguage();
        if (changes.includes("keyboardPlacement") || changes.includes("padPlacement")) ui.syncDevice();
        if (changes.some((key) => ["device", "detectPad", "autoPad"].includes(key))) {
          pickup.reset();
          resumePointer();
        }
        if (changes.includes("device")) {
          if (game()) releaseTracking();
          padAngle = padElevation = 0;
          ui.clearPad();
          ui.syncDevice(false);
          worldLabel();
          resize();
        }
        if (changes.includes("size")) {
          slider.value = prefs.size;
          $("px").textContent = prefs.size + " px";
        }
        if (changes.includes("night")) applyTheme(prefs.night);
        if (changes.includes("wardrobe")) {
          const updated = F.characters.filter((c) =>
            Object.keys(c.accessories || {}).some(
              (key) => F.plush.wearing(c.id, key) === !!prefs.wardrobe[c.id]?.includes(key),
            ),
          );
          F.plush.setWardrobe(prefs.wardrobe);
          for (const c of updated) {
            F.selectCharacter(c.id);
            portrait(c);
          }
        }
        if (prefs.character !== model.id || changes.includes("expressions") || changes.includes("wardrobe"))
          chooseCharacter(F.characters.find((c) => c.id === prefs.character));
        if (changes.includes("game") && prefs.game !== game()) switchMode(prefs.game ? "game" : "live");
        if (
          changes.some((k) => ["train", "trainOrder", "spacing", "linkPaws", "paw", "hideArrow", "follow", "petPlacement"].includes(k))
        ) {
          cars.clear();
          if (F.prefs.trainActive(prefs) && changes.includes("train") && mode !== "live") switchMode("live");
          releaseTracking();
          sizing = manual = false;
          if (model) intro.lastElementChild.textContent = description();
        }
        if (changes.includes("reduced")) setRunning(!motion.matches);
        if (
          changes.some((x) =>
            ["bindings", "mouse", "shortcuts", "follow", "character", "language"].includes(x),
          )
        )
          refreshBindings();
        requestDraw();
      },
      suspend() {
        releaseTracking();
        stopDraw();
        ui.clearPad();
      },
      resume() {
        last = 0;
        world.focus({ preventScroll: true });
        requestDraw();
      },
    });
    reduceQuery.addEventListener("change", () => setRunning(!motion.matches));
  } catch (error) {
    console.error(error);
    unavailable(T("模型加载失败。请检查本地文件是否齐全，或重新加载页面。"));
  }
})(globalThis.Fuwa);
