// Parametric ink and cel shading. Curves are drawn around live joint positions.
// The concept sheet is never sampled by the renderer.
(function (F) {
  "use strict";
  const { cos, max, min, PI, sin } = Math;
  const { unit, TAU } = F;
  function painter(c) {
    const ink = "#172653";
    const pathCache = new Map();
    function inked(path, fill, outline, width) {
      if (fill) {
        c.fillStyle = fill;
        c.fill(path);
      }
      if (outline && width > 0) {
        c.lineWidth = width;
        c.strokeStyle = outline;
        c.stroke(path);
      }
    }
    function path(d, fill, outline = ink, width = 1.55) {
      let shape = pathCache.get(d);
      if (!shape) {
        shape = new Path2D(d);
        if (!d.includes(".") && pathCache.size < 260) pathCache.set(d, shape);
      }
      inked(shape, fill, outline, width);
    }
    function ellipse(x, y, rx, ry, fill, stroke = null, w = 1, angle = 0) {
      const a = new Path2D();
      a.ellipse(x, y, max(0.001, rx), max(0.001, ry), angle, 0, TAU);
      inked(a, fill, stroke, w);
    }
    const dot = (x, y, r, fill, outline, w) => ellipse(x, y, r, r, fill, outline, w);
    const stroke = (d, color, width = 1) => path(d, null, color, width);
    const swatch = (d, color) => path(d, color, null);
    function gradient(g, colors) {
      colors.forEach((k, i) => g.addColorStop(i / (colors.length - 1), k));
      return g;
    }
    const grad = (y1, y2, ...colors) => gradient(c.createLinearGradient(0, y1, 0, y2), colors);
    function local(x, y, a, sx, sy, fn) {
      c.save();
      c.translate(x, y);
      if (a) c.rotate(a);
      c.scale(sx, sy);
      fn();
      c.restore();
    }
    function apart(x, y, a, fn) {
      local(x, y, a, 1, 1, fn);
    }
    function alpha(k, fn) {
      if (k > 0.001) {
        c.save();
        c.globalAlpha *= unit(k);
        fn();
        c.restore();
      }
    }
    function line(a, b, style, width) {
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.strokeStyle = style;
      c.lineWidth = width;
      c.stroke();
    }
    function star(x, y, r, fill = "#ffdb65", edge = "#dd8c19", width = 1.2) {
      local(x, y, 0, r / 10, r / 10, () => {
        path("M0 -11 Q2 -3 10 0 Q2 3 0 11 Q-2 3 -10 0 Q-2 -3 0 -11Z", fill, edge, width);
        swatch("M0 -9 L0 0 L-7 0 Q-2 -2 0 -9", "#fff9c6");
        swatch("M0 0 L8 0 Q2 2 0 9Z", "#fbb042");
      });
    }
    function heart(x, y, r, a) {
      local(x, y, a, r / 10, r / 10, () => {
        path(
          "M0 9 C-20 -2 -7 -16 0 -7 C7 -16 20 -2 0 9Z",
          grad(-9, 9, "#ffacb6", "#ff7295"),
          "#fffafa",
          1.45,
        );
        ellipse(-4.8, -5, 2, 1, "#ffedf3", null, 0, -0.52);
      });
    }
    // Secondary marks are composited after the 3D draw. Their anchors use
    // the projected skull, so a breath or head turn moves the marks with it.
    function dreamBubble(x, y, r) {
      local(x, y, -0.44, r / 10, r / 10, () => {
        path(
          "M0 -11 C6 -11 10 -6 9 0 Q8 9 0 17 Q-10 9 -10 0 Q-10 -11 0 -11",
          grad(-11, 13, "#e2efff", "#9fc9ffd6", "#ffffff44"),
          "#fff",
          3.7,
        );
        stroke("M0 -11 C6 -11 10 -6 9 0 Q8 9 0 17 Q-10 9 -10 0 Q-10 -11 0 -11", "#5876ab", 1.15);
        ellipse(-3, -6, 3.3, 1.7, "#fff", null, 0, -0.38);
        dot(4, 2, 1.5, "#fff");
      });
    }
    function thoughtCloud(x, y, t, shade) {
      dot(x + 19, y + 25, 3, "#fff", shade, 1.45);
      dot(x + 10, y + 18, 4.7, "white", shade, 1.6);
      apart(x, y, 0, () => {
        const contour =
          "M-16 13 C-32 12 -31 -8 -19 -10 C-16 -22 -1 -22 4 -16 C12 -23 25 -14 23 -7 C34 0 26 14 15 13Z";
        path(contour, "#fff", "#fff", 5);
        path(contour, grad(-18, 12, "#ffffff", "#e9f0ff"), shade, 1.75);
        for (let i = -1; i <= 1; i++) dot(i * 9, -2 - 3 * max(0, sin(4.8 * t - 1.05 * i)), 3.1, shade);
      });
    }
    function fx(p, r, t, aim) {
      const { x, y } = F.plush.point(r.bones.head);
      const cy = y - 77;
      const who = globalThis.FuwaCharacter;
      const shade = who.colors.shade;
      const follow = r.side > 0.45 ? -1 : 1;
      alpha(p.heart, () => heart(x + 73, cy + sin(t * 7) * 4, 13, 0.28));
      alpha(p.joy, () => {
        for (const k of [-1, 1]) {
          apart(x + k * 55, cy - 6, k * 0.46, () => {
            path("M-3 -5 L-7 -20 Q-6 -26 5 -23 L2 -5Z", "#ffde79", "#fff", 2);
            path("M5 -4 L9 -17 L15 -13 L10 -3Z", "#ffde79", "#fff", 1.7);
          });
        }
      });
      alpha(p.thought, () => thoughtCloud(x - 83, cy + 16 + 3 * sin(t * 2.65), t, shade));
      alpha(p.bubbles, () => {
        const isFish = who.id === "deepseek";
        const sign = isFish ? -1 : follow;
        for (let i = 0; i < 3; i++) {
          const cycle = (0.37 * t + i / 3) % 1;
          const size = 0.7 + 0.86 * cycle;
          const tilt = -0.17 + 0.12 * sin(t * 2.2 + i);
          alpha(min(1, 4.25 * sin(cycle * PI)), () =>
            local(x + sign * (93 + 9 * cycle), y - 11 - cycle * 62, tilt, size, size, () => {
              stroke("M-5 -5 H5 L-5 5 H5", "white", 6);
              stroke("M-5 -5 H5 L-5 5 H5", shade, 3.1);
            }),
          );
        }
        if (isFish) {
          const u = p.dream;
          dreamBubble(x - 106 - 2 * u, y + 20 - 5 * u, 5.3 + 5.8 * u);
        }
      });
      alpha(p.stars, () => {
        const x0 = x + p.side * 74;
        star(x0, cy + 34 + sin(t * 9) * 3, 10);
        star(x0 + p.side * 12, cy + 51, 5);
      });
      alpha(p.spin, () => {
        const ringY = cy - 10 + 3 * sin(t * 8);
        const a = t * 4.95;
        c.save();
        c.translate(x, ringY);
        c.rotate(0.13 * sin(t * 5.4));
        for (let i = 0; i < 3; i++) {
          const tilt = a + (i * TAU) / 3;
          c.beginPath();
          c.ellipse(0, 0, 52, 13, 0, tilt - 1.49, tilt - 0.19);
          c.strokeStyle = "#ffffffda";
          c.lineWidth = 3.35;
          c.stroke();
          c.strokeStyle = ["#78b4f6", "#ffc855", "#fd89a7"][i];
          c.lineWidth = 1.55;
          c.stroke();
          const sx = 52 * cos(tilt),
            sy = 13 * sin(tilt),
            s = 1 + 0.32 * sin(tilt);
          local(sx, sy, tilt, 0.92 * s, 0.92 * s, () =>
            star(0, 0, i === 1 ? 10 : 7.4, i === 2 ? "#ff92ba" : "#ffdb65", "#fff", 2.35),
          );
        }
        c.restore();
      });
      if (!p.board && p.keyL + p.keyR > 0.05) {
        for (const [j, k] of [p.keyL, p.keyR].entries()) {
          if (k < 0.1) continue;
          const h = r.arms[j][2];
          alpha(k, () => {
            for (let i = -1; i <= 1; i++) {
              apart(h.x, h.y + 18, i * 0.65, () => {
                stroke("M0 3v6", "white", 4);
                stroke("M0 3v6", shade, 2);
              });
            }
          });
        }
      }
      if (p.ripple > 0.05 && aim) {
        alpha(0.85 * p.ripple, () => {
          for (let i = 0; i < 5; i++)
            apart(aim.x, aim.y, p.side * (0.14 + i * 0.62), () => {
              stroke("M0 14 L0 24", "#fff", 4.2);
              stroke("M0 14 L0 24", "#ffae35", 2.4);
            });
        });
      }
    }
    function bones(p, r, scale, sections) {
      const who = globalThis.FuwaCharacter;
      const active = new Set();
      for (const section of sections)
        if (F.plush.wearing(who.id, section.slot)) for (const key of section.joints) active.add(key);
      const m = min(2.6, max(0.8, 1.45 / scale));
      function chain(points, color) {
        for (let pass = 0; pass < 2; pass++) {
          const width = (pass ? 1.65 : 3.8) * m;
          for (let i = 1; i < points.length; i++)
            line(points[i - 1], points[i], pass ? color : "#152544bb", width);
        }
        for (const q of points) dot(q.x, q.y, 2.42 * m, "#fff", color, 1.35 * m);
      }
      const q = F.plush.point,
        b = r.bones;
      const skull = q(b.head);
      chain([r.hip, r.chest, r.neck, skull], "#ffac31");
      if (active.has("crest")) {
        const hook = [skull, q(b.crest)];
        if (who.id === "deepseek")
          hook.push(q(b.crest, -1, -24, -8), q(b.crest, -32, -27, -29), q(b.crest, -53, 5, -42));
        chain(hook, "#ffac31");
      }
      if (active.has("fringeTip"))
        chain([q(b.bang, 0, -42, 34), q(b.fringeTip, 0, -16, 53), q(b.fringeTip, 3, 12, 65)], "#60dfe4");
      if (active.has("hem")) chain([r.hip, q(b.hem, 0, -4, -12), q(b.hem, 0, -31, -43)], "#ffa151");
      if (active.has("nape")) chain([skull, q(b.nape, 0, -7, -48), q(b.nape, 0, 41, -54)], "#60dfe4");
      chain([q(b.sleeveL), r.chest, q(b.sleeveR)], "#ffac31");
      for (const side of ["L", "R"]) {
        const k = side === "L" ? -1 : 1;
        const ear = b["ear" + side],
          fringe = b["lock" + side],
          wrist = b["thumb" + side];
        if (active.has("lock" + side))
          chain(
            [q(b.head, 47 * k, 3, -23), q(fringe, 51 * k, 16, -18), q(fringe, 70 * k, 54, -15)],
            "#60dfe4",
          );
        if (active.has("ear" + side)) {
          const pts = [skull, q(ear)];
          if (who.id === "deepseek") pts.push(q(ear, 38 * k, 21, -45));
          if (who.id === "gemini") pts.push(q(ear, 9 * k, -52, -2));
          if (who.id === "grok") pts.push(q(ear, 34 * k, 6, -5));
          chain(pts, "#60dfe4");
        }
        if (active.has("bow" + side))
          chain([active.has("ear" + side) ? q(ear) : skull, q(b["bow" + side])], "#60dfe4");
        if (active.has("wing" + side))
          chain(
            [r.chest, q(b["wing" + side], 26 * k, -28, -8), q(b["wing" + side], 70 * k, -32, -48)],
            "#b579ff",
          );
        if (active.has("thumb" + side))
          chain([q(b["paw" + side]), q(wrist, -k * 10, -4, 6)], k < 0 ? "#ff7195" : "#32beff");
        if (who.tail === "whale") chain([q(b.fluke), q(b.fluke, k * 21, -25, 1)], "#b579ff");
      }
      if (active.has("tail")) chain([r.hip, ...r.tail], "#b579ff");
      if (active.has("mount")) chain([r.hip, q(b.mount), q(b.charm), q(b.charm, 0, 15, 0)], "#ffa151");
      for (const leg of r.legs) chain([r.hip, ...leg], "#1ed7a4");
      r.arms.forEach((a, i) => chain(a, i ? "#32beff" : "#ff7195"));
    }
    function draw(view, options = {}) {
      if (view.act === "type" && !view.pose.board && !view.rig) view = F.keyboard.preview(view);
      const { x, y, pose: p, scale, time: t } = view;
      const { theta = 0, headTheta = theta } = view;
      const aim = view.aim ?? F.contact(p, theta);
      const mesh = F.plush.init();
      if (!mesh) throw new Error("NesoMochi Cursor needs WebGL 2");
      const r = view.rig ?? F.rig(p, aim, theta, headTheta, "plush", t, view.elevation);
      local(x, y, 0, scale, scale, () => {
        c.lineCap = "round";
        c.lineJoin = "round";
        if (r.radius !== 152) {
          // Fit a pitched view as a unit, including contact effects and skeleton.
          c.translate(0, 105);
          c.scale(152 / r.radius, 152 / r.radius);
          c.translate(0, -r.center);
        }
        if (options.shadow !== false) {
          const air = unit(p.lift / 23);
          local(-3 * r.side, r.floor + 1, 0, 109 - 22 * air - 31 * unit(p.tuck), 11 - 2.6 * air, () => {
            const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
            g.addColorStop(0, "#4067b952");
            g.addColorStop(0.76, "#4a76c931");
            g.addColorStop(1, "#4168bf00");
            alpha(0.94 - 0.61 * air, () => dot(0, 0, 1, g));
          });
        }
        if (r.board && options.shadow !== false) {
          const m = r.board.shell;
          const point = F.plush.point(m, 0, 0, -7.8);
          // The deck has a physical footprint. Its contact shadow follows
          // the case in the same camera, including rotation and pickup.
          c.save();
          c.transform(m[0], m[1], m[4], m[5], point.x, point.y);
          c.scale(119, 48);
          const shade = c.createRadialGradient(0, 0, 0.46, 0, 0, 1);
          shade.addColorStop(0, "#27356550");
          shade.addColorStop(1, "#27356500");
          dot(0, 0, 1, shade);
          c.restore();
        }
        c.save();
        if (options.bones) c.globalAlpha *= 0.54;
        const batch = options.batch;
        const sections = mesh(c, r, p, t, options.compact && scale <= 0.65 && !options.bones, batch);
        c.restore();
        if (batch) {
          const { image, sx, sy, size } = batch;
          const transform = c.getTransform(), id = globalThis.FuwaCharacter.id;
          batch.jobs.push(() => {
            F.selectCharacter(id);
            c.save();
            c.setTransform(transform);
            c.drawImage(image, sx, sy, size, size, -r.radius, r.center - r.radius, 2 * r.radius, 2 * r.radius);
            decorate();
            c.restore();
          });
        } else decorate();
        function decorate() {
          if (options.effects !== false) {
            fx(p, r, t, aim);
            if (p.board?.caps?.length) {
              const side = options.badgeSide ?? F.keyboard.badgeSide(x, c.canvas.clientWidth || c.canvas.width, scale * 240);
              F.keyboard.badges(c, p.board, scale, r, side, options.night);
            }
          }
          if (options.bones) bones(p, r, scale, sections);
          if (view.paw) {
            // A constant-size pin marks the active pixel, even at 44 px.
            const radius = ((2.26 / scale) * r.radius) / 152;
            dot(aim.x, aim.y, radius, "#253657", "#fff", radius * 0.64);
          }
        }
      });
      return r;
    }
    return { draw };
  }
  // One transparent 2-D tile per member, sharing one WebGL renderer.
  // A train never allocates a monitor-sized drawing buffer. Only positions
  // update at pointer rate; repaint the passengers in staggered groups.
  class Carriages {
    constructor(host = null) {
      this.host = host;
      this.tiles = [];
    }
    clear() {
      for (const tile of this.tiles) tile.canvas.remove();
      this.tiles.length = 0;
    }
    draw(views, now, prefs, opacity, ratio, target = null, bones = false) {
      const active = globalThis.FuwaCharacter.id;
      const count = views.length;
      while (this.tiles.length > count) this.tiles.pop().canvas.remove();
      // Every transform follows the host clock. Stagger the smaller changes
      // within each tile, leaving the full cadence for gestures and turns.
      const limit = prefs.fps || 120;
      const fps = min(limit, count < 4 ? 120 : count <= 6 ? 60 : count <= 9 ? 45 : 30);
      // Queue WebGL draws before copying back to 2D. Interleaving a copy
      // with the next character's draw forces a GPU flush for every seat.
      const cols = Math.ceil(Math.sqrt(count));
      const first = views[0].scale;
      const batch = this.host && count > 1 && !bones && first <= 0.65
        ? { jobs: [], cols, rows: Math.ceil(count / cols), ratio: first * min(ratio, 160 / (240 * first), 2) }
        : null;
      try {
        // Draw the touching hand over the preceding shoe. The ordinary
        // spaced train keeps its leader in front at crossings.
        for (let order = 0; order < count; order++) {
          const i = prefs.linkPaws ? order : count - 1 - order;
          const v = views[i];
          const id = v.character;
          const size = v.scale * 240;
          const span = Math.ceil(size * 1.67);
          const px = Math.max(1, Math.ceil(span * min(ratio, 160 / size, 2)));
          const factor = px / span;
          const cx = span / 2,
            cy = span / 2 - size * 0.4375;
          let tile = this.tiles[i];
          if (!tile) {
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");
            tile = this.tiles[i] = { canvas, ctx, paint: painter(ctx) };
            if (this.host) {
              canvas.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;";
              canvas.style.zIndex = String(prefs.linkPaws ? i + 1 : count - i);
              this.host.append(canvas);
            }
          }
          const { canvas, ctx } = tile;
          // Keep the contact beat and the inverted frame readable in long
          // trains. Only a few seats reach these short gestures at once.
          const quick = v.act === "roll" || v.act === "tap" || v.act === "type" || v.act === "cheer";
          const rate = quick ? min(limit, count <= 6 ? 120 : 60) : fps;
          const stamp = Math.floor(now * rate + i * 0.618);
          const changed =
            canvas.width !== px ||
            tile.span !== span ||
            tile.id !== id ||
            tile.act !== v.act ||
            tile.bones !== bones ||
            Math.abs(F.wrap(v.theta - tile.theta)) > 0.16;
          if (canvas.width !== px) {
            canvas.width = canvas.height = px;
          }
          if (this.host) {
            if (tile.span !== span) canvas.style.width = canvas.style.height = span + "px";
            if (tile.x !== v.x || tile.y !== v.y || tile.span !== span) {
              canvas.style.transform = "translate3d(" + (v.x - cx) + "px," + (v.y - cy) + "px,0)";
              tile.x = v.x;
              tile.y = v.y;
            }
            if (tile.opacity !== opacity) {
              canvas.style.opacity = String(opacity);
              tile.opacity = opacity;
            }
          }
          if (opacity <= 0.001) continue;
          if (!i || changed || tile.stamp !== stamp) {
            F.selectCharacter(id);
            ctx.setTransform(factor, 0, 0, factor, 0, 0);
            ctx.clearRect(0, 0, span, span);
            tile.paint.draw(F.prefs.decorate({ ...v, x: cx, y: cy }, prefs), {
              bones,
              compact: true,
              night: prefs.night,
              badgeSide: v.pose.board && F.keyboard.badgeSide(v.x,
                target ? target.canvas.width / ratio : innerWidth, size),
              batch,
            });
            Object.assign(tile, { stamp, span, id, act: v.act, theta: v.theta, bones });
          }
          if (target) target.drawImage(canvas, v.x - cx, v.y - cy, span, span);
        }
        if (batch) for (const job of batch.jobs) job();
      } finally {
        F.selectCharacter(active);
      }
    }
  }
  // Both the settings map and the temporary desktop editor render the
  // same resting pose. Dragging translates this tile without re-rendering.
  F.positionTile = (canvas, target, size, ratio = 1) => {
    const span = Math.ceil(size * 1.35), px = Math.ceil(span * ratio);
    canvas.width = canvas.height = px;
    const c = canvas.getContext("2d");
    c.setTransform(px / span, 0, 0, px / span, 0, 0);
    const x = span / 2, y = x - size * 105 / 240;
    const view = target === "pad" ? F.pad.view(F.pad.blank(), 0, x, y, size, true)
      : target === "keyboard" ? F.keyboard.view(new F.keyboard.Keys().sample(0, true, true), 0, x, y, size, true)
      : { act: "idle", pose: F.sample("idle", 0), theta: 0, x, y, time: 0, scale: size / 240 };
    painter(c).draw(view, { effects: false, compact: true });
    return span;
  };
  F.Carriages = Carriages;
  F.painter = painter;
})(globalThis.Fuwa);
