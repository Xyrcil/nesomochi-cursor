// Main-window settings and pad input. The browser owns only its local
// demo; the bundled page gets its preferences from the native tray host.
(function (F) {
  "use strict";
  const $ = (id) => document.getElementById(id),
    P = F.prefs,
    dialog = $("preferences");
  const { t: T, nameOf } = F.i18n;
  const channel = window.webkit?.messageHandlers?.fuwa || window.chrome?.webview;
  const storageKey = "nesomochi.preferences";
  let local,
    storageOK = true,
    loaded = !channel;
  if (!channel) {
    try {
      local = localStorage.getItem(storageKey);
    } catch {
      storageOK = false;
    }
  }
  const prefs = P.normalize(local, null, !channel);
  const requested = !channel && new URLSearchParams(location.search).get("lang");
  if (!local && ["zh-CN", "en"].includes(requested)) prefs.language = requested;
  const status = $("saveState"), desktopState = $("desktopState");
  const triggers = { left: "左键单击", right: "右键单击", middle: "按下中键", double: "左键双击" };
  const tabs = Array.from(dialog.querySelectorAll("[role=tab]"));
  let caps = {},
    chosen = "idle",
    activePanel = 0,
    capture = null,
    hooks,
    frameId = 0,
    previewSince = 0,
    restoreTimer = 0,
    nativePad = null;
  const rowMap = new Map(),
    keys = new Set();
  const hint = "点击键位后按单键或组合键。退格清除，Esc 取消。";
  const parse = (v) => (typeof v === "string" ? JSON.parse(v) : v);
  const send = (type, data = {}) => channel.postMessage(JSON.stringify({ type, ...data }));
  function saved(ok) {
    status.textContent = ok ? (channel ? T("已保存到桌面版") : T("已保存到此浏览器")) : T("本次更改暂未保存");
    status.classList.toggle("saved", ok);
    status.classList.toggle("warning", !ok);
  }
  function commit(delta) {
    if (!loaded) return;
    const next = P.normalize(prefs, delta, !channel);
    const changed = Object.keys(next).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(prefs[k]));
    if (!changed.length) return;
    Object.assign(prefs, next);
    if (changed.includes("language")) updateLanguage();
    if (channel) {
      status.textContent = T("正在保存");
      status.classList.remove("saved", "warning");
      send("save", { settings: next });
    } else {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
        storageOK = true;
      } catch {
        storageOK = false;
      }
      saved(storageOK);
    }
    hooks.apply(changed);
    sync();
  }
  const setPressed = (b, on) => b.setAttribute("aria-pressed", String(on));
  const make = (tag, text) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    return el;
  };
  function choice(values, label) {
    const el = make("select");
    el.setAttribute("aria-label", label);
    for (const [value, name] of Object.entries(values)) el.add(new Option(T(name), value));
    return el;
  }
  function renderPreview(time) {
    frameId = 0;
    if (!dialog.open || activePanel >= 2 || document.hidden) return;
    const general = activePanel === 0;
    const target = general ? $("samplePet") : $("sampleFace");
    const ctx = target.getContext("2d"),
      clip = general ? "idle" : chosen;
    const size = general ? 104 + prefs.size * 0.61 : 201;
    const { width: w, height: h } = target;
    const [, , duration, bookmark] = F.clips[clip];
    const elapsed = (time - previewSince) * 0.001;
    const t = general || prefs.reduced || elapsed > duration ? bookmark : Math.max(0, elapsed);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.globalAlpha = general ? prefs.opacity / 100 : 1;
    const pose = F.sample(clip, t, { side: 1, dir: 1 });
    const view = P.decorate(
      {
        act: clip,
        pose,
        scale: size / 240,
        time: t,
        theta: general ? -0.2 : clip === "roll" ? 0.98 : 0,
        x: w * 0.5,
        y: h * 0.5 - size * 0.413,
      },
      prefs,
    );
    F.painter(ctx).draw(view);
    ctx.restore();
    if (!general && elapsed <= duration && !prefs.reduced) frameId = requestAnimationFrame(renderPreview);
  }
  function showPreview(action = chosen, play = false) {
    chosen = action;
    if (!dialog.open) return;
    if (activePanel === 1) {
      for (const [id, r] of rowMap) r.row.classList.toggle("picked", id === chosen);
      $("selectedAct").textContent = T(F.clips[chosen][0]) + " · " + T(P.faces[prefs.expressions[chosen]]);
      $("resetBinding").disabled = prefs.bindings[chosen] === P.defaultBinding(chosen);
    }
    if (frameId) cancelAnimationFrame(frameId);
    previewSince = play ? performance.now() : -1e7;
    frameId = requestAnimationFrame(renderPreview);
  }
  function endCapture(message = T(hint)) {
    if (capture) {
      const el = rowMap.get(capture).key;
      el.classList.remove("listening");
      el.textContent = T(P.keyName(prefs.bindings[capture]));
    }
    capture = null;
    $("bindHint").textContent = message;
  }
  function bindKey(e) {
    if (!dialog.open || !capture) return;
    if (e.isComposing || e.keyCode === 229 || e.getModifierState?.("AltGraph")) return;
    if (e.key === "Tab") {
      endCapture();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) {
      rowMap.get(capture).key.textContent = P.modifierLabel(e) || T("请按键");
      return;
    }
    if (e.key === "Escape") {
      endCapture();
      return;
    }
    const clear = ["Backspace", "Delete"].includes(e.key);
    const value = clear ? "" : P.shortcutOf(e);
    if (!clear && !P.validKey(value)) {
      $("bindHint").textContent = value
        ? T("请避开系统常用快捷键，试试 Shift 加字母。")
        : T("请选择字母、数字或标点。空格和方向键已保留。");
      rowMap.get(capture).key.textContent = T("请按键");
      return;
    }
    rebind(capture, value);
  }
  function rebind(a, value) {
    const draft = { bindings: { ...prefs.bindings } };
    const other = P.assign(draft, a, value);
    endCapture(
      other
        ? T("{name}已改为「{key}」", { name: T(F.clips[other][0]), key: T(P.keyName(draft.bindings[other])) })
        : value
          ? T("已绑定 {key}，点试看观察效果。", { key: P.keyName(value) })
          : T("已清除此按键。"),
    );
    commit(draft);
    showPreview(a, true);
  }
  function makeRows() {
    $("bindings").replaceChildren();
    $("mouseFields").replaceChildren();
    rowMap.clear();
    for (const [id, [caption]] of Object.entries(F.clips)) {
      const title = T(caption);
      const row = make("div"),
        label = make("button"),
        name = make("span", title);
      const key = make("button"),
        face = choice(P.faces, T("{name}表情", { name: title }));
      label.className = "sampleAction";
      label.title = T("预览{name}", { name: title });
      label.append(name);
      key.className = "keyCell";
      key.setAttribute("aria-label", T("{name}快捷键", { name: title }));
      key.onclick = () => {
        const was = capture;
        endCapture();
        showPreview(id);
        if (was === id) return;
        capture = id;
        $("bindHint").textContent = T("按下新快捷键。已用的键会与当前动作互换。");
        key.textContent = T("请按键");
        key.classList.add("listening");
      };
      label.onclick = () => {
        endCapture();
        showPreview(id, true);
      };
      face.onchange = () => {
        endCapture();
        commit({ expressions: { ...prefs.expressions, [id]: face.value } });
        showPreview(id, true);
      };
      row.className = "bindEntry";
      row.append(label, key, face);
      rowMap.set(id, { row, face, key });
      $("bindings").append(row);
    }
    const values = Object.fromEntries(
      P.reactions.map((id) => [id, id === "none" ? T("不触发") : F.clips[id][0]]),
    );
    for (const [k, name] of Object.entries(triggers)) {
      const field = choice(values, T("{name}动作", { name: T(name) }));
      field.dataset.mouse = k;
      field.onchange = () => commit({ mouse: { ...prefs.mouse, [k]: field.value } });
      const label = make("label");
      label.append(make("span", T(name)), field);
      $("mouseFields").append(label);
    }
  }
  // The two entry points share the same controls and focus state.
  function showOutfit(open) {
    $("outfitButton").setAttribute("aria-expanded", String(open));
    $("outfitPanel").hidden = !open;
    const host = $("accessories");
    (open ? $("outfitPanel") : $("wardrobe")).append(host);
    if (open) host.firstElementChild?.focus({ preventScroll: true });
  }
  function syncWardrobe() {
    const current = globalThis.FuwaCharacter;
    const { id, accessories = {} } = current;
    const host = $("accessories");
    if (host.dataset.id !== id) {
      host.dataset.id = id;
      $("wearer").textContent = T("{name}的配饰", { name: nameOf(current) });
      host.replaceChildren();
      for (const [key, label] of Object.entries(accessories)) {
        const b = make("button", T(label));
        b.type = "button";
        b.dataset.piece = key;
        b.onclick = () => {
          const off = new Set(prefs.wardrobe[id]);
          if (off.has(key)) off.delete(key);
          else off.add(key);
          commit({ wardrobe: { ...prefs.wardrobe, [id]: [...off] } });
        };
        host.append(b);
      }
      $("outfitTitle").textContent = $("wearer").textContent;
      $("quickWardrobe").hidden = $("wardrobe").hidden = !host.childElementCount;
      if (!host.childElementCount && !$("outfitPanel").hidden) showOutfit(false);
    }
    for (const b of host.children) setPressed(b, F.plush.wearing(id, b.dataset.piece));
  }
  function syncTrain() {
    const { trainOrder: order } = prefs;
    const available = F.characters.length > 1;
    const enabled = P.trainActive(prefs);
    $("trainEnabled").checked = enabled;
    $("trainTab").hidden = !available;
    $("trainButton").hidden = !available;
    $("trainButton").classList.toggle("rolling", enabled);
    $("trainButton").lastElementChild.textContent = enabled ? T("列车") + " · " + order.length : T("开火车");
    $("trainNote").textContent = enabled
      ? T("首位带队，翻滚、轻点等动作依次传到队尾")
      : T("开启后恢复鼠标跟随并退出外设互动");
    $("linkPaws").disabled = !enabled;
    $("spacing").closest(".trainSpacing").hidden = prefs.linkPaws;
    $("gapValue").textContent = Math.round((prefs.size * prefs.spacing) / 100) + " px";
    $("trainCount").textContent = T("当前队伍") + " · " + order.length;
    if (!dialog.open || activePanel !== 3) return;
    const idMap = new Map(F.characters.map((c) => [c.id, c]));
    const pending = F.characters.filter((c) => !order.includes(c.id));
    $("joinHint").textContent = pending.length ? T("按选中顺序加入") : T("全员都在队伍里");
    const host = $("passengers"),
      station = $("station");
    const signature = JSON.stringify([F.i18n.language, order, prefs.wardrobe]);
    if (host.dataset.list === signature) return;
    host.dataset.list = signature;
    host.replaceChildren();
    station.replaceChildren();
    function reorder(list, message, focusId) {
      if (list.length < 2) {
        $("joinHint").textContent = T("至少保留两位，先加入一位新伙伴吧");
        return;
      }
      commit({ trainOrder: list, character: list[0] });
      $("joinHint").textContent = message;
      if (focusId) host.querySelector('[data-id="' + focusId + '"]')?.focus({ preventScroll: true });
    }
    function face(c, label) {
      const el = make("button");
      el.type = "button";
      el.dataset.id = c.id;
      el.title = label;
      el.setAttribute("aria-label", label);
      const src = hooks.portrait(c.id);
      const icon = make("canvas");
      icon.width = icon.height = 104;
      icon.getContext("2d").drawImage(src, 0, 0, 104, 104);
      el.append(icon, make("span", nameOf(c)));
      return el;
    }
    order.forEach((id, i) => {
      const car = make("div"),
        name = nameOf(idMap.get(id));
      const b = face(idMap.get(id), T("移出{name}", { name }));
      b.append(make("em", i ? String(i + 1) : T("车头")));
      b.onclick = () =>
        reorder(
          order.filter((v) => v !== id),
          T("{name} 已下车", { name }),
        );
      const buttons = make("div");
      for (const d of [-1, 1]) {
        const shift = make("button", d < 0 ? "‹" : "›");
        shift.type = "button";
        shift.title = T(d < 0 ? "{name}前移" : "{name}后移", { name });
        shift.setAttribute("aria-label", shift.title);
        shift.disabled = i + d < 0 || i + d >= order.length;
        shift.onclick = () => {
          const changed = order.slice();
          [changed[i], changed[i + d]] = [changed[i + d], id];
          reorder(changed, T("{name} 现在排在第 {position} 位", { name, position: i + d + 1 }), id);
        };
        buttons.append(shift);
      }
      b.onkeydown = (e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          buttons.children[Number(e.key === "ArrowRight")].click();
        }
      };
      car.append(b, buttons);
      host.append(car);
    });
    for (const c of pending) {
      const b = face(c, T("添加{name}", { name: nameOf(c) }));
      b.onclick = () => reorder([...order, c.id], T("{name} 已上车", { name: nameOf(c) }));
      station.append(b);
    }
  }
  const editors = [];
  let editing = null;
  function editDesktop(device, button) {
    if (!caps.desktopEdit || editing || !loaded) return;
    editing = button;
    button.setAttribute("aria-busy", "true");
    send("edit", { target: device });
  }
  function placementEditor(device, label) {
    const pet = device === "pet", name = device + "Placement", host = $(name);
    const desk = make("button"), panelTitle = make("div"), note = make("small");
    const ghost = make("span"), layout = make("div"), side = make("div"), grid = make("div");
    const align = make("span"), foot = make("small");
    const other = device === "keyboard" ? "padPlacement" : "keyboardPlacement";
    const line = make("div"), title = make("strong"), modes = make("div");
    const pointer = make("button"), fixed = make("button");
    const panel = make("div"), map = make("button"), area = make("span");
    const token = make("canvas"), caption = make("div"), hint = make("span"), output = make("span");
    line.className = "prefLine";
    title.id = name + "Title";
    modes.className = "optionSet";
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-labelledby", title.id);
    pointer.dataset.position = "pointer";
    fixed.dataset.position = "fixed";
    modes.append(pointer, fixed);
    panelTitle.append(title, note);
    desk.type = "button";
    desk.className = "desktopEdit";
    desk.onclick = () => editDesktop(device, desk);
    line.append(panelTitle, desk, modes);
    map.className = "deviceMap";
    map.id = name + "Map";
    map.type = pointer.type = fixed.type = "button";
    map.setAttribute("aria-describedby", name + "Caption");
    area.className = "positionArea";
    token.className = "mapPet";
    ghost.className = "mapGhost";
    ghost.setAttribute("aria-hidden", "true");
    token.setAttribute("aria-hidden", "true");
    area.append(ghost, token);
    map.append(area);
    caption.className = "mapCaption";
    caption.id = name + "Caption";
    layout.className = "placementLayout";
    side.className = "mapAlign";
    grid.className = "mapPresets";
    const presets = ["左上", "上方居中", "右上", "左侧居中", "居中", "右侧居中", "左下", "下方居中", "右下"];
    for (let i = 0; i < presets.length; i++) {
      const button = make("button");
      button.type = "button";
      button.onclick = () => save({ x: (i % 3) / 2, y: Math.floor(i / 3) / 2 });
      grid.append(button);
    }
    side.append(align, grid, output);
    layout.append(map, side);
    caption.append(hint, foot);
    panel.append(layout, caption);
    host.append(line, panel);

    let drag = null, preview;
    function move(point) {
      area.style.setProperty("--x", point.x * 100 + "%");
      area.style.setProperty("--y", point.y * 100 + "%");
      output.textContent = T("横向 {x}%，纵向 {y}%", {
        x: Math.round(100 * point.x), y: Math.round(100 * point.y),
      });
    }
    function save(point) {
      const { x, y } = point;
      commit(pet ? { petPlacement: { x, y }, follow: false } : { [name]: { x, y, fixed: true } });
    }
    function place(e) {
      const b = area.getBoundingClientRect();
      drag.point = P.pointIn(b, e.clientX - drag.dx, e.clientY - drag.dy);
      move(drag.point);
    }
    function cancel() {
      drag = null;
      map.classList.remove("moving");
      move(prefs[name]);
    }
    map.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary || drag) return;
      e.preventDefault();
      map.focus({ preventScroll: true });
      const r = token.getBoundingClientRect(), grab = e.target === token;
      drag = {
        id: e.pointerId,
        dx: grab ? e.clientX - r.left - r.width / 2 : 0,
        dy: grab ? e.clientY - r.top - r.height / 2 : 0,
      };
      map.setPointerCapture(e.pointerId);
      map.classList.add("moving");
      place(e);
    };
    map.onpointermove = (e) => {
      if (e.pointerId === drag?.id) place(e);
    };
    map.onpointerup = (e) => {
      if (e.pointerId !== drag?.id) return;
      place(e);
      const { point } = drag;
      cancel();
      save(point);
    };
    map.onpointercancel = map.onlostpointercapture = () => { if (drag) cancel(); };
    map.onkeydown = (e) => {
      if (e.key === "Escape" && drag) {
        e.preventDefault();
        cancel();
        return;
      }
      if (drag) return;
      const next = P.adjustPoint(prefs[name], e.key, e.shiftKey ? 0.1 : 0.01);
      if (!next) return;
      e.preventDefault();
      save(next);
    };
    pointer.onclick = () => commit(pet ? { follow: true } : { [name]: { ...prefs[name], fixed: false } });
    fixed.onclick = () => {
      save(prefs[name]);
      map.focus({ preventScroll: true });
      host.scrollIntoView({ block: "nearest" });
    };
    function sync() {
      const position = prefs[name];
      title.textContent = T(label);
      map.setAttribute("aria-label", T(label));
      pointer.textContent = T(pet ? "跟随鼠标" : "指针旁");
      note.hidden = !pet;
      note.textContent = T("键盘和手柄的位置可在「输入设备」分别调整");
      desk.hidden = !caps.desktopEdit;
      desk.textContent = T("在桌面上调整");
      desk.setAttribute("aria-label", T(label) + " · " + desk.textContent);
      fixed.textContent = T("固定位置");
      hint.textContent = T("拖动人偶或点按定位，方向键微调");
      const pinned = pet ? !prefs.follow : position.fixed;
      setPressed(pointer, !pinned);
      setPressed(fixed, pinned);
      panel.hidden = !pinned;
      if (drag) cancel();
      if (!pinned) return;
      move(position);
      align.textContent = T("快速对齐");
      [...grid.children].forEach((button, i) => {
        button.title = T(presets[i]);
        button.setAttribute("aria-label", button.title);
        setPressed(button, position.x === (i % 3) / 2 && position.y === Math.floor(i / 3) / 2);
      });
      const reference = prefs[other];
      ghost.hidden = pet || !reference.fixed;
      if (!ghost.hidden) {
        ghost.style.left = reference.x * 100 + "%";
        ghost.style.top = reference.y * 100 + "%";
        ghost.textContent = T(device === "keyboard" ? "手柄" : "键盘");
        ghost.classList.toggle("overlap", Math.hypot(position.x - reference.x, position.y - reference.y) < 0.19);
      }
      foot.hidden = pet || !prefs.train;
      foot.textContent = T("外设固定显示时暂时收队，结束后恢复。");
      if (!dialog.open || activePanel !== (pet ? 0 : 2)) return;
      const signature = prefs.character + "/" + (prefs.wardrobe[prefs.character] || []).join();
      if (preview === signature) return;
      F.positionTile(token, device, 100, 2);
      preview = signature;
    }
    return { sync, cancel };
  }
  function showSettings(index) {
    if (!$("outfitPanel").hidden) showOutfit(false);
    hooks.suspend();
    dialog.showModal();
    openTab(index, false);
    sync();
  }
  function sync() {
    const paused = !!caps.paused;
    desktopState.hidden = !caps.desktopPause;
    setPressed(desktopState, paused);
    desktopState.lastElementChild.textContent = T(paused ? "桌面已暂停" : "桌面跟随中");
    desktopState.title = T(paused ? "点击继续桌面跟随" : "点击暂停桌面跟随");
    desktopState.setAttribute("aria-label", desktopState.title);
    $("language").value = prefs.language;
    syncWardrobe();
    syncTrain();
    $("hideArrowLine").hidden = !prefs.paw;
    $("pawNote").textContent =
      prefs.game || !prefs.follow ? T("恢复鼠标跟随后生效") : T("右前手的小圆点标记真实点击位置");
    $("arrowTitle").textContent = caps.hideArrow ? T("隐藏系统箭头") : T("隐藏试玩区箭头");
    $("arrowNote").textContent = caps.hideArrow
      ? T("人偶隐去或移到菜单时自动恢复")
      : channel
        ? T("当前桌面保留系统箭头，仅在试玩区隐藏")
        : T("移出试玩区或人偶隐藏时恢复箭头");
    for (const el of dialog.querySelectorAll("[data-field]")) {
      const value = prefs[el.dataset.field];
      if (el.type === "checkbox") el.checked = value;
      else el.value = String(value);
    }
    for (const el of dialog.querySelectorAll("[data-mouse]")) el.value = prefs.mouse[el.dataset.mouse];
    for (const editor of editors) editor.sync();
    $("currentSize").textContent = prefs.size + " px";
    $("currentOpacity").textContent = prefs.opacity + "%";
    $("prefDelay").hidden = prefs.idle === "sleep";
    for (const [a, r] of rowMap) {
      if (a !== capture) r.key.textContent = T(P.keyName(prefs.bindings[a]));
      const assigned = prefs.bindings[a];
      r.key.title = T(P.keyName(assigned));
      r.key.classList.toggle("long", r.key.title.length > 8);
      r.face.value = prefs.expressions[a];
    }
    $("reduceNote").textContent = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? T("系统已启用减少动态效果")
      : T("减轻跟随时的晃动与翻滚");
    $("typingLine").querySelector("input").disabled = !caps.typing;
    $("fullscreenLine").querySelector("input").disabled = !caps.fullscreen;
    $("fullscreenNote").textContent = caps.fullscreen
      ? T("退出全屏后自动恢复")
      : channel
        ? T("当前桌面环境未提供全屏状态")
        : T("桌面版可检测其他应用的全屏状态");
    const needsPermission = caps.keycapsPermission === "needed";
    $("typingNote").textContent = caps.typing
      ? prefs.keycaps && !needsPermission
        ? T("人偶会照着当前按住的键敲击")
        : T("只响应敲击节奏，不显示具体按键")
      : channel
        ? T("当前桌面环境未提供独立的键盘活动信号")
        : T("桌面版可在其他应用敲键时唤起人偶");
    $("keycapsLine").hidden = !caps.keycaps;
    $("keycapsLine").querySelector("input").disabled = !caps.typing || !prefs.typing;
    const showNotice = !!caps.keycaps && prefs.keycaps;
    $("keyNotice").hidden = !showNotice;
    $("keyPrivacy").hidden = !showNotice || needsPermission;
    $("inputMonitoring").hidden = !caps.inputMonitoring || !needsPermission;
    $("keyWarning").textContent = needsPermission
      ? T("需在系统设置的「隐私与安全性 → 输入监控」中允许本应用，然后重新打开。")
      : T("旁人可能看到密码按键。输入敏感信息或共享屏幕前请隐藏键位。");
    $("keycapsNote").textContent = !prefs.typing
      ? T("先打开「桌面敲键时出现」")
      : T("仅在本机显示当前键位，不保存输入。");
    $("avoidNote").textContent = channel
      ? T("按系统提供的提示移开或淡出")
      : T("桌面版可在文字或菜单附近移开人偶");
    $("hostNote").textContent = channel
      ? T("快捷键只在主界面内生效。桌面上的人偶保持点击穿透。")
      : T("网页版仅响应当前页面的按键。要在其他应用里显示人偶，请使用桌面版。");
    showPreview();
  }
  function cancelRestore() {
    clearTimeout(restoreTimer);
    restoreTimer = 0;
    $("restore").lastChild.nodeValue = T("恢复本页默认");
  }
  function restore() {
    if (!restoreTimer) {
      $("restore").lastChild.nodeValue = T("再次点击确认");
      restoreTimer = setTimeout(cancelRestore, 3200);
      return;
    }
    const groups = [
      [
        "wardrobe",
        "paw",
        "hideArrow",
        "follow",
        "petPlacement",
        "size",
        "opacity",
        "avoid",
        "idle",
        "delay",
        "fullscreen",
        "fps",
        "reduced",
      ],
      ["bindings", "expressions", "shortcuts"],
      ["mouse", "typing", "keycaps", "detectPad", "autoPad", "padPlacement", "keyboardPlacement"],
      ["train", "trainOrder", "spacing", "linkPaws"],
    ];
    const def = P.normalize({ character: prefs.character }, null, !channel);
    // Restore only the outfit being edited, not all the other roles.
    def.wardrobe = { ...prefs.wardrobe };
    delete def.wardrobe[prefs.character];
    endCapture();
    cancelRestore();
    commit(Object.fromEntries(groups[activePanel].map((k) => [k, def[k]])));
  }
  function openTab(n, focus) {
    endCapture();
    cancelRestore();
    activePanel = n;
    tabs.forEach((tab, i) => {
      tab.tabIndex = i === n ? 0 : -1;
      tab.setAttribute("aria-selected", String(i === n));
      $(tab.getAttribute("aria-controls")).hidden = i !== n;
    });
    if (focus) tabs[n].focus();
    if (n === 0 || n === 2) for (const editor of editors) editor.sync();
    if (n === 3) syncTrain();
    showPreview();
  }
  function updateLanguage() {
    if (!F.i18n.set(prefs.language, caps.locale)) return false;
    endCapture();
    cancelRestore();
    makeRows();
    delete $("accessories").dataset.id;
    padButtons.forEach(updatePadLabel);
    syncDevice();
    return true;
  }
  function initPreferences() {
    editors.push(placementEditor("pet", "人偶位置"), placementEditor("keyboard", "键盘位置"),
      placementEditor("pad", "手柄位置"));
    desktopState.onclick = () => {
      if (caps.desktopPause) send("togglePause");
    };
    $("hideKeys").onclick = $("keyPrivacy").onclick = () => commit({ keycaps: false });
    $("inputMonitoring").onclick = () => {
      if (prefs.keycaps && caps.inputMonitoring && caps.keycapsPermission === "needed")
        send("inputMonitoring");
    };
    dialog.addEventListener("close", () => editors.forEach((editor) => editor.cancel()));
    $("positionDevice").onclick = () => {
      showSettings(2);
      const editor = $(prefs.device + "Placement");
      editor.scrollIntoView({ block: "center" });
      editor.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    };
    for (const fps of P.frameRates) $("prefFps").add(new Option(fps + " FPS", String(fps)));
    $("language").onchange = (e) => commit({ language: e.target.value });
    window.addEventListener("languagechange", () => {
      if (prefs.language === "auto" && updateLanguage()) {
        hooks.apply(["language"]);
        sync();
      }
    });
    makeRows();
    tabs.forEach((b, i) => {
      b.onclick = () => openTab(i, true);
      b.onkeydown = (e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          const visible = tabs.filter((t) => !t.hidden),
            index = visible.indexOf(b);
          openTab(
            tabs.indexOf(
              visible[(index + visible.length + (e.key === "ArrowRight" ? 1 : -1)) % visible.length],
            ),
            true,
          );
        }
      };
    });
    for (const input of dialog.querySelectorAll("[data-field]")) {
      const name = input.dataset.field;
      input.oninput = () => {
        const value =
          input.type === "checkbox"
            ? input.checked
            : typeof prefs[name] === "number"
              ? Number(input.value)
              : input.value;
        commit({ [name]: value });
      };
    }
    dialog.addEventListener("keydown", bindKey, true);
    dialog.addEventListener("keyup", (e) => {
      if (capture) rowMap.get(capture).key.textContent = P.modifierLabel(e) || T("请按键");
    });
    window.addEventListener("blur", () => { if (capture) endCapture(); });
    dialog.addEventListener("pointerdown", (e) => {
      if (capture && e.target !== rowMap.get(capture).key) endCapture();
      if (!e.target.closest("#restore")) cancelRestore();
    });
    $("outfitButton").onclick = () => showOutfit($("outfitPanel").hidden);
    const closeOutside = e => {
      if (!$("outfitPanel").hidden && !$("quickWardrobe").contains(e.target)) showOutfit(false);
    };
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", e => {
      if (e.key !== "Escape" || $("outfitPanel").hidden) return;
      e.preventDefault();
      showOutfit(false);
      $("outfitButton").focus({ preventScroll: true });
    }, true);
    $("settingsButton").onclick = () => showSettings(activePanel);
    $("trainButton").onclick = () => showSettings(3);
    $("trainEnabled").onchange = (e) =>
      commit(e.target.checked ? { train: true, follow: true, game: false } : { train: false });
    $("dismiss").onclick = $("done").onclick = () => dialog.close();
    $("editBindings").onclick = () => {
      $("guide").close();
      showSettings(1);
      rowMap.get(chosen).key.focus();
    };
    $("resetBinding").onclick = () => {
      rebind(chosen, P.defaultBinding(chosen));
      rowMap.get(chosen).key.focus();
    };
    $("tryAct").onclick = () => showPreview(chosen, true);
    $("restore").onclick = restore;
    dialog.onclose = () => {
      endCapture();
      cancelRestore();
      cancelAnimationFrame(frameId);
      hooks.resume();
    };
    dialog.onclick = (e) => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.x || e.clientX > r.right || e.clientY < r.y || e.clientY > r.bottom) dialog.close();
    };
  }
  const keyboard = new F.keyboard.Keys();
  const numberBeat = new F.keyboard.SixSeven();
  function numberPress(e) {
    if (!prefs.shortcuts || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey ||
        e.isComposing || e.keyCode === 229) {
      numberBeat.clear();
      return false;
    }
    return !e.repeat && numberBeat.press(switchCode(e), e.timeStamp / 1000);
  }
  function tapSwitch(key, origin, event) {
    keyboard.down(key.code, hooks.time(), origin);
    if (prefs.shortcuts && numberBeat.press(key.code, event.timeStamp / 1000)) hooks.sixseven();
  }
  const deviceTabs = Array.from(document.querySelectorAll("[data-device]"));
  const keyButtons = [];
  let placementView = false;
  function syncDevice(preview = placementView) {
    placementView = preview;
    const board = prefs.device === "keyboard";
    const fixed = prefs[prefs.device + "Placement"].fixed;
    if (!fixed) placementView = false;
    $("previewPosition").hidden = !fixed;
    setPressed($("previewPosition"), placementView);
    $("previewPosition").textContent = placementView ? T("查看大图") : T("预览位置");
    $("positionDevice").querySelector("span").textContent = fixed ? T("定位 · 固定") : T("定位");
    $("positionDevice").setAttribute("aria-label", T("调整出现位置") + " · " + T(fixed ? "固定位置" : "指针旁"));
    for (const button of deviceTabs) setPressed(button, button.dataset.device === prefs.device);
    $("padDeck").hidden = board;
    $("keyboardDeck").hidden = !board;
    $("padConnection").hidden = board;
    if (board) $("padHint").textContent = placementView
      ? T("拖动人偶定位 · 拖动空白处旋转")
      : T("试试字母键或下方键帽 · 拖动人偶转动视角");
    source = "";
  }
  function buildKeyboard() {
    for (const button of deviceTabs)
      button.onclick = () => commit({ device: button.dataset.device });
    for (const row of F.keyboard.rows) {
      const line = make("div");
      for (const key of row) {
        const button = make("button", key.label);
        button.type = "button";
        button.dataset.code = key.code;
        button.className = key.accent;
        button.style.setProperty("--units", key.width);
        button.setAttribute("aria-pressed", "false");
        button.onpointerdown = (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          button.setPointerCapture(e.pointerId);
          tapSwitch(key, e.pointerId, e);
        };
        button.onlostpointercapture = (e) => keyboard.up(e.pointerId, hooks.time());
        button.onclick = (e) => {
          if (e.detail) return;
          tapSwitch(key, "accessible", e);
          keyboard.up("accessible", hooks.time());
        };
        keyButtons.push(button);
        line.append(button);
      }
      $("keyboardDeck").append(line);
    }
    syncDevice();
  }
  function sampleKeys(time, pinned, reduced) {
    const state = keyboard.sample(time, pinned, reduced);
    if (pinned) keyButtons.forEach((button, i) => {
      const pressed = state.depth[i] > 0.1;
      if (button.getAttribute("aria-pressed") !== String(pressed)) setPressed(button, pressed);
    });
    return state;
  }
  function switchCode(e) {
    if (e.code === "NumpadEnter") return "Enter";
    if ((!e.code || /^Numpad[67]$/.test(e.code)) && /^[67]$/.test(e.key)) return "Digit" + e.key;
    if (e.code === "MetaRight") return "MetaLeft";
    return e.code || (/^[a-z]$/i.test(e.key) ? "Key" + e.key.toUpperCase() : "");
  }
  function typeKey(e) {
    const code = switchCode(e);
    if (!F.keyboard.byCode.has(code)) return false;
    keyboard.down(code, hooks.time(), e.code || code);
    return true;
  }
  const axes = Array.from(document.querySelectorAll("[data-stick]"));
  const padButtons = [],
    sim = F.pad.blank(),
    held = new Map();
  let prevPad = null,
    source = "";
  function clearPad() {
    sim.fill(0);
    keys.clear();
    numberBeat.clear();
    keyboard.reset();
    for (const key of keyButtons) setPressed(key, false);
    held.clear();
    prevPad = null;
    source = "";
  }
  function updatePadLabel(b, i) {
    const key = Object.keys(F.pad.keymap).find((k) => F.pad.keymap[k] === i + 4);
    const shortcut = key === " " ? T("空格") : key?.startsWith("Arrow") ? b.textContent : key?.toUpperCase();
    b.title = b.textContent + " · " + shortcut;
    b.setAttribute("aria-label", T("手柄 {button}", { button: b.textContent }));
  }
  function buildPad() {
    const groups = {
      leftTriggers: [6, 4],
      rightTriggers: [7, 5],
      hatKeys: [12, 14, 15, 13],
      faceKeys: [3, 2, 1, 0],
      menuKeys: [8, 10, 16, 11, 9],
    };
    for (const [slot, list] of Object.entries(groups))
      for (const i of list) {
        const b = make("button", F.pad.buttons[i]);
        b.dataset.pad = i;
        updatePadLabel(b, i);
        b.onpointerdown = (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          b.setPointerCapture(e.pointerId);
          held.set(e.pointerId, i + 4);
          sim[i + 4] = 1;
        };
        b.onlostpointercapture = (e) => {
          held.delete(e.pointerId);
          if (!Array.from(held.values()).includes(i + 4)) sim[i + 4] = 0;
        };
        b.onkeydown = (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            sim[i + 4] = 1;
          }
        };
        b.onkeyup = b.onblur = () => {
          sim[i + 4] = 0;
        };
        $(slot).append(b);
        padButtons[i] = b;
      }
    for (const el of axes) {
      const k = Number(el.dataset.stick);
      function update(e) {
        if (!el.hasPointerCapture(e.pointerId)) return;
        const r = el.getBoundingClientRect(),
          x = e.clientX - r.x - r.width / 2,
          y = e.clientY - r.y - r.height / 2;
        const d = Math.max(Math.hypot(x, y), r.width * 0.28);
        sim[k] = x / d;
        sim[k + 1] = y / d;
      }
      el.onpointerdown = (e) => {
        if (e.button === 0) {
          el.setPointerCapture(e.pointerId);
          update(e);
        }
      };
      el.onpointermove = update;
      el.onlostpointercapture = () => {
        sim[k] = sim[k + 1] = 0;
      };
    }
    const keyOf = (e) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
    document.addEventListener("keydown", (e) => {
      if (
        !prefs.game ||
        e.defaultPrevented ||
        document.querySelector("dialog[open]") ||
        e.target.closest?.("input,select,textarea,button,[contenteditable]")
      )
        return;
      if (prefs.device === "keyboard") {
        if (numberPress(e)) hooks.sixseven();
        if (e.key !== "Tab" && e.key !== "Escape" && typeKey(e) &&
            !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing && e.keyCode !== 229) e.preventDefault();
        return;
      }
      if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.keyCode === 229) return;
      const key = keyOf(e);
      if (!F.pad.sticks.includes(key) && !Object.hasOwn(F.pad.keymap, key)) return;
      e.preventDefault();
      keys.add(key);
    });
    document.addEventListener("keyup", (e) => {
      keys.delete(keyOf(e));
      keyboard.up(e.code || switchCode(e), hooks.time());
      if (keyboard.amount) hooks.draw();
    });
    document.addEventListener("compositionstart", () => numberBeat.clear());
    window.addEventListener("blur", clearPad);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) clearPad();
    });
  }
  const physicalPad = () => channel ? nativePad : F.pad.webPad();
  function samplePad() {
    const physical = physicalPad();
    const virtual = F.pad.simulate(keys, sim);
    const simulated = F.pad.hardware(virtual);
    const frame = simulated || !physical ? virtual : physical;
    const state = simulated || !physical ? T("模拟手柄") : T("手柄已连接");
    const connection = state + prefs.autoPad;
    if (connection !== source) {
      source = connection;
      $("padConnection").textContent = state;
      $("padConnection").classList.toggle("connected", !!physical && !simulated);
      $("padHint").textContent = placementView
        ? T("拖动人偶定位 · 拖动空白处旋转")
        : prefs.autoPad
          ? T("按任意手柄键拿出手柄，也可以试试 Z 键")
          : physical && !simulated
            ? T("实时同步摇杆与按键 · 拖动人偶转动视角")
            : channel && !caps.gamepad
              ? T("当前环境可用屏幕按键或键盘模拟")
              : T("按手柄任意键连接，或试试 WASD 和 Z X C V");
    }
    if (!prevPad || frame.some((v, i) => Math.abs(v - prevPad[i]) > 0.004)) {
      for (let i = 0; i < 17; i++) {
        const v = frame[i + 4],
          b = padButtons[i];
        if (prevPad && v === prevPad[i + 4]) continue;
        setPressed(b, v > 0.04);
        b.style.setProperty("--press", v.toFixed(3));
      }
      for (const el of axes) {
        const i = Number(el.dataset.stick);
        el.firstElementChild.style.transform = "translate(" + frame[i] * 56 + "%," + frame[i + 1] * 56 + "%)";
      }
      prevPad = Array.from(frame);
    }
    return frame;
  }
  function start(callbacks) {
    hooks = callbacks;
    initPreferences();
    buildPad();
    buildKeyboard();
    hooks.apply(Object.keys(prefs).filter((k) => k !== "expressions" && k !== "wardrobe"));
    sync();
    if (!channel) {
      saved(storageOK);
      return;
    }
    $("language").disabled = true;
    status.textContent = T("正在读取设置");
    window.fuwaDesktopStatus = saved;
    window.fuwaDesktopEditEnded = (result) => {
      if (editing) {
        editing.removeAttribute("aria-busy");
        if (dialog.open) editing.focus({ preventScroll: true });
        editing = null;
      }
      if (result === "error") {
        status.textContent = T("桌面定位未完成，可在下方示意图中调整。");
        status.classList.remove("saved");
        status.classList.add("warning");
      } else if (result === "saved") saved(true);
    };
    window.fuwaDesktopLoad = (input, capabilities) => {
      caps = parse(capabilities) || {};
      const next = P.normalize(input);
      const changes = Object.keys(next).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(prefs[k]));
      Object.assign(prefs, next);
      loaded = true;
      $("language").disabled = false;
      if (updateLanguage() && !changes.includes("language")) changes.push("language");
      hooks.apply(changes);
      sync();
      saved(true);
    };
    window.fuwaDesktopPad = (raw) => {
      const sample = parse(raw);
      nativePad = Array.isArray(sample) && sample.length === 21 ? sample : null;
      hooks.draw();
    };
    window.fuwaDesktopCheck = () => {
      if (
        !loaded ||
        !F.plush.init() ||
        rowMap.size !== Object.keys(F.clips).length ||
        $("characters").childElementCount !== F.characters.length ||
        $("strip").childElementCount !== rowMap.size ||
        document.documentElement.dataset.character !== prefs.character ||
        Number($("sizeInput").value) !== prefs.size ||
        $("game").getAttribute("aria-pressed") !== String(prefs.game)
      )
        return "Incomplete UI";
      return "Fuwa UI ready / " + F.characters.length + " characters / " + rowMap.size + " actions";
    };
    send("ready");
  }
  F.controls = {
    prefs, start, commit, samplePad, physicalPad, sampleKeys, typeKey, numberPress, switchCode, syncDevice, clearPad, dialog,
    native: !!channel, get placementView() { return placementView; },
  };
})(globalThis.Fuwa);
