// Coordinates are right, down, forward. Mesh rings lie orthogonal to each
// lock's spine. One model unit is 1/240 of the cursor size setting.
(function (F) {
  "use strict";
  const { sin, cos, abs, sqrt, max, min, PI, hypot, sign } = Math;
  const { mix, unit, clamp, TAU } = F;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => {
    const l = hypot(...a) || 1;
    return a.map((v) => v / l);
  };
  const mat = (x, y, z, t) => [...x, 0, ...y, 0, ...z, 0, ...t, 1];
  const T = (x, y, z) => mat([1, 0, 0], [0, 1, 0], [0, 0, 1], [x, y, z]);
  const S = (a, b = a, d = a) => mat([a, 0, 0], [0, b, 0], [0, 0, d], [0, 0, 0]);
  const X = (a) => mat([1, 0, 0], [0, cos(a), sin(a)], [0, -sin(a), cos(a)], [0, 0, 0]);
  const Y = (a) => mat([cos(a), 0, -sin(a)], [0, 1, 0], [sin(a), 0, cos(a)], [0, 0, 0]);
  const Z = (a) => mat([cos(a), sin(a), 0], [-sin(a), cos(a), 0], [0, 0, 1], [0, 0, 0]);
  const mul = (a, b) =>
    b.map((_, i) => {
      const c = i & 12,
        r = i & 3;
      return a[r] * b[c] + a[r + 4] * b[c + 1] + a[r + 8] * b[c + 2] + a[r + 12] * b[c + 3];
    });
  const M = (...m) => m.reduce(mul);
  const xyz = (a, x = 0, y = 0, z = 0) =>
    [0, 1, 2].map((i) => a[12 + i] + a[i] * x + a[4 + i] * y + a[8 + i] * z);
  const point = (a, ...v) => {
    const [x, y, z] = xyz(a, ...v);
    return { x, y, z };
  };
  const origin = (a) => a.slice(12, 15);
  const span = (a, b, length = 1) => {
    const v = sub(b, a),
      f = norm(v),
      s = norm(cross([0, 1, 0], f));
    return mat(
      s,
      cross(f, s),
      v.map((k) => k / length),
      a,
    );
  };
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const ease = (t) => unit(t) ** 2 * (3 - 2 * unit(t));
  const smooth = (a, b, t) => ease((t - a) / (b - a));
  function spline(rows, t) {
    const u = unit(t) * (rows.length - 1),
      i = min(rows.length - 2, Math.floor(u)),
      s = u - i;
    const a = rows[max(0, i - 1)],
      b = rows[i],
      c = rows[i + 1],
      d = rows[min(i + 2, rows.length - 1)];
    return b.map(
      (v, j) =>
        v +
        0.5 *
          s *
          (c[j] - a[j] + s * (2 * a[j] - 5 * v + 4 * c[j] - d[j] + s * (-a[j] + 3 * v - 3 * c[j] + d[j]))),
    );
  }
  const contactClouds = new Map();
  // The main view and the overlay each receive the normalized choices.
  // Exclude the same pieces from the depth, outline and contact passes.
  let wardrobe = {};
  function setWardrobe(removed) {
    wardrobe = removed;
  }
  const wearing = (id, key) => !key || !wardrobe[id]?.includes(key);
  // Apply a template's palette change once as the model is built. Keep
  // the lighter/darker pigment already painted into each vertex.
  function paletteFor(model) {
    const offsets = {};
    const palette = model?.paletteBase;
    if (palette) {
      for (const key of Object.keys(palette)) {
        if (model.colors[key] === palette[key]) continue;
        const base = rgb(palette[key]);
        offsets[key] = rgb(model.colors[key]).map((c, i) => c - base[i]);
      }
    }
    return offsets;
  }
  function recolor(parts, offsets) {
    const add = (values, delta) => {
      for (let j = 0; j < values.length; j++) values[j] = unit(values[j] + delta[j % 3]);
    };
    const fabric = [3, 10, 11],
      hair = [1, 2, 8, 9];
    for (const part of parts) {
      const key = hair.includes(part.style)
        ? "hair"
        : fabric.includes(part.style)
          ? "fabric"
          : part.style === 6 || part.style === 7
            ? "skin"
            : /^bow[LR]$/.test(part.group)
              ? "ribbon"
              : part.style === 5
                ? "trim"
                : part.group === "sash"
                  ? "ribbon"
                  : part.style === 4 || part.group === "torso"
                    ? "dress"
                    : null;
      const change = offsets[key];
      if (!change) continue;
      add(part.color, change);
      if (part.vertexColors) add(part.vertexColors, change);
    }
  }
  const activeId = () => globalThis.FuwaCharacter?.id ?? "deepseek";
  // The highlight arc is shared by the real-time shader and the unlit
  // export. Coordinates in the bent fringe plane, two radii, opacity.
  const highlights = [
    [-1.24, 0.13, 2.54, 3.55, 1],
    [2.32, 0.16, 1.32, 2.11, 0.77],
    [7.4, 0.57, 1.01, 1.57, 0.63],
    [-9.39, 0.17, 1.17, 1.72, 0.69],
    [-20.53, 0.71, 1.98, 3.14, 0.91],
    [-23.81, 0.38, 0.87, 1.21, 0.72],
    [14, 0.89, 1.89, 2.64, 0.97],
    [18.14, 1.21, 1.33, 2.25, 0.82],
    [22.49, 1, 1, 1.69, 0.65],
    [26.94, 0.65, 2.13, 3.52, 0.94],
    [-36.1, -0.8, 2.43, 3.9, 1],
    [36.1, -0.8, 2.43, 3.9, 1],
    [-31.6, 0.48, 1.22, 1.77, 0.54],
    [31.6, 0.48, 1.22, 1.77, 0.54],
  ];
  function shineFor(model) {
    const hair = rgb(model.colors.hair);
    return rgb(model.colors.light).map((channel, i) => (0.078 + 0.142 * channel) * (1 - 0.66 * hair[i] ** 2));
  }
  function bakeFringe(color, x, y, z, glint) {
    if (z <= 14) return color;
    const d = y + 25.34 + 0.00315 * x * x,
      h = x + 0.011 * x * d;
    let shine = 0;
    if (abs(d) < 6) {
      for (const [u, v, rx, ry, alpha] of highlights) {
        const r = hypot((h - u) / rx, (d - v) / ry);
        shine = max(shine, alpha * (1 - smooth(0.78, 1.22, r)));
      }
      shine *= smooth(14, 36, z);
    }
    const a = abs(x) - 0.021 * y;
    const seam = abs(y + 54.26 + 2.37 * smooth(0.73, 6.6, a) - 0.0522 * a * a);
    const shade = (1 - smooth(0.66, 2.41, seam)) * smooth(-2.36, 3.32, a) * (1 - smooth(14, 23, a));
    return color.map((c, i) => unit(c + glint[i] * shine - [0.097, 0.111, 0.125][i] * shade));
  }
  // Paint the large washes in rest space, once. The GLB exporter reads
  // these same vertex colours. Only the tiny catchlights need a shader.
  function paintLocks(items, base) {
    const indigo = rgb(base.hair),
      deep = rgb(base.shade),
      sea = rgb(base.light),
      ash = rgb("#728ad5"),
      dawn = rgb("#779bdf"),
      tailInk = rgb("#40559c");
    const fade = (a, b, t) => a.map((c, i) => mix(c, b[i], t));
    for (const m of items) {
      const kind = m.style;
      if (![1, 2, 8, 9].includes(kind)) continue;
      const paint = new Float32Array(m.positions.length);
      for (let i = 0; i < paint.length; i += 3) {
        const x = m.positions[i],
          y = m.positions[i + 1],
          z = m.positions[i + 2];
        const u = m.uv[(2 * i) / 3],
          v = m.uv[(2 * i) / 3 + 1];
        let color = indigo,
          depth = 0;
        if (kind === 8 || kind === 9) {
          const fringe = kind === 8;
          const blade = sin(TAU * u);
          const stem = 1 - smooth(0.12, 0.53, v);
          const end = fringe ? smooth(-14, 21, y - 0.6 * blade) : smooth(11, 48, y + 0.065 * z);
          // Keep the fringe opaque blue through its edge, including over skin.
          color = fade(indigo, fringe ? ash : dawn, end * (fringe ? 0.61 : 0.71));
          depth = (0.053 + 0.018 * end) * blade ** 6 - 0.024 * stem;
          if (m.name === "Crossed lock") depth += 0.041 * smooth(-25, 15, y);
          if (m.name === "Front curl") depth -= 0.014 * smooth(-30, 6, y) * smooth(-18, -4, x);
          if (m.name.startsWith("Bob ")) depth += 0.03;
          const front = cos(TAU * u) > 0.03;
          const part = m.name.startsWith("Parting ");
          if (part && front)
            depth +=
              0.12 *
              smooth(0.72, 0.95, blade * Math.sign(x)) *
              smooth(0.19, 0.44, v) *
              (1 - smooth(0.51, 0.93, v));
        } else if (kind === 2) {
          const bend = smooth(17, 57, y + 0.1 * z + 3.33 * cos(0.127 * x + 0.084 * z));
          color = fade(fade(indigo, deep, smooth(-35, 27, y) * 0.74), sea, bend);
          depth = 0.03 * sin(TAU * u) ** 6 + 0.024 * cos(0.09 * z + 0.15 * x) * bend;
          if (m.name.startsWith("Cheek wave ")) depth -= 0.036 * bend;
          const mantle = m.name.startsWith("Mantle ");
          if (mantle) {
            const slope = sin(TAU * u);
            const valley = smooth(0.59, 0.98, abs(slope));
            const edge = smooth(0.06, 0.26, v) * (1 - smooth(0.79, 0.97, v));
            const streak = abs(slope - 0.16 + 0.36 * cos(4 * v));
            const ribbon = y + 28 + 0.00204 * x * x - 0.5 * sin(0.31 * x);
            const shine = 1 - smooth(1.37, 6.09, abs(ribbon - 2 * slope));
            depth += edge * (0.033 * valley - 0.019 * cos(u * TAU));
            depth += 0.016 * smooth(0.17, 0.024, streak) * edge;
            const wash = 0.39 * shine * smooth(0.87, 0.23, abs(slope - 0.24)) * (0.68 + 0.32 * cos(0.49 * x));
            color = fade(color, sea, wash);
          }
        } else if (m.group === "head") {
          color = fade(indigo, deep, smooth(-8, 55, y));
          depth = 0.006 - 0.036 * smooth(-20, -65, y);
        } else if (m.group === "crest") {
          color = fade(deep, sea, smooth(0.07, 0.75, v));
        } else if (m.group === "tail") {
          const belly = 1 - smooth(-0.57, -0.31, sin(u * TAU) + 0.17 * cos(v * TAU) + 0.16 * cos(u * TAU));
          const glaze = smooth(0.08, 0.63, v) * (1 - smooth(0.7, 0.97, v));
          color = fade(tailInk, indigo, smooth(0.2, 0.96, v));
          color = fade(color, sea, 0.56 * glaze * belly);
          depth = 0.051 * cos(u * TAU * 2 + 0.75) * sin(v * PI) - 0.027 * glaze;
        } else if (m.group === "fluke") {
          const lip = sin(u * TAU);
          const wing = smooth(0.02, 0.81, v);
          color = fade(tailInk, sea, 0.27 * wing);
          depth = 0.054 * lip + 0.089 * (1 - wing) - 0.046 * sin(PI * v);
          depth -= 0.079 * smooth(0.29, 0.82, v) * smooth(0.126, 0.032, abs(lip + 0.43 - 0.34 * v));
        }

        paint.set(
          color.map((c) => unit(c - depth)),
          i,
        );
      }
      m.vertexColors = paint;
    }
  }
  // A smooth pair of weights bends each piece without separating embroidery,
  // cuffs or the ribs of a wing. Points remain in the parent's rest space.
  const pivots = {
    fringeTip: ["bang", 0, -16, 53],
    nape: ["head", 0, -7, -48],
    hem: ["torso", 0, -4, -12],
    tailFlex: ["tail", 13, -12, -45],
    wingL: ["torso", -26, -28, -8],
    wingR: ["torso", 26, -28, -8],
    lockL: ["curlL", -51, 16, -18],
    lockR: ["curlR", 51, 16, -18],
    thumbL: ["pawL", 6, -2, 1],
    thumbR: ["pawR", -6, -2, 1],
  };
  const parents = {
    bang: "head",
    curlL: "head",
    curlR: "head",
    earL: "head",
    earR: "head",
    bowL: "head",
    bowR: "head",
    brooch: "head",
    crest: "head",
    sash: "torso",
    tail: "torso",
    fluke: "tailFlex",
    mount: "torso",
    charm: "mount",
  };
  const parentOf = (name) => pivots[name]?.[0] ?? parents[name] ?? "Fuwa";
  function bindDetails(parts, model) {
    for (const m of parts) {
      const g = m.group,
        name = m.name;
      if (g === "bang") blend(m, "fringeTip", (_x, y, z) => smooth(-20, 16, y) * smooth(13, 48, z));
      else if (g === "head" && name.startsWith("Mantle ")) blend(m, "nape", (_x, y) => smooth(-13, 46, y));
      else if (g === "curlL" || g === "curlR")
        blend(m, g === "curlL" ? "lockL" : "lockR", (x, y) => smooth(7, 57, y + 0.45 * max(0, abs(x) - 55)));
      else if (g === "tail" && model.tail !== "arrow")
        blend(m, "tailFlex", (_x, y, z) => smooth(2, -39, y) * smooth(-12, -40, z));
      else if (
        g === "torso" &&
        /^(Bell skirt|Folded seam|Skirt lace|Gilt piping|Embroidery|Vine|Leaf|Whale|Spray)/.test(name)
      )
        blend(m, "hem", (_x, y, z) => smooth(-11, -41, z) * (0.3 + 0.7 * smooth(40, 8, y)));
      else if (g === "torso" && model.id === "gpt" && /^(Silk membrane|Wing |Pearl rib)/.test(name))
        blend(m, m.positions[0] < 0 ? "wingL" : "wingR", (x) => smooth(22, 52, abs(x)));
      else if ((g === "pawL" || g === "pawR") && (name === "Thumb" || name === "Mitten")) {
        const k = g === "pawL" ? 1 : -1;
        blend(
          m,
          g === "pawL" ? "thumbL" : "thumbR",
          (x, y, z) => smooth(4, 12, k * x) * smooth(-6, 2, z) * smooth(9, 0, y),
        );
      }
    }
    function blend(m, name, weight) {
      const a = m.positions,
        w = new Float32Array(a.length / 3);
      let used = false;
      for (let j = 0; j < a.length; j += 3) {
        const n = weight(a[j], a[j + 1], a[j + 2]);
        w[j / 3] = n;
        used ||= n > 0;
      }
      if (used) {
        m.secondary = name;
        m.weights = w;
      }
    }
  }
  function bend(bones, name, ...rotations) {
    const [parent, x, y, z] = pivots[name];
    return M(bones[parent], T(x, y, z), ...rotations, T(-x, -y, -z));
  }

  function sculpt(id = activeId(), { bake = false, controller = false, keyboard = false, numbers = false, compact = false } = {}) {
    const parts = [];
    const fish = id === "deepseek";
    const model = F.characters.find((c) => c.id === id);
    const base = model.paletteBase || model.colors;
    let group = "head",
      slot = null;
    const equip = (key = null) => {
      slot = key;
    };
    function net(name, material, U, V, fn, flip = false) {
      // Evaluate the same parametric surfaces at cursor resolution. Keep
      // symmetry planes, seam endpoints and the short rows of crisp trims.
      if (compact) {
        if (U > 10) U = max(8, 4 * Math.ceil(U / 10));
        if (V > 7) V = max(6, 2 * Math.ceil(V / 4.8));
      }
      const positions = [],
        normals = [],
        uv = [],
        indices = [];
      const read = (i, j) => positions[j * (U + 1) + i];
      for (let j = 0; j <= V; j++)
        for (let i = 0; i <= U; i++) {
          const u = i / U,
            v = j / V;
          positions.push(fn(u * TAU, v));
          uv.push(u, v);
        }
      for (let j = 0; j <= V; j++)
        for (let i = 0; i <= U; i++) {
          const du = sub(read((i + 1) % U, j), read((i + U - 1) % U, j));
          const dv = sub(read(i, min(j + 1, V)), read(i, max(0, j - 1)));
          normals.push(...norm(flip ? cross(dv, du) : cross(du, dv)));
          if (i < U && j < V) {
            const a = j * (U + 1) + i,
              b = a + 1,
              c = a + U + 1,
              d = c + 1;
            if (flip) indices.push(a, c, b, b, c, d);
            else indices.push(a, b, c, c, b, d);
          }
        }
      const [color, style = 0, width = 1] = material;
      const item = {
        name,
        group,
        slot,
        positions: positions.flat(),
        normals,
        uv,
        indices,
        color: rgb(color),
        style,
        width,
      };
      parts.push(item);
      return item;
    }
    function ball(name, material, center, radii, rot = null, U = 20, V = 12) {
      const tr = rot ? mul(T(...center), rot) : T(...center);
      return net(name, material, U, V, (a, v) => {
        const z = (v - 0.5) * (PI - 0.0002);
        return xyz(tr, radii[0] * sin(a) * cos(z), radii[1] * sin(z), radii[2] * cos(a) * cos(z));
      });
    }
    function lock(name, material, rows, { axis = [0, 0, 1], rings = 4, sides = 16, shape = null } = {}) {
      // Normalize circular sections before spline interpolation. A circular
      // ring adjacent to an elliptical one still needs two finite radii.
      rows = rows.map(([x, y, z, w, h = w]) => [x, y, z, w, h]);
      let prev = -1,
        P,
        A,
        B;
      return net(name, material, sides, rings * (rows.length - 1), (a, v) => {
        if (prev !== v) {
          P = spline(rows, v);
          const D = norm(sub(spline(rows, v + 0.001), spline(rows, v - 0.001)));
          A = norm(cross(D, axis));
          B = cross(A, D);
          prev = v;
        }
        const u = max(0.035, P[3]) * sin(a),
          w = max(0.035, P[4] ?? P[3]) * cos(a);
        const p = [0, 1, 2].map((i) => P[i] + A[i] * u + B[i] * w);
        return shape ? shape(p, a, v) : p;
      });
    }
    if (numbers) {
      // Soft, round number props with a white welt and a short handle.
      // Use the same two meshes for every character, independent of outfits.
      const six = [[9,-17], [4,-19], [-3,-18], [-10,-12], [-13,-2], [-13,8],
        [-9,16], [-1,19], [8,17], [13,10], [12,2], [6,-3], [-2,-4], [-9,-1], [-13,5]];
      const seven = [[-14,-18], [-6,-18], [6,-18], [13,-18], [14,-17],
        [11,-11], [3,1], [-2,11], [-4,19]];
      for (const [joint, stroke, tone] of [["six", six, "#258cfa"], ["seven", seven, "#ff7454"]]) {
        group = joint;
        lock("Handle", ["#ffca6a", 5, 1], [[0, 4, 0, 3], [0, -15, 0, 3], [0, -23, 0, 3]]);
        for (const [color, w, depth, z, ink] of [["#fffdf2", 8.8, 5.8, 0, 1.3], [tone, 6.25, 3.8, 4, 0.24]]) {
          const mat = [color, 4, ink];
          const rows = stroke.map(([x,y]) => [x, y - 39, z, w, depth]);
          lock(joint, mat, rows, { rings: 3, sides: 16 });
          for (const tip of [rows[0], rows.at(-1)])
            ball("Rounded tip", mat, tip.slice(0, 3), [w, w, depth]);
        }
        const shine = joint === "six" ? [-3, -60, 7.35] : [-7, -59, 7.4];
        ball("Glint", ["#fffef9", 5, 0], shine, [3.8, 1.3, 0.55], Z(joint === "six" ? -0.3 : 0), 10, 6);
      }
      return parts;
    }
    if (controller || keyboard) {
      (keyboard ? F.keyboard : F.pad).build({
        net,
        ball,
        lock,
        spline,
        group: (name) => {
          group = name;
        },
      });
      return parts;
    }
    const hair = ["#4361b1", 1, fish ? 0.84 : 1.05],
      tip = ["#4e70c1", 2, 0.96],
      pearl = ["#fffafd", 3, 1.05],
      navy = ["#313e7c", 4, 1.07],
      blue = [base.ribbon, 5, 0.55],
      gold = ["#efb364", 5, 0.28],
      skin = ["#fff1e8", 6, 0.649],
      shoe = ["#313056", 4, 1.22];
    // Colour follows the weave in the rest mesh. A pinched loop has
    // two lifted lips, a recessed centre line and a broad satin highlight.
    const dye = (mesh, shade) => {
      const c = new Float32Array(mesh.positions.length);
      for (let i = 0, j = 0; i < c.length; i += 3, j += 2) {
        const h = shade(mesh.uv[j] * TAU, mesh.uv[j + 1]);
        c[i] = unit(mesh.color[0] + h);
        c[i + 1] = unit(mesh.color[1] + 0.87 * h);
        c[i + 2] = unit(mesh.color[2] + (mesh.style === 3 ? 0.36 : 1.08) * h);
      }
      mesh.vertexColors = c;
    };

    function ribbon(label, material, length, h, depth) {
      for (const j of [-1, 1]) {
        const mesh = lock(
          label,
          material,
          [
            [0, 0, 0, 1.4, 1.46],
            [0.28 * length * j, 0, 0.22, 0.58 * h, 0.68 * depth],
            [0.67 * length * j, -0.052 * h, 0.05, h, depth],
            [0.87 * length * j, -0.04 * h, -0.12, 0.94 * h, 0.86 * depth],
            [0.956 * length * j, -0.01 * h, -0.24, 0.643 * h, 0.51 * depth],
            [length * j, 0, -0.34, 0.09, 0.09],
          ],
          {
            axis: [0, 0, 1],
            sides: 20,
            rings: 4,
            shape: ([x, y, z], a, v) => {
              const pinch = max(0, cos(a * 2));
              return [x - j * 0.135 * h * pinch * sin(v * PI), y, z - 0.327 * depth * pinch * sin(v * PI)];
            },
          },
        );
        dye(mesh, (a, v) => {
          const crease = smooth(0.55, 0.96, cos(a * 2));
          return 0.042 * sin(PI * v) - 0.189 * crease * (1 - smooth(0.25, 0.67, v)) - 0.057 * sin(a) ** 4;
        });
      }
    }
    // The face is a continuous round forehead, broad cheek plane, and
    // short, tucked chin. The iris paint follows the longitude of the mesh.
    // Design the profile in the sagittal plane first. Each section gives
    // height, half width, front-most depth and taper towards the temples.
    // Keep the eye bed slightly behind the forehead. The muzzle is not a
    // sphere: the small nose leads, followed by the lips and a tucked chin.
    if (id === "zani" || id === "doro") {
      addCostume();
      return finish();
    }
    const portrait = [
      [-43, 1, 12, 0.15],
      [-33, 35, 34, 25],
      [-25, 49, 48.8, 39],
      [-14, 54.8, 56.7, 45.5],
      [0, 56.62, 61.59, 45.85],
      [11, 56.3, 60.47, 44.25],
      [19, 55.47, 58.97, 42.32],
      [25.4, 54.62, 57.15, 39.6],
      [31, 54.46, 57.62, 40.13],
      [36, 53.73, 57.74, 40.55],
      [41, 52.67, 57.76, 41.2],
      [46, 50.63, 58.42, 40.12],
      [51, 46.25, 57.03, 36.72],
      [56, 38.61, 54.76, 31.33],
      [60, 26.98, 49.86, 23.97],
      [62.37, 13.84, 46.11, 14.18],
      [63.3, 0.12, 38.46, 0.13],
    ];
    const face = net("Cheeks", ["#fff0e9", 7, 0.58], 96, 48, (a, v) => {
      const [y, radius, front, depth] = spline(portrait, v);
      const x = radius * sin(a),
        c = cos(a);
      const bridge = 4.82 * smooth(24.54, 33.58, y) * smooth(49.62, 35.15, y);
      const lip = 2.75 * smooth(27.36, 39.19, y) * smooth(58.6, 47.2, y);
      const convexity = bridge * Math.exp(-((x / 13.67) ** 2)) + lip * Math.exp(-((x / 20.77) ** 2));
      return [x, y, front + depth * (c - 1) + max(0, c) * convexity];
    });
    for (let i = 0; i < face.positions.length / 3; i++) {
      const a = (face.uv[i * 2] - 0.5) * TAU;
      face.uv[i * 2] = 0.5 + (a + (a < 0 ? PI : -PI)) / 3.6;
      face.uv[i * 2 + 1] = (face.positions[3 * i + 1] + 14) / 82;
    }
    if (id === "penguin") {
      addCostume();
      return finish();
    }
    ball("Crown", hair, [0, -1, -10.6], [68.3, 61.37, 60.46], null, 56, 36);

    // A sloped cross section wraps a broad, thin lock around the brow.
    // Specify the outer edge depth explicitly so the tip can slide past
    // its neighbour without leaving a tube or a slit through the scalp.
    function sweep(name, style, rows, side = 1, width = 0.52) {
      return hairPanel(name, [style === 8 ? "#47639f" : "#415e99", style, width], rows, side, style === 8);
    }
    function hairPanel(name, material, rows, side = 1, detail = true) {
      // An unlit GLB has no fragment shader. Sample the narrow painted
      // marks more finely there without increasing per-frame vertex work.
      const fine = bake && detail;
      // In the baked mesh, devote most of the extra samples to the band
      // with highlights. Keep the tip and crown at their normal density.
      const sections = rows.length - 1,
        ticks = [0];
      if (fine)
        for (let i = 0; i < sections; i++) {
          const density = rows[i][1] < -18 && rows[i + 1][1] > -37 ? 24 : 5;
          for (let j = 1; j <= density; j++) ticks.push((i + j / density) / sections);
        }
      return net(name, material, fine ? 88 : 22, fine ? ticks.length - 1 : sections * 5, (a, v) => {
        const [x, y, z, w, depth, slope = 0, tilt = 0] = spline(
          rows,
          fine ? ticks[Math.round(v * (ticks.length - 1))] : v,
        );
        return [
          side * x + max(0.035, w) * sin(a),
          y + tilt * sin(a),
          z + side * slope * sin(a) + max(0.035, depth) * cos(a),
        ];
      });
    }
    for (const k of [-1, 1]) {
      const strand = (label, m, rows) =>
        lock(
          label + k,
          m,
          rows.map(([x, ...r]) => [k * x, ...r]),
        );
      group = k < 0 ? "curlL" : "curlR";
      if (!fish) {
        strand("Nape ", tip, [
          [13, -46, -32, 2, 2],
          [29, -26, -51, 22, 10],
          [35, 4, -49, 30, 16],
          [41, 31, -40, 27, 20],
          [42, 49, -34, 18, 18],
          [28, 61, -28, 0.2, 0.2],
        ]);
        strand(
          "Nape wave ",
          ["#4d6fc0", 2, 0.76],
          [
            [19, -47, -35, 1.5, 1],
            [34, -17, -51, 12, 10],
            [43, 10, -50, 15, 13],
            [53, 26, -45, 13, 10],
            [57, 43, -34, 10, 9],
            [49, 55, -29, 5, 6],
            [42, 56, -31, 0.22, 0.23],
          ],
        );
      }
      group = "head";
      strand("Temple ", hair, [
        [5, -51, 8, 1, 1],
        [29, -45, 24, 14, 12],
        [49, -25, 24, 18, 15],
        [56, 1, 19, 16, 16],
        [58, 22, 16, 13, 12],
        [54, 37, 13, 8, 9],
        [41, 49, 22, 0.1, 0.2],
      ]);
      if (!fish) continue;
      group = k < 0 ? "curlL" : "curlR";
      // Leave air between the falling locks. The outer turn and the
      // trailing tip follow the same secondary motion as the long back hair.
      strand("Wave ", tip, [
        [32, -39, -35, 2, 3],
        [52, -18, -33, 15, 19],
        [57, 7, -31, 20, 22],
        [61, 24, -27, 19, 23],
        [68, 42, -20, 16, 21],
        [67, 53, -17, 11, 17],
        [57, 60, -13, 6, 10],
        [49, 58, -5, 0.15, 0.16],
      ]);
      strand("Fanned ends ", tip, [
        [53, -10, -24, 0.13, 0.15],
        [60, 13, -24, 9, 13],
        [71, 29, -24, 11, 15],
        [81, 43, -20, 10, 14],
        [80, 55, -14, 8, 10],
        [72, 63, -7, 5.21, 7],
        [63, 64, -4, 0.1, 0.12],
      ]);
      strand(
        "Loose outer tip ",
        ["#4a7eb8", 2, 0.52],
        [
          [58, 11, -17, 0.3, 0.4],
          [69, 23, -21, 4, 6],
          [82, 34, -19, 4, 5],
          [91, 45, -13, 2.7, 3.7],
          [92, 55, -6, 1.66, 2.24],
          [87, 59, 1, 0.1, 0.1],
        ],
      );
      strand(
        "Reverse wave ",
        ["#334b83", 2, 0.65],
        [
          [36, -20, -37, 2, 3],
          [48, 1, -44, 14, 16],
          [50, 27, -42, 19, 17],
          [48, 43, -44, 17, 15],
          [42, 55, -44, 13.1, 14],
          [29, 65, -36, 7.4, 9],
          [18, 63, -32, 0.1, 0.1],
        ],
      );
      strand("Neck curl ", tip, [
        [59, 0, -6, 2, 5],
        [63, 20, -5, 12, 15],
        [71, 39, -2, 11, 14],
        [69, 54, 3, 11, 12],
        [59, 63, 12, 6.7, 8.2],
        [44, 58, 17, 0.1, 0.1],
      ]);
      strand(
        "Ripple ",
        ["#395990", 2, 0.57],
        [
          [47, 3, -12, 2, 3],
          [58, 20, -8, 13, 14],
          [60, 37, 2, 14, 18],
          [57, 50, 14, 11, 11],
          [61, 60, 19, 7, 7],
          [71, 63, 21, 3.1, 3],
          [77, 58, 23, 0.1, 0.1],
        ],
      );
      strand(
        "Nape ribbon ",
        ["#4970a9", 2, 0.61],
        [
          [56, 4, -37, 1, 1],
          [64, 20, -41, 7, 7],
          [68, 36, -35, 8, 9],
          [66, 49, -34, 9, 10],
          [57.1, 60, -36, 7, 6],
          [49.3, 65, -44, 2.7, 4.63],
          [53, 67, -47, 0.1, 0.13],
        ],
      );
      strand(
        "Cheek wave ",
        ["#344e80", 2, 0.54],
        [
          [55, 15, 24, 1, 2],
          [54, 30, 16.5, 5, 5],
          [49, 40, 18.5, 6, 5.7],
          [48, 46, 26, 5.6, 4.9],
          [54, 51, 32, 5.15, 4.8],
          [60, 56.67, 29, 4.11, 4.4],
          [59, 61.3, 23, 2.9, 3.1],
          [52, 65, 21, 1.41, 2.1],
          [47, 61, 15, 0.1, 0.1],
        ],
      );
      strand(
        "Fine return ",
        ["#39588f", 2, 0.39],
        [
          [56, 20, 19, 1, 2],
          [59, 30, 18, 3, 3],
          [63, 40, 22, 2.63, 2.06],
          [70, 47, 25, 2.32, 2.35],
          [76, 47, 23, 1.6, 1.5],
          [80, 43, 18, 0.1, 0.12],
        ],
      );

      group = "head";
      // Tuck the lowest lock in under the fringe, halfway down the cheek.
      sweep(
        "Bob " + k,
        9,
        [
          [8, -55, 20, 0.12, 0.1, 0],
          [28, -44.4, 25, 15, 9, -7],
          [47, -28, 27, 19, 15, -15],
          [53, -6, 25, 15, 15, -15],
          [55, 9, 24, 14, 13, -14],
          [54, 23, 23, 14, 10, -13.4],
          [52, 32, 25, 12, 9, -12],
          [48, 40, 31, 9, 7, -9],
          [42.5, 44.07, 38.53, 6.52, 4.91, -6.31],
          [38, 45.38, 43.5, 4.5, 3.48, -4.15],
          [33.31, 45.62, 47.82, 0.09, 0.14, 0],
        ],
        k,
      );
      sweep(
        "Cheek feather " + k,
        9,
        [
          [14, -52, 20, 0.1, 0.1, 0],
          [33, -41, 33, 13, 8, -6],
          [47, -26, 35, 13, 11, -12],
          [51, -7, 34, 12.2, 10.1, -11.64],
          [52, 13, 31.69, 11.45, 9.14, -10.3],
          [51, 24, 32.53, 10.28, 7.45, -9.1],
          [47.32, 32.17, 35.45, 7.22, 7.55, -8.78],
          [40.43, 37.72, 41.8, 5.03, 4.7, -5.4],
          [36.23, 38.98, 46.52, 3.68, 2.68, -3.46],
          [30.95, 38.91, 51.45, 0.09, 0.1, 0],
        ],
        k,
      );
      sweep(
        "Parting " + k,
        8,
        [
          [1, -57.4, 22, 0.12, 0.1, 0],
          [15, -50.3, 32, 12, 9, -2],
          [26, -38, 42, 16, 10.3, -6],
          [31, -24, 48.3, 16.6, 10, -8],
          [33.7, -13, 50.3, 14, 8.2, -8],
          [36.2, -3, 50.4, 11, 7.27, -6],
          [39.2, 6, 47.21, 7.7, 5, -5],
          [42.12, 14, 43.4, 4.88, 3.1, -3.22],
          [44.47, 21.88, 39.28, 0.1, 0.13, 0],
        ],
        k,
      );
      strand(
        "Temple wisp ",
        ["#48699d", 9, 0.32],
        [
          [34, -39, 28, 0.09, 0.1],
          [49, -29, 33, 1.6, 2.5],
          [60, -13, 35, 1.98, 2.58],
          [70.82, 1, 33, 1.32, 2.12],
          [71.86, 16, 29, 1.11, 1.7],
          [68.73, 28, 24, 0.78, 1.13],
          [60, 36, 18, 0.11, 0.1],
        ],
      );
    }
    if (fish) {
      // Sweep a fan from the whorl around the skull. Broad overlapping
      // sections close the back of the head, and turn into curls at the nape.
      const shell = [
        [-62.25, 0.035, 0.004, 0.14, 1.4],
        [-59, 0.21, 0.14, 2.17, 1.43],
        [-50, 0.42, 0.26, 3.8, 1.1],
        [-33, 0.59, 0.66, 4.3, 0.34],
        [-10, 0.83, 0.94, 5.3, -0.57],
        [11, 0.94, 1, 6.3, -0.95],
        [27, 0.89, 1.04, 6.15, -0.34],
        [39, 0.77, 1.09, 6.14, 1.89],
        [48, 0.63, 1.08, 4.8, 3.8],
        [54, 0.42, 0.94, 2.71, 2.19],
        [58, 0.025, 0.77, 0.14, -2.41],
      ];
      for (let i = -2; i <= 2; i++) {
        const side = i < 0 ? -1 : 1;
        const span = abs(i) / 2;
        net(
          "Mantle " + i,
          [base.hair, 2, 0.33],
          30,
          44,
          (a, v) => {
            const [row, gather, length, thick, sway] = spline(shell, v);
            const end = smooth(0.47, 1, v);
            const y = row + end * (3.72 * cos(i * 2.7) - 1.9 * span);
            const angle =
              i * 0.529 * mix(0.72, 1, smooth(0.03, 0.5, v)) +
              0.149 * sin(6.5 * v + i * 0.53 - 0.72) +
              0.032 * sway * side +
              0.47 * gather * sin(a);
            const fall = smooth(0.4, 0.9, v);
            const round = sqrt(max(0.004, 1 - ((y + 1) / 61.37) ** 2));
            const radial = mix(round, 0.96 - 0.12 * end + 0.1 * span, fall);
            const ridge = thick * (cos(a) - 0.66) + 0.36 + 1.92 * length;
            const rx = 68.3 * radial + ridge + span * end * 9;
            const rz = 60.46 * radial + ridge;
            return [rx * sin(angle), y, -10.6 - rz * cos(angle) + end * span * 1.1];
          },
          true,
        );
      }
      group = "bang";
      sweep("Crossed lock", 8, [
        [1, -58.63, 22, 0.1, 0.1, 0],
        [5, -50.4, 36, 9, 8, -0.72],
        [7.9, -35, 49, 13, 9, -1.6],
        [8.21, -20, 55.47, 12.25, 10.48, -1.84],
        [7.37, -6, 60, 9.26, 9, -1.23],
        [5.84, 3.42, 61.63, 7.62, 6.16, -0.83],
        [3.9, 10.16, 62.19, 5.13, 4.67, -0.64],
        [1.16, 13.34, 63.22, 5.04, 2.63, -0.28],
        [-1.68, 16.79, 62.67, 2.66, 1.69, -0.2],
        [-4.45, 18.66, 61.89, 1.63, 0.87, 0],
        [-8.55, 19.93, 61.33, 0.12, 0.08, 0],
      ]);
      sweep("Front curl", 8, [
        [0, -58.62, 21, 0.1, 0.1, 0],
        [-4.3, -50.6, 36, 10, 7, 0.63],
        [-7.72, -35, 50.3, 13.5, 9, 1.3],
        [-7, -20, 57.8, 12.8, 10.75, 1.2],
        [-5.36, -6, 61.8, 9.35, 9.35, 1.6],
        [-2.15, 3.15, 63.76, 8.46, 7.52, 1.38],
        [0.82, 9.88, 65.72, 6.16, 5.63, 1.42],
        [3.56, 13.45, 65.81, 4.01, 3.12, 0.34],
        [5.82, 15.96, 65.16, 2.3, 2.29, 0.18],
        [9.42, 17.58, 64.23, 0.08, 0.09, 0],
      ]);
      sweep(
        "Split tip",
        8,
        [
          [-10, -45, 36, 0.1, 0.1, 0],
          [-18, -30, 51, 5.52, 6.12, 1.52],
          [-19.4, -15, 56.4, 4.8, 7.8, 1.57],
          [-18.5, -4, 59, 3.65, 6.23, 1.2],
          [-17, 4, 60, 2.14, 4.43, 0.61],
          [-14.5, 10.56, 59.5, 1.2, 2.92, 0.51],
          [-10.28, 15.4, 58.66, 0.1, 0.1, 0],
        ],
        1,
        0.32,
      );
      sweep(
        "Trailing tip",
        8,
        [
          [12, -44, 37, 0.1, 0.1, 0],
          [18, -30, 52.1, 5.9, 6.7, -1.9],
          [19, -15, 57.1, 4.96, 6.52, -1.31],
          [19, -4, 58.72, 3.05, 5.62, -1.24],
          [17, 5.1, 59.4, 1.96, 4, -0.72],
          [14, 12, 59.66, 1, 2.8, -0.47],
          [9, 17.2, 58.88, 0.1, 0.1, 0],
        ],
        1,
        0.3,
      );
      group = "crest";
      lock(
        "Hook",
        hair,
        [
          [0, 6, 0, 0.1, 0.1],
          [4, -10, -1, 3.1, 3.1],
          [-1.5, -22, -6, 4.76, 4.29],
          [-14.4, -34.61, -15, 5.63, 4.64],
          [-30.61, -34.52, -27.3, 5.23, 5.27],
          [-44.18, -26.9, -34.1, 4.27, 3.88],
          [-53.25, -15.4, -38, 3.28, 2.86],
          [-55.27, -6.33, -39.32, 1.68, 1.71],
          [-53.46, 0.45, -37.71, 0.1, 0.11],
        ],
        { axis: [-0.48, 0, 1], rings: 5 },
      );
      group = "head";
      const arch = (a, r, z) => [r * sin(a), -r * 0.87 * cos(a), z * cos(a) + 1];
      const rail = Array.from({ length: 29 }, (_, i) => {
        const a = (i - 14) * 0.091,
          arc = abs(a);
        const r = 72.1 + 2.18 * sin(2.5 * arc) ** 2 - 1.05 * smooth(0.36, 0.03, arc),
          depth = 27.1 + 6.45 * sin(2 * arc) ** 2;
        return [...arch(a, r, depth), 3.73 + 0.53 * smooth(0.44, 0.06, arc), 6.61];
      });
      equip("band");
      lock("Alice band", ["#fffcfa", 3, 0.4], rail, { rings: 3, sides: 16 });
      for (let i = -6; i <= 6; i++) {
        const a = i * 0.1985,
          rot = M(Z(a), X(-0.25 * cos(a)));
        const tr = mul(T(...arch(a, 78.92, 20.32)), rot);
        net("Pleat " + i, [pearl[0], 10, 0.636], 26, 16, (phi, v) => {
          const q = (v - 0.5) * (PI - 0.001),
            l = cos(q) ** 0.548;
          const x = sin(phi) * l * (10.12 - 1.54 * v),
            z = cos(phi) * l * (7.82 - 2.38 * v);
          return xyz(
            tr,
            x,
            10.7 * sin(q) + 0.63 * cos(4 * a + q) - 0.93 * v,
            z + 1.49 * sin(x * 0.49 - 0.4) * v + 0.8 * v,
          );
        });
      }
      equip();
      for (const k of [-1, 1]) {
        group = k < 0 ? "earL" : "earR";
        const fin = [
          [-5, 0, 0, 3, 3],
          [2, 4, -6, 11, 7],
          [12, 12, -14, 11, 8],
          [24, 18, -27, 7, 5],
          [42, 20, -51, 0.16, 0.15],
        ];
        const finPath = (list) => list.map(([x, ...r]) => [k * x, ...r]);
        lock(
          "Ivory fin",
          pearl,
          finPath([
            [1, 8, 0, 1, 2],
            [7, 16, -9, 12, 8],
            [16, 21, -19, 12, 7],
            [30, 23, -32, 7, 5],
            [42, 20, -51, 0.05, 0.05],
          ]),
          {
            axis: [k * 0.7, 0, 1],
            rings: 10,
            shape: (p, a, v) => [p[0], p[1] - 1.32 * (1 - cos(v * TAU * 4.8)) * max(0, -sin(a) * k), p[2]],
          },
        );
        lock("Whale fin", ["#394685", 4, 0.97], finPath(fin), { axis: [0.72 * k, 0, 1] });
        // A fine ridge at the lower edge keeps the white scallops in shadow.
        for (let j = 0; j < 3; j++) {
          const u = 9.5 + j * 7.3;
          ball(
            "Fin scallop",
            pearl,
            [k * u, 23.25 + 1.36 * j, -1.25 * u + 2],
            [7.35 - j * 0.42, 5.9 - j * 0.43, 6.8 - j * 0.39],
            Y(0.67 * k),
            16,
            9,
          );
        }
        equip("bow");
        group = k < 0 ? "bowL" : "bowR";
        // A folded tab tucks behind the ear. It is visible from the side
        // in a free camera even when the ribbon faces the pointer.
        ball("Ribbon tab", ["#315f9d", 4, 0.31], [0, 0.6, -8.61], [4.14, 4.43, 11.89], null, 16, 10);
        ribbon("Bow loop", blue, 16.27, 9.53, 5.37);
        ball("Knot", blue, [0, 0, 3.15], [4.1, 4.67, 3.36], null, 16, 12);
        ball("Glint", ["#cef6ff", 0, 0], [-0.96, -1.32, 6.35], [0.84, 0.57, 0.46], Z(-0.42), 10, 7);
        equip();
      }
    }
    // Coat, scalloped skirt, gold stitching and the two sashes.
    group = "torso";
    ball("Padded tunic", navy, [0, 1, 0], [40.3, 35.15, 58.7], null, 40, 24);
    function dress(name, m, fn, U = 64, V = 22) {
      return net(
        name,
        m,
        U,
        V,
        (a, v) => {
          const [z, r, h] = fn(a, v);
          return [sin(a) * r, cos(a) * h, z];
        },
        true,
      );
    }
    // The gathers, lining and embroidery share a cut. v=0 follows the
    // scalloped hem and v=1 meets the waist, even in a side view.
    function tunic() {
      const cotton = [base.fabric, 3, 0.55],
        satin = [base.dress, 4, 0.78];
      const honey = [fish ? "#f0bd7b" : base.trim, 5, 0.12];
      const pleat = (a, v) => 11 * a + 0.42 * sin(3 * a) + 0.95 * (1 - v) * sin(4 * a);
      function cut(a, v) {
        const under = smooth(0.04, 0.9, cos(a));
        const crest = cos(pleat(a, v));
        const drop = cos(a) * 7.92 + 13.57 * cos(a) ** 2 + 0.99 * crest;
        const reach = mix(-42.4 + drop, -2.56 + 5.16 * cos(a) + 0.92 * under, v);
        const spread = sin(PI * (0.025 + 0.88 * v));
        const pleats = (1.39 * crest - 0.31 * cos(2 * pleat(a, v))) * (1 - 0.81 * v);
        const height = 42.48 + 7.21 * spread - 3.57 * v + pleats;
        const lower = mix(height, min(38.81, height - 0.44), under);
        return [reach, height + 5.68, lower];
      }
      // Pinch the fabric at the waist. The valleys of the folds carry
      // their own colour, so a turn cannot reverse the painted shadows.
      dye(dress("Bell skirt", satin, cut, 144, 24), (a, v) => {
        const fold = cos(pleat(a, v));
        const crease = smooth(-0.51, -0.97, fold);
        return (
          0.024 * sin(PI * v) + 0.014 * fold - 0.042 * crease * (1 - 0.53 * v) - 0.051 * smooth(0.76, 0.99, v)
        );
      });
      // Roll the ivory lining under both edges. The return closes the hem in rear view.
      for (const back of [true, false]) {
        const waves = back ? 17 : 16;
        const wave = (a) => cos(waves * a + 0.51 * sin(a * 3));
        const profile = back
          ? [
              [-1.3, -10],
              [-8.1, -8],
              [-12.24, -4.2],
              [-11.1, -0.74],
              [-7.42, 0.14],
              [-2.3, -0.97],
              [2.1, -4.1],
            ]
          : [
              [-3.5, -3],
              [-1, 1.67],
              [3.92, 3.6],
              [10.68, 2.8],
              [14.63, 0.5],
              [12, -3],
              [8.5, -7],
            ];
        const ruffle = dress(
          back ? "Skirt lace" : "Bib ruffle",
          cotton,
          (a, v) => {
            const [z, r, h] = cut(a, back ? 0 : 1);
            const [dz, dh] = spline(profile, v);
            const t = wave(a) * sin(PI * v);
            const push = dh + (back ? 1.83 : 1.21) * t;
            return [z + dz + (back ? -1 : 1) * 1.46 * t, r + push, h + push];
          },
          waves * 10,
          18,
        );
        dye(ruffle, (a, v) => {
          const valley = smooth(-0.3, -1, wave(a));
          return (
            -0.026 - 0.092 * valley * sin(PI * v) - 0.088 * smooth(0.67, 1, v) - 0.11 * smooth(0.28, 0.04, v)
          );
        });
      }
      // A rounded hem, narrow shadow and line of ochre piping.
      dress(
        "Folded seam",
        satin,
        (a, v) => {
          const [z, r, h] = cut(a, 0);
          const d = 1.99 * (1 + cos(v * PI));
          return [z - 1.23 * sin(v * PI), r - d, h - d];
        },
        144,
        8,
      );
      const trim = (a, v, lift) => {
        const [z, r, h] = cut(a, v);
        return [z, r + lift, h + lift];
      };
      dress("Gilt piping", honey, (a, v) => trim(a, 0.081 + 0.024 * v, 0.36), 144, 2);
      // The gold thread alternates a stitched sprig with a dot.
      const pos = (a, v) => {
        const [z, r, h] = trim(a, v, 0.46);
        return [r * sin(a), h * cos(a), z];
      };
      for (let j = 0; j < 20; j++) {
        const a = (TAU * j) / 20;
        if (j % 2) {
          for (const k of [-1, 1]) {
            lock(
              "Leaf",
              honey,
              [
                [...pos(a + 0.007 * k, 0.17), 0.14],
                [...pos(a + 0.039 * k, 0.206), 0.81],
                [...pos(a + 0.073 * k, 0.225), 0.06],
              ],
              { axis: [sin(a), cos(a), 0], sides: 7, rings: 3 },
            );
          }
          lock(
            "Vine",
            honey,
            [
              [...pos(a, 0.087), 0.38],
              [...pos(a, 0.173), 0.39],
              [...pos(a, 0.272), 0.68],
              [...pos(a, 0.3), 0.11],
            ],
            { axis: [sin(a), cos(a), 0], sides: 6, rings: 2 },
          );
        } else {
          ball("Embroidery", honey, pos(a, 0.174), [1.21, 0.74, 1.41], Z(-a), 8, 6);
        }
      }
      if (!fish) return;
      // Two tiny whale appliqués sit below the bow. Place each stitch
      // in pattern coordinates and follow the skirt as the cloth curves.
      for (const k of [-1, 1]) {
        const thread = ["#f7ead2", 3, 0.045];
        function stitch(x, y, h = 0.47) {
          const a = k * (1.237 - y / 45);
          const v = 0.563 + x / (cut(a, 1)[0] - cut(a, 0)[0]);
          const [z, r, d] = trim(a, v, h);
          return [r * sin(a), d * cos(a), z];
        }
        const sew = (tag, path) =>
          lock(
            tag,
            thread,
            path.map(([x, y, r]) => [...stitch(x, y), r, 0.39]),
            { axis: [k, 0.3, 0], sides: 10, rings: 3 },
          );
        sew("Whale", [
          [6.37, 0.25, 0.18],
          [5.27, 0.17, 2.93],
          [2.69, -0.11, 4.08],
          [0.28, 0.28, 3.79],
          [-2.36, 1.22, 2.14],
          [-5.1, 1.36, 1.26],
          [-6.7, -0.23, 0.63],
          [-6.92, -1.4, 0.08],
        ]);
        sew("Whale fluke", [
          [-6.83, -0.53, 0.21],
          [-7.48, -1.63, 1.03],
          [-8.74, -2.32, 0.91],
          [-9.71, -3.58, 0.1],
        ]);
        sew("Whale fluke", [
          [-6.88, -0.73, 0.28],
          [-6.46, -1.87, 1.16],
          [-5.48, -3.2, 0.78],
          [-4.93, -4.2, 0.08],
        ]);
        ball("Whale eye", ["#364978", 4, 0], stitch(3.44, 0.25, 1.0), [0.52, 0.67, 0.72], null, 8, 6);
        for (const j of [-1, 1])
          sew("Spray", [
            [2, -4, 0.08],
            [2 + 0.58 * j, -5.1, 0.42],
            [2 + 1.46 * j, -5.64, 0.54],
            [2 + 2.12 * j, -5.46, 0.09],
          ]);
      }
    }
    tunic();
    group = "sash";
    for (const k of [-1, 1]) {
      // A folded piece of satin with a pinched centre, rounded edges and a
      // separately hanging end. Use the back-facing surface for the crease.
      lock(
        "Ribbon loop",
        fish ? ["#fff8f1", 11, 0.61] : pearl,
        [
          [k * 1, 0, 0, 3.8, 5],
          [k * 9, -1, 0, 7.6, 7],
          [k * 18, -4, -0.2, 11.4, 9.3],
          [k * 24, -3.84, -0.25, 11.8, 9],
          [k * 29, -3.65, -0.32, 9.7, 8.8],
          [k * 31, -2.75, -0.34, 6.23, 5.4],
          [k * 32.7, -2.4, -0.3, 0.1, 0.1],
        ],
        {
          axis: [0, 0.1, 1],
          sides: 26,
          shape: (p, a, v) => [
            p[0],
            p[1] - (fish ? 0.92 : 0) * sin(v * PI),
            p[2] + (fish ? 3.65 : 2.5) * max(0, cos(2 * a)) * (1 - v),
          ],
        },
      );
      lock("Ribbon crease", fish ? ["#dcd1d9", 3, 0.03] : ["#c2bada", 3, 0.18], [
        [k * 3, 1, -5, 0.3, 0.45],
        [k * 12, 0.7, -7.5, 1.1, 1.6],
        [k * 21, -1.7, -8, 1.35, 1.4],
        [k * 28, -1, -8.2, 0.2, 0.18],
      ]);
      lock(
        "Sash end",
        fish ? ["#fff9f0", 11, 0.56] : pearl,
        [
          [k * 3, 1, -1, 2, 3],
          [k * (fish ? 10 : 12), 7, fish ? 1 : -8, 8.9, 4],
          [k * (fish ? 18.3 : 24), 14, fish ? 0 : -11, 9.8, 3.2],
          [k * (fish ? 24.5 : 35), 19, fish ? 1 : -5, 12, 3.3],
          [k * (fish ? 27.4 : 37), fish ? 22 : 27, fish ? -0.2 : -1, 10.6, 2.85],
          [k * (fish ? 29.36 : 37), fish ? 26.48 : 30, fish ? -0.65 : 1, fish ? 9.3 : 10, 0.22],
        ],
        {
          axis: [0, 0, 1],
          sides: 24,
          shape: (p, a, v) => [
            p[0] + k * (fish ? 1.5 : 3.5) * smooth(0.76, 1, v) * abs(sin(a)),
            p[1] + (fish ? 0.81 * cos(a * 2) * v : 0),
            p[2] + 1.1 * cos(2 * a),
          ],
        },
      );
    }
    if (fish) ball("Sash tie", ["#f2e7e5", 3, 0.24], [0, 4, 5], [6.52, 7.17, 8.92], null, 16, 12);
    ball("Back knot", pearl, [0, 0, -1], [7.3, 8, 9]);
    group = "brooch";
    ball("Collar", navy, [0, -2, -13], [33, 7, 19], null, 30, 12);
    if (fish) {
      ribbon("Velvet loop", ["#334581", 4, 0.72], 18.56, 7.61, 5.86);
      for (const k of [-1, 1]) {
        lock(
          "Folded collar",
          ["#fffbef", 3, 0.45],
          [
            [5 * k, -2, -4, 0.18, 0.17],
            [13 * k, -0.5, -5, 6.75, 5.53],
            [21 * k, 0.67, -6, 6.41, 4.12],
            [28 * k, -0.74, -9, 0.64, 0.55],
          ],
          { sides: 14 },
        );
      }
      ball("Bezel", gold, [0, 0.7, 4.5], [5, 5.2, 3.6]);
      ball("Sapphire", ["#2596ce", 5, 0.39], [0, 0.7, 6], [3.65, 4, 3.7]);
      ball("Catchlight", ["#fff3d2", 0, 0], [-1.11, -0.88, 9.19], [0.95, 0.82, 0.45], null, 12, 6);
      ball("Reflection", ["#7cd9ff", 0, 0], [0.51, 3.08, 8.83], [1.89, 0.76, 0.3], Z(-0.11), 12, 6);
    }
    // Cuffs are carried by the distal joint. Compression changes the length of
    // fabric between shoulder and cuff, never the proportions of a mitten.
    for (const k of ["L", "R"]) {
      group = "sleeve" + k;
      const sleeve = dress(
        "Sleeve",
        ["#3c497e", 4, 0.77],
        (a, v) => {
          const [z, r] = spline(
            [
              [-8, 0.07],
              [-4, 11],
              [3, 14.02],
              [10, 15.1],
              [18, 15.61],
              [26, 13.32],
              [34, 13.6],
              [41, 8.5],
              [46, 0.1],
            ],
            v,
          );
          const fold = sin(PI * v) * (0.61 * cos(6 * a + v * 3.73) + 0.32 * sin(5 * a - v));
          return [z, r + fold, 0.95 * r + fold];
        },
        34,
        28,
      );
      dye(sleeve, (a, v) => -0.053 * smooth(0.07, -0.79, cos(6 * a + v * 3.73)) * sin(PI * v));

      group = "paw" + k;
      const roll = (name, material, st, lobes = 0) =>
        net(
          name,
          material,
          lobes ? 64 : 28,
          10,
          (a, v) => {
            const [z, r] = spline(st, v);
            const phi = 8 * a;
            return [
              (r + lobes * cos(phi)) * sin(a),
              (r * 0.97 + lobes * cos(phi)) * cos(a),
              z + lobes * sin(phi),
            ];
          },
          true,
        );
      roll(
        "Sleeve band",
        ["#354579", 4, 0.61],
        [
          [-26, 11],
          [-23, 14.21],
          [-16, 14.03],
          [-11, 14.61],
          [-10, 10],
        ],
      );
      roll("Seam", gold, [
        [-16.47, 14.45],
        [-15.57, 14.53],
      ]);
      for (let j = 0; j < 8; j++) {
        const a = (j * TAU) / 8;
        ball("Seam stitch", gold, [14.38 * sin(a), 13.96 * cos(a), -16.12], [0.64, 0.71, 1.62], Z(-a), 8, 5);
      }
      const cuff = roll(
        "Lace cuff",
        ["#fff9f3", 3, 0.41],
        [
          [-12, 11],
          [-10.32, 14.36],
          [-6.15, 15.27],
          [-2.32, 14.12],
          [0.21, 11.23],
          [-1, 9.43],
        ],
        0.83,
      );
      dye(cuff, (a, v) => -0.084 * smooth(-0.11, -0.98, cos(8 * a)) - 0.081 * smooth(0.54, 0.08, v));
      ball("Mitten", skin, [0, 0, 0.4], [12.81, 11.76, 12.45], null, 28, 16);
      const inner = k === "L" ? 1 : -1;
      ball("Thumb", skin, [inner * 8.23, -3.19, 5.8], [4.69, 5.17, 5.58], Z(inner * 0.53), 18, 10);
      group = "leg" + k;
      ball("Sock", pearl, [0, 0, 14], [10.5, 10.5, 15]);
      group = "foot" + k;
      roll(
        "Foot frill",
        pearl,
        [
          [-24, 8],
          [-20, 13],
          [-15.1, 11],
          [-12, 7],
        ],
        1.1,
      );
      ball("Shoe", shoe, [0, 0, 0], [13.9, 14.6, 16.1], null, 24, 16);
      ball("Rounded outsole", ["#2e2c4b", 4, 0.95], [0, 1, 11], [13, 13.7, 5.83]);
      roll(
        "Sole rim",
        ["#343058", 4, 0.64],
        [
          [6, 12.1],
          [8, 13.6],
          [11, 13.3],
          [14, 10.7],
        ],
      );
      ball("Shoe highlight", ["#73688e", 0, 0], [-7, -7, 13.7], [2.3, 1.08, 0.67], Z(0.4));
    }
    if (fish) {
      group = "tail";
      // The tail tapers around a curved spine. The narrow root of each
      // fluke overlaps the stem throughout the independent pitch cycle.
      lock(
        "Whale tail",
        ["#425caa", 1, 0.91],
        [
          [0, 0, 4, 17, 14.77],
          [0.34, 3.15, -14.3, 17.39, 14.43],
          [3.8, 1.71, -31.39, 13.81, 12.63],
          [11.98, -5.7, -45.4, 10.46, 10.18],
          [18.47, -19.6, -50.73, 7.77, 7.66],
          [20.55, -36.8, -49.41, 6.2, 6.44],
          [19.43, -51.17, -46.29, 5.1, 5.3],
          [18, -62.52, -46.62, 3.34, 3.6],
        ],
        { axis: [1, 0, 0], rings: 6, sides: 24 },
      );
      group = "fluke";
      // Each cross section specifies the upper edge, lower edge and
      // thickness. The little dip where both blades meet stays on the joint.
      const fin = [
        [-1.84, -2.36, -2.16, 0.56, 0.14],
        [0.12, -9.91, 3.19, 0.48, 2.84],
        [3.4, -16.48, 5.71, 0.16, 3.97],
        [9.79, -21.62, 5.09, -0.74, 4.74],
        [16.04, -25.58, 1.92, -1.36, 4.53],
        [21.51, -27.92, -3.94, -1.54, 3.86],
        [24.54, -27.76, -9.11, -1.07, 2.88],
        [26.29, -25.56, -14.74, -0.81, 2.13],
        [26.95, -21.25, -20.91, -0.56, 0.16],
      ];
      for (const k of [-1, 1]) {
        net(
          "Fluke lobe " + k,
          ["#4764b4", 1, 0.84],
          24,
          34,
          (a, v) => {
            const [x, upper, lower, z, h] = spline(fin, v);
            return [
              k * x,
              mix(upper, lower, (sin(a) + 1) / 2) + k * 0.62 * v * v,
              z + h * cos(a) + k * 1.55 * v,
            ];
          },
          k > 0,
        );
      }
    }
    if (!fish) addCostume();
    return finish();
    function addCostume() {
      F.sculptCompanion(id, {
        parts,
        equip,
        hairPanel,
        net,
        ball,
        lock,
        spline,
        smooth,
        rgb,
        M,
        T,
        X,
        Y,
        Z,
        S,
        xyz,
        group: (name) => {
          group = name;
        },
      });
    }
    function finish() {
      bindDetails(parts, model);
      if (fish) paintLocks(parts, base);
      if (model.paletteBase) recolor(parts, paletteFor(model));
      // Bake in rest space, before the positions are skinned. No change to
      // the runtime contact hull, or to hand-painted hair like the honey bob.
      if (bake) {
        const glint = shineFor(model);
        for (const p of parts) {
          if (!["head", "bang"].includes(p.group) || ![1, 8, 9].includes(p.style)) continue;
          const points = p.positions;
          const paint = p.vertexColors || new Float32Array(points.length);
          for (let i = 0; i < points.length; i += 3) {
            const k = p.vertexColors ? paint.subarray(i, i + 3) : p.color;
            paint.set(bakeFringe(k, points[i], points[i + 1], points[i + 2], glint), i);
          }
          p.vertexColors = paint;
        }
        return parts;
      }
      // Reuse sampled mesh points to keep the rolling body tangent to the
      // ground. The hook and flukes are soft, so they are allowed to flex.
      const support = parts
        .filter(
          (part) =>
            !["fluke", "crest"].includes(part.group) && (model?.standEars || !/^ear[LR]$/.test(part.group)),
        )
        .map((part) => ({
          group: part.group,
          slot: part.slot,
          secondary: part.secondary,
          weights: part.weights?.filter((_, i) => i % 4 === 0),
          vertices: new Float32Array(part.positions.filter((_, i) => i % 12 < 3)),
        }));
      contactClouds.set(id, support);
      return parts;
    }
  }

  function rollAboutBody(bones, arms, legs, camera, theta, pitch, floor, angle, tuck) {
    const id = activeId();
    if (!contactClouds.has(id)) sculpt(id);
    const support = contactClouds.get(id);
    // Turn about the local shoulder axis, then reapply the orbit camera.
    // Reproject the already solved limbs too. This avoids swivelling a cuff
    // when the hand crosses the vertical axis halfway through a somersault.
    const unproject = M(T(0, floor, 0), Y(-theta), X(pitch), T(0, -floor, 0));
    const rotor = M(T(0, 128, 0), X(-angle), T(0, -128, 0), unproject);
    const local = {};
    for (const name in bones) local[name] = mul(rotor, bones[name]);
    let bottom = -Infinity;
    for (const { group, slot, vertices, weights, secondary } of support) {
      if (!wearing(id, slot)) continue;
      const m = local[group],
        n = local[secondary];
      for (let i = 0; i < vertices.length; i += 3) {
        const x = vertices[i],
          y = vertices[i + 1],
          z = vertices[i + 2];
        const h = m[13] + m[1] * x + m[5] * y + m[9] * z;
        bottom = max(bottom, n ? mix(h, n[13] + n[1] * x + n[5] * y + n[9] * z, weights[i / 3]) : h);
      }
    }
    const settle = (floor - bottom - 1.5) * max(tuck, smooth(0, 0.24, abs(sin(angle * 0.5))));
    const orient = mul(camera, T(0, settle, 0));
    for (const name in bones) bones[name] = mul(orient, local[name]);
    const transform = mul(orient, rotor);
    for (const chain of [...arms, ...legs])
      for (const joint of chain) Object.assign(joint, point(transform, joint.x, joint.y, joint.z));
  }

  const handOffset = (theta, k, hold = 0) => {
    const s = sin(theta),
      f = cos(theta);
    if (hold) return { x: 104 * s, y: 182 + 6 * f };
    const shoulder = k * 48 * f + 52 * s;
    const offset = clamp(k * 23 * f + 57 * s, -58, 58);
    return { x: shoulder + offset, y: 183 + 4 * f };
  };
  function pose(p, theta, headTheta, time, aim = null, elevation = 0) {
    const actor = globalThis.FuwaCharacter;
    const fish = actor.id === "deepseek";
    const s = sin(theta),
      f = cos(theta),
      sleep = unit(p.zzz),
      speed = unit(p.rush);
    const surge = p.surge,
      sway = p.sway,
      brake = max(0, surge),
      tuck = unit(p.tuck);
    const stride = p.stride,
      step = p.foot,
      press = unit(p.hit),
      cuddle = unit(p.hold);
    const gallop = smooth(0.42, 0.94, speed),
      bound = ease((stride + 0.23) / 1.23) * gallop;
    // Extend the limbs as they drive off the floor, then fold them at
    // the apex so the original pouncing silhouette remains legible.
    const push = stride * (1 - bound);
    const impact = gallop * ease((-step - 0.27) / 0.73);
    const lift = mix(p.lift, bound * 17 - 2.7 * impact, gallop);
    const floor = 194;
    const pitch = cameraPitch(f, elevation);
    // Orbit around the combined footprint of the hands and controller.
    const padWeight = p.board ? p.board.amount : p.pad ? (p.padWeight ?? 1) : 0;
    const camera = M(T(0, floor, 0), X(-pitch), Y(theta), T(0, -floor, -23 * padWeight));
    const bones = {};
    const at = (x, y, z, ...transforms) => M(camera, T(x, y, z), ...transforms);
    const airborne = unit(lift / 16),
      reach = unit(speed * 0.42 + airborne * 0.64),
      drop = unit(p.sit);
    const hinge = 0.085 * speed + 0.19 * airborne + 0.024 * step - 0.16 * tuck - 0.088 * brake;
    const windup = p.ready * (1 - cuddle) * (1 - tuck);
    const bob = sin(time * 2.6) * 1.1 * (1 - speed);
    const bellyY =
      152.5 - 0.94 * lift + drop - 2.1 * p.squash + bob * 0.27 + 3 * brake - 3 * windup - 15 * tuck;
    const headY =
      114.1 - 5.5 * (p.grip || 0) -
      10.9 * padWeight +
      (17.5 + 1.6 * p.dream) * sleep +
      1.5 * drop -
      1.36 * lift -
      4 * speed -
      7 * p.squash +
      bob +
      2.25 * press +
      7 * brake -
      13 * windup +
      9 * tuck -
      5.45 * s * s * (1 - sleep) * (1 - speed * 0.66) * smooth(-0.84, -0.03, f);
    const headZ =
      37.5 - 10 * (p.grip || 0) +
      5 * reach +
      3 * press -
      1.5 * sleep +
      4.56 * bound +
      19 * surge -
      8 * windup -
      2 * cuddle -
      19 * tuck;
    // An ear flick travels across the pair. It stays out of the input
    // model and fades away while rolling, moving fast or falling asleep.
    const earBeat = (k) => {
      const phase = time % 3.6;
      const n = phase - (k > 0 ? 1.32 : 1.53);
      const flick = sin(23 * n) * smooth(0, 0.041, n) * smooth(0.38, 0.105, n);
      const gain = fish
        ? 0.064
        : actor.id === "gemini"
          ? 0.22
          : actor.id === "grok"
            ? 0.157
            : actor.id === "zani"
              ? 0.18
              : 0;
      return gain * flick * (1 - speed) * (1 - tuck) * (1 - sleep);
    };
    const tilt = mix(
      p.nod * 0.41 + p.tilt * 0.1 - 0.12 * s * reach,
      -0.024 + 0.012 * sin(time * 1.64),
      sleep,
    );
    const facing =
      headTheta +
      0.036 * p.yaw * f -
      0.057 * s * s * s * (1 - sleep) * (1 - speed) * smooth(-0.65, 0, f) -
      (0.23 * speed + 0.493 * sleep + 0.2 * windup) * s +
      0.047 * s * max(0, -f);
    const pitchGoal =
      -0.034 + p.pitch * 0.072 + hinge * 0.2 - 0.14 * surge + 0.16 * windup - 0.054 * press - 0.52 * tuck;
    // In a side view an acceleration should lead with the brow. A full
    // upward pitch would put the lower lip ahead of the small nose.
    const lean = pitchGoal - (0.91 * max(0, pitchGoal + 0.012) + 0.01) * sin(facing) ** 2;
    const node = at(
      p.dx * 0.36 + s * bound + 11 * sway,
      headY,
      headZ,
      Y(facing - theta),
      Z(tilt),
      X(lean + (p.trainLift || 0)),
      S(
        0.981 + 0.02 * sleep - 0.19 * p.squash + 0.04 * impact,
        1.02 - 0.1 * sleep + 0.31 * p.squash - 0.06 * impact,
        1,
      ),
    );
    bones.head = node;
    bones.bang = M(node, T(0, -42, 34), Z(p.hair * 0.00186), X(0.018 * step - 0.026 * impact), T(0, 42, -34));
    for (const k of [-1, 1]) {
      const drift =
        p.hair * 0.003 + 0.024 * sin(time * 3.1 + k * 0.7) + (0.082 * p.trailYaw + 0.024 * k * p.thought);
      bones[k < 0 ? "curlL" : "curlR"] = M(
        node,
        T(k * 47, 3, -23),
        Z(drift + k * (0.04 * bound - 0.027 * impact)),
        X(0.085 * speed + 0.055 * step),
        S(
          1 + 0.02 * sleep,
          1 + (fish ? 0.178 * s * s * (1 - bound) + 0.097 * max(0, -f) : 0) - (fish ? 0.19 : 0.115) * sleep,
          1,
        ),
        T(-k * 47, -3, 23),
      );
    }
    const twist = -0.39 * s * s + 1.2 * max(0, -s) * max(0, f) + 0.96 * s * smooth(0.17, -0.67, f);
    bones.crest = M(
      node,
      T(4, -66 + (fish ? 1.2 : 0), 20),
      Y(twist),
      Z(p.curl * (fish ? 0.56 : 0.47)),
      X(0.12 * speed + 0.06 * sin(time * 4) - 0.67 * tuck),
      S(fish ? 0.985 : 1, (fish ? 0.938 - 0.106 * s * s : 1) + 0.17 * sleep + 0.085 * bound - 0.53 * tuck, 1),
    );
    bones.torso = at(
      4 * sway,
      bellyY,
      -35 + 10 * surge + 8 * tuck,
      X(hinge),
      Z(-0.024 * step),
      S(1.16 + 0.025 * drop, 1 + p.squash * 0.16, 1 + 0.045 * reach - 0.16 * tuck),
    );

    // Slide the bow over the skirt arc in profile, with the two loops
    // facing out. A fixed centre pin buries the nearer loop in the lace.
    bones.sash = fish
      ? M(
          bones.torso,
          T(-60 * sin(s * s * s), -56 * cos(s * s * s), -13),
          Y(1.31 * s),
          Z(0.13 * s),
          X(-0.51 + 0.1 * speed),
          S(0.955, 1, 1),
        )
      : M(bones.torso, T(0, -51, -16), Y(0.11 * step), X(-0.48 + 0.1 * speed), S(1.11, 1.08, 1.19));
    bones.brooch = M(
      node,
      T(0, 67.65 - 12 * sleep + 1.6 * tuck, 37.2 - 30 * sleep - 16 * tuck),
      Z(0.09 * stride),
      S(1 - 0.52 * sleep - 0.27 * tuck),
    );
    const wag = sin(time * 3.11) * 0.073 + 0.295 * p.tail + 0.078 * p.foot;
    if (actor.back) {
      // Book and train share the torso motion. Only the loose end hangs
      // from a pivot, so a turn cannot pull the binding off her back.
      bones.mount = M(bones.torso, T(0, 8, -25), X(-0.19));
      const silk = actor.back === "silk";
      const swing = clamp(
        0.25 * p.sway + 0.39 * p.trailYaw + 0.17 * step + 0.07 * sin(time * 3.6),
        -0.61,
        0.61,
      );
      bones.charm = M(
        bones.mount,
        T(18, -60, -47),
        Z(swing * (silk ? 1 : 0.74)),
        X((silk ? 0.4 : 0.18) * sin(time * 3.1 - 0.3) + 0.27 * speed - 0.18 * surge),
        Y(0.11 * p.sway),
      );
    }
    if (actor.tail) {
      bones.tail = M(
        bones.torso,
        T(-13 * s * max(0, -f) - 4 * s * bound, 8 - 19 * bound, -25 + 3 * bound),
        Z(0.105 * max(0, -f) * s - 0.33 * s * bound),
        Y(-wag - 0.1 * s + 0.49 * s * max(0, -f) + p.trailYaw),
        X(
          -0.19 +
            0.12 * step -
            0.05 * bound +
            0.04 * speed -
            0.09 * sleep -
            0.084 * max(0, -f) +
            0.075 * sin(time * 2.75) -
            0.33 * surge -
            0.42 * tuck,
        ),
        S(1, 1 - (fish ? 0.27 : 0.24) * max(0, -f) - 0.23 * tuck, 1 - 0.19 * tuck),
      );
      const stiffness = actor.tail === "dragon" ? 0.56 : actor.tail === "cat" ? 1.26 : 1;
      if (actor.tail !== "arrow") {
        // Let the flexible whale stem counter the rotation at its root.
        // Stops and sharp turns still drive the delayed bend.
        const counter = fish
          ? clamp(
              -0.125 * p.tail + 0.057 * step + 0.19 * (p.inertia ?? 0) - 0.073 * sin(time * 3.24),
              -0.32,
              0.32,
            )
          : clamp(
              0.166 * p.tail + 0.093 * step + 0.184 * (p.inertia ?? 0) + 0.062 * sin(time * 3.24),
              -0.33,
              0.33,
            );
        bones.tailFlex = bend(
          bones,
          "tailFlex",
          Z(counter * stiffness),
          X(
            (-(fish ? 0.105 : 0.12) * surge +
              0.094 * (p.tassel ?? 0) +
              (fish ? 0.021 * stride : 0.069 * stride) -
              0.089 * tuck) *
              stiffness,
          ),
        );
        bones.fluke = M(
          bones.tailFlex,
          T(18, -60, -47),
          Y((PI * 0.92 - abs(F.wrap(theta))) * F.clamp(s * 2.2, -1, 1) + 0.16 * sin(time * 3.4)),
          Z(wag * (0.86 - 0.62 * sleep) + 0.4 * p.trailYaw),
          X(
            fish
              ? (1 - tuck) *
                  (0.107 * sin(time * 3.11 - 1.29) + 0.13 * step + 0.16 * p.fins + 0.21 * p.trailYaw)
              : 0,
          ),
          S(fish ? 1 : 1.08, fish ? 1.08 : 1.12, 1),
        );
      }
    }
    const board = p.board ? F.keyboard.pose({ at, X, Y, S }, padWeight) : null;
    const pad = p.pad ? F.pad.pose({ M, T, X, Y, Z, S, at }, p.pad, time, p.quietPad, padWeight) : null;
    const raising = p.numbers > 0.002 && !pad && !board ? unit(p.numbers) : 0;
    const numbers = raising ? {} : null;
    const arms = [],
      legs = [];
    for (const k of [-1, 1]) {
      const tag = k < 0 ? "L" : "R";
      const near = -k * sin(facing),
        turn = cos(facing);
      const fold =
        smooth(0.02, -0.59, turn) * smooth(0.1, 0.5, near) +
        smooth(0.07, 0.64, turn) * smooth(0.07, 0.46, -near);
      bones["ear" + tag] = M(
        node,
        T((fish ? 69 : 67) * k, -8 - 7.5 * max(0, -f), -7),
        Y(-k * 0.8 * fold + k * 0.46 * smooth(0.06, -0.65, turn) * smooth(0.06, 0.44, -near)),
        Z(
          k *
            ((fish ? 0.022 : 0) +
              p.fins * 0.53 +
              earBeat(k) +
              0.041 * sin(3 * time - 0.5 * k) -
              0.215 * max(0, -f)),
        ),
        X(0.07 * step),
      );
      bones["bow" + tag] = globalThis.FuwaCharacter?.clipsAtTemple
        ? M(node, T(k * 66, -6, 30), Y(k * 0.8), Z(k * (0.045 * sin(3 * time - k) - 0.04) + p.hair * 0.003))
        : M(
            node,
            T(
              k * (68.5 + 9.8 * abs(near) - 12.7 * max(0, -near) - 4.6 * max(0, -turn)),
              -11 - 8.1 * max(0, -turn),
              -5.3 + 35.8 * turn,
            ),
            Y(k * (1.4 - 1.08 * turn)),
            T(0, 0, 6.21 * smooth(0.08, 0.95, turn) + 7.74 * smooth(0.11, 0.89, -turn)),
            Z(-k * 0.16),
            S(1.05 + 0.18 * abs(near), 1.04 + 0.08 * abs(near), 1),
          );
      const ly = k < 0 ? p.ly : p.ry,
        gest = max(0, 166 - ly) * (1 - speed) * (1 - sleep) * (1 - cuddle);
      const raise = k === p.side ? windup : 0;
      const touchKey = k < 0 ? p.keyL : p.keyR;
      const handUp = min(gest * 0.65, 26) + max(0, k * step) * 9 + 35 * raise + 22 * touchKey;
      const wave = k === p.side ? p.stars : 0;
      const shoulder = origin(
        at(
          k * (48 + 4 * wave + 13 * raise * abs(s) - 7 * tuck),
          179 - 11 * tuck - lift * 1.14 - 10 * reach - gest * 0.28 - 17 * raise,
          49 + 14 * reach + 7 * push + 4 * surge + 11 * cuddle - 8 * raise - 10 * tuck + 3 * touchKey,
        ),
      );
      const spread =
        35 +
        raise * (9 + 37 * abs(s)) +
        7 * sleep +
        9 * p.joy +
        2 * speed +
        wave * (29 + 8 * sin(time * 16)) +
        gest * 0.1;
      const paw = origin(
        at(
          k * mix(spread - 14 * tuck, 11, cuddle),
          181.1 - 1.19 * lift - 10 * speed - handUp + 0.65 * sleep - 4 * k * stride - 7 * wave - 7 * tuck,
          87 +
            10 * reach +
            14 * push +
            2 * k * stride +
            5 * surge +
            7 * press +
            4 * bound -
            9 * impact +
            10 * p.heart +
            11 * cuddle -
            32 * raise -
            19 * tuck,
        ),
      );
      if (tuck > 0) {
        // Bring the hands around the jaw, following the rotated skull.
        // Using the normal reaching pose here would put both cuffs on the brow.
        const cheek = xyz(node, k * 41, 49, 54);
        const elbow = origin(at(k * 51, 157, 16));
        for (let i = 0; i < 3; i++) {
          paw[i] = mix(paw[i], cheek[i], tuck);
          shoulder[i] = mix(shoulder[i], elbow[i], tuck);
        }
      }
      if (p.thought > 0.001 && k === -1) {
        const weight = unit(p.thought);
        const rest = xyz(node, k * 38, 44 + 1.2 * sin(4 * time), 57);
        const elbow = origin(at(k * 48, 164, 42));
        for (let i = 0; i < 3; i++) {
          paw[i] = mix(paw[i], rest[i], weight);
          shoulder[i] = mix(shoulder[i], elbow[i], weight);
        }
      }
      if (sleep > 0) {
        // Rest both hands under the cheeks even when the hips are still to one side.
        const rest = origin(at(0, 181.6, headZ, Y(facing - theta), T(k * 40, 0, 48)));
        for (let i = 0; i < 3; i++) paw[i] = mix(paw[i], rest[i], sleep);
      }
      if (aim) {
        const weight = max(cuddle, k === p.side ? press : 0);
        if (weight > 0.001) {
          const d = hypot(aim.x - shoulder[0], aim.y - shoulder[1]) || 1;
          const candidate = [
            aim.x + (cuddle > 0.1 ? k * 11 * clamp(f * 1.45, -1, 1) : (-12 * (aim.x - shoulder[0])) / d),
            aim.y + (cuddle > 0.1 ? -3 + k * 5 * s : (-12 * (aim.y - shoulder[1])) / d),
          ];
          paw[0] = mix(paw[0], candidate[0], weight);
          paw[1] = mix(paw[1], candidate[1], weight);
        }
      }
      // The doll's anatomical right is L in the front-facing artwork.
      // A lifted left hand or a blink must never move the OS pointer.
      if (p.pointing && k === -1 && !tuck) {
        const reach = origin(
          at(
            -49 + 3 * step,
            179.4 + 3.2 * press - 1.8 * sleep - 1.1 * lift - 40 * p.edge,
            104 + 3.2 * speed + 2 * press + 59 * p.edge,
          ),
        );
        const elbow = origin(at(-48, 172 - 21 * p.edge, 52 + 41 * p.edge));
        for (let j = 0; j < 3; j++) shoulder[j] = mix(shoulder[j], elbow[j], p.edge);
        for (let j = 0; j < 3; j++) paw[j] = reach[j];
      }
      if (board && !(p.pointing && k === -1)) {
        const [x, y, z] = p.board.hands[k > 0 ? 0 : 1];
        // Reach from under the cheek. Extend the forearm towards distant
        // rows so that the cuff always ends at the base of the mitten.
        const hit = xyz(board.shell, x, y + 3.3, z);
        const elbow = origin(at(42 * k - 0.17 * x, 167, 65 + max(0, -y) * 0.72));
        for (let j = 0; j < 3; j++) {
          paw[j] = mix(paw[j], hit[j], padWeight);
          shoulder[j] = mix(shoulder[j], elbow[j], padWeight);
        }
      }
      if (pad) {
        const a = p.pad;
        const push =
          k > 0 ? max(...a.slice(16, 20), a[8], a[10], a[14]) : max(...a.slice(4, 8), a[9], a[11], a[15]);
        const stick = k > 0 ? 0 : 2;
        // Her left thumb faces camera-right. The caps, not the camera,
        // determine the centre of each hand when a stick moves.
        const x = -k * (31.17 - 14 * hypot(a[stick], a[stick + 1])) + a[stick] * 2.73;
        const y = 14.62 + 2.8 * a[stick + 1];
        const grip = xyz(pad.shell, x, y, 15.75 + 5.67 * hypot(a[stick], a[stick + 1]));
        // Move each hand to the pressed cap. Shoulder buttons remain
        // under the fingers so the wrist still rests on the case.
        const keys = k > 0 ? [12, 13, 14, 15, 10] : [0, 1, 2, 3, 11];
        const target = keys.reduce((i, j) => (a[i + 4] >= a[j + 4] ? i : j));
        const reach = a[target + 4];
        const top = xyz(pad["button" + target], -k * 2.1, 3.82, target < 12 && target > 9 ? 13.6 : 10.82);
        for (let j = 0; j < 3; j++) grip[j] = mix(grip[j], top[j], reach);
        if (push > reach) grip[1] += 1.8 * (push - reach);
        for (let j = 0; j < 3; j++) paw[j] = mix(paw[j], grip[j], padWeight);
      }
      if (p.grip > 0) {
        const y = 162 - 0.29 * lift - 4.5 * abs(step), z = 108 + 2 * speed;
        const hand = origin(at(k * 21, y, z)), base = origin(at(0, y, z));
        const elbow = origin(at(k * 36, 173 - lift * 0.64, 64 + 4 * speed));
        const fit = (152 + 24 * elevation) / 152;
        hand[0] += clamp(base[0] + k * p.spanX * fit - hand[0], -12, 12);
        hand[1] += clamp(base[1] + k * p.spanY * fit - hand[1], -16, 16);
        for (let j = 0; j < 3; j++) {
          shoulder[j] = mix(shoulder[j], elbow[j], p.grip);
          paw[j] = mix(paw[j], hand[j], p.grip);
        }
      }
      if (numbers) {
        // Raise the shoulder with the hand, keeping the cuff on the wrist.
        const up = -k * p.seesaw;
        const elbow = origin(at(k * (53 + 3 * up), 157 - lift - 11 * up, 54));
        const hand = origin(at(k * (78 + 4 * up), 151 - lift - 29 * up, 96 + 3 * up));
        for (let j = 0; j < 3; j++) {
          shoulder[j] = mix(shoulder[j], elbow[j], raising);
          paw[j] = mix(paw[j], hand[j], raising);
        }
      }
      const gap = sub(paw, shoulder),
        screen = hypot(gap[0], gap[1]);
      const cap = p.pointing && k === -1 ? 1 : mix(min(1, 51.8 / max(0.01, screen)), 1, padWeight);
      paw[0] = shoulder[0] + cap * gap[0];
      paw[1] = shoulder[1] + cap * gap[1];
      const upper = span(shoulder, paw, 46);
      const end = span(shoulder, paw, hypot(...sub(paw, shoulder)));
      bones["sleeve" + tag] = upper;
      bones["paw" + tag] = M(end, T(0, 0, hypot(...sub(paw, shoulder))), S(1, 1 - 0.075 * drop, 1));
      arms.push([point(upper), point(upper, 0, 0, 22), point(bones["paw" + tag])]);
      if (numbers) {
        // Pivot at the solved wrist, keeping the stems upright as arms bend.
        const lean = k * (0.18 + 0.25 * (1 - raising)) - 0.07 * p.seesaw;
        numbers[k < 0 ? "six" : "seven"] = M(
          T(...paw), X(-pitch), Y(theta - k * 0.12), Z(lean), S(raising));
      }
      const thigh = point(bones.torso, k * 19, 12, -24);
      const heel = origin(
        at(
          k * (21 + 0.6 * stride - 1.7 * bound) - 9 * s * bound,
          178.3 - 0.23 * lift - 9 * max(0, -k * step) + k * stride * 11 - 1 * bound - 19 * tuck,
          -98 + 5 * k * stride - 3 * speed - 4 * sleep - 7 * bound - 10 * push + 29 * tuck,
        ),
      );
      const leg = span([thigh.x, thigh.y, thigh.z], heel, 30);
      bones["leg" + tag] = leg;
      bones["foot" + tag] = M(
        T(...heel),
        X(-pitch),
        Y(theta),
        X(-0.12 - 0.28 * step * k + 0.65 * bound + 0.83 * tuck),
        Y(PI + k * 0.16),
        Z(0.27 * stride),
      );
      legs.push([thigh, point(leg, 0, 0, 15), point(bones["foot" + tag])]);
    }
    // The light tips follow a separate, later response than the heavy roots.
    // A sampled clip and live momentum use the same rest pivots and limits.
    const inertia = p.inertia ?? 0,
      tassel = p.tassel ?? 0;
    const hairSwing = clamp(0.0021 * p.hair + 0.075 * p.trailYaw + 0.106 * inertia, -0.19, 0.19);
    const tipLift = clamp(0.079 * surge + 0.068 * speed + 0.037 * step + 0.052 * tassel, -0.14, 0.17);
    bones.fringeTip = bend(bones, "fringeTip", Z(0.53 * hairSwing), X(0.25 * tipLift));
    if (fish) bones.nape = bend(bones, "nape", Z(0.61 * hairSwing), X(0.67 * tipLift));
    bones.hem = bend(
      bones,
      "hem",
      Y(0.078 * inertia + 0.042 * p.sway),
      X(-0.084 * airborne + 0.035 * tassel - 0.045 * step - 0.03 * p.tail),
    );
    for (const tag of ["L", "R"]) {
      const k = tag === "L" ? -1 : 1;
      const weight = actor.id === "phrolova" ? 0.76 : actor.id === "grok" ? 1.14 : 1;
      bones["lock" + tag] = bend(
        bones,
        "lock" + tag,
        Z((hairSwing + k * (0.025 * sin(time * 3.25) + 0.04 * airborne)) * weight),
        X(tipLift * weight),
      );
      if (actor.id === "gpt") {
        const beat = 0.09 * sin(time * 2.67) + 0.22 * airborne + 0.13 * p.joy - 0.26 * tuck - 0.1 * sleep;
        bones["wing" + tag] = bend(
          bones,
          "wing" + tag,
          Z(-k * beat),
          Y(k * (0.08 * speed + 0.08 * step - 0.29 * tuck)),
        );
      }
      const grip = p.board
        ? padWeight * unit((25 - p.board.hands[k > 0 ? 0 : 1][2]) / 10)
        : p.pad
        ? padWeight *
          max(
            0.34,
            k > 0
              ? max(p.pad[8], p.pad[10], ...p.pad.slice(16, 20))
              : max(p.pad[9], p.pad[11], ...p.pad.slice(4, 8)),
          )
        : max(
            cuddle, raising,
            k === p.side ? max(0.74 * press, p.stars * (0.34 + 0.25 * sin(16 * time))) : 0,
            k < 0 ? p.keyL : p.keyR,
          );
      bones["thumb" + tag] = bend(
        bones,
        "thumb" + tag,
        X(-0.34 * grip),
        Y(0.23 * k * grip),
        Z(-0.13 * k * grip),
      );
    }
    if (p.roll || tuck > 0.0001) rollAboutBody(bones, arms, legs, camera, theta, pitch, floor, p.roll, tuck);
    const tail = !bones.tail
      ? []
      : bones.tailFlex
        ? [
            point(bones.tail),
            point(bones.tail, 3.8, 1.71, -31.4),
            point(bones.tailFlex, 13, -12, -45),
            point(bones.fluke),
          ]
        : [point(bones.tail), point(bones.tail, 24, -57.5, -38)];
    const orbit = max(0, elevation);
    // At a 3/4 view the outboard shoulder key can be farther out than
    // the hat. Include both handles in the orbit and keep side views clear.
    const radius = p.pointing
        ? 152 + 48 * orbit
        : mix(152 + 24 * orbit, max(166 + 12 * orbit, 134 + 53 * abs(s) + 16 * abs(s * f)), padWeight),
      center = 105 + mix(52 * orbit * smooth(0, 0.4, orbit), 74 * orbit, padWeight);
    return {
      bones,
      pad,
      board,
      numbers,
      radius,
      center,
      hip: point(bones.torso, 0, 3, -21),
      chest: point(bones.torso, 0, -5, 30),
      neck: point(bones.head, 0, 31, -27),
      head: point(bones.head, 0, 58, 0),
      arms,
      legs,
      tail,
      angle: tilt,
      floor,
      front: f,
      side: s,
      form: "plush",
      facing,
      pitch,
    };
  }

  // A contact lives on the actual foot bone, so boots, slippers and bare
  // paws use the same attachment even while a leg is kicking. Coordinates
  // here include exactly the orbit fit used by painter.draw.
  const cameraPitch = (front, elevation) => 0.025 + 0.142 * smooth(0.1, -0.86, front) + elevation;
  const chainSpacing = 0.86;
  function chainOrbit(angle) {
    const c = cos(angle);
    return 0.245 + (c > 0 ? 0.83 : 0.68) * c * c;
  }
  // Projected forward is [sin(yaw), cos(yaw) * sin(pitch)]. Invert that
  // projection for a screen-space tangent, otherwise the small diagonal
  // error at each join can accumulate to a whole seat along the train.
  function chainAngle(dx, dy) {
    let angle = Math.atan2(dx, dy);
    if (abs(dx * dy) < 0.001) return angle;
    for (let i = 0; i < 5; i++) {
      const pitch = cameraPitch(cos(angle), chainOrbit(angle));
      angle = mix(angle, Math.atan2(dx * sin(pitch), dy), 0.65);
    }
    return angle;
  }
  function chainInterval(dx, dy) {
    const angle = chainAngle(dx, dy), c = cos(angle), elevation = chainOrbit(angle);
    const depth = sin(cameraPitch(c, elevation));
    // 218 model units from the reaching palm to the back of the shoe.
    return (218 / 240) * (152 / (152 + 24 * elevation)) * hypot(sin(angle), c * depth);
  }
  function projected(view, point) {
    const { scale, rig } = view, k = (152 / rig.radius) * scale;
    return { x: view.x + point.x * k, y: view.y + 105 * scale + (point.y - rig.center) * k };
  }
  function feet(view) {
    return ["footL", "footR"].map((joint) =>
      projected(view, point(view.rig.bones[joint], 0, -16, 14)));
  }
  // Keep both signs legible in live following, including a side-on train.
  // Only the rendered view turns, so steering and the manual orbit stay intact.
  function faceNumbers(v) {
    if (!v.pose.numbers) return;
    const away = 1 - smooth(0, 0.86, v.pose.numbers);
    v.headTheta = F.wrap(v.headTheta ?? v.theta) * away;
    v.theta = F.wrap(v.theta) * away;
    v.elevation = (v.elevation || 0) * away;
  }
  // Keep seats on their own section of the path. A turn rotates the body
  // under the head. At a hairpin the join opens, rather than stretching
  // a forearm or pulling the whole train through the inside of the bend.
  function attachTrain(owner, seats, width, height, dt, reduced) {
    const active = activeId(), links = owner.links ??= new Map();
    const size = seats[0].scale * 240;
    const track = seats.map((v, i) => (i ? v.track : owner.pointer) || { x: v.x, y: v.y });
    const free = (v) => !v.pose.board && !v.pose.pad &&
      (v.act === "idle" || v.act === "sit" || v.act === "sleep" ||
       v.act === "walk" || v.act === "run") && v.pose.tuck < 0.05;
    const blend = (hz) => reduced ? 1 : F.smooth(hz, min(dt, 0.08));
    try {
      for (let i = 0; i < seats.length; i++) {
        const v = seats[i], prev = seats[i - 1];
        // A hand serving as the OS hotspot takes priority over all joins.
        if (v.paw) continue;
        const a = track[max(0, i - 1)], b = track[min(i + 1, seats.length - 1)];
        const dx = a.x - b.x, dy = a.y - b.y;
        const old = links.get(v.character);
        const direction = hypot(dx, dy) > 0.22 * size ? chainAngle(dx, dy) : old?.angle ?? v.theta;
        const angle = old ? old.angle + F.wrap(direction - old.angle) * blend(20) : direction;
        if (v.act === "type" && !v.pose.board && F.keyboard) Object.assign(v, F.keyboard.preview(v));
        const facing = v.headTheta ?? v.theta;
        const gaze = clamp(F.wrap(facing - angle), -0.53, 0.53);
        // Let the reaching leader turn back towards the real hit point
        // during the windup. Followers copy the gesture on their own track.
        const touch = !i && owner.pointer && !v.preview
          ? smooth(0, 0.87, v.pose.hit + v.pose.hold + 0.8 * v.pose.ready)
          : 0;
        v.theta = F.wrap(angle + touch * F.wrap(v.theta - angle));
        const look = v.theta + 0.35 * gaze - (i ? 0.48 : 0.25) * sin(v.theta);
        v.headTheta = look + touch * F.wrap(facing - look);
        v.elevation = v.pose.board ? 0.48 : (1 - touch) * chainOrbit(v.theta);
        faceNumbers(v);
        v.pose = { ...v.pose, trainLift: 0.54 * v.elevation * max(0, cos(v.theta)) };
        const turn = prev ? abs(F.wrap(prev.theta - v.theta)) : PI;
        const possible = prev && free(v) && free(prev) &&
          hypot(track[i].x - track[i - 1].x, track[i].y - track[i - 1].y) > size * 0.34;
        const target = possible ? smooth(1.22, 0.45, turn) : 0;
        let grip = old ? mix(old.grip, target, blend(target ? 17 : 32)) : target;
        if (abs(grip - target) < 0.003) grip = target;
        F.selectCharacter(v.character);
        const shoe = prev && grip > 0 ? feet(prev) : null;
        // Only the narrow difference between two heel positions goes into
        // the wrists. The seat, never the arm length, absorbs translation.
        if (shoe) v.pose = { ...v.pose, grip, spanX: (shoe[1].x - shoe[0].x) / v.scale / 2,
          spanY: (shoe[1].y - shoe[0].y) / v.scale / 2 };
        v.rig = pose(v.pose, v.theta, v.headTheta, v.time, v.aim, v.elevation);
        // Keep the ripple under the system cursor throughout the orbit,
        // including the first and last frames of a press.
        if (!i && owner.pointer && !v.preview && v.pose.ripple > 0.05) {
          const fit = v.rig.radius / 152;
          v.aim = {
            x: ((owner.pointer.x - v.x) / v.scale) * fit,
            y: v.rig.center + ((owner.pointer.y - v.y) / v.scale - 105) * fit,
          };
        }
        let shiftX = 0, shiftY = 0;
        if (shoe) {
          const [l, r] = v.rig.arms.map((arm) => projected(v, arm[2]));
          shiftX = (shoe[0].x + shoe[1].x - l.x - r.x) / 2;
          shiftY = (shoe[0].y + shoe[1].y - l.y - r.y) / 2;
          const pull = grip * smooth(1.39, 0.78, hypot(shiftX, shiftY) / size);
          shiftX *= pull;
          shiftY *= pull;
        }
        if (i) {
          // If the mouse is still, keep the body in its last seat during
          // a roll. The fingers release, the whole carriage needn't jump
          // back to the nominal path when the shoes leave the ground.
          if (old && !possible && turn < 1.22) {
            const distance = hypot(track[i].x - old.tx, track[i].y - old.ty);
            const stay = Math.exp((-4 * distance) / size);
            shiftX = old.x * stay;
            shiftY = old.y * stay;
          }
          const reach = reduced || !old ? Infinity : size * 6 * min(dt, 0.08);
          const settle = (t, from) => from + clamp(t - from, -reach, reach);
          const keep = (t, lo, hi) => hi < lo ? (hi + lo) / 2 : clamp(t, lo, hi);
          shiftX = keep(v.x + settle(shiftX, old?.x || 0), size * 0.44, width - size * 0.44) - v.x;
          shiftY = keep(v.y + settle(shiftY, old?.y || 0), -size * 0.03, height - size * 0.89) - v.y;
          v.x += shiftX;
          v.y += shiftY;
        }
        links.set(v.character, { angle: F.wrap(angle), grip, x: shiftX, y: shiftY, tx: track[i].x, ty: track[i].y });
      }
    } finally {
      F.selectCharacter(active);
    }
  }

  // Hand-painted expression atlas on the cheek surface. Only the feature layer
  // is repainted; skull, lashes, near eye and muzzle can be occluded by the hair.
  function features(density = 4) {
    const page = document.createElement("canvas");
    page.width = 216 * density;
    page.height = 82 * density;
    const c = page.getContext("2d", { willReadFrequently: true });
    function disk(x, y, w, h, fill, angle = 0) {
      c.beginPath();
      c.ellipse(x, y, w, h, angle, 0, TAU);
      c.fillStyle = fill;
      c.fill();
    }
    function shape(d, color, edge, width = 1) {
      const path = new Path2D(d);
      if (color) {
        c.fillStyle = color;
        c.fill(path);
      }
      if (edge) {
        c.strokeStyle = edge;
        c.lineWidth = width;
        c.stroke(path);
      }
      return path;
    }
    function grad(y, h, ...s) {
      const g = c.createLinearGradient(0, y, 0, h);
      s.forEach((col, i) => g.addColorStop(i / (s.length - 1), col));
      return g;
    }
    function eyeSymbol(fond, gleam) {
      if (max(fond, gleam) > 0.025) {
        c.save();
        const w = smooth(0.02, 0.92, max(fond, gleam));
        c.translate(0, -0.15);
        c.scale(w, w);
        if (fond > gleam) {
          shape(
            "M0 9.8 C-1.9 5.6 -9.1 .4 -8.3 -4.1 C-7.4 -9.7 -1.8 -8.9 0 -5 C2.2 -9.3 8.6 -9.2 8.6 -3.1 C8.6 1.4 2.1 5.8 0 9.8Z",
            grad(-9, 9, "#ff757e", "#ff9994", "#ffbec0"),
            "#912c53",
            1.0,
          );
          disk(-4.34, -4.79, 1.33, 0.84, "#fff6ee", -0.47);
        } else {
          shape(
            "M0 -12 Q1.7 -2.2 9 -.1 Q1.6 2.2 0 12 Q-1.6 2.2 -9 -.1 Q-1.5 -2.2 0 -12Z",
            grad(-11, 12, "#ffce46", "#fff79b", "#ffbe4a"),
            "#d88421",
            0.89,
          );
          disk(0, 0, 2.8, 3.96, "#fffbe4");
        }
        c.restore();
      }
    }
    // The two plush mascots use embroidered eyes. A short blink scales the
    // whole patch, while the gaze moves the highlight inside its border.
    function plushEye(k, p, open, blonde, color) {
      const fond = unit(p.heartEye),
        gleam = unit(p.starEye);
      const delight = max(fond, gleam, p.stars, p.smile);
      const gap = blonde ? 1 : 0.69 + 0.27 * delight;
      const height = gap * open;
      c.save();
      c.translate(k * p.lookX * 1.52, p.lookY * 1.26 + 2.1 * (1 - open));
      c.scale(1, 0.06 + 0.94 * height);
      const patch = blonde
        ? "M-11.21 .1 C-11.42 -9.24 -7.14 -14.62 -.34 -14.67 C6.81 -14.63 11.49 -9.86 11.56 .07 C11.52 9.34 7.29 15.02 0 15.02 C-6.94 15.02 -11.21 9.38 -11.21 .1Z"
        : "M-10 -9.4 Q-1 -11.2 10.45 -9.3 Q12.7 7.68 7 12 Q0 16.6 -6 12.66 Q-12.36 9.9 -10 -9.4Z";
      const edge = blonde ? "#645184" : "#623e50";
      const shapePath = shape(
        patch,
        blonde
          ? grad(
              -15,
              15,
              color("#504585", -0.36),
              color("#736cc0", -0.07),
              color("#aaa0f3", 0.45),
              color("#f5b9df", 0.61),
            )
          : grad(
              -10,
              13,
              color("#9c3e5e", -0.21),
              color("#ca758b", 0.31),
              color("#aac6cd", 0.5),
              color("#cedeeb", 0.7),
            ),
        edge,
        0.79,
      );
      c.save();
      c.clip(shapePath);
      if (blonde) {
        disk(0.15, 12.74, 8.17, 7.82, color("#ffc1ddcd", 0.75, 0.79));
        disk(-k * 5.34, -8.6, 2.49, 2.95, "#fffdf9");
      } else {
        shape("M-12 -.54 Q.47 -1.61 11.4 -.29 L13 17 L-12 17Z", grad(0, 14, "#91b4c4", "#a8c6cd", "#cbdee7"));
        disk(-k * 5.5, -6.93, 1.39, 1.48, "#fff5ec9e");
      }
      eyeSymbol(fond, gleam);
      c.restore();
      if (!blonde) {
        shape(
          "M-13.72 -8.9 Q-3.79 -13.55 13.8 -10.81 L15.17 -12.81 L14.14 -8.33 Q2 -10.32 -13.72 -8.9",
          "#3f2633",
          "#463440",
          0.73,
        );
        shape("M-12.76 -13.67 Q-4.1 -16.52 7.2 -14.5", null, "#84525980", 0.65);
      }
      c.restore();
    }
    function eye(k, p, a, open, time) {
      const colors = globalThis.FuwaCharacter?.colors;
      const iris = (k > 0 && colors.eyeR) || colors.eyes;
      const base = rgb(iris);
      const id = activeId(),
        fish = id === "deepseek",
        dragon = id === "gpt",
        lady = id === "claude",
        cat = id === "gemini",
        blonde = id === "phoebe",
        rose = id === "phrolova",
        plush = blonde || rose;
      const palette = globalThis.FuwaCharacter.paletteBase || colors;
      const originalIris = (k > 0 && palette.eyeR) || palette.eyes;
      const original = iris.toLowerCase() === originalIris.toLowerCase();
      const defaultEye = (fish || plush) && original;
      const color = (tone, light, alpha = 1) => {
        if (defaultEye) return tone;
        const rgb = base.map((c) => Math.round((light < 0 ? c * (1 + light) : mix(c, 1, light)) * 255));
        return "rgba(" + rgb.join(",") + "," + alpha + ")";
      };
      const shift = sin(a),
        q = abs(shift),
        far = k * shift > 0;
      const hide = far ? smooth(0.36, 0.035, cos(a)) : 0;
      if (hide > 0.995) return;
      const spacing = blonde ? 28.86 : rose ? 26.55 : dragon ? 27.53 : cat ? 26.86 : 27.41;
      const cx = k * spacing - 16.6 * q * q * shift;
      c.save();
      c.translate(cx, (blonde ? 29.31 : rose ? 28.51 : 27.7) + 1.5 * p.pitch + 2.1 * p.zzz - 1.55 * q * q);
      c.scale(
        k * (far ? 1 - hide : 1 - 0.207 * q) * (blonde ? 1.182 : rose ? 1.07 : 1.14),
        id === "glm"
          ? 0.923
          : id === "grok"
            ? 1.028
            : id === "kimi"
              ? 0.95
              : id === "qwen"
                ? 0.98
                : blonde
                  ? 1.04
                  : dragon
                    ? 0.906
                    : lady
                      ? 0.968
                      : cat
                        ? 1.049
                        : 1.015,
      );
      c.rotate(
        (id === "grok"
          ? -0.152
          : id === "kimi"
            ? 0.056
            : id === "qwen"
              ? -0.011
              : id === "glm"
                ? -0.036
                : plush
                  ? 0
                  : cat
                    ? -0.123
                    : dragon
                      ? 0.007
                      : lady
                        ? -0.082
                        : -0.055) - (far ? 0 : 0.152 * q ** 3),
      );
      // Keep the warm wash outside the white of the eye. Only the smile
      // and wink bring out the little strokes on the cheeks.
      const blush = c.createRadialGradient(7.8, 14, 0, 7.6, 14, plush ? 15 : 20);
      blush.addColorStop(0, rose ? "#f59f8e56" : dragon ? "#e8a5aa58" : "#e7938578");
      blush.addColorStop(0.51, "#ec9b8e43");
      blush.addColorStop(1, "#ffbdb100");
      disk(7, 14.5, 21, plush ? 10 : 19, blush);
      if (p.smile > 0.35 || p.heartEye > 0.36) {
        for (let i = 0; i < 3; i++)
          shape("M" + (1.4 + 3 * i) + " 13.8 l1.3 " + (3 + (i % 2) * 1.8), null, "#ed85887c", 0.69);
        disk(-3.55, 14.7, 0.91, 0.68, "#fffefa");
      }
      // The brow and eyelid are independent, so even closed eyes can
      // hesitate, look sleepy or turn into a smile.
      c.save();
      c.translate(0, 2 * p.pout - p.thought * (k < 0 ? 3.6 : 1) - 2 * p.starEye);
      c.rotate(0.163 * k * p.thought - 0.13 * p.hold + 0.13 * p.zzz);
      if (!blonde) {
        c.translate(0, 3.6 * p.smile + 2.4 * p.mellow);
        if (rose) shape("M-12 -14.3 Q-1.4 -16.9 10 -14.8", null, "#654859a4", 0.92);
        else
          shape(
            "M-14.6 -20.6 Q-3.3 -25.6 12.8 -17.9 Q1.2 -21.8 -14.6 -20.6",
            fish ? "#435388" : colors.shade + "c7",
          );
      }
      c.restore();
      if (p.dazed > 0.35) {
        const r = 0.76 + 0.24 * unit(p.dazed);
        disk(0, 0.4, 10.75 * r, 12.12 * r, "#311e34");
        disk(0, 0.4, 9.18 * r, 10.45 * r, "#fffffd");
      } else if (p.mellow > 0.45) {
        // A dry, horizontal glance just before the longer thinking pose.
        const h = 1.1 + 2.35 * unit(p.mellow);
        c.rotate(0.046);
        disk(6, fish ? 12 : 10, 4.7, fish ? 3.46 : 2.1, fish ? "#fb746c" : "#ff817cbb");
        const fill = grad(-h, h, "#291629", "#4d2234", "#662939");
        c.fillStyle = fill;
        c.beginPath();
        c.roundRect(-11.8, -h, 24, 2 * h, fish ? 0.38 : 1.32);
        c.fill();
        shape(
          "M-.5 -2.55 L2.25 -2.55 L-.22 2.55 L-3 2.55Z M3.2 -2.55 L4.4 -2.55 L2.0 2.55 L.85 2.55Z",
          "#faf5ff",
        );
      } else if (p.unfocused > 0.31) {
        disk(0, 0, 14, 13, "#fff6ef");
        c.rotate(k * time * 5.1);
        shape(
          "M0 -1 C-5 -4 -5 5 1 5 C10 5 10 -9 0 -9 C-14 -9 -14 13 1 13",
          null,
          grad(-10, 9, "#211533", color("#384477", -0.32)),
          3.2,
        );
        disk(-6, -5, 1.35, 1.35, "#fff");
      } else if (id === "penguin" && open > 0.115) {
        // The iris is cool at the lid, with a honey coloured reflection at
        // its base. The broad upper lash blinks with the eye.
        c.translate(0, 1.65 + 2.3 * (1 - open));
        c.scale(0.95, 0.08 + 0.92 * open);
        const lens = shape(
          "M-13.4 -4 Q-9 -12.4 .2 -12.1 Q10 -12 14.3 -5.6 Q15.1 7.9 4.5 10.3 C-5.5 12.4 -13.1 5 -13.4 -4Z",
          grad(-10, 10, "#d9d9e6", "#fffdfb", "#fffdfc"),
        );
        c.save();
        c.clip(lens);
        c.translate(k * p.lookX * 2.25, p.lookY * 1.36);
        const tint = globalThis.FuwaCharacter.paletteBase ? iris : "#738ea8";
        disk(0, -0.95, 10.55, 12.74, grad(-12, 10, "#2b3751", tint, "#b2c2c9", "#f2bd8c"));
        shape("M-10 -2 Q2 -4 10 -2 Q7 -12 1 -12 Q-9 -12 -10 -2", "#3c526da2");
        disk(0, 0.2, 1.77, 3.76, "#2d2028");
        disk(-k * 8.1, -1.46, 2.75, 1.57, "#fffff7");
        disk(k * 3.52, 6.25, 1.05, 1.93, "#fff2c4");
        disk(k * 5.72, 5.61, 0.66, 1.01, "#fff2bd");
        eyeSymbol(unit(p.heartEye), unit(p.starEye));
        c.restore();
        shape(
          "M-14.3 -5 C-10 -16 5 -17.6 14.2 -9.4 L18.4 -10.2 L16.7 -7.3 L18.7 -7 Q16 -4.3 15.7 -1 L14 3.6 C14.6 -8.5 4 -11.3 -1 -10.7 Q-9.7 -10.7 -14.3 -5Z",
          grad(-14, 2, "#411826", "#492634", "#662737"),
        );
        shape("M9 -11.7 L11 -14.8 L11.1 -10 M13 -9 L16.4 -12.6 L15 -7", "#441928");
        shape("M14.7 5.5 L16.6 6.3 M12.8 7.7 L14.4 9.1", null, "#562a33", 0.81);
        for (let i = 0; i < 3; i++) {
          const x = 3 + i * 3.1;
          shape("M" + x + " 13.4 l1.04 4.15", null, "#ed8a8299", 1.06);
        }
      } else if (plush && open > 0.115) {
        plushEye(k, p, open, blonde, color);
      } else if (open > 0.115) {
        const blink = 1 - open,
          gleam = unit(p.starEye),
          fond = unit(p.heartEye);
        c.translate(0, 2.85 * blink);
        c.scale(1 - 0.02 * blink, 0.088 + 0.799 * open + 0.095 * gleam);
        const lens = shape(
          dragon
            ? "M-14.6 -3.1 Q.1 -14.6 15.29 -8.61 Q15.38 8 .52 12.4 Q-12.4 12.7 -14.6 -3.1Z"
            : "M-14.7 -4.1 C-13.4 -11.9 -6.7 -14.8 .8 -14 Q13.6 -14.5 16.1 -2.4 C15.9 6.7 10.4 12.1 .7 13.1 C-9.6 13.9 -16.8 7.1 -14.7 -4.1Z",
          grad(-12, 10, "#cfccd0", "#fff", "#fff", "#fff"),
        );
        c.save();
        c.clip(lens);
        c.translate(-0.26 + k * (p.lookX * 3.04 + shift * 1.32), 0.28 + p.lookY * 2.3);
        c.scale(
          id === "grok"
            ? 0.802
            : id === "qwen"
              ? 0.891
              : id === "kimi"
                ? 0.868
                : cat
                  ? 0.884
                  : dragon
                    ? 0.837
                    : 0.827,
          1.004,
        );
        // A dark rim, submerged rays and a pale meniscus. Everything in
        // this clip follows the gaze except for the shadow of the lid.
        disk(
          0,
          -0.53,
          11.81,
          13.94,
          dragon && original
            ? grad(-12, 14, "#362947", "#665583", "#9783b8")
            : grad(-12, 14, color("#080c24", -0.84), color("#0d2759", -0.62), color("#3c6594", -0.23)),
        );
        c.beginPath();
        c.ellipse(0, -0.6, 11.03, 13.43, 0, 0, TAU);
        c.clip();
        disk(
          0,
          -0.5,
          11.15,
          13.55,
          dragon && original
            ? grad(-12, 13, "#57456a", "#827097", "#a896c9", "#c6b6e8", "#e5d7f7")
            : lady && original
              ? grad(-12, 13, "#3a1821", "#6b2926", "#ae5825", "#e89644", "#ffd697")
              : grad(
                  -12,
                  13,
                  color("#0a1024", -0.82),
                  color("#132856", -0.63),
                  color("#235798", -0.16),
                  color("#4388bd", 0.27),
                  color("#89c7de", 0.61),
                ),
        );
        for (const j of [-1, 1]) {
          c.save();
          c.scale(j, 1);
          shape("M6.9 -9.4 Q10.9 -5.7 9.18 2.36 Q10.27 -5.3 6.9 -9.4", color("#94c7ed9e", 0.65, 0.55));
          shape("M.2 4.6 Q6.4 3.2 8.48 7.34 Q5.42 11.8 .2 13Z", color("#68b8db87", 0.42, 0.51));
          shape(
            "M3.81 2.8 L6.16 6.35 L4.4 4.85 Z M8.39 .34 L9.57 2.04 L9.1 3.8Z",
            color("#245687ab", -0.45, 0.7),
          );
          disk(7.45, 3.82, 0.31, 1.17, color("#d2efffbb", 0.78, 0.64), -0.46);
          disk(8.8, -3, 0.44, 0.6, color("#9cc0e9ba", 0.52, 0.72));
          c.restore();
        }
        disk(
          0,
          10.32,
          6.37,
          4.38,
          lady && original
            ? grad(5, 13, "#ffcf7d", "#fff0bf")
            : grad(5, 13, color("#93d3ee", 0.65), color("#7bb9d7", 0.46)),
        );
        shape("M-6 9 Q0 2.9 6 9 Q.1 3.8 -6 9", color("#1b538bc7", -0.44, 0.78));
        disk(0, 6.96, 0.39, 0.88, color("#305987", -0.37));
        if (id === "grok") shape("M0 -6 Q3.53 -.8 0 4.61 Q-3.53 -.8 0 -6", color("", -0.74));
        else if (!dragon)
          disk(0, -0.49, 2.25, 3.35, grad(-4, 4, color("#061637", -0.77), color("#0e3164", -0.54)));
        if (cat) {
          shape(
            "M0 -5.66 Q.23 -1.13 3.13 -.54 Q.45 .02 .09 4.56 Q-.39 .04 -2.79 -.54 Q-.24 -1.13 0 -5.66Z",
            "#fff3c8",
          );
        } else if (dragon) {
          shape("M-.19 -4.88 Q2.81 .02 0 3.91 Q-2.78 .38 -.19 -4.88", original ? "#57456b" : color("", -0.6));
        }
        if (id === "kimi") shape("M-4.5 5.7 Q.75 10.3 6.26 4.3 Q3.6 12.45 -4.5 5.7", "#fff6fcaa");
        else if (id === "qwen") shape("M0 3 L1.65 6 L0 8 L-1.65 6 Z", "#fff4caab");
        eyeSymbol(fond, gleam);
        disk(
          -5.61 * k,
          fish ? -6.48 : -7.2,
          fish ? 2.31 : dragon ? 1.76 : 2.48,
          fish ? 2.32 : dragon ? 2.12 : 2.97,
          "#fffaf7",
        );
        disk(-1.67 * k, -8.73, fish ? 0.66 : 0.86, fish ? 0.61 : 0.92, "#ffffffec");
        if (!fish) disk(6.54 * k, 5.34, 0.9, 1.21, "#fff9eaeb");
        c.restore();
        c.save();
        c.clip(lens);
        shape("M-17 .87 Q-5 -13 10 -6.64 L17 .3 L16 -16 L-16 -16 Z", dragon ? "#562b5431" : "#41384246");
        c.restore();
        const lash = c.createLinearGradient(-15, 0, 17, 0);
        for (const [at, ink] of [
          [0, "#ac392a"],
          [0.23, "#231d20"],
          [0.53, "#11131a"],
          [0.87, "#17141b"],
          [1, "#9d3325"],
        ])
          lash.addColorStop(at, ink);
        if (dragon) {
          shape(
            "M-14.44 -2.94 Q-2.7 -15.26 11.5 -12.46 L17.79 -14.82 L16.83 -12.11 L19.28 -12.23 L15.97 -8.55 Q15.68 -1.9 13.71 2.88 Q15.02 -5.32 10.95 -8.07 Q-.56 -11.06 -14.44 -2.94",
            grad(-14, 1, "#45283f", "#512d49", "#ad6577"),
          );
          shape("M7.11 -11.6 L10.1 -15.02 L9.71 -11 M12.39 -11.57 L14.42 -15.44 L14.25 -11.64Z", "#45283f");
          shape("M-16.31 -5.21 Q-6.01 -16.7 6.55 -15.28 Q-7.64 -15.64 -16.31 -5.21", "#b57880");
        } else {
          shape(
            "M-14.9 -6.9 Q-11.26 -14.83 .43 -15.77 Q10.34 -16.45 15.63 -6.7 L17.1 -4.21 L18.47 -3.44 Q15.5 -1.42 14.51 4.78 Q14.52 -8.32 3.4 -10.37 Q-7.76 -12.71 -15.09 -5.49 L-12.48 -9.08 L-14.76 -7.89 Z",
            lash,
          );
          shape(
            "M1 -14.95 L3.14 -16.83 L3.11 -14.87 M8 -13.26 L12 -15.11 L10.87 -11.73 M13.34 -9.7 L16.81 -10.3 L15.46 -7.19",
            "#15141c",
          );
          shape("M-15.32 -9.82 Q-11.93 -15.1 -4.8 -15.56 Q-10.72 -14.11 -15.32 -9.82", "#bc4c34");
          shape("M-14.16 -14.2 Q-10.35 -17.82 -4.26 -17.6 Q-11 -16.55 -14.16 -12.6", "#df9f85");
          shape(
            "M14.13 -4.83 L16.73 -4.81 Q14.76 1.1 13.11 5.3 Q15.21 .38 14.13 -4.83",
            grad(-4, 5, "#201722", "#a63523"),
          );
        }
      } else if (p.zzz > 0.32) {
        c.rotate(-0.105);
        shape(
          "M-14 2 Q-3 8 9 3 L15 0 L14 4 L18 3 L14 7 L16 8 Q8 11 0 9 Q-10 7 -14 2Z",
          grad(1, 10, "#301d31", "#522638"),
        );
        shape("M-11 3 Q-3 6 5 4 Q-4 9 -11 3", "#836076");
        shape("M-3 4 Q4 6 9 3", null, "#ffe4d5", 0.55);
      } else {
        const dark = "#25172c";
        const happy = p.smile > 0.28 || p.zzz > 0.06;
        if (plush && happy) {
          shape("M-10 3.5 Q0 -5.16 10.4 2.27", null, blonde ? "#654975" : "#5c3449", 2.33);
        } else if (happy) {
          c.translate(0, 2.53 * unit(p.smile));
          shape(
            "M-14.2 3.58 Q-11.64 -3.47 -3.47 -4.34 Q6.38 -6.48 13.34 -.72 L15.88 -.69 L13.51 2.79 Q2.4 -2.13 -14.2 3.58",
            grad(-5, 4, "#13121b", "#231820", "#9e3429"),
          );
          shape(
            "M-.8 -3.6 L2.14 -6.97 L2.18 -3.63 M6.14 -3.01 L10.12 -5.32 L9.31 -1.33 M11.2 -1 L14.69 -2 L13.8 .29",
            "#15131e",
          );
          shape("M-12.96 -1.27 Q-9.38 -5.83 -4.62 -5.57 Q-8.18 -5.24 -12.96 -1.27", "#b54431");
          shape("M-13 -5.53 Q-8.57 -9.76 -4.05 -8.2 Q-9.21 -8.57 -13 -5.53", "#e5a990");
        } else shape("M-13 1 Q-1 5 15 -1 Q11 7 -4 6Z", dark);
      }
      c.restore();
    }
    let old;
    function update(p, a, t) {
      const key =
        [
          p.leftEye,
          p.rightEye,
          p.smile,
          p.spin,
          p.mouth,
          p.pout,
          p.zzz,
          p.lookX,
          p.lookY,
          p.pitch,
          sin(a),
          clamp(cos(a), 0, 0.42),
          p.dazed,
          p.heartEye,
          p.starEye,
          p.mellow,
          p.unfocused,
          p.dream,
          p.thought,
          p.unfocused > 0.28 ? t : 0,
        ]
          .map((v, i) => Math.round(v * (density < 4 ? (i >= 7 && i <= 9 ? 4 : i === 10 ? 16 : 14) : i >= 10 ? 100 : 36)))
          .join(",") + activeId();
      if (key === old) return false;
      old = key;
      c.setTransform(density, 0, 0, density, 108 * density, 14 * density);
      c.clearRect(-108, -14, 216, 82);
      c.lineJoin = "round";
      c.lineCap = "round";
      if (activeId() === "zani") {
        // The centre strip paints the muzzle; both outer strips wrap around
        // the oval eyes. Pose changes move pupils and nostrils on the mesh.
        c.fillStyle = grad(-7, 58, "#5b6279", "#565e74", "#484c64");
        c.fillRect(-108, -14, 216, 82);
        c.fillStyle = grad(-8, 61, "#fffcf4", "#f4f3ef", "#f1eeee", "#dddce3");
        c.fillRect(-50, -14, 100, 82);
        const nt = 1 + 0.17 * p.dream + 0.33 * p.pout;
        for (const k of [-1, 1]) {
          const side = k < 0 ? p.leftEye : p.rightEye;
          const w = unit(side) * (1 - 0.43 * p.mellow);
          disk(k * 6.3, 23.5 + 0.92 * p.pitch, 0.73 * nt, 2.9 * nt, "#272531", -0.052 * k);
          c.save();
          c.translate(k * 79, 27 + 2 * p.mellow);
          c.scale(k, 1);
          c.rotate(-0.036 + 0.14 * p.thought * k);
          if (w < 0.135) {
            const lift = p.smile > 0.2 ? -8.2 : p.zzz > 0.31 ? 10 : 4;
            shape("M-15 1 Q0 " + lift + " 14 -1 L18 -3", null, "#111220", 3.7);
            shape("M12 0 L17 1", null, "#111220", 2.6);
          } else {
            c.scale(1, w);
            disk(0, 0, 17.8, 21.4, "#10111b");
            disk(0, 0, 15.1, 18.8, "#fffef9");
            shape(
              "M3 -18 Q7 -21 8.6 -24.5 Q11 -22 9 -18 Q14 -20 14 -23 Q16 -20 12 -15.5 Q17 -16.5 17.5 -18 Q19 -15 12 -11Z",
              "#10111b",
            );
            const pw = 1 - 0.55 * p.dazed - 0.14 * p.pout;
            c.translate(-1.15 + 1.88 * k * p.lookX, 1.8 * p.lookY);
            if (p.unfocused > 0.31) {
              c.rotate(5.5 * t * k);
              shape(
                "M0 0 C3 -3 7 3 2 5 C-4 8 -9 -2 -4 -7 C3 -14 14 -3 9 6 Q2 16 -11 9",
                null,
                "#10111b",
                2.41,
              );
            } else {
              disk(0, 0, 11.6 * pw, 15.17 * pw, "#0d0d15");
              eyeSymbol(p.heartEye, p.starEye);
            }
          }
          c.restore();
        }
        if (max(p.mouth, p.pout, p.smile, p.zzz, p.dazed, p.unfocused, p.heartEye) > 0.025) {
          c.save();
          c.translate(0, 48 + 1.3 * p.pitch);
          c.scale(0.367, 1);
          const lift = 5.4 * p.smile - 4.8 * p.pout + 4 * p.zzz + 10.5 * p.heartEye;
          if (max(p.dazed, p.unfocused) > 0.32) {
            disk(0, 0, 3.54, 3.7, "#312336");
            disk(0, 1.4, 2.42, 1.39, "#e57e77");
          } else if (p.mouth > 0.08) {
            c.scale(1, unit(p.mouth));
            const mouth = shape("M-9 -3 Q0 -1 9 -3 Q8 6 0 6 Q-8 6 -9 -3Z", "#472533", "#171522", 1.43);
            c.clip(mouth);
            disk(2, 5, 7.5, 3.6, "#ef8979");
          } else shape("M-8 0 Q0 " + lift + " 8 0", null, "#262135", 1.86);
          c.restore();
        }
        return true;
      }
      if (activeId() === "doro") {
        const ink = "#311f34",
          iris = globalThis.FuwaCharacter.colors.eyes;
        const yaw = sin(a),
          turn = abs(yaw),
          offset = yaw ** 3;
        c.save();
        c.fillStyle = grad(-8, 67, "#f4eaf5", "#fffcff", "#fffdff", "#f8eff6");
        c.fillRect(-108, -14, 216, 82);
        for (const k of [-1, 1]) {
          const near = k * yaw < 0;
          const fade = near ? 1 : smooth(0.035, 0.39, cos(a));
          if (fade < 0.02) continue;
          const open = unit(k < 0 ? p.leftEye : p.rightEye);
          c.save();
          c.translate(
            k * 28.4 - (near ? 1.63 : 13.2) * offset + 1.55 * p.lookX,
            30.35 + 1.7 * p.pitch + 1.4 * p.lookY + 2.3 * (1 - open) - 2 * turn * turn,
          );
          c.scale(1.084 * fade * (1 - (near ? 0.045 : 0) * turn), 0.931 - 0.175 * turn * turn);
          const blush = c.createRadialGradient(k * 5, 11, 0.3, k * 5, 11, 13.8);
          blush.addColorStop(0, "#f997b3a6");
          blush.addColorStop(1, "#ffb4cb00");
          disk(k * 5, 11, 15.3, 10.4, blush);
          if (p.dazed > 0.35) {
            disk(0, 0, 11.7, 12.6, ink);
            disk(0, 0, 8.9, 10.1, "#fffaff");
          } else if (p.unfocused > 0.31) {
            c.rotate(k * t * 4.8);
            shape(
              "M.5 .4 C-1.8 -5 -7.2 .6 -3.7 4 C4.8 10 11.4 -3 3 -7.9 C-8 -13 -16 1 -7.7 10",
              null,
              ink,
              3.1,
            );
          } else if (open < 0.13 || p.mellow > 0.45) {
            const bend = p.mellow > 0.45 ? 0.1 : p.zzz > 0.25 ? 7.5 : -8;
            shape("M-11.3 1 Q0 " + bend + " 11.3 1", null, ink, 2.65);
          } else {
            c.rotate(k * 0.046 - k * p.thought * 0.043);
            c.scale(1, open);
            // One flat dividing line, no pupils or extra reflections.
            const patch = shape(
              "M-13.7 .4 C-13.7 -8.5 -8.6 -14.4 .1 -14.4 C9.1 -14.4 13.7 -7.6 13.7 .3 C13.7 9.1 8.7 13.9 -.2 13.9 C-9.5 13.9 -13.7 8.6 -13.7 .4Z",
              iris,
              ink,
              2.1,
            );
            c.save();
            c.clip(patch);
            c.fillStyle = grad(0.1, 16, "#d7c4ee", "#eedaf5");
            c.fillRect(-15, 0.2, 30, 17);
            disk(-5.4, -9.2, 2.44, 2.82, "#fffafd");
            eyeSymbol(unit(p.heartEye), unit(p.starEye));
            c.restore();
            shape("M-13 -3 Q-11 -14.7 0 -14.55 Q11 -14.3 13.3 -3", null, ink, 2.55);
            if (p.thought > 0.1 && k === -1) shape("M-11 -17.3 Q-1 -21.4 9 -18.5", null, ink, 1.7);
          }
          c.restore();
        }
        c.translate(-(12 + 7 * turn ** 4) * offset, 47.3 + 1.4 * p.pitch - 1.6 * turn * turn);
        c.scale((1.08 - 0.08 * abs(offset)) * (1 - 0.27 * p.pout), 1);
        const grin = smooth(0.34, 0.92, p.mouth);
        if (grin > 0.16) {
          c.save();
          c.scale(0.85 + 0.15 * grin, 0.24 + 0.84 * grin);
          const mouth = shape(
            "M-7.6 3 Q-2.8 3 0 -1 Q2.8 3 7.6 3 Q5.1 9.4 0 9.15 Q-5.6 9.4 -7.6 3Z",
            "#944468",
            ink,
            1.76,
          );
          c.clip(mouth);
          disk(0, 8, 6.1, 3.4, "#ffafbf");
          c.restore();
        }
        shape("M-10.1 -2.05 C-10.9 4.9 -2.7 5.6 0 -.63 C.9 4.8 9.4 5.9 10.13 -1.37", null, ink, 2.34);
        c.restore();
        return true;
      }

      eye(-1, p, a, unit(p.leftEye), t);
      eye(1, p, a, unit(p.rightEye), t);
      disk(0.6, 38, 1.35, 0.9, "#fff9ed");
      c.save();
      const shiftMouth = sin(a) ** 3;
      const id = activeId(),
        fish = id === "deepseek",
        cat = id === "gemini",
        rose = id === "phrolova",
        blonde = id === "phoebe";
      c.translate(
        -((13.42 + 7.42 * smooth(0.045, 0.32, p.mouth)) * shiftMouth),
        (rose ? 47.4 : blonde ? 48.1 : 48.63) + 1.7 * p.pitch - 2.4 * shiftMouth ** 2,
      );
      c.scale(1 - 0.205 * abs(shiftMouth), 1 - 0.22 * abs(shiftMouth));
      if (fish && p.zzz > 0.42) {
        c.scale(1, 0.62 + 0.44 * unit(p.dream));
        shape(
          "M-8 0 Q-7 -6 -4 -4 Q-2 -3 0 -4 Q3 -3 5 -4 Q10 -2 8 3 Q6 6 2 4 Q0 3 -3 4 Q-9 5 -8 0Z",
          grad(-5, 5, "#903f4b", "#da7774", "#ffa79c"),
          "#b6605d",
          0.76,
        );
        shape("M-3 4 Q1 1 5 4 Q3 6 -3 4", "#ffc7b8");
      } else {
        // Keep the tiny double curve at rest. As the upper lip rises the
        // lower lip opens first, then reveals the tongue and a single fang.
        const surprise = max(p.starEye, p.dazed);
        if (surprise > 0.31) {
          c.scale(0.65 + 0.29 * surprise, 0.52 + 0.48 * surprise);
          const mouth = shape(
            "M-3.67 -.31 Q-2.9 -5.18 .07 -5.07 Q3.05 -5.26 3.61 -.35 Q2.9 5.1 0 5.2 Q-3 5.1 -3.67 -.31",
            grad(-5, 5, "#86464a", "#b96865", "#ec998d"),
            "#c08072",
            0.47,
          );
          c.clip(mouth);
          disk(0, 3.8, 3.4, 1.58, "#f7b7a7");
        } else if (p.pout > 0.4 && p.heartEye < 0.36 && p.thought < 0.25) {
          shape(
            "M-4.58 -.38 Q-1.61 -2.34 .03 -.09 Q1.77 -2.18 4.53 -.34 M-2.71 -2.64 Q-.4 -.15 -2.07 2.36 M2.59 -2.5 Q.61 -.21 2.07 2.41",
            null,
            "#ca776a",
            0.92,
          );
        } else {
          const opening = unit(max(p.mouth, p.heartEye * 0.37));
          if (opening < 0.055) {
            const w = 1 + 0.28 * p.mellow + 0.49 * p.smile;
            c.scale(w, 1 + 0.49 * p.mellow + 0.95 * p.smile);
            c.rotate(-0.12 * p.thought);
            if (rose) shape("M-2.58 -.24 Q0 -.73 2.33 -.08", null, "#774250", 1.22);
            else if (blonde) shape("M-2.46 -.49 Q.1 1.52 2.48 -.49", null, "#9b6071", 0.86);
            else if (id === "gpt") shape("M-3.34 .08 Q-.4 -1.26 3.28 -.04", null, "#b6787b", 0.92);
            else if (id === "claude") shape("M-4.31 -.21 Q0 1.26 4.35 -.46", null, "#ab6260", 0.93);
            else if (id === "glm")
              shape("M-4.2 -.62 Q-1 1.21 1.21 .36 Q3.64 -.21 5.36 -2.03", null, "#a85665", 1.08);
            else if (id === "grok")
              shape(
                "M-5.4 -.48 Q-.41 2.26 5.58 -1.52 M2.81 .55 L3.68 1.67 L4.18 -.53",
                null,
                "#ab4f5b",
                1.07,
              );
            else if (id === "kimi") shape("M-2.84 .28 Q-.18 -.54 2.59 .17", null, "#ae7482", 1.07);
            else if (id === "qwen" || id === "penguin")
              shape("M-3.88 -.5 Q0 2.4 3.92 -.55", null, "#b55c62", 1.11);
            else if (cat)
              shape("M-5.86 -.74 Q-3.62 2.8 -.14 -.05 Q3.1 2.61 5.65 -.85", null, "#b4576e", 1.08);
            else
              shape(
                "M-4.4 -.08 Q-2.1 .64 -.21 -.46 Q.03 -.52 .23 -.45 Q2.48 .61 4.46 -.08 Q2.68 1.18 .02 .21 Q-2.68 1.19 -4.4 -.08",
                "#d88979",
                "#d58c7e",
                0.46,
              );
          } else {
            c.scale(
              (0.72 + 0.44 * opening) * (1 - 0.17 * shiftMouth ** 2) * (blonde ? 0.62 : rose ? 0.53 : 1),
              (0.13 + 0.78 * smooth(0.04, 0.65, opening)) * (rose ? 0.56 : blonde ? 0.78 : 1),
            );
            const mouth = shape(
              "M-9.16 -2.65 Q-8.63 -4.64 -6.04 -4.18 Q-3.65 -3.59 -1.27 -4.56 Q.45 -5.17 2.64 -4.28 Q5.53 -3.78 7.19 -4.05 C11.45 -3.69 9.3 4.99 .21 5.3 Q-8.52 4.54 -9.16 -2.65",
              grad(-5, 5, "#85414b", "#9a5055", "#ba706b"),
              "#cd877b",
              0.6,
            );
            c.clip(mouth);
            shape(
              "M-6.8 3.51 Q-6.44 -.91 -1 .36 Q6.41 -.51 6.29 2.92 Q3.14 6.3 -1.01 5.64 Q-5.29 5.28 -6.8 3.51",
              grad(0.3, 5, "#d4817f", "#f1a8a0"),
            );
            if (id === "grok")
              shape("M-7.5 -4.98 L-6 -1 L-4.21 -4.87 Z M4.24 -4.92 L6 -.95 L7.59 -4.91Z", "#fff7ee");
            else if (fish || cat) shape("M3.9 -4.7 L5.19 -2.38 L6.66 -4.37Z", "#fff4eb");
          }
        }
      }
      c.restore();
      return true;
    }
    return { page, update };
  }

  // One offscreen surface is shared by the Mac host, the editor and its small
  // preview tiles. Depth testing applies to both the ink and the colour pass.
  const vs = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 pos;
  layout(location=1) in vec3 normal;
  layout(location=2) in vec2 uv;
  layout(location=3) in vec3 tint;
  layout(location=4) in vec3 meta;
  layout(location=5) in vec3 aux;
  uniform mat4 bones[48];
  uniform vec4 pressure[16];
  uniform vec2 projection;
  uniform float ink;
  out vec3 localPos,n,col;
  out vec2 coord;
  flat out int kind;
  void main(){
    mat4 world=bones[int(meta.z)];
    if(aux.y>0.)world=world*(1.-aux.y)+bones[int(aux.x)]*aux.y;
    int key=int(aux.z)-1;
    float travel=key<0 ? 0. : pressure[key/4][key%4];
    vec3 local=pos;
    if(int(meta.x)==12)local.z-=2.62*travel;
    vec3 v=(world*vec4(local,1.)).xyz;
    n=normalize(mat3(world)*normal);
    float width=meta.y*(.99+.136*n.y);
    if(ink>0.){
      v.xy+=width*ink*n.xy;
      v.z-=.9+width*.42;
    }
    gl_Position=vec4(v.x/projection.x,(projection.y-v.y)/projection.x,-v.z/350.,1.);
    col=tint;localPos=pos;coord=uv;kind=int(meta.x);
    if(aux.z>0.) {
      vec3 lit=kind==12 ? vec3(1.,.685,.235) : min(vec3(1.),col*1.38+vec3(.2,.38,.37));
      col=mix(col,lit,travel);
    }
  }`;
  const fs = `#version 300 es
  precision highp float;
  in vec3 localPos,n,col;
  in vec2 coord;
  flat in int kind;
  uniform float ink;
  uniform sampler2D skin;
  uniform sampler2D legends;
  uniform highp sampler2D surface;
  uniform highp sampler2D depthMap;
  uniform float lineSize;
  uniform vec2 origin;
  uniform vec3 inkTint, fabricTint, shineTint, skinTint;

  float oval(vec2 p, vec2 radius) {return 1.-smoothstep(.82,1.075,length(p/radius));}
  out vec4 frag;
  // Painted regions follow the head, never a fixed screen-space sticker.
  // Make a narrow, antialiased boundary between lit paper and the shadow colour.
  float cut(float d,float w){return smoothstep(-w,w,d);}
  bool lockKind(int m){return m==1||m==2||m==8||m==9;}
  void main(){
    // Encode the palette index beside the normal, so adjacent tufts share a
    // wash but the boundary between fringe and cheek still takes ink.
    if(ink<0.){frag=vec4(normalize(n)*.5+.5,(float(kind)+1.)/16.);return;}
    bool hair=lockKind(kind);
    if(ink>0.){
      vec3 edge=vec3(.082,.081,.229)+.07*col;
      if(kind==5)edge=col*.47;
        if(hair)edge=col*.58+vec3(.007,.018,.067);
        if(kind==6||kind==7)edge=vec3(.733,.417,.41);
        if(kind==3||kind==10||kind==11)edge=vec3(.572,.575,.678);
        if(kind==4)edge=col*.66;
      frag=vec4(edge+inkTint,1.);return;
    }
    vec3 N=normalize(n);
    float L=dot(N,vec3(-.32,-.72,.615));
    float shadow=1.-cut(L+.02,.064);
    float rim=1.-smoothstep(.06,.31,N.z);
    vec3 C=col-vec3(.059,.063,.043)*shadow;
    if(hair){
      float x=localPos.x,y=localPos.y,z=localPos.z;

        // The silhouette and the painted root establish the volume.
        C=col-vec3(.027,.031,.046)*(.56*shadow+.44*rim);
        C+=vec3(.013,.019,.026)*smoothstep(.17,.91,L);
        if ((kind==8||kind==9||kind==1) && z>14.) {
          float d=y+25.34+.00315*x*x;
          float h=x+.011*x*d;
          vec2 p=vec2(h,d);
          float glint=0.;
          ${highlights
            .map((spot) => {
              const [u, v, w, h, opacity] = spot.map((n) => n.toFixed(2));
              return `glint=max(glint,${opacity}*oval(p-vec2(${u},${v}),vec2(${w},${h})));`;
            })
            .join("\n          ")}
          C+=shineTint*glint *smoothstep(14.,36.,z);
          float arc=abs(x)-.021*y;
          float seam=y+54.26+2.37*smoothstep(.73,6.6,arc)-.0522*arc*arc;
          C-=vec3(.097,.111,.125)*(1.-smoothstep(.66,2.41,abs(seam)))*
             smoothstep(-2.36,3.32,arc)*(1.-smoothstep(14.,23.,arc));
          // A tapered band on the leading sheet describes the crossover.
          if(kind==8 && z>61.) {
            float w=smoothstep(-18.,3.,y)*(1.-smoothstep(13.,19.,y));
            float q=x-(.017*y*y+.53*y-5.1);
            C-=vec3(.067,.066,.042)*(1.-smoothstep(.4,1.68,abs(q)))*w;
          }
        }
        if(kind==2 || kind==9){
          float blade=sin(coord.x*6.283185+.37*coord.y);
          float taper=smoothstep(.2,.51,coord.y)*(1.-smoothstep(.68,.98,coord.y));
          C-=vec3(.049,.059,.073)*(1.-smoothstep(.015,.06,abs(blade-.61)))*taper;
        }
        if(kind==9 && z>23.) {
          float t=abs(x)-(46.-.011*(y-5.)*(y-5.)+.061*y);
          float w=smoothstep(-40.,-12.,y)*(1.-smoothstep(7.,32.,y));
          C-=vec3(.055,.065,.094)*(1.-smoothstep(.16,.69,abs(t)))*w;
        }
    }else if(kind==3) {
      C=col-vec3(.068,.082,.056)*(.52*shadow+.48*(1.-smoothstep(-.42,.53,L)));
      C+=.012*smoothstep(.41,.88,L);
    }else if(kind==4){
      C=col+vec3(.02,.024,.04)*smoothstep(.16,.83,L);
      C-=vec3(.045,.049,.068)*(.47*shadow+.53*(1.-smoothstep(-.36,.58,L)));
    }else if(kind==5){
      C=col+vec3(.024,.025,.038)*smoothstep(.07,.77,L);
      C-=vec3(.057,.061,.052)*shadow;
    }else if(kind==12){
      C=col-vec3(.155,.148,.117)*(1.-smoothstep(7.2,9.24,localPos.z));
      vec4 letters=texture(legends,coord);
      C=mix(C,letters.rgb,letters.a*smoothstep(8.8,9.48,localPos.z));
    }else if(kind==11){
      float b=coord.y, a=sin(6.283185*coord.x+.24);
      float fold=1.-smoothstep(.055,.16,abs(a-.23+.58*b));
      C=col-vec3(.125,.138,.084)*fold*(1.-smoothstep(.28,.78,b));
      C-=vec3(.118,.108,.071)*(.49*(1.-cut(L+.04,.074))+.51*(1.-smoothstep(-.42,.58,L)));
      C-=vec3(.037,.044,.032)*rim;
    }else if(kind==10){
      // The inside of a pinched ruffle in the 2D design is a pale drop,
      // painted in that pleat's own UVs on both sides.
      float a=sin(coord.x*6.283185);
      float b=coord.y;
      float dart=length(vec2((a+.43*(b-.61))*3.06,(b-.567)*6.65));
      float pleat=(1.-smoothstep(.85,1.08,dart))*smoothstep(.33,.64,b);
      C=vec3(.998,.987,1.)-vec3(.222,.229,.125)*pleat;
      C-=vec3(.14,.14,.059)*smoothstep(.29,.72,b);
      C-=vec3(.092,.095,.069)*cut(abs(a)-.8,.08)*smoothstep(.35,.78,b);
      C+=vec3(.061,.053,.041)*smoothstep(.25,.98,1.-abs(a-.43))*smoothstep(.63,.76,b);
    }else if(kind==6){
      C=mix(vec3(1.,.946,.907),vec3(1.,.83,.798),cut(N.y-.475-.1*(1.-abs(N.x)),.089));
    }else if(kind==7){
      float y=localPos.y;
      C=mix(vec3(1.,.838,.797),vec3(1.,.942,.915),smoothstep(3.,26.,y))+skinTint;
      vec4 a=texture(skin,coord);
      C=mix(C,a.rgb,a.a);
    }
    if(kind==6)C+=skinTint;
    if(kind==10)C+=fabricTint;
    // Use depth only for selected internal ink and short painted overlaps.
    // Avoid a continuous ambient-occlusion halo around each rounded piece.
    vec2 texel=1./vec2(textureSize(surface,0));
    vec2 center=(gl_FragCoord.xy-origin)*texel;
    float crease=0.,contactShade=0.;
    for(int i=0;i<8;i++){
      float a=float(i)*.78539816;
      vec2 axis=vec2(cos(a),sin(a));
      vec2 nb=center+axis*max(texel.x,.00306*lineSize);
      vec4 neighbor=texture(surface,nb);
      if(neighbor.a<.01) continue;
      int other=int(round(neighbor.a*16.))-1;
      bool wash=hair&&lockKind(other);
      vec3 nn=neighbor.rgb*2.-1.;
      float dz=700.*(gl_FragCoord.z-texture(depthMap,nb).r);
      float nearLine=smoothstep(.48,1.17,1.-dot(N,nn))*smoothstep(.19,1.28,dz);
      float edge=max(smoothstep(2.6,6.5,dz),nearLine);
      crease=max(crease,edge*(wash?.74:other==kind?.72:1.));
    }
    vec2 nb=center+vec2(-.0045,.0100);
    int cover=int(round(texture(surface,nb).a*16.))-1;
    float dz=700.*(gl_FragCoord.z-texture(depthMap,nb).r);
    contactShade=smoothstep(3.,6.,dz)*(1.-smoothstep(52.,70.,dz));
    if(kind==7 && lockKind(cover)) C-=vec3(.00,.112,.102)*contactShade*.56;
    else if(cover!=kind && cover>=0) C-=vec3(.069,.075,.041)*contactShade;
    vec3 contour=(kind==7||kind==6)?vec3(.61,.244,.28):vec3(.087,.093,.273)+.04*col;
    if(hair)contour=mix(contour,col,.18);
    float strength=kind==3?.58:kind==10?.82:kind==7?.66:kind==5?.49:.81;

      if(hair){contour=col*.58;strength=kind==8?.2:.48;}
      if(kind==7||kind==6){contour=vec3(.754,.419,.385);strength=.31;}
      if(kind==3||kind==10||kind==11){contour=vec3(.49,.437,.645);strength=.4;}
      if(kind==4){contour=col*.63;strength=.53;}
    C=mix(C,contour+inkTint,strength*crease);
    frag=vec4(C,1.);
  }`;
  function makeRenderer() {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    });
    if (!gl) return null;
    const models = new Map();
    const program = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    // Retain one expression texture per model. Alternating between riders
    // must not invalidate a still face. All riders share the depth target.
    function upload(id, compact = false) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const accessory = id === "pad" || id === "keyboard" || id === "numbers";
      const meshes = accessory
        ? sculpt(activeId(), { controller: id === "pad", keyboard: id === "keyboard", numbers: id === "numbers" })
        : sculpt(id, { compact });
      if (id === "keyboard") {
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, F.keyboard.legends());
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.uniform1i(gl.getUniformLocation(program, "legends"), 3);
        gl.activeTexture(gl.TEXTURE0);
      }
      const names = [...new Set(meshes.flatMap((m) => (m.secondary ? [m.group, m.secondary] : [m.group])))];
      if (names.length > 48) throw Error("Too many joints in " + id);
      const matrices = new Float32Array(names.length * 16);
      // Reserve the exact buffer size. Appending to JS arrays here would
      // allocate several extra copies and a color array for every vertex.
      const vertexCount = meshes.reduce((n, m) => n + m.positions.length / 3, 0);
      const count = meshes.reduce((n, m) => n + m.indices.length, 0);
      const packed = new Float32Array(vertexCount * 17);
      const indexes = new Uint32Array(count);
      let cursor = 0,
        ix = 0;
      const sections = [];
      for (const part of meshes) {
        let section = sections[sections.length - 1];
        if (!section || section.slot !== part.slot) {
          section = { slot: part.slot, start: ix, count: 0, joints: new Set() };
          sections.push(section);
        }
        section.count += part.indices.length;
        section.joints.add(part.group);
        if (part.secondary) section.joints.add(part.secondary);
        const { positions: P, normals: N, uv: U, color, style, width, indices } = part;
        const off = cursor / 17;
        const secondary = part.secondary ? names.indexOf(part.secondary) : 0;
        const button = part.key !== undefined ? 1 + part.key
          : accessory && part.group.startsWith("button") ? 1 + Number(part.group.slice(6)) : 0;
        const idx = names.indexOf(part.group);
        for (let j = 0, i = 0; j < P.length; j += 3, i += 2) {
          const col = part.vertexColors ?? color,
            q = part.vertexColors ? j : 0;
          packed[cursor++] = P[j];
          packed[cursor++] = P[j + 1];
          packed[cursor++] = P[j + 2];
          packed[cursor++] = N[j];
          packed[cursor++] = N[j + 1];
          packed[cursor++] = N[j + 2];
          packed[cursor++] = U[i];
          packed[cursor++] = U[i + 1];
          packed[cursor++] = col[q];
          packed[cursor++] = col[q + 1];
          packed[cursor++] = col[q + 2];
          packed[cursor++] = style;
          packed[cursor++] = width;
          packed[cursor++] = idx;
          packed[cursor++] = secondary;
          packed[cursor++] = part.weights ? part.weights[j / 3] : 0;
          packed[cursor++] = button;
        }
        for (const e of indices) indexes[ix++] = off + e;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indexes, gl.STATIC_DRAW);
      let offset = 0;
      [3, 3, 2, 3, 3, 3].forEach((n, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, 68, offset * 4);
        offset += n;
      });
      const tint = paletteFor(globalThis.FuwaCharacter);
      tint.shine = shineFor(globalThis.FuwaCharacter);
      const model = { vao, names, matrices, count, tint, sections };
      if (!accessory) {
        model.face = features(compact ? 1 : 4);
        model.skin = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, model.skin);
        for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
          gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
        for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
          gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, model.face.page.width, model.face.page.height);
      }
      models.set(compact ? id + "/small" : id, model);
      return model;
    }

    const tintLocations = ["ink", "fabric", "shine", "skin"].map((key) => [
      key,
      gl.getUniformLocation(program, key + "Tint"),
    ]);
    let tintedModel;
    const black = [0, 0, 0];
    const forceLoc = gl.getUniformLocation(program, "pressure[0]");
    const buttons = new Float32Array(20);
    const projection = gl.getUniformLocation(program, "projection");
    const rigLoc = gl.getUniformLocation(program, "bones[0]"),
      inkLoc = gl.getUniformLocation(program, "ink");
    const prepass = gl.createFramebuffer();
    function buffer(n, what, slot, key) {
      gl.activeTexture(gl.TEXTURE0 + n);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_2D, tex, 0);
      gl.uniform1i(gl.getUniformLocation(program, key), n);
      return tex;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, prepass);
    const normals = buffer(1, gl.RGBA8, gl.COLOR_ATTACHMENT0, "surface");
    const depth = buffer(2, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, "depthMap");
    const lineSize = gl.getUniformLocation(program, "lineSize");
    const originLoc = gl.getUniformLocation(program, "origin");
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.frontFace(gl.CW);
    gl.clearColor(0, 0, 0, 0);
    return (c, r, p, t, compact = false, batch = null) => {
      const id = activeId();
      const main = models.get(compact ? id + "/small" : id) || upload(id, compact);
      const { tint, face } = main;
      const prop = r.board ? "keyboard" : r.pad ? "pad" : r.numbers ? "numbers" : null;
      if (prop && !models.has(prop)) upload(prop);
      const controller = prop && models.get(prop);
      if (tintedModel !== id) {
        for (const [key, location] of tintLocations) gl.uniform3fv(location, tint[key] || black);
        tintedModel = id;
      }
      gl.bindVertexArray(main.vao);
      const transform = c.getTransform();
      const ratio = hypot(transform.a, transform.b);
      const pixels = batch ? batch.ratio : ratio;
      const size = compact
        ? (pixels < 0.57 ? 176 : pixels < 0.9 ? 256 : 352)
        : ratio < 0.7 ? 256 : ratio < 1.1 ? 416 : ratio < 2.2 ? 768 : 1152;
      // The colour atlas spans the visible seats. The depth/normal prepass
      // is just one tile. The shader subtracts the tile origin before sampling.
      const cols = batch?.cols || 1, rows = batch?.rows || 1, index = batch?.jobs.length || 0;
      const sx = size * (index % cols), sy = size * Math.floor(index / cols);
      if (canvas.width !== cols * size || canvas.height !== rows * size) {
        canvas.width = cols * size;
        canvas.height = rows * size;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, normals);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, depth);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.DEPTH_COMPONENT24,
          size,
          size,
          0,
          gl.DEPTH_COMPONENT,
          gl.UNSIGNED_INT,
          null,
        );
        gl.activeTexture(gl.TEXTURE0);
      }
      if (!index) gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindTexture(gl.TEXTURE_2D, main.skin);
      if (face.update(p.expression ? F.prefs.expression(p, p.expression) : p, r.facing, t)) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, face.page);
      }
      function bind({ vao, matrices }) {
        gl.bindVertexArray(vao);
        gl.uniformMatrix4fv(rigLoc, false, matrices);
      }
      function matricesFor(mesh, joints) {
        for (let i = 0; i < mesh.names.length; i++) mesh.matrices.set(joints[mesh.names[i]], i * 16);
      }
      matricesFor(main, r.bones);
      if (controller) {
        matricesFor(controller, r.board || r.pad || r.numbers);
        if (r.board) gl.uniform4fv(forceLoc, p.board.depth);
        else if (r.pad) {
          buttons.set(p.pad.slice(4));
          gl.uniform4fv(forceLoc, buttons);
        }
      } else bind(main);
      function pass() {
        if (controller) bind(main);
        if (!wardrobe[id]?.length) gl.drawElements(gl.TRIANGLES, main.count, gl.UNSIGNED_INT, 0);
        else
          for (const range of main.sections)
            if (wearing(id, range.slot))
              gl.drawElements(gl.TRIANGLES, range.count, gl.UNSIGNED_INT, range.start * 4);
        if (controller) {
          bind(controller);
          gl.drawElements(gl.TRIANGLES, controller.count, gl.UNSIGNED_INT, 0);
        }
      }
      gl.uniform2f(projection, r.radius, r.center);
      gl.uniform1f(lineSize, ratio < 0.55 ? 1.1 : 0.94);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, prepass);
      gl.viewport(0, 0, size, size);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.cullFace(gl.BACK);
      gl.uniform1f(inkLoc, -1);
      pass();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(sx, sy, size, size);
      gl.uniform2f(originLoc, sx, sy);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, normals);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, depth);
      gl.activeTexture(gl.TEXTURE0);
      gl.cullFace(gl.FRONT);
      gl.uniform1f(inkLoc, ratio < 0.55 ? 1.6 : 1.13);
      pass();
      gl.cullFace(gl.BACK);
      gl.uniform1f(inkLoc, 0);
      pass();
      if (batch) {
        batch.image = canvas;
        batch.sx = sx;
        batch.sy = canvas.height - sy - size;
        batch.size = size;
      } else c.drawImage(canvas, -r.radius, r.center - r.radius, 2 * r.radius, 2 * r.radius);
      return main.sections;
    };
  }
  let draw;
  function init() {
    if (draw === undefined) draw = makeRenderer();
    return draw;
  }
  // Pose bookmarks, in a 512-unit square. The comparison view and the
  // offline sheet use identical camera, time and registration values.
  const studies = [
    ["正面", "idle", 0.31, 0, 2.31, 256, 11],
    ["侧面", "idle", 0.31, PI / 2, 2.06, 264, 42],
    ["斜后", "idle", 0.31, 2.545, 2.034, 224, 29],
    ["扑跃", "run", 0.12, 0.717, 1.89, 225, 48],
    ["打盹", "sleep", 1.1, -0.56, 2.13, 288, 17],
  ];
  function study(i) {
    const [, act, time, theta, scale, x, y] = studies[i];
    const pose = F.sample(act, time, { vx: sin(theta), vy: cos(theta), side: 1 });
    // Match the illustrator’s smile only for these still pose comparisons.
    if (act === "idle") pose.mouth = 0.34 + 0.055 * sin((time * TAU) / 3.6);
    return {
      x,
      y,
      scale,
      theta,
      time,
      form: "plush",
      act,
      pose,
    };
  }
  F.plush = {
    setWardrobe,
    wearing,
    parentOf,
    pivots,
    sculpt,
    pose,
    handOffset,
    chainSpacing,
    chainOrbit,
    chainInterval,
    chainAngle,
    attachTrain,
    faceNumbers,
    point,
    features,
    init,
    studies,
    study,
  };
})(globalThis.Fuwa);
