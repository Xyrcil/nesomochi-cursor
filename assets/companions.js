// Wardrobe geometry lives in the rest space of the common plush rig.
// Each model keeps its own silhouette, colors and jewelry. No pose logic here.
(function (F) {
  "use strict";
  const { sin, cos, PI, abs, max } = Math;
  const { mix, unit, TAU: tau } = F;
  const tint = (a, b, t) => a.map((c, i) => mix(c, b[i], unit(t)));
  const sides = [-1, 1];
  const silver = ["#b3a3d2", 5, 0.48],
    ivory = ["#fffbff", 3, 0.76],
    gilt = ["#efb865", 5, 0.4];
  const pearl = ["#fcf7fe", 0, 0.36],
    knotInk = ["#4b405e", 4, 0.42],
    velvet = ["#302132", 4, 0.82];
  const midnight = ["#363075", 4, 0.9],
    orange = ["#e67131", 4, 0.7];

  function pigment(part, fn) {
    const P = part.positions,
      C = new Float32Array(P.length);
    for (let j = 0; j < P.length; j += 3)
      C.set(fn(P[j], P[j + 1], P[j + 2], part.uv[(2 * j) / 3], part.uv[(2 * j) / 3 + 1]), j);
    part.vertexColors = C;
    return part;
  }

  F.sculptCompanion = function (
    id,
    { parts, equip, hairPanel, net, ball, lock, spline, smooth, rgb, M, T, X, Y, Z, S, xyz, group },
  ) {
    // A profile selects only mesh builders and surface colors. All
    // models use the same joint names and transform hierarchy.
    const profile = {
      zani: { sculpt: zani, stops: ["#5a6176", "#4e5467", "#383f58"] },
      penguin: { sculpt: penguin, stops: ["#24232f", "#363640", "#2c2d36"] },
      doro: { sculpt: doro, stops: ["#f583b2", "#ffaad2", "#fd91bd"] },
      glm: { sculpt: glm, stops: ["#433945", "#332d3e", "#4a5579"] },
      grok: { sculpt: grok, stops: ["#ffdfbb", "#f8ce9f", "#f9b37e"] },
      kimi: { sculpt: kimi, stops: ["#e5dcf1", "#dfd6ed", "#b5cff9"] },
      qwen: { sculpt: qwen, stops: ["#707dc2", "#7488d2", "#c4c4fa"] },
      phrolova: { sculpt: phrolova, stops: ["#a4b9b7", "#bfceca", "#dfebe6"] },
      phoebe: { sculpt: phoebe, stops: ["#e5b464", "#ffdc8e", "#ffedb6"] },
      gpt: { fringe: silverFringe, accessories: whiteDragon, stops: ["#eee5f6", "#ece7f9", "#d4c7ef"] },
      claude: { fringe: copperFringe, accessories: bookKeeper, stops: ["#df7e48", "#c3542d", "#f29759"] },
      gemini: { fringe: cometFringe, accessories: starCat, stops: ["#798ce2", "#8974d2", "#e18bee"] },
    }[id];
    if (!profile) throw new RangeError("Unregistered plush: " + id);
    const dragon = id === "gpt",
      lady = id === "claude",
      cat = id === "gemini";
    const model = F.characters.find((o) => o.id === id);
    const colors = model.paletteBase || model.colors;
    const trim = [colors.trim, 5, 0.38],
      cloth = [colors.fabric, 0, 0.84],
      coat = [colors.dress, 4, 0.93];
    const hair = [colors.hair, 1, 0.64],
      sash = [colors.ribbon, 4, 0.88];
    const [root, middle, end] = profile.stops.map(rgb);
    function gradient(mesh, source, target, driver) {
      const lo = rgb(source),
        hi = rgb(target);
      return pigment(mesh, (x, y, z, u, v) => tint(lo, hi, driver(x, y, z, u, v)));
    }
    function dye(mesh, bias = 0) {
      mesh.style = 1;
      mesh.color = rgb(colors.hair);
      // Paint in skull space. Hue shifts follow the lower strands, while
      // the dark edge of each individual ribbon helps the fringe read.
      const crown = mesh.name === "Crown";
      const bang = mesh.group === "bang";
      const curl = mesh.group.startsWith("curl");
      return pigment(mesh, (x, y, z, u, v) => {
        const edge = crown ? 0 : sin(u * tau) ** 6;
        const bend = 0.028 * x + 0.073 * z;
        const fall = smooth(4, 65, y + 3.9 * sin(bend));
        const base = tint(tint(root, middle, smooth(-53, -1, y)), end, fall);
        const shade = smooth(12, -63, z) * (dragon ? 0.047 : 0.062);
        const definition = curl ? 0.31 + 0.69 * smooth(-27, 11, y) : 1;
        const rim = 0.045 * edge * (1 - 0.59 * fall);
        const roll = Math.cos(0.12 * x + 0.31 * y - 0.083 * z);
        const blue = cat ? 0.58 * fall * (0.5 + 0.5 * cos(0.122 * x + 0.125 * z)) : 0;
        const stroke = sin(tau * u + 0.14 * cos(3 * v));
        const thread = crown
          ? 0
          : smooth(0.22, 0.02, abs(stroke - 0.38)) * smooth(0.19, 0.42, v) * (1 - smooth(0.64, 0.95, v));
        const shine =
          smooth(14, 0, abs(y + 27 + 4 * cos(0.041 * x))) * (dragon ? 0.006 : lady ? 0.046 : 0.031);
        const glow = bang ? 0.012 * roll * smooth(-43, -13, y) * (1 - smooth(-20, 1, y)) : 0;
        return base.map((c, i) =>
          unit(
            mix(c, [0.36, 0.71, 0.986][i], blue) +
              shine +
              glow -
              shade +
              definition * (bias - rim - 0.046 * thread),
          ),
        );
      });
    }
    const strand = (name, rows, bias = 0, opt = {}) =>
      dye(lock(name, hair, rows, { rings: 4, sides: 14, ...opt }), bias);
    const mirror = (k, rows) => rows.map(([x, ...rest]) => [x * k, ...rest]);
    function bead(name, mat, tr, x, y, z, w, h = w, d = w, angle = 0) {
      const rot = tr.slice();
      rot[12] = rot[13] = rot[14] = 0;
      return ball(name, mat, xyz(tr, x, y, z), [w, h, d], M(rot, Z(angle)), 14, 8);
    }
    function cord(name, mat, tr, points, detail = 2) {
      return lock(
        name,
        mat,
        points.map(([x, y, z, ...rest]) => [...xyz(tr, x, y, z), ...rest]),
        {
          rings: detail,
          sides: 8,
          axis: [tr[8], tr[9], tr[10]],
        },
      );
    }
    function pendant(tr, mat, length) {
      cord("Suspension", mat, tr, [
        [0, 0, 0, 0.6],
        [0, length * 0.5, 0.7, 0.55],
        [0, length, 0, 0.53],
      ]);
      bead("Link", mat, tr, 0, length * 0.5, 0.5, 1.35);
      bead("Crystal drop", mat, tr, 0, length, 0, 2.85, 4.5, 2);
      bead("Glimmer", pearl, tr, -0.7, length - 1.2, 1.8, 0.82, 1.05, 0.4);
    }
    // Retain the cheek UVs, scalp, sleeves, feet and skirt construction.
    // The whale's fringe, crest, fins, tail and apron are not shared.
    function repaint(p, [hex, kind = 0, width = p.width]) {
      const target = rgb(hex);
      if (p.vertexColors) {
        for (let i = 0; i < p.vertexColors.length; i++)
          p.vertexColors[i] = unit(p.vertexColors[i] + target[i % 3] - p.color[i % 3]);
      }
      p.color = target;
      p.style = kind;
      p.width = width;
    }
    const original = parts.splice(0);
    for (const p of original) {
      const g = p.group,
        n = p.name;
      if (g === "head") {
        if (n === "Crown" || n.startsWith("Temple ")) dye(p);
        else if (n !== "Cheeks") continue;
      } else if (g === "curlL" || g === "curlR") {
        if (!n.startsWith("Nape ")) continue;
        dye(p, -0.025);
      } else if (g === "torso") {
        if (n === "Padded tunic") repaint(p, lady ? velvet : coat);
        else if (n === "Bell skirt" || n === "Folded seam") repaint(p, lady ? cloth : coat);
        else if (n === "Skirt lace" || n === "Bib ruffle") repaint(p, lady ? velvet : ivory);
        else if (n === "Gilt piping" || n === "Embroidery" || n === "Vine" || n === "Leaf") repaint(p, trim);
        else continue;
      } else if (g === "sash") {
        if (lady || profile.sculpt) continue;
        repaint(p, n === "Ribbon crease" ? trim : dragon ? ivory : sash);
        if (cat && n !== "Ribbon crease")
          gradient(
            p,
            "#4b3c97",
            "#c383e6",
            (_x, _y, _z, u, v) => smooth(0.05, 0.99, v) + 0.23 * cos(tau * 2 * u),
          );
      } else if (g === "brooch") {
        if (n !== "Collar") continue;
        repaint(p, dragon ? ivory : lady ? velvet : midnight);
      } else if (g.startsWith("sleeve")) repaint(p, lady ? cloth : dragon ? ivory : midnight);
      else if (g.startsWith("paw")) {
        if (n === "Sleeve band") repaint(p, lady ? velvet : dragon ? sash : midnight);
        if (n === "Seam" || n === "Seam stitch") repaint(p, trim);
        if (n === "Lace cuff") repaint(p, lady ? cloth : ivory);
      } else if (g.startsWith("foot")) {
        if (n === "Shoe") repaint(p, lady ? ["#aa684e", 4] : dragon ? ivory : midnight);
        if (n === "Sole rim") repaint(p, trim);
        if (n === "Rounded outsole") repaint(p, lady ? velvet : dragon ? ["#a399bb", 4] : ["#393062", 4]);
        if (n === "Shoe highlight") repaint(p, pearl);
      } else if (!g.startsWith("leg")) continue;
      parts.push(p);
    }
    if (profile.sculpt) return profile.sculpt();

    // A slanted cross section lays each opaque, tapered panel against the
    // brow. Slopes are measured towards screen right in the head's space.
    group("bang");
    function fringe(name, rows, bias = 0) {
      return dye(hairPanel(name, hair, rows), bias);
    }
    function sheet(name, side, rows, bias = 0) {
      fringe(
        name,
        rows.map(([x, y, z, w, h, s = 0]) => [side * x, y, z, w, h, s * side]),
        bias,
      );
    }
    const part = lady ? 13 : cat ? -9 : 2;
    for (const k of sides) {
      const offset = k * part;
      sheet(
        "Veil",
        k,
        [
          [offset, -59, 14, 0.2, 0.2, 0],
          [17 + offset * 0.74, -50, 29, 12, 7, -6],
          [31 + offset * 0.31, -36, 37, 16, 9, -10],
          [43, -21, 40, 15, 10, -12],
          [49, -2, 39, 13, 10, -10],
          [50, 14, 35, 10, 8, -9],
          [47, 27, 36, 6, 6, -6],
          [41, 34, 43, 0.12, 0.09, 0],
        ],
        -0.015,
      );
    }
    profile.fringe();

    function copperFringe() {
      // The long part crosses the forehead towards the side opposite
      // the amber brooch. Small inner wisps leave a pointed brow opening.
      fringe("Copper curtain", [
        [14, -58.8, 14, 1, 1, 0],
        [6, -51, 31, 11, 7, 2],
        [-5, -39, 43, 17.6, 10, 4],
        [-15, -24, 51, 20, 12, 5],
        [-23, -9, 53, 18, 12, 6],
        [-30, 2, 54, 14, 8, 7],
        [-36, 10, 52, 8, 6, 5],
        [-40, 16, 48, 3, 3, 2],
        [-41, 21, 45, 0.1, 0.1, 0],
      ]);
      fringe(
        "Arching fringe",
        [
          [13, -58, 19, 0.8, 1, 0],
          [8, -46, 37, 9, 8, 0.8],
          [5, -33, 49, 14, 9, 1.7],
          [-1, -18, 56, 16.9, 10.4, 2],
          [-7, -4, 61.46, 14.1, 9.3, 2.3],
          [-13, 5, 62.7, 11.1, 6.9, 1.7],
          [-22, 10.1, 60.2, 6.3, 4.16, 1.8],
          [-33, 13.58, 55.9, 0.09, 0.09, 0.1],
        ],
        0.035,
      );
      fringe(
        "Amber flyaway",
        [
          [11, -49, 33, 0.1, 0.1, 0],
          [8, -33, 51, 3.93, 8.5, 0.7],
          [6, -19, 59, 5.21, 8.97, 0.2],
          [3, -5, 65.3, 4.24, 6.4, 0.3],
          [-1, 5, 64.7, 3.16, 5.58, 0.3],
          [-8, 13, 62.52, 1.69, 3.49, 0.1],
          [-15.1, 17.63, 59.64, 0.1, 0.1, 0],
        ],
        0.066,
      );
      fringe(
        "Cinnamon wave",
        [
          [13, -58, 16, 0.8, 0.1, 0],
          [21, -48, 31, 12.7, 8.2, -3],
          [25, -35, 44, 15.71, 10, -5],
          [26, -17, 51, 16.84, 12, -8],
          [30, -3, 52, 15, 10, -7],
          [35, 6, 52, 11.6, 7, -7],
          [39, 13, 47, 6.61, 5.5, -4],
          [42.7, 22, 41, 0.13, 0.14, 0],
        ],
        -0.024,
      );
      fringe(
        "Short copper lock",
        [
          [15, -47, 33, 0.2, 0.1, 0],
          [15, -30, 53, 8.53, 7.26, -1.82],
          [14, -16, 59, 9, 8, -1],
          [16.5, 1, 61, 8.32, 7.31, -1.74],
          [20.71, 9, 60.1, 5.29, 4.25, -1.8],
          [28.72, 14, 57.4, 0.1, 0.1, 0],
        ],
        0.058,
      );
      fringe(
        "Widow's peak",
        [
          [14, -46, 31, 0.1, 0.1, 0],
          [13, -24, 55, 4, 5, -0.7],
          [10, -8, 63.1, 4, 6, -0.92],
          [9, 1, 65, 3.3, 5.8, -0.52],
          [10.3, 9.78, 64.6, 2.2, 2.4, -0.41],
          [14.6, 14.2, 61.4, 0.07, 0.08, 0],
        ],
        0.021,
      );
    }
    function silverFringe() {
      for (const k of sides) {
        sheet("Lunar veil", k, [
          [2 * k, -58.42, 14, 0.55, 0.4, 0],
          [15, -48, 32, 15, 9, -3.7],
          [25.3, -36, 43, 17, 10.3, -6.9],
          [31, -21, 48, 16.31, 11.5, -7.52],
          [34, -5, 52, 13.15, 9, -7.8],
          [37, 4, 50.1, 9.8, 7.1, -6],
          [40.7, 13, 46.3, 6.18, 4.5, -4.6],
          [42.74, 20.61, 42.45, 0.11, 0.12, 0],
        ]);
        sheet(
          "Pale wisp",
          k,
          [
            [2 * k, -57, 19, 0.11, 0.1, 0],
            [10, -45, 35, 8.45, 8.3, -1.1],
            [16.83, -30, 49, 11.72, 11.17, -2.3],
            [18, -13, 56.8, 8.79, 10.4, -1.6],
            [18.7, 1, 60.1, 6.52, 8.95, -1.47],
            [18, 9, 61, 3.94, 6, -1.1],
            [14.2, 15, 60.66, 1.37, 2.9, -0.4],
            [10.86, 18.3, 60.36, 0.09, 0.1, 0],
          ],
          -0.014,
        );
      }
      fringe(
        "Silken center",
        [
          [1.64, -59, 16, 0.2, 0.15, 0],
          [-3, -49, 34, 12.4, 9, 0.6],
          [-5.35, -31, 50.4, 15.61, 10.7, 1.41],
          [-3.33, -15, 59.8, 15.84, 9.6, 0.61],
          [-0.38, -0.74, 62.6, 12.53, 9.42, 0.7],
          [1.34, 8.94, 64.13, 9.47, 7.2, 0.87],
          [0.92, 16.34, 64.2, 4.91, 4.3, 0.91],
          [-2.18, 20.21, 62.6, 2.45, 1.55, 0.3],
          [-6.78, 22.84, 61, 0.16, 0.08, 0],
        ],
        0.043,
      );
      fringe(
        "Silver crossing",
        [
          [-11, -38, 39, 0.28, 0.23, 0],
          [-14, -26, 54, 6.67, 8.76, 1.3],
          [-13.8, -8, 61.9, 6.3, 8.7, 1.21],
          [-10.42, 3.6, 66, 4.3, 5.1, 0.2],
          [-3.83, 13.15, 66.35, 2.73, 4.65, 0.15],
          [7.31, 20.7, 63.58, 0.07, 0.08, 0],
        ],
        -0.026,
      );
    }
    function cometFringe() {
      for (const k of sides) {
        sheet("Moon part", k, [
          [-8 * k, -57.5, 14, 1, 1, 0],
          [14 - 6 * k, -48, 32, 14, 10, -2],
          [26, -34, 42, 18, 11, -6],
          [29, -19, 48, 18.84, 11.26, -8],
          [32, -7, 52, 15.83, 10.6, -7],
          [37, 2.4, 52, 11, 7, -6],
          [40.1, 11, 47, 6, 5, -4],
          [42.3, 19.76, 43.33, 0.1, 0.1, 0],
        ]);
      }
      fringe(
        "Twilight fringe",
        [
          [-8, -57, 14, 0.35, 0.2, 0],
          [-13, -45, 34, 11, 10, 2],
          [-17, -28, 51, 14.3, 11, 3.42],
          [-17, -15, 55, 13.7, 12, 3.82],
          [-19, 1, 61, 10, 8.3, 2.84],
          [-23.53, 8, 60.6, 5.74, 4.27, 1.32],
          [-32.68, 12.87, 55.7, 0.12, 0.14, 0],
        ],
        0.047,
      );
      fringe(
        "Comet",
        [
          [-7, -58.3, 17, 0.31, 0.26, 0],
          [-5, -48, 36, 12, 7, 0.6],
          [-2, -34, 50, 15, 10, 0.4],
          [-2, -18, 58.11, 17, 10.14, 0.1],
          [0, -2, 63.29, 14.53, 8.4, -0.67],
          [3.33, 6.4, 64.55, 10.12, 6.76, -1.37],
          [7.4, 12.63, 64.2, 6.21, 4.2, -1.05],
          [16.4, 17.11, 59, 0.16, 0.1, 0],
        ],
        0.026,
      );
      fringe(
        "Starburst",
        [
          [0, -49, 31, 1, 1, 0],
          [7, -30, 51, 10, 10, -2.63],
          [13, -15, 57.2, 12.5, 11.5, -3.1],
          [17.36, -1, 61, 9.67, 9.65, -2.7],
          [23.2, 8.27, 60, 5.81, 5.32, -2.58],
          [32.57, 12.85, 55.3, 0.1, 0.1, 0],
        ],
        0.049,
      );
      fringe(
        "Comet return",
        [
          [15, -39, 38, 0.09, 0.1, 0],
          [18, -25, 53, 4.4, 7.3, -1.3],
          [17, -12, 62.3, 6.3, 8, -1.24],
          [13, 1, 64.6, 4.71, 7, -0.9],
          [6, 11, 64.6, 3.36, 5, -0.5],
          [-4.6, 19.22, 62.47, 0.12, 0.12, 0],
        ],
        -0.02,
      );
    }
    // Start under the part, then bend the panels out over the occiput.
    // Pale hair divides into loose ringlets, copper into long waves and
    // the cat's cooler locks flip up as they meet the shoulder.
    for (const k of sides) {
      group(k < 0 ? "curlL" : "curlR");
      const hank = (name, rows, bias = 0, opt) => strand(name, mirror(k, rows), bias, opt);
      const side = part * k;
      const curl = lady ? 7 : cat ? -5 : 3;
      sheet(
        "Crown sweep",
        k,
        [
          [side, -59, -23, 0.1, 0.1, 0],
          [13 + side * 0.64, -51, -38, 13.7, 5, 3],
          [15 + side * 0.46, -36, -57, 17.3, 6.6, 3],
          [16 + side * 0.24, -17, -66, 19.2, 7.05, 4.39],
          [18, 2, -65, 18, 6.1, 5.3],
          [24, 15, -60, 16.5, 6.18, 5.93],
          [28, 31, -55, 14, 7.1, 6.1],
          [34, 43, -56, 7.45, 5.2, 4.5],
          [44, 50, -61, 0.1, 0.1, 0],
        ],
        0.009,
      );
      sheet(
        "Mantle",
        k,
        [
          [side, -57, -22, 0.11, 0.12, 0],
          [25 + side * 0.52, -49, -31, 13, 5, 7],
          [37 + side * 0.4, -33, -47, 16.7, 6.48, 9.8],
          [42, -13, -53.6, 17.53, 7.67, 11.58],
          [44, 8, -54.6, 17.44, 8.42, 12.1],
          [47, 22, -55.3, 15, 8.84, 11.2],
          [54, 39, -57, 11.18, 8.4, 9.25],
          [61, 49, -61, 5, 5, 4.12],
          [64, 52, -69, 0.12, 0.12, 0],
        ],
        -0.038,
      );
      hank(
        "Crown thread",
        [
          [side, -57, -21, 0.14, 0.1],
          [15 + side * 0.5, -48, -46, 2.5, 1.2],
          [28 + side * 0.4, -31, -62.5, 3, 1.92],
          [29.6 + side * 0.18, -10, -67.3, 3.72, 1.89],
          [28, 5, -67.5, 2.8, 1.9],
          [32, 20, -62.3, 1.67, 1.2],
          [45, 35, -60, 0.1, 0.1],
        ],
        -0.058,
        { sides: 10 },
      );
      hank(
        "Rising sweep",
        [
          [28, -39, -36, 1, 1],
          [48, -22, -42, 12, 15],
          [60, 1, -40, 15, 17],
          [61, 19, -39, 14, 17],
          [64, 35, -39, 13, 16],
          [71, 47, -46, 8, 10],
          [73, 50, -54, 4, 6],
          [70, 49, -62, 0.12, 0.11],
        ],
        -0.043,
      );
      hank(
        "Parted lock",
        [
          [50, -36, -26, 0.12, 0.1],
          [60, -19, -32, 4.61, 2.41],
          [68, -3, -37, 5.41, 4.71],
          [72, 10, -42, 6.95, 6.37],
          [74, 22, -44, 6.41, 6.18],
          [76, 35, -47, 5.72, 4.85],
          [74, 43, -55, 1.72, 1.83],
          [68, 42, -65, 0.12, 0.1],
        ],
        0.037,
        { axis: [1, 0, 0], sides: 12 },
      );
      hank(
        "Trailing strand",
        [
          [41, -6, -43, 7, 6],
          [50, 14, -49, 14, 16],
          [54, 33, -53, 15, 14],
          [60, 49, -62, 14, 12],
          [61, 56, -78, 10.7, 9],
          [56, 57, -91, 6.12, 5.96],
          [49, 50 - curl * 0.48, -102, 0.1, 0.1],
        ],
        -0.018,
        { axis: [1, 0, 0] },
      );
      hank(
        "Trailing wisp",
        [
          [57, 16, -30, 0.1, 0.1],
          [69, 31, -40, 6.33, 5.13],
          [74, 45, -55, 5.56, 5.87],
          [73, 51, -71, 3.93, 3.76],
          [66, 49, -85, 1.84, 1.65],
          [58, 44, -92, 0.1, 0.11],
        ],
        0.043,
        { axis: [1, 0, 0], sides: 10 },
      );
      hank(
        "Curl base",
        [
          [57, -17, -11, 3, 3],
          [63, 3, -17, 9, 15],
          [66, 26, -15, 14, 18],
          [74, 42, -11, 13, 16],
          [74, 55, -7, 10, 14],
          [65, 62, 2, 7, 9],
          [49, 58, 9, 0.1, 0.1],
        ],
        -0.023,
      );
      hank("Side wave", [
        [59, -21, 1, 4, 5],
        [62, 2, 6, 11, 13],
        [64, 22, 6, 13, 15],
        [68, 40, 9, 11, 11],
        [66, 54, 9, 9, 10],
        [60, 61, 9, 5, 8],
        [52, 62, 14, 0.1, 0.1],
      ]);
      sheet(
        "Cheek lock",
        k,
        [
          [28, -41, 21, 0.1, 0.2, 0],
          [46, -30, 31, 12, 9, -9],
          [53, -9, 32, 13, 10, -12],
          [54, 13, 31, 12, 10, -11],
          [51, 27, 33, 10, 8, -9],
          [47, 38, 37, 8.37, 6, -8],
          [40, 44, 43, 4.7, 3.1, -4.84],
          [31.7, 46, 49.7, 0.1, 0.13, 0],
        ],
        0.018,
      );
      hank(
        "Cheek wisp",
        [
          [53, -15, 25, 1, 1],
          [58, 3, 35, 4, 5],
          [57, 22, 37, 4, 4],
          [53, 33, 39, 3.4, 3],
          [46, 38, 43, 2.71, 2.2],
          [38, 39, 48.33, 0.06, 0.1],
        ],
        -0.023,
        { sides: 12 },
      );
      if (lady) {
        hank(
          "Amber ribbon",
          [
            [57, -8, 18, 0.1, 0.1],
            [64, 14, 19, 6.67, 5.8],
            [66, 29, 22, 6.71, 7.6],
            [73, 44, 22, 5.9, 5.6],
            [81, 51, 16, 4.8, 4.3],
            [91, 50, 8, 2.97, 2.68],
            [97, 43, 1, 1.46, 1.1],
            [94, 37, -3, 0.1, 0.1],
          ],
          0.044,
        );
        hank(
          "Loop of copper",
          [
            [62, 3, -22, 0.14, 0.16],
            [69, 17, -24, 6.27, 5.8],
            [80, 32, -26, 5.4, 4.9],
            [85, 46, -28, 4.42, 3.26],
            [84, 55, -31, 3.18, 2.55],
            [75, 62, -39, 1.46, 1.5],
            [67, 60, -47, 0.1, 0.11],
          ],
          0.024,
          { axis: [0, 0, 1] },
        );
        hank(
          "Long auburn curl",
          [
            [58, 0, -20, 1, 1],
            [66, 24, -37, 10, 11],
            [77, 41, -51, 8, 7],
            [76, 53, -68, 8, 7],
            [66, 61, -88, 7.1, 6],
            [63, 63, -103, 3.6, 3.92],
            [69, 57, -113, 1.51, 2.53],
            [72, 51, -111, 0.12, 0.1],
          ],
          0.035,
          { axis: [1, 0, 0] },
        );
      } else if (cat) {
        hank(
          "Nebula curl",
          [
            [56, -14, 13, 0.23, 0.16],
            [62, 3, 20, 7, 7],
            [63, 18, 24, 8, 9],
            [68, 35, 25, 7.4, 7.71],
            [76, 44, 22, 5.67, 6.2],
            [86, 47, 19, 2.98, 3.34],
            [92, 42, 14, 0.1, 0.1],
          ],
          0.046,
        );
        hank(
          "Flared lock",
          [
            [58, -19, -4, 4, 5],
            [60, 5, -4, 12, 11],
            [69, 21, -6, 12, 13],
            [82, 32, -11, 9, 8],
            [94, 30, -14, 3.66, 4.2],
            [102, 19, -18, 0.1, 0.1],
          ],
          0.06,
        );
        hank(
          "Wake",
          [
            [71, 17, -21, 0.1, 0.1],
            [76, 36, -24, 5.2, 5.5],
            [84, 46, -29, 6, 5.31],
            [94, 50, -38, 3.86, 3.61],
            [100, 44, -44, 1.75, 2.18],
            [99, 36, -48, 0.15, 0.12],
          ],
          0.023,
        );
      } else {
        hank(
          "Silver ringlet",
          [
            [59, -14, 15, 1, 1],
            [62, 12, 26, 6, 5],
            [60, 30, 27, 5.4, 5.2],
            [67, 41, 20, 5.32, 5],
            [69, 51, 16, 4.23, 5],
            [62, 57, 19, 3.1, 3.16],
            [53, 54, 24, 1.72, 1.94],
            [51, 49, 25, 0.1, 0.1],
          ],
          0.05,
        );
        hank(
          "Pearl lock",
          [
            [57, -9, -22, 0.1, 0.1],
            [70, 9, -17, 5.17, 6.21],
            [77, 25, -14, 6.14, 6.81],
            [86, 38, -11, 4.87, 6.61],
            [91, 51, -6, 3.15, 3.35],
            [86, 59, 2, 1.87, 2.19],
            [78, 58, 8, 0.11, 0.12],
          ],
          0.04,
        );
        hank(
          "Trailing silver",
          [
            [54, 17, -23, 0.1, 0.1],
            [63, 31, -27, 5.16, 6.56],
            [68, 50, -44, 6, 4.61],
            [69, 61, -59, 5, 4.78],
            [64, 66, -69, 3.45, 3.21],
            [56, 64, -78, 1.4, 1.42],
            [55, 57, -84, 0.08, 0.1],
          ],
          0.037,
          { axis: [1, 0, 0] },
        );
      }
    }
    function silkTails(tr, outer, inner, length) {
      for (const sign of sides) {
        cord("Ribbon loop", outer, tr, [
          [0, 0, 0, 2, 2],
          [7 * sign, -2, 0, 6, 3],
          [13 * sign, -3, 0, 7, 3.8],
          [17 * sign, -3, -1, 4, 3],
          [18 * sign, -2, -1, 0.1, 0.1],
        ]);
        const tail = M(tr, Z(sign * 0.21));
        cord("Ribbon tail", outer, tail, [
          [0, 1, 0, 1, 1],
          [0, length * 0.43, 1, 5, 2],
          [sign * 1.1, length * 0.8, 2, 6, 2],
          [sign * 3, length, 2, 4, 0.2],
        ]);
        cord("Hem edge", inner, tail, [
          [sign * 6, length * 0.84, 3, 0.24],
          [sign, length * 0.88, 4, 0.68],
          [-sign * 3, length * 0.9, 3, 0.28],
        ]);
      }
    }
    function solarPin(tr, size) {
      const frame = M(tr, S(size));
      for (let i = 0; i < 12; i++) {
        const petal = M(frame, Z((i * tau) / 12));
        const tip = i % 3 === 0 ? 12.81 : 11.27;
        const mesh = net(
          "Amber petal",
          ["#e17c3d", 4, 0.35],
          10,
          9,
          (a, v) => {
            const radius = sin(v * PI) ** 0.78;
            return xyz(
              petal,
              (2 * radius + 0.03) * sin(a),
              -2.61 - (tip - 2.61) * v,
              0.92 + (0.07 + 1.36 * radius) * cos(a) + 0.62 * radius - 0.36 * abs(sin(a)),
            );
          },
          true,
        );
        gradient(
          mesh,
          i % 2 ? "#b04c25" : "#d0652d",
          i % 2 ? "#f7b368" : "#ffe1a7",
          (_x, _y, _z, u, v) =>
            0.076 + 0.72 * smooth(0.1, 0.92, v) + 0.41 * smooth(0.54, 0.98, cos(tau * u)) * (1 - v),
        );
      }
      bead("Amber setting", ["#633021", 4, 0.15], frame, 0, 0, 1.7, 4.93, 4.93, 2.81);
      bead("Filigree", gilt, frame, 0, 0, 3.48, 4.11, 4.11, 1.78);
      bead("Amber", ["#b94f26", 5, 0.21], frame, 0, 0, 4.87, 3.31, 3.31, 2.35);
      bead("Spark", pearl, frame, -0.8, -1.1, 7.21, 1.11, 0.73, 0.45, -0.43);
    }
    function braid(tr, size) {
      tr = M(tr, S(size));
      // Six overlapping ivory loops with a recessed violet well.
      bead("Rosette well", knotInk, tr, 0, 0, -1, 9.5, 9.5, 2);
      const loop = [
        [3.7, 1, 0.1],
        [3.7, -6.2, 0.1],
        [1.8, -9.8, 0.1],
        [-2, -11.1, 0.24],
        [-5.6, -9.7, 0.58],
        [-7.5, -6, 0.9],
        [-7.4, -2, 1.4],
        [-4, 1, 1.6],
        [-1, 3, 1.64],
      ];
      for (const [mat, r, z] of [
        [knotInk, 2.67, 0],
        [pearl, 1.38, 1.64],
      ]) {
        for (let i = 0; i < 6; i++) {
          const frame = M(tr, Z((i * PI) / 3));
          cord(
            "Braided rosette",
            mat,
            frame,
            loop.map(([x, y, d]) => [x, y, d + z, r * size, r * size * 0.78]),
            2,
          );
        }
      }
    }
    function jewel(tr, size) {
      tr = M(tr, S(size));
      for (const [name, material, scale, z] of [
        ["Bezel", gilt, 1, 0],
        ["Aurora", ["#bfadfc", 0, 0.31], 0.77, 2.1],
      ]) {
        const rim = net(name, material, 8, 6, (a, v) => {
          const d = Math.round((a * 4) / PI) % 2 ? 0.37 : 1;
          const r = scale * d * [0.002, 12, 15, 15, 14.1, 12, 0.001][Math.round(v * 6)];
          return xyz(tr, r * sin(a), -r * cos(a), z + [-3, -2, -1, 0.4, 0.95, 1.6, 5][Math.round(v * 6)]);
        });
        if (name === "Aurora") {
          const shades = [
            "#e5a2f0",
            "#7757cd",
            "#6229b3",
            "#9577f6",
            "#6acffc",
            "#75c8e9",
            "#c3ffee",
            "#fff7c9",
            "#e5a2f0",
          ].map(rgb);
          const flash = rgb("#fffffe");
          pigment(rim, (_x, _y, _z, u, v) => tint(shades[Math.round(u * 8)], flash, v === 1 ? 0.75 : 0.04));
        }
      }
      bead("Starlight", pearl, tr, -0.14, -0.2, 6.75, 1.54, 0.7, 0.52, -0.34);
    }

    profile.accessories();
    function whiteDragon() {
      // Each horn follows a bent spine. Reversing the winding keeps the
      // outward normals when the profile is swept from its base upwards.
      group("head");
      for (const k of sides) {
        const spine = [
          [36, -26, 1, 8],
          [52, -39, 1, 12],
          [63, -52, -1, 12.63],
          [67, -65, -4, 9.83],
          [65, -77, -11, 7.1],
          [60, -88, -16, 3.48],
          [59.8, -97, -19, 0.2],
        ];
        // Shallow ridges wind around the horn, stronger along the outside.
        const band = (a, v) => 6.65 * v + 0.13 * k * sin(a) + 0.09 * cos(a);
        const horn = (a, v) => {
          const [x, y, z, r] = spline(spine, v);
          const ridge = sin(tau * band(a, v));
          const width = max(0.12, r + sin(v * PI) * (0.64 + 1.07 * max(0, k * sin(a))) * ridge);
          return [
            k * x + sin(a) * width,
            y + (1.54 + 1.85 * max(0, k * sin(a))) * sin(a) * sin(v * PI) * k,
            z + cos(a) * width * 0.914,
          ];
        };
        const core = net("Ivory horn", ["#eee9fb", 0, 0.83], 30, 72, horn, true);
        gradient(core, "#9d86b1", "#fffbfe", (_x, _y, _z, u, v) => {
          const notch = smooth(0.47, 0.99, -sin(tau * band(tau * u, v)));
          return 0.18 + 0.71 * smooth(0.08, 0.69, v) - 0.32 * notch + 0.07 * sin(tau * u);
        });
        group(k < 0 ? "earL" : "earR");
        lock(
          "Elf ear",
          ["#ffebe2", 6, 0.77],
          mirror(k, [
            [-11, 10, 4, 4, 4],
            [-1, 7, 3, 10, 7],
            [9, 1, 0, 8, 4],
            [19, -6, -6, 5, 3],
            [26, -12, -12, 0.2, 0.2],
          ]),
        );
        lock(
          "Inner ear",
          ["#ffbaad", 0, 0.21],
          mirror(k, [
            [-5, 9, 8, 1, 1],
            [3, 5, 8, 5, 1.8],
            [12, 0, 3, 3, 1],
            [21, -7, -5, 0.1, 0.1],
          ]),
        );
        group(k < 0 ? "bowL" : "bowR");
        equip("drops");
        ball("Post", silver, [0, 3, -4.3], [1.21, 1.52, 10]);
        bead("Ear stud", silver, T(0, 0, 0), 0, 3, 5, 2.6);
        pendant(T(0, 3, 5), silver, k === 1 ? 24 : 15);
        equip();
        group("head");
      }
      equip("clip");
      const pin = M(T(57, -16, 43), Y(0.59), Z(0.08));
      bead("Pin seat", silver, pin, 0, 0, -6, 13, 14, 7);
      braid(pin, 1.19);

      equip();
      group("crest");
      strand(
        "Ivory sprout",
        [
          [-5, 13, -9, 0.3],
          [-8, 0, -8, 3.3],
          [-7, -14, -7, 4.6],
          [3, -23, -5, 4.6],
          [14, -24, -4, 3.2],
          [18, -22, -3, 1.8],
          [17, -16, -4, 0.12],
        ],
        0.09,
      );
      group("brooch");
      braid(T(0, -0.67, 7.5), 0.62);
      group("torso");
      // Each rib follows the same curved membrane. The near and far hems
      // of a folded wing both have a narrow raised edge.
      const web = [
        [19, -20, -18, 1],
        [31, -44, -18, -12],
        [45, -58, -24, -21],
        [54, -65, -11, -29],
        [60, -63, -23, -34],
        [64, -59, -17, -39],
        [69, -51, -8, -43],
        [73, -41, -23, -47],
        [76, -27, -25, -51],
      ];
      for (const k of sides) {
        const wingAt = (v, t, h = 0) => {
          const [x, y0, y1, z] = spline(web, v);
          const roll = 2.36 * sin(v * PI * 8) * sin(t * PI);
          return [k * (x + roll + h), mix(y0, y1, t), z + 6.42 * t + 0.67 * h];
        };
        const panel = net(
          "Silk membrane",
          ["#ddcbf2", 0, 0.46],
          20,
          54,
          (a, v) => wingAt(v, 0.5 + 0.5 * cos(a), 1.31 * sin(a)),
          k < 0,
        );
        gradient(
          panel,
          "#af98d9",
          "#f7f2ff",
          (_x, y, _z, u, v) =>
            0.18 + 0.69 * smooth(-9, -65, y) + 0.086 * cos(v * PI * 8) + 0.073 * cos(tau * u),
        );
        const edge = web.map(([x, y, , z], i) => [x, y, z, i === 8 ? 0.23 : i === 3 ? 4.34 : 2.55]);
        lock("Wing wrist", ["#f4eeff", 0, 0.58], mirror(k, edge), { axis: [0, 0.7, 1] });
        const fingers = [3, 6, 8];
        for (const i of fingers) {
          const samples = Array.from({ length: 9 }, (_, j) => {
            const t = j / 8;
            const v = (3 + (i - 3) * t) / 8;
            return [...wingAt(v, t, 1.32 * sin(PI * t)), 1.72 - 1.51 * t];
          });
          lock("Pearl rib", ivory, samples, { axis: [0, 0.2, 1], sides: 9, rings: 2 });
        }
        const hem = Array.from({ length: 33 }, (_, i) => [...wingAt(i / 32, 1), 0.96]);
        lock("Wing scallop", ["#e9dff4", 0, 0.23], hem, { axis: [0, 0.6, 1], sides: 8, rings: 2 });
        const pin = M(T(54.9 * k, -9, -16), Y(k * 1.78), Z(k * 0.1));
        braid(M(pin, T(-3, 0, 1)), 0.64);
        pendant(M(pin, T(-3, 6, 3)), silver, 15);
      }
      group("tail");
      const spine = [
        [0, 4, 6, 16, 15],
        [0, 2, -24, 17, 16],
        [8, -6, -42, 16, 14],
        [17, -21, -49, 13.4, 12.6],
        [22, -38, -51, 10.2, 10.6],
        [20, -53, -49, 8.2, 8.8],
        [18, -61, -47, 6, 6.5],
      ];
      const tail = lock("Scale mantle", ["#ede4fa", 0, 0.71], spine, {
        axis: [1, 0, 0],
        rings: 16,
        sides: 48,
      });
      gradient(tail, "#fffaff", "#b39cd9", (_x, _y, _z, u, v) => {
        const s = 6 * u;
        const q = 9 * v;
        const d = abs((s % 1) - 0.5);
        const h = abs(((s + 0.5) % 1) - 0.5);
        const mark = (distance, r) => smooth(0.26, 0.075, abs(distance)) * (1 - smooth(0.41, 0.5, r));
        const seam = max(mark((q % 1) - 0.42 - 0.88 * d, d), mark(((q + 0.5) % 1) - 0.42 - 0.88 * h, h));
        const shade = 0.23 + 0.085 * cos(tau * u) - 0.09 * cos(tau * q);
        return shade + 0.29 * seam * smooth(0.12, 0.34, v);
      });
      // A receding row of small fins breaks up the outside of the curve.
      for (const [y, z, s] of [
        [-18, -58, 5.4],
        [-30, -59, 4.79],
        [-43, -56, 3.63],
      ]) {
        const x = y < -27 ? 21 : 16;
        const fin = lock(
          "Ivory barb",
          ivory,
          [
            [x, y + 5, z + 8, 0.3, 0.3],
            [x, y, z + 2, s, s * 0.73],
            [x, y - 5, z - 4, s * 0.71, s * 0.62],
            [x, y - 11, z - 7, 0.14, 0.14],
          ],
          { axis: [1, 0, 0], sides: 10, rings: 3 },
        );
        gradient(fin, "#dcc9ef", "#fffaff", (_x, _y, _z, _u, v) => v);
      }
      group("fluke");
      const plume = lock(
        "Curled tail plume",
        ["#faf6ff", 0, 0.65],
        [
          [0, 6, 0, 6, 6],
          [0, -3, 0, 8.41, 7.2],
          [3, -11, -1, 9.18, 7.16],
          [11, -16, -4, 7.45, 6.74],
          [18, -18, -5, 4.36, 4],
          [21, -23, -4, 2.64, 1.91],
          [20, -28.1, -3, 0.1, 0.1],
        ],
        { rings: 5, sides: 18 },
      );
      gradient(plume, "#d6c4ed", "#fffafd", (_x, _y, _z, _u, v) => smooth(0, 0.74, v));
      for (const k of sides) {
        lock(
          "Silk barb",
          ivory,
          [
            [0, 3, 0, 3, 3],
            [4 * k, -6, 1, 5.78, 5.1],
            [8 * k, -12, 0, 4.71, 3.4],
            [10 * k + 4, -17, -1, 2.6, 2.1],
            [12 * k + 7, -23, -1, 0.1, 0.13],
          ],
          { sides: 12 },
        );
      }
    }

    function bookKeeper() {
      group("crest");
      strand(
        "Copper crest",
        [
          [-2, 16, -2, 4.2],
          [-8, 10, -7, 5.1],
          [-16, 8, -9, 4.7],
          [-26, 10, -14, 4.4],
          [-32, 19, -16, 1.7],
        ],
        0.053,
      );
      group("brooch");
      silkTails(T(0, -2, 0), velvet, gilt, 10);
      solarPin(T(0, -0.59, 7), 0.72);
      for (const k of sides) {
        group(k < 0 ? "earL" : "earR");
        ball("Ear", ["#f2ba9d", 6, 0.81], [-5 * k, 15, 20], [8, 10, 5], Y(0.43 * k));
        group(k < 0 ? "bowL" : "bowR");
        ball("Post", gilt, [0, 2, -4.1], [1.26, 1.52, 10.6]);
        bead("Topaz", gilt, T(0, 0, 0), 0, 2, 6, 2.6);
        pendant(T(0, 2, 6), gilt, 16);
      }
      group("head");
      equip("clip");
      const frame = M(T(58.74, -17, 39.5), Y(0.59), Z(0.17));
      bead("Pin seat", velvet, frame, 0, 0, -4.1, 12.21, 10.34, 8.71);
      // A pair of black and ivory streamers is tucked under the rosette.
      silkTails(M(frame, T(9, 2, -1), S(1.25)), velvet, gilt, 31);
      cord("Cream ribbon", cloth, frame, [
        [8, -1, 1, 1],
        [15, 11, 3, 4, 1.2],
        [19, 21, 5, 5.53, 1.2],
        [18, 28, 4, 4.9, 0.12],
      ]);
      cord("Tassel string", gilt, frame, [
        [8, 7, 5, 0.4],
        [17, 22, 7, 0.69],
        [17, 26, 8, 0.71],
      ]);
      bead("Tassel bead", gilt, frame, 17, 26, 8, 1.71);
      cord("Honey tassel", ["#f4bb79", 4, 0.35], frame, [
        [17, 26, 8, 0.29],
        [17, 30, 8, 1.61],
        [16, 35, 8, 2.81, 1.84],
        [16, 36, 8, 2.47, 0.18],
      ]);
      solarPin(M(frame, T(-1.73, -3, 6)), 1.44);
      equip();
      group("sash");
      ball("Sash knot", velvet, [0, 3, 1], [7.3, 8, 7]);
      silkTails(M(X(-0.58), Y(PI), S(1.23)), velvet, gilt, 30);
      group("mount");
      equip("book");
      // Closed leather-bound volume on the back, with inset pages, binding
      // stitches and a metal sun motif. The free bookmark pivots from the cover.
      const cover = M(T(4, -52, -36), Y(-0.083), X(-0.42), Z(0.16));
      // A soft leather back panel keeps the volume against the dress.
      for (const k of sides) {
        lock(
          "Leather shoulder",
          ["#422832", 4, 0.41],
          [
            [k * 13, -34, -8, 4, 3],
            [k * 18, -39, -24, 4, 5.2],
            [k * 17, -45, -34, 4.67, 4.83],
            [k * 20, -45, -44, 3.92, 4.8],
            [k * 15, -34, -47, 3.6, 3.24],
            [k * 9, -24, -42, 1.42, 1.87],
          ],
          { axis: [1, 0, 0], sides: 12 },
        );
      }

      function block(name, mat, w, h, d, z) {
        const power = (x) => Math.sign(x) * abs(x) ** 0.17;
        return net(name, mat, 32, 14, (a, v) => {
          const q = (v - 0.5) * (PI - 0.001);
          return xyz(cover, w * power(sin(a) * cos(q)), h * power(sin(q)), z + d * power(cos(a) * cos(q)));
        });
      }
      block("Leather cradle", velvet, 17.3, 23.57, 5.7, 10.2);
      block("Vellum leaves", ["#f4deb3", 0, 0.68], 20, 26, 4, 0);
      for (const j of sides) block("Book cover", ["#552b26", 4, 0.88], 22, 28, 1.6, j * 5);
      cord(
        "Book spine",
        ["#39202a", 4, 0.48],
        cover,
        [
          [21, -28, 0, 0.2, 0.2],
          [21, -26, 0, 3.4, 6.2],
          [21, 26, 0, 3.4, 6.2],
          [21, 28, 0, 0.2, 0.2],
        ],
        3,
      );
      const book = M(cover, Y(PI));
      for (const k of sides) {
        cord("Binding", gilt, book, [
          [17 * k, -22, 6.8, 0.52],
          [17 * k, 0, 6.8, 0.52],
          [17 * k, 22, 6.8, 0.52],
        ]);
        cord("Binding", gilt, book, [
          [-17, k * 22, 6.8, 0.52],
          [0, k * 22, 6.8, 0.52],
          [17, k * 22, 6.8, 0.52],
        ]);
      }
      for (const k of sides)
        for (const j of sides) {
          bead("Corner cap", gilt, book, 17 * k, 22 * j, 6.9, 2.6, 2.6, 0.8);
        }
      cord("Ribbon band", orange, book, [
        [-13, -27, 7, 1.44, 0.47],
        [-13, -17, 7.2, 1.45, 0.52],
        [-13, 17, 7.2, 1.45, 0.52],
        [-13, 27, 7, 1.45, 0.47],
      ]);
      solarPin(M(book, T(2, -1, 7)), 1.05);
      for (const j of [-1, 1]) {
        cord("Page edge", ["#c6996a", 4, 0.13], book, [
          [20.42, -21, j * 1.28, 0.14],
          [20.57, -12, j * 1.28, 0.35],
          [20.57, 12, j * 1.28, 0.35],
          [20.42, 21, j * 1.28, 0.14],
        ]);
      }
      // Carry a leather spine and a golden clasp up to the silk bookmark.
      cord("Bookmark strap", orange, T(0, 0, 0), [
        [13, -42, -42, 2.5, 0.6],
        [15, -49, -44, 2.25, 1.1],
        [17, -56, -46, 2.11, 0.85],
        [18, -60, -47, 0.75, 0.71],
      ]);
      group("charm");
      bead("Bookmark clasp", gilt, T(0, 0, 2), 0, 0, 0, 3.2, 3.2, 4);
      cord("Bookmark tassel", orange, T(0, 0, 0), [
        [0, 0, 0, 1.5, 1],
        [1, 6, -4, 2, 1],
        [2, 12, -6, 3, 1],
        [4, 17, -7, 3.4, 0.6],
        [6, 20, -6, 2.9, 0.22],
      ]);
      equip();
      group("torso");
      for (const k of sides) {
        lock(
          "Saffron sash",
          ["#c8552a", 4, 0.36],
          mirror(k, [
            [18, -41, -23, 4.4, 2.5],
            [37, -36, -22, 5.14, 2.64],
            [48, -25, -19, 6, 2.73],
            [53, -14, -16, 5.56, 2.72],
            [56, -4, -15, 5.2, 2.8],
            [54, 10, -14, 4.2, 2.3],
            [46, 19, -12, 0.11, 0.2],
          ]),
          { axis: [0, 0, 1], sides: 16 },
        );
        const bandFrame = M(T(k * 54, -17, -17), Y(k * 1.79), X(0.31), Z(k * 0.18));
        silkTails(M(bandFrame, S(0.77)), velvet, gilt, 30);
        solarPin(M(bandFrame, T(0, 0, 4)), 0.69);
      }
    }

    function starCat() {
      group("crest");
      strand(
        "Indigo tuft",
        [
          [-4, 12, -1, 2],
          [-1, 1, -10, 3.3],
          [5, -12, -9, 3.9],
          [19, -16, -8, 3.6],
          [30, -11, -4, 2.3],
          [33, -4, -3, 0.11],
        ],
        0.032,
      );
      group("brooch");
      jewel(T(0, -1, 7), 0.79);
      for (const k of sides) {
        group(k < 0 ? "earL" : "earR");
        const ear = (name, mat, profile) =>
          net(
            name,
            mat,
            24,
            30,
            (a, v) => {
              const [x, y, z, w, d] = spline(profile, v);
              return [x * k + w * sin(a), y, z + d * cos(a)];
            },
            true,
          );
        const outer = ear("Cat ear", hair, [
          [-24, -20, -1, 24, 19],
          [-16, -35, 1, 21, 16],
          [-10, -50, 3, 15.24, 12.42],
          [-4, -66, 4, 8.42, 7.13],
          [0, -76, 3, 3.24, 3.27],
          [2, -80, 3, 0.08, 0.08],
        ]);
        gradient(outer, "#af8cf0", "#5b51ad", (_x, _y, _z, u, v) => v + 0.09 * sin(tau * u));
        ear(
          "Inner ear",
          ["#f7acc7", 0, 0.48],
          [
            [-18, -32, 13, 12.31, 6],
            [-11, -42, 15, 12.13, 6.42],
            [-6, -55, 14, 8.63, 4.21],
            [-2, -65, 9.8, 4.83, 2.61],
            [0, -73, 8, 0.11, 0.1],
          ],
        );
        for (const j of [-1, 0, 1])
          lock("Ear down", ivory, [
            [k * (-12 + 6 * j), -26, 13, 2, 2],
            [k * (-12 + 6 * j), -33, 18, 5, 3.1],
            [k * (-10 + 6 * j), -42, 19, 4, 2.5],
            [k * (-8 + 6 * j), -55 + 6 * abs(j), 18, 0.14, 0.14],
          ]);
        group(k < 0 ? "bowL" : "bowR");
        equip("drops");
        if (k === 1) {
          pendant(T(1, 2, 4), gilt, 19);
          jewel(T(1, 21, 6), 0.46);
        } else jewel(T(-4, 1, 5), 0.67);
        equip();
        group("head");
        const bun = ball("Silk bun", hair, [k * 67, -15, -5], [20.7, 21.4, 18.5], null, 26, 18);
        dye(bun, -0.043);
        // Wrapped coils close around the outside, crossing at the bun's
        // centre so the back shows the braid as clearly as the front.
        for (const j of [0, 1, 2]) {
          const phase = (j * tau) / 3;
          const rows = Array.from({ length: 15 }, (_, i) => {
            const t = i / 14;
            const a = phase + t * PI * 1.84;
            const R = 20.8 * sin(t * PI) ** 0.53;
            return [
              k * (67 + R * sin(a)),
              -15 + R * cos(a),
              -22.54 + 37.77 * t,
              0.54 + 4.66 * sin(PI * t) ** 0.42,
              0.83 + 3.5 * sin(PI * t) ** 0.44,
            ];
          });
          strand("Violet plait", rows, j === 1 ? 0.063 : 0.011, {
            axis: [0.72, 0.38, 1],
            sides: 10,
            rings: 2,
          });
        }
        strand(
          "Bun curl",
          mirror(k, [
            [69, -31, -1, 0.1],
            [83, -23, 4, 4.2],
            [84, -11, 13, 4.65],
            [78, -1, 16, 3.8],
            [78, 5, 15, 2.72],
            [84, 7, 11, 1.52],
            [88, 2, 9, 0.1],
          ]),
          0.063,
          { sides: 12 },
        );
      }
      equip("clip");
      const tr = M(T(57, -18, 44.2), Y(0.49), Z(0.15));
      bead("Star setting", midnight, tr, 0, 0, -5.4, 11, 11, 7);
      jewel(tr, 1.4);
      jewel(M(tr, T(-15, 14, 5)), 0.56);
      equip();
      group("sash");
      jewel(M(T(0, -4, -10), Y(PI), Z(-0.17)), 1.1);
      group("torso");
      for (const k of sides) {
        const tab = M(T(53 * k, -12, -16), Y(k * 1.84), Z(-0.27 * k));
        const hem = cord("Iris silk", ["#7967d4", 4, 0.53], tab, [
          [0, -13, -2, 1, 2],
          [0, -5, 1, 8, 2.3],
          [1, 4, 2, 10, 2.6],
          [1.8, 16, 3, 8.4, 2],
          [1.6, 23, 1.5, 3.86, 1.64],
          [1.61, 27, 0.4, 0.11, 0.09],
        ]);
        gradient(hem, "#403c87", "#b47de4", (_x, _y, _z, _u, v) => v);
        jewel(M(tab, T(1.41, 6.7, 5)), 0.59);
        cord("Gilded drape", gilt, tab, [
          [-9, -2, 2, 0.71],
          [-6.2, 3, 4, 0.57],
          [-1, 6.1, 3.44, 0.41],
          [4.7, 3, 4.2, 0.51],
          [8, -1, 1, 0.47],
        ]);
      }
      group("tail");
      const spine = [
        [0, 2, 4, 10.5],
        [0, 5, -25, 11.5],
        [4, 1, -42, 12.2],
        [12, -9, -57, 12.84],
        [21, -28, -60, 13.2],
        [22, -44, -54, 12.84],
        [18, -61, -47, 10.51],
      ];
      const tail = lock("Velvet tail", hair, spine, { axis: [1, 0, 0], rings: 7, sides: 22 });
      gradient(
        tail,
        "#544da6",
        "#a98ced",
        (_x, _y, _z, u, v) => smooth(0.09, 0.92, v) + 0.053 * cos(tau * 5 * u + 2 * v),
      );
      const tuft = (part, rows, start, end, options) => {
        const mesh = lock(part, hair, rows, options);
        gradient(mesh, start, end, (_x, _y, _z, u, v) => v + 0.092 * cos(tau * 3 * u - v));
      };
      tuft(
        "Outer down",
        [
          [10, -15, -59, 1],
          [17, -24, -65, 5.7, 6.7],
          [20, -32, -72, 4.8, 6],
          [23, -39, -75, 2.41, 2.67],
          [25, -46, -73, 0.11, 0.1],
        ],
        "#7463bd",
        "#9f8de8",
        { axis: [1, 0, 0], sides: 12 },
      );
      tuft(
        "Curled tuft",
        [
          [18, -23, -59, 2],
          [25, -33, -61, 6.1],
          [31, -42, -58, 4.8],
          [34, -49, -52, 2.53],
          [33, -54, -47, 0.12],
        ],
        "#8072ca",
        "#b679ef",
        { sides: 12 },
      );
      group("fluke");
      tuft(
        "Plush tip",
        [
          [0, 7, 0, 8.64],
          [0, 0, 0, 11.52],
          [-0.2, -10, 1, 13.81, 12.2],
          [4.52, -14, 2, 12.27, 10.61],
          [14, -21, 2, 8.91, 8.33],
          [23, -22, 1, 4.63, 4.2],
          [28, -21, 1, 2.14, 2.37],
          [31, -24, 4, 0.11, 0.13],
        ],
        "#9680e1",
        "#f8a1ef",
        { sides: 20 },
      );
      tuft(
        "Blue flick",
        [
          [-4, -1, -1, 0.5],
          [-6, -9, -3, 5.9, 5.1],
          [-6, -17, -4, 6.36, 5.93],
          [-1, -23, -5, 5.1, 4.3],
          [6, -26, -6, 3.31, 3.18],
          [14, -27, -6, 0.11, 0.1],
        ],
        "#9893ef",
        "#89d9ff",
        { sides: 12 },
      );
      tuft(
        "Fine point",
        [
          [4, 1, 0, 2],
          [10, -6, 0, 6, 5],
          [15, -9, 1, 5, 5.73],
          [21, -12, 2, 3.21, 3.16],
          [25, -13, 3, 0.12, 0.14],
        ],
        "#9883e3",
        "#da8aec",
        { sides: 12 },
      );
    }

    function phrolova() {
      const scarlet = [colors.ribbon, 4, 0.59],
        claret = ["#871c35", 4, 0.52],
        rose = ["#f87279", 4, 0.29],
        binding = ["#654759", 4, 0.45],
        shell = [colors.fabric, 0, 0.47],
        lining = ["#e8a5ab", 0, 0.35],
        tights = ["#4a3443", 4, 0.61],
        pleats = ["#352a38", 4, 0.52];
      // The split coat, gaiters and arm wrappings replace the lace apron.
      const base = parts.splice(0);
      for (const p of base) {
        const g = p.group,
          n = p.name;
        if (n === "Crown") continue;
        if (g === "torso") {
          if (n !== "Padded tunic") continue;
          repaint(p, pleats);
        } else if (g === "brooch") repaint(p, claret);
        else if (g.startsWith("leg")) repaint(p, tights);
        else if (g.startsWith("foot")) {
          if (n === "Foot frill") continue;
          repaint(
            p,
            n === "Shoe" ? coat : n === "Sole rim" ? claret : n === "Shoe highlight" ? rose : pleats,
          );
        } else if (g.startsWith("sleeve")) repaint(p, g === "sleeveL" ? coat : shell);
        else if (g.startsWith("paw")) {
          if (n === "Seam stitch") continue;
          if (n === "Sleeve band") repaint(p, g === "pawL" ? claret : shell);
          if (n === "Seam") repaint(p, g === "pawL" ? trim : coat);
          if (n === "Lace cuff") repaint(p, g === "pawL" ? coat : scarlet);
        }
        parts.push(p);
      }
      // Flat-cut bangs, following the brow. The edge steps down from the
      // exposed right eye to meet the bandage under the left temple.
      function veil(name, path, bias = 0) {
        dye(hairPanel(name, hair, path), bias);
      }
      group("head");
      dye(ball("Crown", hair, [0, -5, -7], [68.8, 61.62, 64.18], null, 52, 34), 0.012);
      strand(
        "Central cascade",
        [
          [0, -62, -7, 0.14, 0.12],
          [0, -56, -32, 13, 5],
          [-1, -39, -54, 18.4, 8],
          [1, -26, -60, 20, 8],
          [2, -9, -63.4, 21.2, 9.12],
          [5, 6, -62.4, 19.5, 8.98],
          [8, 17, -57, 14.1, 7.31],
          [8, 25, -52, 6, 4],
          [5, 34, -47, 0.14, 0.12],
        ],
        0.009,
      );
      for (const k of sides) {
        const tag = k < 0 ? "L" : "R";
        strand(
          "Mist mantle",
          mirror(k, [
            [7, -56, -4, 1, 2],
            [28, -44, -17, 12, 18],
            [47, -28, -22, 20, 22],
            [52, 2, -23, 19, 25],
            [56, 23, -19, 18, 23],
            [50, 46, -9, 17, 20],
            [42, 58, 7, 11, 13],
            [31, 61, 11, 0.15, 0.2],
          ]),
          -0.045,
        );
        veil(
          "Temple curtain",
          [
            [1 * k, -58, 9, 0.1, 0.1, 0, 0],
            [25 * k, -44, 24, 17, 13, -8 * k, 3 * k],
            [47 * k, -30, 26, 19, 15, -12 * k, 4 * k],
            [53 * k, -8, 26, 16, 16, -16 * k, 2 * k],
            [55 * k, 14, 24, 14, 16, -14 * k, 1 * k],
            [55 * k, 31, 26, 13.5, 12, -13 * k, 0.4 * k],
            [52 * k, 42, 32, 11, 10, -12 * k, 0.9 * k],
            [47 * k, 49, 36, 8, 6, -8 * k, 0.3 * k],
            [43 * k, 52, 40, 4.8, 3.3, -4 * k, 0],
            [35 * k, 52.4, 46, 0.11, 0.13, 0, 0],
          ],
          0.007,
        );
        veil(
          "Swept side blade",
          [
            [15 * k, -50, 20, 1, 1, 0, 0],
            [36 * k, -36, 37, 12, 11, -6 * k, 1 * k],
            [47 * k, -16, 39, 11.8, 10.8, -10 * k, 1 * k],
            [51 * k, 9, 36, 10, 10, -11 * k, 0],
            [50 * k, 28, 36, 8.5, 7.9, -10 * k, -1 * k],
            [44 * k, 40, 41.7, 5.4, 4, -5.2 * k, -0.6 * k],
            [36 * k, 43, 49, 0.12, 0.15, 0, 0],
          ],
          0.035,
        );
        strand(
          "Pale sweep",
          mirror(k, [
            [43, -34, 30, 0.15, 0.1],
            [56, -17, 37, 2.25, 1.6],
            [61, 2, 36, 2.44, 1.71],
            [62, 24, 31, 2.33, 1.71],
            [59, 36, 33, 1.31, 1.2],
            [54, 44, 34, 0.12, 0.17],
          ]),
          0.046,
        );
        strand(
          "Bob sheen",
          mirror(k, [
            [39, -30, 27, 0.1, 0.1],
            [54, -16, 27, 5.65, 5.41],
            [62, 2, 28, 6.3, 4.43],
            [65, 22, 27, 4.45, 3.35],
            [62, 35, 31, 2.41, 2],
            [57, 38, 36, 0.14, 0.1],
          ]),
          0.02,
        );
        strand(
          "Fine blade",
          mirror(k, [
            [57, 3, 22, 2, 1],
            [61, 24, 26, 4.7, 4.3],
            [59, 39, 31, 3.8, 3.5],
            [62, 49, 28, 1.4, 2.1],
            [66, 50, 22, 0.12, 0.09],
          ]),
          -0.02,
        );
        group("curl" + tag);
        strand(
          "Windswept mantle",
          mirror(k, [
            [6, -62, -10, 0.1, 0.1],
            [16, -54, -35, 9, 5],
            [28, -41, -48, 15, 8],
            [33, -14, -58, 16, 9],
            [36, 10, -57, 14, 8],
            [42, 26, -52, 10, 8],
            [49, 37, -44, 4, 4],
            [52, 40, -38, 0.09, 0.1],
          ]),
          0.012,
        );
        strand(
          "Loose mist",
          mirror(k, [
            [47, -30, -39, 0.15, 0.14],
            [56, -13, -40, 5.21, 4.36],
            [64, 4, -34, 6.22, 5.81],
            [68, 22, -27, 5.38, 6.42],
            [64, 39, -23, 4.03, 3.89],
            [62, 47, -16, 2.43, 2.2],
            [65, 51, -12, 0.1, 0.1],
          ]),
          0.034,
        );
        strand(
          "Nape sweep",
          mirror(k, [
            [5, -53, -18, 0.12, 0.1],
            [23, -40, -37, 11, 12],
            [38, -19, -47, 20, 13],
            [46, 4, -46, 20, 12],
            [50, 24, -39, 18, 17],
            [48, 40, -34, 12, 11],
            [35, 50, -28, 0.1, 0.12],
          ]),
          -0.02,
        );
        // Pinch each braid into a continuous row of gathered puffs. The fine
        // pink strand is painted in the same winding coordinates as the hair.
        const braid = mirror(k, [
          [55, 3, -10, 13],
          [65, 16, -1, 14],
          [75, 25, 1, 4.41],
          [85, 32, 1, 11.51],
          [91, 40, -7, 4.1],
          [96.22, 51, -14, 10.2],
          [92.61, 60, -26, 3.7],
          [84, 63, -38, 10.43],
          [75, 61, -50, 3.62],
          [66, 57, -62, 9.1],
          [62, 52, -75, 3.4],
          [64, 48, -85, 8.3],
          [71, 51, -98, 3.7],
          [67, 57, -107, 7.3],
          [58, 60, -112, 5],
          [54, 58, -115, 0.12],
        ]);
        const puff = lock("Celadon braid", hair, braid, {
          axis: [k * 0.25, -0.76, 1],
          sides: 22,
          rings: 8,
          shape: ([x, y, z], a, v) => {
            const wave = 0.21 * cos(5 * a + v * 24);
            return [x + k * wave, y + 0.32 * wave, z + 0.38 * wave];
          },
        });
        const shadow = rgb("#85999c"),
          glint = rgb("#eaf0e9"),
          silk = rgb("#efb3c3");
        pigment(puff, (_x, _y, _z, u, v) => {
          const a = u * tau + v * 4.3 + 0.67 * sin(7.5 * PI * v);
          const tone = tint(middle, glint, 0.41 + 0.2 * cos(a * 3));
          const dip = smooth(0.62, 0.98, cos(v * 15 * PI));
          const crease = smooth(0.83, 0.995, cos(4 * a + PI * 0.37));
          return tint(
            tint(tone, shadow, 0.56 * dip + 0.14 * crease),
            silk,
            0.76 * smooth(0.86, 0.99, cos(a)),
          );
        });
        for (let i = 2; i <= 12; i += 2) {
          const band = (delta, thickness, material) => {
            const nodes = [-0.093, 0, 0.093].map((d) => {
              const [x, y, z, r] = spline(braid, (i + delta + d) / 15);
              return [x, y, z, r + thickness];
            });
            lock("Braid cuff", material, nodes, { axis: [k * 0.25, -0.76, 1], rings: 2, sides: 14 });
          };
          band(0, 0.84, binding);
          band(0.12, 0.63, trim);
        }
        strand(
          "Braid tassel",
          mirror(k, [
            [71, 50, -97, 3, 2],
            [74, 58, -104, 5.21, 5],
            [69, 64, -111, 4.7, 4],
            [60, 67, -110, 2.52, 2.7],
            [56, 65, -107, 0.1, 0.1],
          ]),
          0.044,
        );
        group("ear" + tag);
        lock(
          "Lacquer earring",
          claret,
          mirror(k, [
            [-8, 4, 7, 2, 1],
            [-1, 16, 16, 3.52, 4],
            [3, 28, 22, 4.1, 2.22],
            [7, 46, 21, 0.19, 0.1],
          ]),
        );
        bead("Earring stud", trim, T(0, 0, 0), k * 3, 26, 24, 1.84);
        group("bow" + tag);
        lock(
          "Temple tie",
          k < 0 ? claret : binding,
          mirror(k, [
            [-7, 6, -11, 1, 2],
            [-3, 15, -8, 2.2, 2.66],
            [2.4, 23, -8, 2.8, 2.4],
            [5.33, 36, -6, 0.11, 0.11],
          ]),
        );
        ball("Ribbon bead", trim, [k * 3.62, 25, -7], [2.16, 3.19, 2.61], Z(-k * 0.21), 14, 8);
        group("head");
      }
      group("bang");
      veil(
        "Falling left fringe",
        [
          [-1, -59, 11, 0.15, 0.15, 0, 0],
          [-21, -47, 34, 14.8, 10, 4, -1],
          [-31, -31, 44, 17, 11, 8, -2],
          [-34, -9, 50, 16, 10, 10, 0],
          [-34, 8, 52.4, 14.5, 8, 9, 0],
          [-31, 17, 53.4, 13, 6.4, 8, -0.42],
          [-30, 21, 55, 11.6, 3.6, 7, -1.86],
          [-30, 22.27, 55, 10.4, 0.22, 6, -2.28],
        ],
        -0.02,
      );
      veil("Broad front fringe", [
        [1, -60, 10, 0.15, 0.1, 0, 0],
        [-5, -49, 35, 12, 11, 1.24, 0],
        [-10, -34, 51, 15.5, 10, 4, 0],
        [-13, -12, 60, 13.5, 10, 4.12, 1.11],
        [-14, 7, 60, 12.24, 8.41, 3.63, 1.67],
        [-13, 15, 61.3, 12, 6.8, 2.71, 1.08],
        [-11.6, 18.54, 62, 10.9, 4.4, 2.28, 1.1],
        [-10.7, 19.72, 62, 10.2, 0.13, 2.18, 1.06],
      ]);
      veil(
        "Soft right fringe",
        [
          [0, -59, 11, 0.1, 0.1, 0, 0],
          [19, -48, 35, 15, 9, -3, 0],
          [29, -32, 43, 18, 11, -9, 1],
          [34, -11, 48, 14.6, 11, -8, 1],
          [36, 2, 49, 11.4, 8, -8, 2],
          [35, 8.85, 51, 10.68, 5.88, -7.1, 4.3],
          [36.2, 12, 51, 8.47, 3.21, -6, 5.21],
          [39, 13.3, 50, 6.72, 0.17, -5.4, 5.9],
        ],
        0.015,
      );
      veil(
        "Right parting",
        [
          [1, -59, 15, 0.1, 0.1, 0, 0],
          [9, -47, 37, 12, 9, -3, 0],
          [14, -29, 54, 14, 9, -4, 0],
          [11, -9, 60, 14, 10, -3, -2],
          [11, 5, 61, 13, 9, -3, -3.21],
          [10, 13.23, 62, 11.43, 5.7, -2.46, -5.41],
          [9.62, 15.3, 62.5, 9.34, 3.8, -2.46, -5.44],
          [9.41, 16.4, 62, 8.5, 0.13, -2.46, -5.42],
        ],
        0.027,
      );
      strand(
        "Split tip",
        [
          [6, -41, 40, 2, 1],
          [16, -25, 58, 6.48, 5.74],
          [20, -9, 61, 5.46, 6.77],
          [22, 3, 61, 4, 5],
          [24, 11, 60, 0.1, 0.1],
        ],
        -0.022,
      );
      group("crest");
      strand(
        "Crown lick",
        [
          [-16, 7, -10, 1.71, 2],
          [-9, 2, -11, 2.36, 2.51],
          [1, -1.45, -9, 2.58, 2.41],
          [12, 1, -5, 1.83, 1.67],
          [19, 7, 1, 0.19, 0.11],
        ],
        0.011,
      );
      group("head");
      equip("plaster");
      // Two ivory hair dressings follow the curve of the right temple.
      for (const i of [0, 1]) {
        lock(
          "Hair plaster",
          ["#fff8ed", 0, 0.18],
          [
            [26 + 4 * i, -48 - i, 41 - i, 0.48, 1.32],
            [33 + 4 * i, -43 - i, 43 - 1.48 * i, 1.96, 1.95],
            [41 + 4 * i, -35 - i, 45.44 - 1.9 * i, 1.98, 1.92],
            [47 + 4 * i, -26 - i, 46.1 - 2.46 * i, 0.63, 0.81],
          ],
        );
      }
      equip();
      equip("flower");
      const wrap = M(T(-31, 26.5, 54.1), Y(-0.35), Z(-0.46));
      bead("Eye bandage", shell, wrap, 0, 0, 0, 14.89, 6.1, 3.15);
      cord("Bandage seam", lining, wrap, [
        [-12, 3, 1, 0.1],
        [0, 4.4, 2.68, 0.31],
        [11, 4, 1, 0.12],
      ]);
      // Curved lycoris petals peel out from a dark throat in two whorls.
      function lily(tr) {
        bead("Lycoris throat", claret, tr, 0, 0, 0.5, 6.25, 6.25, 3.1);
        for (let j = 0; j < 6; j++) {
          const q = M(tr, Z((j * PI) / 3 + 0.14));
          const petal = (path, mat) =>
            lock(
              "Spider lily",
              mat,
              path.map(([x, y, z, r, d]) => [...xyz(q, x, y, z), r, d]),
              {
                axis: [q[8], q[9], q[10]],
                sides: 10,
                rings: 4,
              },
            );
          petal(
            [
              [0, 1, 1, 1, 1],
              [3, -4, 3, 3, 1.4],
              [5.21, -10, 4, 3.47, 1.36],
              [3.1, -15, 2.41, 1.68, 1.14],
              [-1, -16.23, 1, 0.17, 0.15],
            ],
            j % 2 === 0 ? coat : scarlet,
          );
          petal(
            [
              [0, -1, 2, 1, 1],
              [-2.3, -5, 4, 2.84, 1.72],
              [-3.4, -9.62, 5.4, 1.74, 1.08],
              [-7.94, -13.52, 4.72, 0.24, 0.16],
              [-9.63, -16.4, 3.17, 0.08, 0.11],
            ],
            j % 2 === 0 ? scarlet : claret,
          );
          cord(
            "Filament",
            rose,
            q,
            [
              [0, 0, 4, 0.48],
              [-2, -6, 6, 0.49],
              [0, -14, 7, 0.29],
              [5, -20, 7.3, 0.17],
            ],
            3,
          );
          bead("Pollen", rose, q, 5, -20, 7.3, 0.88);
        }
        bead("Stamen", claret, tr, 0, 0, 6, 2.84, 2.53, 1.27);
        bead("Dewdrop", lining, tr, -0.83, -0.98, 7.17, 0.77, 0.64, 0.42, -0.21);
      }
      lily(M(T(-42.61, 25.76, 55.29), Y(-0.46), Z(-0.23)));
      for (const [x, y, z] of [
        [-36, 3, 62],
        [-50, 12, 49],
        [-17, 10, 69],
      ]) {
        ball("Loose petal", scarlet, [x, y, z], [1.05, 2.21, 0.63], Z(0.73), 10, 6);
      }
      equip();
      // A folded hem closes the dark pleated underskirt when viewed from behind.
      group("torso");
      const pleatLight = rgb("#514153"),
        pleatShadow = rgb("#302430");
      const skirt = net(
        "Concert skirt",
        pleats,
        120,
        24,
        (a, v) => {
          const [z, h] = spline(
            [
              [-58, 0.1],
              [-57, 24],
              [-54, 36],
              [-52, 39],
              [-46, 40.12],
              [-28, 38],
              [0, 37],
              [19, 34],
              [27, 0.1],
            ],
            v,
          );
          const fold = cos(a * 15 + 0.4 * v) * sin(PI * v) * smooth(0.23, 0.42, v);
          return [(1.1 * h + 1.37 * fold) * sin(a), (h + 1.13 * fold) * cos(a), z + 1.72 * fold];
        },
        true,
      );
      pigment(skirt, (_x, _y, _z, u, v) =>
        tint(pleatShadow, pleatLight, 0.26 + 0.23 * cos(15 * tau * u + v * 0.4) * smooth(0.22, 0.42, v)),
      );
      // A rounded centre pleat overlaps the dark skirt under the waist bow.
      const mantle = net("Satin train", coat, 40, 30, (a, v) => {
        const [x, y, z, w, h] = spline(
          [
            [0, -45, -25, 6, 3],
            [0, -45, -40, 23, 3.11],
            [0, -39, -55, 34, 4],
            [0, -28, -59, 39, 4.13],
            [0, -17, -60, 41, 4.61],
            [0, -4, -61.36, 42, 4.24],
            [0, 5, -62.5, 38.1, 3.29],
            [-1, 11, -62, 30, 2.17],
            [-1, 15, -62, 17.3, 1.88],
            [-2, 17, -63, 1.6, 0.13],
          ],
          v,
        );
        const f = sin(a);
        return [x + w * f, y - 5 * f * f * v, z + h * cos(a) + 3.2 * f * f - 1.6 * cos(6 * f) * v];
      });
      const red = rgb("#ce3d49"),
        deepRed = rgb("#831c34");
      pigment(mantle, (_x, _y, _z, u, v) =>
        tint(red, deepRed, 0.27 + 0.18 * cos(7 * sin(tau * u)) + 0.39 * smooth(0.7, 1, v)),
      );
      lock("Coat piping", lining, [
        [-37, -1, -60, 0.12, 0.1],
        [-28, 8, -62.86, 1.27, 1.74],
        [-16, 13, -63.46, 1.52, 1.82],
        [0, 16.4, -64.69, 1.62, 1.82],
        [16, 13, -63.63, 1.52, 1.82],
        [28, 8, -62.86, 1.27, 1.74],
        [37, -1, -60, 0.12, 0.1],
      ]);
      // Pale lily embroidery on the centre of the back.
      const mark = M(T(0, -9, -68.64), Y(PI));
      for (let i = 0; i < 6; i++) {
        const arm = M(mark, Z((i * PI) / 3));
        cord(
          "Lily stitch",
          lining,
          arm,
          [
            [0, 0, 0.08, 0.12],
            [2.11, -4.22, -0.37, 1.4, 0.81],
            [1.83, -9.16, -1.08, 1.53, 0.79],
            [-1, -13.8, -1.62, 0.12, 0.1],
          ],
          3,
        );
      }
      bead("Knot", shell, mark, 0, 0, 0, 1.83, 1.83, 0.91);
      for (const k of sides) {
        // r tracks a panel from its spine to the side slit, v goes from belt
        // to hem. Carry the pale piping and dark strap on the same cut.
        function panel(r, v, lift = 0) {
          const a = 0.018 + 0.18 * v * v + (2.1 - 0.19 * v) * r;
          const fold = cos(r * 7.35 + 0.32 * v);
          const h = 41.33 + 6.46 * sin(PI * v) - 1.72 * v + 1.51 * fold + lift;
          const width = h + 4.61;
          const rear = -49 - 12.4 * sin(r * PI) - 11 * r;
          const z = mix(14 - 12 * r, rear, v) + 2.62 * fold * v;
          return [k * width * sin(a), -h * cos(a), z];
        }
        const redCape = net(
          "Crimson split coat",
          coat,
          36,
          30,
          (a, v) => {
            const r = 0.5 - 0.5 * cos(a);
            return panel(r, v, 1.64 * sin(a));
          },
          k > 0,
        );
        const cherry = rgb("#ca2d41"),
          wine = rgb("#801830"),
          satin = rgb("#e54b58"),
          wings = rgb("#f3bfc1");
        pigment(redCape, (_x, _y, _z, u, v) => {
          const r = 0.5 - 0.5 * cos(tau * u);
          const dye = tint(cherry, satin, 0.26 + 0.4 * cos(7.35 * r + 0.32 * v));
          const twill = tint(
            dye,
            wine,
            0.41 * smooth(0.24, 0.02, r) + 0.41 * smooth(0.7, 1, v) + 0.23 * smooth(0.87, 0.992, r),
          );
          return tint(twill, wings, smooth(0.0, -0.21, sin(tau * u)));
        });
        const trace = (name, mat, path) => {
          lock(
            name,
            mat,
            path.map(([r, v, b, d = b]) => [...panel(r, v, 2), b, d]),
            { axis: [k, -0.2, 0.12], rings: 2, sides: 8 },
          );
        };
        trace(
          "Rose piping",
          lining,
          Array.from({ length: 17 }, (_, i) => [i / 16, 0.95, 0.54]),
        );
        trace(
          "Turned seam",
          claret,
          Array.from({ length: 15 }, (_, i) => [0.91, i / 14, 1.41, 0.61]),
        );
        trace(
          "Leather sash",
          pleats,
          Array.from({ length: 11 }, (_, i) => [i / 10, 0.26, 1.92, 1.29]),
        );
        trace(
          "Saddle stitch",
          lining,
          Array.from({ length: 11 }, (_, i) => [i / 10, 0.32, 0.46, 0.37]),
        );
        ball("Belt clasp", trim, panel(0.62, 0.26, 2.8), [1.84, 5.88, 5.33], Z(-k * 0.16), 14, 8);
        ball("Buckle inset", claret, panel(0.62, 0.26, 3.6), [1.92, 4.18, 3.41], Z(-k * 0.16), 14, 8);
        trace("Petal stem", lining, [
          [0.55, 0.49, 0.11],
          [0.56, 0.58, 0.76],
          [0.55, 0.67, 0.44],
          [0.545, 0.82, 0.12],
        ]);
        for (const sign of sides) {
          trace("Falling petal", lining, [
            [0.55, 0.67, 0.08],
            [0.55 + sign * 0.024, 0.72, 1.35, 0.71],
            [0.55 + sign * 0.044, 0.8, 1.02, 0.68],
            [0.55 + sign * 0.072, 0.83, 0.06],
          ]);
        }
        const tag = k < 0 ? "L" : "R";
        group("paw" + tag);
        if (k > 0) {
          for (let j = 0; j < 2; j++) {
            const path = Array.from({ length: 19 }, (_, i) => {
              const a = (i * tau) / 18;
              return [14.68 * sin(a), 14.23 * cos(a), -11.93 - (a / tau + j) * 5.72, 1.24, 0.66];
            });
            lock("Ribbon winding", coat, path, { axis: [0, 0, 1], sides: 8, rings: 2 });
          }
        }
        group("foot" + tag);
        for (const j of sides) {
          ball("Pointe bow", scarlet, [k * 11, j * 2 - 5, 4], [2.4, 2.54, 5.73], X(j * 0.38), 12, 7);
        }
        group("torso");
      }
      group("brooch");
      for (const k of sides) {
        lock(
          "Neck ribbon",
          scarlet,
          mirror(k, [
            [1, 1, 0, 3, 2],
            [7, -2, 2, 5.7, 3],
            [14, -2, 2, 6.21, 3.72],
            [17, -1, 1, 0.1, 0.1],
          ]),
        );
        lock(
          "Turned lining",
          shell,
          mirror(k, [
            [3, 1, 2, 1, 1],
            [7, 3, 3, 3.2, 1.56],
            [12, 4, 3, 1.43, 1.01],
            [16, 2, 2, 0.09, 0.1],
          ]),
        );
      }
      ball("Velvet knot", claret, [0, 0, 3.1], [4.21, 4.31, 3.45], null, 14, 8);
      ball("Collar pearl", trim, [-0.73, -0.81, 6.31], [1.14, 1.1, 0.61], null, 10, 6);
      group("sash");
      for (const k of sides) {
        lock(
          "Carmine loop",
          coat,
          mirror(k, [
            [0, 1, 0, 2, 3],
            [8, 1, 0, 6, 6],
            [17, -3, 0, 10.42, 7],
            [23, -3, 0, 8.33, 6.61],
            [26, -1, -2, 0.21, 0.18],
          ]),
        );
        lock(
          "Floral sash",
          scarlet,
          mirror(k, [
            [1, 1, 0, 1, 2],
            [12, 7, -3, 8, 4],
            [25, 13, -6, 8, 4],
            [30, 23, -13, 7, 3],
            [33, 30, -14, 3.85, 2],
            [35, 31, -16, 0.15, 0.1],
          ]),
        );
      }
      ball("Waist knot", claret, [0, 2, 0], [7.51, 7.43, 7.55]);
      ball("Silver buckle", trim, [0, 2, -7], [3.41, 4.12, 2.11], Z(0.65), 12, 8);
      group("mount");
      // Both faces of the unfurling silk use the same sash and pendant anchors.
      const trail = lock(
        "Trailing pennant",
        scarlet,
        [
          [0, -38, 27, 3, 2],
          [1, -51, 12, 9.24, 3.78],
          [6, -59, -10, 12.72, 3.82],
          [14, -63, -29, 11.35, 3.4],
          [17, -62, -41, 8.66, 3.8],
          [18, -59, -49, 6.73, 4.43],
        ],
        { axis: [0, 1, -0.24], sides: 18, rings: 4 },
      );
      gradient(
        trail,
        "#a21831",
        "#f1595e",
        (_x, _y, _z, u, v) => 0.25 + 0.5 * v + 0.22 * sin(2 * tau * u + v * 3),
      );
      group("charm");
      const streamer = lock(
        "Folded ribbon",
        scarlet,
        [
          [0, -2, 2, 5.23, 3.2],
          [0, -1, 0, 6.61, 4.16],
          [-1, 3, -4, 8.27, 3.12],
          [-2, 12, -10, 9.12, 2.48],
          [-2, 21, -11.64, 8, 2.43],
          [3, 27, -10.18, 6.23, 1.74],
          [9, 30, -12, 3.6, 1.18],
          [15, 27, -13, 0.15, 0.18],
        ],
        { axis: [0.29, -0.24, 0.94], rings: 4, sides: 18 },
      );
      const underside = rgb("#ed9ba2"),
        satin = rgb("#df3747");
      pigment(streamer, (_x, _y, _z, u, v) =>
        tint(satin, underside, smooth(-0.1, 0.33, cos(u * tau + 0.55 + v * 3))),
      );
      ball("Pennant bead", trim, [0, 1, -3], [4.42, 3.65, 4.31], null, 12, 8);
      lock(
        "Trailing thread",
        claret,
        [
          [0, 2, -2, 1.96, 1.57],
          [4, 7, -5, 1.62, 1.26],
          [6, 13, -10, 1.42, 1.19],
          [9, 20, -10, 1.17, 0.96],
          [14, 22, -11, 0.12, 0.11],
        ],
        { axis: [0.8, -0.36, 0.51] },
      );
    }

    function phoebe() {
      const linen = ["#fffaf2", 4, 0.64],
        onyx = ["#272136", 4, 0.68],
        cobalt = [colors.ribbon, 4, 0.61],
        ultramarine = ["#213e92", 4, 0.48],
        periwinkle = ["#acaee6", 4, 0.39],
        frosted = ["#fdfcff", 4, 0.64],
        gilt = [colors.trim, 5, 0.14];
      // A loose alb over a dark underskirt. Leave the hands bare as in the
      // prone portrait; each coloured cuff follows its mitten through a tap.
      for (let i = parts.length - 1; i >= 0; i--) {
        const m = parts[i];
        if (m.group === "torso" && m.name !== "Padded tunic") {
          parts.splice(i, 1);
          continue;
        }
        const cloth =
          m.name === "Padded tunic" || m.group.startsWith("sleeve")
            ? linen
            : m.name === "Collar" || m.name === "Sole rim" || m.name === "Rounded outsole"
              ? onyx
              : m.name === "Sleeve band"
                ? cobalt
                : m.name === "Lace cuff" || m.name === "Shoe"
                  ? frosted
                  : null;
        if (cloth) repaint(m, cloth);
      }
      const star = (label, tr, rx, ry, material = trim) => {
        net(label, material, 24, 8, (a, v) => {
          const p = (v - 0.5) * (PI - 0.001),
            r = cos(p) ** 0.4;
          return xyz(tr, rx * sin(a) ** 3 * r, -ry * cos(a) ** 3 * r, 1.27 * sin(p));
        });
      };
      // A continuous turned edge lets the white felt cast a cool violet
      // underside when the puppet somersaults or tips the brim towards us.
      group("head");
      equip("hat");
      const felt = [
        [0.025, -90.75],
        [25, -88.42],
        [46, -83.25],
        [60.45, -76.5],
        [71.44, -65.2],
        [78, -51],
        [82.47, -37.5],
        [88, -35.9],
        [98.5, -33.5],
        [107.21, -29.73],
        [109.04, -27.26],
        [107.88, -24.64],
        [102, -24.88],
        [89, -26.21],
        [72, -29.18],
        [0.025, -30.3],
      ];
      const hatPoint = (a, r, y) => [
        r * sin(a),
        y + 13 - r * r * cos(a) * (0.00103 + 0.0009 * cos(a)) + (0.46 * sin(2 * a) * r) / 105,
        -6.2 + 0.928 * r * cos(a),
      ];
      const crown = net("Porcelain bell hat", frosted, 96, 60, (a, v) => hatPoint(a, ...spline(felt, v)));
      const top = rgb("#fffdff"),
        lilac = rgb("#c5c9ef"),
        bottom = rgb("#999fdf");
      pigment(crown, (_x, _y, _z, u, v) => {
        const r = smooth(0.595, 0.69, v);
        const shade = smooth(0.08, 0.41, v) * (1 - smooth(0.43, 0.57, v));
        const under = smooth(0.69, 0.77, v);
        return tint(tint(top, lilac, 0.54 * shade + 0.61 * r), bottom, under * 0.8);
      });
      const band = net("Midnight hatband", onyx, 80, 16, (a, v) => {
        const [r, y] = spline(
          [
            [70, -61],
            [74.33, -61.2],
            [78.88, -52.2],
            [82.95, -39],
            [80.5, -37.7],
          ],
          v,
        );
        return hatPoint(a, r, y);
      });
      gradient(
        band,
        "#231f32",
        "#57496a",
        (_x, _y, _z, u, v) => 0.42 * sin(PI * v) + 0.16 * cos(7 * u * tau),
      );
      // The two unequal waves are swept in the unfolded band, then wrapped
      // around its changing radius so every curl is seated on the felt.
      function plume(rail) {
        const rime = lock(
          "Wave embroidery",
          periwinkle,
          rail.map(([u, h, w]) => [u, h, 0, w, 0.33 + 0.38 * w]),
          {
            rings: 4,
            sides: 12,
            shape: ([u, h, z]) => hatPoint(u / 80, 79.76 + (h + 52) * 0.34 + z, h),
          },
        );
        gradient(
          rime,
          "#fffefe",
          "#475adb",
          (x, y, z, u) =>
            0.71 * smooth(19, 80, abs(x)) + 0.15 * smooth(-51, -29, y) + 0.18 * (1 - cos(u * tau)),
        );
      }
      plume([
        [-94, -42, 0.08],
        [-79, -49, 3.57],
        [-62, -53, 3.81],
        [-42, -50.2, 5.51],
        [-23, -57.29, 5.33],
        [-8, -57, 5.4],
        [6, -53.4, 4.74],
        [19, -47.83, 3.32],
        [31, -46.13, 0.08],
      ]);
      plume([
        [-39, -50, 2.64],
        [-52, -54.23, 4.88],
        [-60, -61.8, 2.91],
        [-59.8, -66, 0.08],
      ]);
      plume([
        [-40, -50.7, 3.4],
        [-48.4, -47.56, 4.55],
        [-59.2, -43.82, 2.07],
        [-64, -44, 0.1],
      ]);
      plume([
        [-10, -55.1, 3],
        [-18, -60.16, 4.12],
        [-23, -67.3, 2.57],
        [-23.48, -72.25, 0.09],
      ]);
      plume([
        [-6.27, -56.2, 3.7],
        [0.5, -51.8, 4.72],
        [-3.4, -47.7, 4.13],
        [-13.4, -45.3, 0.1],
      ]);
      plume([
        [24, -57.91, 0.08],
        [36, -49.4, 3.66],
        [49, -46.5, 3.71],
        [64, -51.23, 4.17],
        [81, -52.64, 4.2],
        [94, -49.7, 3.18],
        [118, -42, 0.08],
      ]);
      plume([
        [44.61, -48.81, 2.71],
        [48, -54.75, 3.49],
        [55.31, -61.4, 2.41],
        [60.69, -62.3, 0.08],
      ]);
      plume([
        [66, -51.74, 2.99],
        [74, -56.64, 3.97],
        [79, -62.55, 2.19],
        [79.39, -66, 0.09],
      ]);
      plume([
        [61, -50.44, 1.84],
        [67, -47.43, 3.11],
        [76, -42.35, 0.09],
      ]);
      for (const k of sides) {
        plume([
          [k * 97, -43.21, 0.08],
          [k * 111, -51.51, 2.71],
          [k * 123, -54.28, 3.13],
          [k * 140, -50.04, 3.1],
          [k * 153, -43.65, 0.27],
        ]);
      }
      const halo = M(T(0, -38.4, -78.63), Y(PI), X(0.17));
      for (const k of sides) {
        cord("Back plume", periwinkle, halo, [
          [0, 0, 1, 0.22],
          [11 * k, -5, 0.3, 2.71],
          [24 * k, -3.59, -3.62, 2.74],
          [37 * k, 2, -10, 3.31],
          [49 * k, -3, -17.67, 0.21],
        ]);
      }
      star("North star", M(halo, T(0, 0, 2.1)), 6.31, 9.56, frosted);
      group("crest");
      // The small four-point cabochon is best seen from above.
      const pin = M(T(-4, -8.34, -14.41), X(PI / 2));
      bead("Hat pin", periwinkle, pin, 0, 0, -1.59, 6.01, 6.01, 4.86);
      star("Hat pin inlay", M(pin, T(0, 0, 3.11)), 4.99, 4.99, frosted);

      equip();
      group("bang");
      // Squared-off fringe with slight separations between the tufts.
      function blunt(x, half, bottom, offset) {
        const levels = [
          // Start inside the crown and sweep out from a soft side part.
          // The complete hairline also has to read without the wide brim.
          [-61, 0, 0.16, 0.2, 0.052],
          [-58.2, 13.2, half * 0.3, 4.9, 0.27],
          [-53.1, 24.3, half * 0.59, 6.3, 0.51],
          [-45, 34, half * 0.72, 7.4, 0.78],
          [-34, 45, half * 0.85, 8.8, 0.93],
          [-17, 55, half, 10, 1],
          [0, 60.4, half, 9, 1],
          [bottom - 2.37, 61.1, half * 0.96, 7.67, 1],
          [bottom - 0.12, 61.25, half * 0.78, 5.24, 1],
          [bottom, 61.3, half * 0.55, 0.15, 1],
        ];
        const cut = (a, v) => {
          const [y, z, r, h, s] = spline(levels, v),
            q = sin(a);
          const xx = mix(4.15, x + offset * (1 - v), s) + r * q;
          return [xx, y + 0.41 * q, z - 0.008 * xx * xx + h * cos(a)];
        };
        // The shine is painted into the flat cut instead of placed on
        // floating diamonds. It remains attached through blinks and turns.
        const p = net("Honey fringe", [colors.hair, 2, 0.48], half > 12 ? 56 : 32, 54, cut);
        const gold = rgb("#ffdb8d"),
          lit = rgb("#ffedb8"),
          shadow = rgb("#d59e55"),
          milk = rgb("#fff9d5");
        const flecks =
          half > 13
            ? [
                [-6.8, 1.43, 4.97],
                [-2.56, 3.15, 5.4],
                [8.68, 3.51, 4.66],
              ]
            : [[0.21, 2.9, 3.72]];
        pigment(p, (xx, y, z, u) => {
          const base = tint(gold, lit, smooth(-24, 9, y));
          const edge = sin(u * tau) ** 8;
          const warm = tint(base, shadow, 0.42 * smooth(-17, -48, y) + 0.12 * edge + 0.03 * cos(x * 0.65));
          let shine = 0;
          if (y > -19 && y < 0 && cos(tau * u) > 0) {
            for (const [dx, w, h] of flecks) {
              const b = (y + 10.37 + 0.71 * cos(x + dx)) / h,
                a = (xx - x - dx + 0.69 * b) / w;
              const spread = 0.71 + 0.38 * b * b;
              const ry = abs(b) + 0.18 * cos(PI * a) * b * b;
              shine = max(shine, 1 - smooth(0.69, 1.17, max(ry, abs(a) / spread)));
            }
          }
          return tint(warm, milk, shine * 0.94);
        });
      }
      blunt(-38.02, 7.9, 8.12, 4.2);
      blunt(-22.47, 9.02, 9.08, 2.62);
      blunt(-10.15, 5.33, 6.16, 1.67);
      blunt(8.74, 15.77, 9.59, -4.5);
      blunt(28.8, 6.58, 8.18, -2.57);
      blunt(39.6, 6.7, 8.55, -2.56);
      for (const k of sides) {
        group("head");
        const sideLock = (tag, rows, bias = 0) => strand(tag, mirror(k, rows), bias);
        sideLock(
          "Buttercream cheek",
          [
            [41, -43, 18, 0.1],
            [49, -29, 30, 8, 8],
            [55, -9, 39, 14.55, 12.86],
            [60, 12, 33, 14.91, 10.8],
            [58, 29, 31.6, 12.66, 10.43],
            [52, 41.2, 37.9, 8.31, 7.85],
            [43, 46.27, 45.77, 4.22, 4.1],
            [35.9, 46.77, 48.17, 0.1],
          ],
          0.025,
        );
        sideLock(
          "Loose cheek tip",
          [
            [49, -24, 43, 0.2],
            [53, -8, 43, 5.1, 7.12],
            [54, 15, 36, 6.74, 7.12],
            [49.81, 33, 37.67, 6.37, 6.21],
            [43.54, 39.67, 44.46, 4.48, 3.43],
            [38.44, 41.71, 48.22, 2.61, 1.95],
            [33.16, 40.55, 51.42, 0.11],
          ],
          0.04,
        );
        group(k < 0 ? "curlL" : "curlR");
        sideLock(
          "Under the brim",
          [
            [24, -43, -36, 2, 4],
            [43, -26, -38, 14, 16],
            [57, 0, -39, 19.4, 19.3],
            [59, 21, -32, 21.4, 22],
            [66, 43, -25, 17, 21],
            [67, 58, -17, 11.04, 15.6],
            [59, 66, -12, 7.32, 9.27],
            [44, 64, -7, 0.12],
          ],
          -0.04,
        );
        sideLock("Tucked ringlet", [
          [57, -31, 13, 0.1],
          [65, -8, 12, 10, 13],
          [69, 13, 11, 14, 17],
          [73, 33, 6, 15, 17],
          [70, 49, 8, 12, 12],
          [60, 58, 16, 6.6, 8],
          [46, 56, 22, 0.14],
        ]);
        sideLock(
          "Crescent",
          [
            [59, -12, -18, 0.1],
            [70, 16, -16, 12, 17],
            [81, 28, -14, 10, 14],
            [87, 41, -4, 9.34, 13],
            [84, 51, 3, 7.91, 8.64],
            [77, 58, 9, 5.04, 6.06],
            [76, 65, 13, 2, 3.28],
            [80, 67, 13, 0.11],
          ],
          0.026,
        );
        sideLock(
          "Turned curl",
          [
            [59, 15, 9, 0.16],
            [67, 29, 14, 7, 9],
            [64, 41, 17, 7.89, 9.78],
            [59, 50, 22, 6.27, 7.1],
            [61, 58, 21, 4.86, 4.93],
            [71, 61, 18, 2.74, 3.06],
            [76, 57, 19, 0.1],
          ],
          0.046,
        );
        sideLock(
          "Back curl",
          [
            [5, -47, -44, 0.1],
            [21, -29, -57, 16, 8],
            [27, -4, -62, 18, 11],
            [34, 12, -59, 16, 12],
            [47, 23, -52, 12.5, 9],
            [55, 32, -51, 8, 7],
            [60, 43, -48, 5, 7],
            [57, 52, -47, 0.11],
          ],
          0.035,
        );
        strand(
          "Long honey wave",
          mirror(k, [
            [35, -28, -42, 0.1],
            [54, -6, -50, 10, 14.7],
            [61, 17, -49, 17, 16],
            [60, 37, -58, 17.94, 15.21],
            [63, 52, -64, 14.13, 13.69],
            [68, 57, -71, 10.1, 9.54],
            [66, 57, -85, 4.45, 4.36],
            [58, 52, -92, 0.1],
          ]),
          -0.013,
          { axis: [1, 0, 0] },
        );
        // A separate narrow return gives the lock a curled edge in profile.
        strand(
          "Saffron loop",
          mirror(k, [
            [59, 12, -34, 0.1],
            [66, 24, -45, 4, 6],
            [70, 37, -54, 5.02, 6.89],
            [71, 45, -65, 3.87, 5.26],
            [68, 47, -77, 2.67, 3.85],
            [58, 43, -80, 0.12],
          ]),
          0.012,
          { axis: [1, 0, 0] },
        );
        group(k < 0 ? "earL" : "earR");
        sideLock(
          "Flick",
          [
            [0, -7, -4, 0.4],
            [7, 8, -5, 6, 10],
            [12, 22, -12, 8, 11],
            [16, 32, -23, 7.21, 8.18],
            [19, 44, -24, 4.14, 6.32],
            [18, 48, -20, 0.24],
          ],
          0.035,
        );
      }
      group("bowR");
      equip("clip");
      const crossPin = M(T(-14.15, -6.22, 13.52), Y(-0.58), Z(0.034));
      for (const k of sides) {
        const tr = M(crossPin, Z(k * PI * 0.23));
        const cut = (n) => Math.sign(n) * abs(n) ** 0.37;
        for (const [mat, w, h, d] of [
          [frosted, 3.59, 10.23, 0],
          [cobalt, 2.84, 9.38, 1.51],
        ]) {
          net("Cross clip", mat, 16, 10, (a, v) => {
            const q = (v - 0.5) * (PI - 0.001),
              r = cut(cos(q));
            return xyz(tr, w * cut(sin(a)) * r, h * cut(sin(q)), d + 1.1 * cos(a) * r);
          });
        }
      }
      equip();
      group("bowL");
      equip("bow");
      const tie = M(T(1.14, -10.71, 13.12), Y(0.58), Z(0.24));
      for (const k of sides) {
        cord("Dark bow", onyx, tie, [
          [0, 0, 0, 1.16],
          [k * 6.12, 0, 0, 5.33, 2.69],
          [k * 9.1, -0.25, 0, 4.41, 2.6],
          [k * 10.13, 0, -0.18, 0.24],
        ]);
      }
      bead("Velvet knot", onyx, tie, 0, 0, 2, 3.56, 4, 3.61);
      for (const dz of [0, -4])
        cord("Velvet tie", onyx, tie, [
          [0, 0, dz, 1.26],
          [dz - 1.3, 7, dz, 4.2, 1.45],
          [dz - 4.1, 14, dz, 4, 1.65],
          [dz - 2.68, 22 - dz, dz - 2, 4.16, 1.75],
          [dz - 2.62, 24.1 - dz, dz - 2.46, 3.83, 0.29],
          [dz - 2.52, 24.45 - dz, dz - 2.54, 0.15, 0.13],
        ]);

      equip();
      // Cut the white bell in broad pleats and add a blue stole on each
      // side. The gold edge is projected onto the same curved surface.
      group("torso");
      const dress = (a, v, d = 0) => {
        const wave = cos(12 * a + 0.42 * sin(5 * a) + v);
        const r = 42.73 + 5.7 * sin(PI * v) - 3.1 * v + 1.12 * wave * (1 - v) + d;
        return [
          sin(a) * (r + 3.6),
          -cos(a) * (r - 5.9 * smooth(-0.34, -0.97, cos(a))),
          mix(-43 + 1.21 * wave - 6.57 * cos(a), 8, v),
        ];
      };
      net("Scalloped lace", onyx, 144, 14, (a, v) => {
        const [x, y, z] = dress(a, 0, 2.65 * sin(PI * v) - 3.66);
        return [x, y, z - 6 + 9.3 * (2 * v - 1) - 1.95 * cos(18 * a)];
      });
      const alb = net("White alb", linen, 132, 24, dress);
      gradient(
        alb,
        "#fffef8",
        "#c4c7e5",
        (_x, _y, _z, u, v) => 0.54 * smooth(-0.35, -1, cos(12 * u * tau + v)) + 0.2 * (1 - v),
      );
      net("Alb hem", gilt, 132, 2, (a, v) => dress(a, 0.073 + 0.024 * v, 0.39));
      net("Midnight sash", onyx, 88, 8, (a, v) => dress(a, 0.8 + 0.19 * v, 1.42 * sin(v * PI) + 0.38));
      for (const k of sides) {
        const strip = (a, v) => {
          const at = k * (mix(1.67, 0.72, v) - 0.08 * sin(PI * v));
          const edge = sin(a) * (0.345 - 0.14 * v),
            z = 0.04 + 0.91 * v;
          return dress(at + edge, z, 2.1 + cos(a) * 1.77 + 0.9 * sin(PI * v));
        };
        for (const v of [0.24, 0.51]) {
          const [x, y, z] = strip(0, v);
          const collar = M(T(x, y, z), Z(-k * (0.41 + v * 0.25)), Y((k * PI) / 2), T(0, 0, 0.52));
          star("Stole star", collar, 3.45, 5.11, gilt);
          bead("Stole pearl", frosted, collar, 0, 0, 0.72, 1.14, 1.52, 0.86);
        }
        const drape = net("Azure stole", cobalt, 22, 32, strip);
        gradient(drape, "#426ac6", "#7cc2fa", (_x, _y, _z, u, v) => (0.4 + 0.3 * cos(u * tau)) * (1 - v));
        for (const sign of sides) {
          const edge = Array.from({ length: 14 }, (_, j) => [...strip(sign * 1.07, j / 13), 0.47]);
          lock("Gold thread", gilt, edge, { axis: [k, 0, 0], rings: 2, sides: 6 });
        }
      }
      // Cross sections turn over the hem and then taper into two leaves.
      for (const k of sides) {
        const fold = [
          [5, -41, -14, 7, 2.41, 0.06],
          [11, -48, -32, 9, 3, 0.21],
          [13, -46.7, -49, 12.3, 3, 0.48],
          [15, -43, -64, 12.64, 2.87, 0.93],
          [18, -33, -66, 12.1, 2.27, 1.24],
          [20, -18, -64, 10.42, 2.15, 1.57],
          [23, -8, -61, 6.91, 1.77, 1.84],
          [25, -2, -56, 0.12, 0.12, 2.02],
        ];
        const cut = (a, v) => {
          const [x, y, z, w, h, p] = spline(fold, v);
          const amp = h * cos(a) - 0.53 * cos(2 * a);
          return [x * k + w * sin(a), y - amp * cos(p), z - amp * sin(p)];
        };
        const layer = net("Scapular", ultramarine, 20, 30, cut, true);
        gradient(layer, "#294b9b", "#578eda", (_x, _y, _z, u, v) => v * (0.81 + 0.17 * cos(u * tau)));
        const base = cut(0, 0.706);
        star("Cape glint", M(T(...base), Y(PI), Z(k * 0.15)), 4.11, 6.7, gilt);
        const seam = Array.from({ length: 15 }, (_, i) => [...cut(k * 0.93, i / 15), 0.49]);
        lock("Cape dart", gilt, seam, { sides: 7, rings: 2, axis: [1, 0, 0] });
      }
      group("sash");
      for (const k of sides) {
        lock(
          "Scarf fold",
          cobalt,
          mirror(k, [
            [0, 8, -2, 1.1],
            [9, 8, -2, 5.27, 5.33],
            [20, 7.68, -5.8, 9.21, 6.94],
            [26, 8.91, -6.17, 8.38, 5.57],
            [29, 9.18, -6.31, 1.13],
          ]),
        );
      }
      bead("Scarf clasp", gilt, T(0, 7.4, -8.2), 0, 0, 0, 6.11, 6.52, 4.16);
      star("Scarf clasp star", M(T(0, 7.4, -12.2), Y(PI)), 4.51, 5.87, frosted);
      group("brooch");
      lock("Silk collar", cobalt, [
        [-17, 0.16, 0, 1.81],
        [-10, 0, 0, 5.81, 3.8],
        [0, 0.3, 1, 4.6, 4.41],
        [10, 0, 0, 5.81, 3.8],
        [17, 0.16, 0, 1.81],
      ]);
      star("Collar cross", T(0, 0, 6), 4.3, 5.02);
      group("mount");
      const trail = lock(
        "Windblown stole",
        cobalt,
        [
          [0, -28, -5, 10.26, 3.82],
          [3, -46, -13, 15.11, 2.87],
          [6, -55, -22, 14.3, 2.6],
          [9, -56, -37, 14.15, 2.82],
          [13, -59, -45, 10.16, 2.43],
          [18, -60, -47, 6.47, 2.72],
        ],
        { axis: [0, -1, 1], sides: 20 },
      );
      gradient(trail, "#264795", "#5aa5ea", (_x, _y, _z, u, v) => v * (0.68 + 0.3 * cos(u * tau)));
      group("charm");
      const free = lock(
        "Blue scarf end",
        cobalt,
        [
          [-1, -4, 2, 2.11, 1.68],
          [0, -1, -1, 7.84, 2.34],
          [1, 6, -4, 10.52, 2.64],
          [0, 14, -6, 10.37, 1.82],
          [-1, 20, -8, 8.61, 1.11],
          [-5, 28, -9, 3.24, 0.63],
          [-7, 31, -11, 0.13],
        ],
        { shape: ([x, y, z], a, v) => [x, y + 1.77 * sin(a) * v, z + 1.87 * sin(a * 2) * v] },
      );
      gradient(free, "#2f4da7", "#72bcf2", (_x, _y, _z, u, v) => v * (0.7 + 0.3 * cos(tau * u)));
      lock(
        "Silk hem",
        gilt,
        [
          [-8, 14, -9, 0.16],
          [0, 17, -9, 0.66],
          [8, 17, -8, 0.12],
        ],
        { sides: 8 },
      );
      star("Embroidered light", M(T(0, 7, -6.81), Y(PI)), 4.51, 6.85, gilt);
      ball("Final bead", trim, [-6.8, 30.6, -11.12], [1.51, 1.98, 1.78]);
    }
    // The two headbands follow the same oval. The folded edge lies behind
    // the binding so that it can also be seen above the hair from the back.
    function maidKit() {
      const moonlit = id === "kimi";
      const satin = [colors.fabric, 3, 0.52],
        pewter = [colors.trim, 5, 0.23];
      const onyx = [moonlit ? "#22274c" : "#252337", 4, 0.48];
      const water = [moonlit ? "#708bdb" : "#327bd5", 5, 0.31];
      const chalk = ["#fffcff", 0, 0.13];
      const iris = [moonlit ? "#bcb8e8" : "#6874a5", 4, 0.32];
      const v = moonlit ? "#fff8fe" : "#f5f0f9";
      for (const m of parts) {
        if (m.group.startsWith("sleeve")) repaint(m, satin);
        if (m.name === "Sleeve band" || m.name === "Collar" || m.name === "Shoe") repaint(m, onyx);
        if (m.name === "Sole rim" || m.name === "Gilt piping") repaint(m, pewter);
        if (m.name === "Skirt lace") repaint(m, moonlit ? satin : ["#9e98b1", 3, 0.69]);
        if (m.name === "Bib ruffle") repaint(m, satin);
        if (m.name === "Bell skirt") {
          const l = rgb(v),
            h = rgb(colors.dress);
          pigment(m, (_x, _y, _z, u, w) => {
            const angle = u * tau;
            const cut = moonlit
              ? smooth(0.15, 0.38, cos(angle))
              : smooth(-0.13, 0.22, cos(angle * 3 + 0.3 * w));
            const fold = cos(11 * angle + 0.4 * sin(3 * angle) + 0.84 * (1 - w) * sin(4 * angle));
            return tint(h, l, cut).map((n) => unit(n - 0.024 + 0.038 * fold - 0.04 * w));
          });
        }
      }
      group("head");
      // Five sheets overlapping on the rear crown separate into side locks
      // at the nape. Keep a smooth radial gradient across each sheet.
      for (let n = -2; n <= 2; n++) {
        const angle = n * 0.53;
        const back = net(
          "Layered nape",
          hair,
          18,
          30,
          (a, v) => {
            const width = 0.35 * (0.07 + 0.93 * smooth(0, 0.3, v)) * (1 - 0.7 * smooth(0.77, 1, v));
            const phi = angle + 0.081 * sin(v * 6 + n * 0.41) + width * sin(a);
            const lat = 0.14 + v * 2.1;
            const rise = sin(lat);
            const ridge = rise * (5.6 * cos(a) + 0.83 * sin(v * PI));
            return [
              (68.5 * rise + ridge) * sin(phi),
              -1.33 - 61.8 * cos(lat) + 3 * sin(n * 1.7) * v,
              -10.64 - (61.25 * rise + ridge) * cos(phi),
            ];
          },
          true,
        );
        dye(back, 0.009 + 0.014 * cos(n * 3));
      }
      const rail = (a, r, z) => [r * sin(a), -r * 0.878 * cos(a), z * cos(a) + 2.8];
      const ribbon = (radius, z, w, h, material) => {
        const row = Array.from({ length: 25 }, (_, i) => [...rail((i - 12) * 0.106, radius, z), w, h]);
        lock("French binding", material, row, { rings: 2, sides: 12 });
      };
      equip("band");
      ribbon(72.6, 23, 4.64, 8.74, moonlit ? pewter : onyx);
      ribbon(75.65, 28.5, 1.63, 2.14, moonlit ? satin : pewter);
      ribbon(71.3, 31.18, 0.9, 1.5, moonlit ? iris : water);
      ribbon(74.11, 10.12, 6.15, 6.25, moonlit ? pewter : onyx);
      for (let i = -6; i <= 6; i++) {
        const a = i * 0.195;
        const tr = M(T(...rail(a, 79.5, 17.87)), Z(a), X(-0.16 * cos(a)));
        const pleat = net("Scalloped tulle", satin, 18, 11, (p, u) => {
          const phi = (u - 0.5) * (PI - 0.0002),
            v = cos(phi) ** 0.48;
          const x = sin(p) * v * (9.52 - u * 2.54);
          return xyz(
            tr,
            x,
            9.14 * sin(phi) - 0.98 * cos(x * 0.54),
            v * cos(p) * (8.93 - 2.42 * u) + 1.46 * sin(x * 0.43) * (0.36 + u),
          );
        });
        gradient(
          pleat,
          moonlit ? "#cdc8e5" : "#bbb3cd",
          v,
          (_x, _y, _z, u, w) => 0.91 - 0.32 * w + 0.19 * sin(3 * tau * u),
        );
        if (!moonlit) bead("Braid stitch", chalk, tr, 0, 4.91, 9.42, 1.07, 0.97, 0.69);
      }
      equip();
      for (const k of sides) {
        const tag = k < 0 ? "L" : "R";
        group("ear" + tag);
        ball("Ear", ["#f4b49f", 6, 0.41], [-8.5 * k, 16.3, 22], [7.4, 10.1, 4.65], Y(k * 0.64), 16, 10);
        group("head");
        dye(
          hairPanel(
            "Temple veil",
            hair,
            [
              [4, -57, 11, 0.4, 0.4, 0],
              [26, -49, 27, 13.7, 10.8, -5.5],
              [43, -34, 33, 15.6, 14, -9.4],
              [52, -15, 33, 16, 14, -11.86],
              [54, 6, 30, 14.25, 12.63, -10],
              [54, 24, 31, 11.61, 9.12, -7.96],
              [49, 36, 33.4, 10.23, 8.34, -6.37],
              [46, 44, 37, 6.16, 5.35, -4.87],
              [38, 48, 43, 0.1, 0.1, 0],
            ],
            k,
          ),
          0.004,
        );
        group("curl" + tag);
        strand(
          "Mantle",
          mirror(k, [
            [29, -39, -29, 4],
            [45, -20, -33, 14, 19],
            [52, 2, -25, 22, 23],
            [56, 23, -24, 21, 23],
            [57, 43, -24, 19, 22],
            [54, 55, -26, 16, 18],
            [49, 62, -35, 9, 12],
            [43, 63, -46, 0.47, 0.38],
          ]),
          -0.018,
        );
        group("bow" + tag);
        ball("Clip post", pewter, [0, 1, -4.17], [1.96, 2.41, 8.62], null, 10, 7);
        drop(T(0, 3, 3), k === 1 ? 22 : 15, k === 1 ? water : pewter, 2.32);
      }
      function plaque(tr, name, mat, w, h, d, power = 0.38) {
        function round(t) {
          return Math.sign(t) * abs(t) ** power;
        }
        return net(name, mat, 24, 10, (a, u) => {
          const b = (u - 0.5) * (PI - 0.0003);
          return xyz(tr, w * round(sin(a) * cos(b)), h * round(sin(b)), d * round(cos(a) * cos(b)));
        });
      }
      function drop(tr, len, mat, scale = 3) {
        cord("Silver chain", pewter, tr, [
          [0, -1, 0, 0.56],
          [0.71, len * 0.44, 0.4, 0.45],
          [0, len, 0, 0.46],
        ]);
        bead("Upper link", pewter, tr, 0, len * 0.6, 0.1, 0.99);
        bead("Lower link", onyx, tr, 0, len - 0.14, 0.1, scale * 0.54);
        const gem = net("Briolette", mat, 6, 4, (a, v) => {
          const radius = [0.04, 0.7, 1, 0.73, 0.04][Math.round(4 * v)] * scale;
          return xyz(tr, sin(a) * radius, len + v * 3.65 * scale, cos(a) * radius);
        });
        gradient(gem, mat[0], "#e6f7ff", (_x, _y, _z, u, v) => 0.32 + 0.23 * cos(tau * u * 3) + 0.25 * v);
        bead("Cut glint", chalk, tr, -0.56, len + 1.57 * scale, 0.88 * scale, 0.6, 0.92, 0.48);
      }
      function bow(tr, size, mat = onyx) {
        for (const k of sides) {
          const wing = lock(
            "Satin loop",
            mat,
            [
              [0, 0, 0, 2.33, 1.4],
              [0.36, -0.02, -0.03, 5.95, 3.97],
              [0.74, -0.1, -0.09, 8.39, 4.38],
              [0.93, -0.14, -0.13, 7.84, 3.62],
              [1, -0.16, -0.1, 5.4, 0.7],
              [1.08, -0.15, -0.1, 0.15, 0.1],
            ].map(([x, y, z, w, d]) => [
              ...xyz(tr, k * x * 15 * size, y * 15 * size, z * 15 * size),
              w * size,
              d * size,
            ]),
            {
              axis: tr.slice(8, 11),
              sides: 16,
              rings: 3,
            },
          );
          gradient(
            wing,
            mat[0],
            moonlit ? "#6878b8" : "#5b5a7c",
            (_x, _y, _z, u, v) => 0.2 * sin(tau * u * 2) + 0.36 * v,
          );
          const hem = M(tr, T(0, 0, 1));
          cord("Satin selvedge", pewter, hem, [
            [4 * k * size, 1.8 * size, 2.6 * size, 0.28],
            [8 * k * size, 3.84 * size, 2.45 * size, 0.43],
            [13 * k * size, 5 * size, 1.45 * size, 0.21],
          ]);
        }
        bead("Satin knot", mat, tr, 0, 0, 1.82, 5.27 * size, 5.11 * size, 3.33 * size);
      }
      function letter(tr, s, letter) {
        const lines =
          letter === "K"
            ? [
                [
                  [-3, -4],
                  [-3, 4],
                ],
                [
                  [-3, 1],
                  [3, -4],
                ],
                [
                  [-1, -1],
                  [3, 4],
                ],
              ]
            : [
                [
                  [-3.4, -3.74],
                  [3.4, -3.74],
                ],
                [
                  [3.41, -3.74],
                  [-3.41, 3.74],
                ],
                [
                  [-3.4, 3.74],
                  [3.4, 3.74],
                ],
              ];
        for (const line of lines)
          cord(
            "Letter " + letter,
            chalk,
            tr,
            line.map(([x, y]) => [x * s, y * s, 0, s * 1.02]),
            3,
          );
      }
      function sparkle(tr, material, w, h) {
        net("Twinkle", material, 16, 6, (a, v) => {
          const b = (v - 0.5) * (PI - 0.0005),
            r = cos(b) ** 0.59;
          return xyz(tr, w * sin(a) ** 3 * r, -h * cos(a) ** 3 * r, 0.61 * sin(b));
        });
      }
      return { satin, pewter, onyx, water, chalk, iris, plaque, drop, bow, letter, sparkle };
    }

    function glm() {
      const { satin, pewter, onyx, water, chalk, iris, plaque, drop, bow, letter, sparkle } = maidKit();
      const ink = ["#262433", 4, 0.59],
        tape = ["#3f4a76", 4, 0.44];
      // A high side part falls into a blunt central fringe and two sharp
      // points; keep the right brow clear underneath the diamond pins.
      group("bang");
      fringe(
        "Jet fringe",
        [
          [4, -59, 16, 0.2, 0.25, 0, 0],
          [0, -46, 36, 13, 8, 1, 0],
          [-4, -32, 48, 18.3, 12, 2.04, 0],
          [-5, -13, 56, 21.62, 11, 2, 0],
          [-2, 1, 61, 20.1, 8, 0.92, 0],
          [-0.6, 9.31, 62.1, 17.24, 6.54, 0.55, 0],
          [2, 12.3, 62.72, 14.15, 4.85, 0.34, -0.63],
          [4, 13.2, 62.61, 10.2, 2.92, -0.16, -0.85],
          [6.2, 13.76, 62.4, 6.36, 0.2, -0.35, -0.98],
        ],
        0.025,
      );
      fringe("Soft black edge", [
        [1, -56, 18, 0.23, 0.21, 0],
        [-12, -43, 34, 10.69, 8.5, 3.78],
        [-21, -27, 44, 13.05, 10.9, 5.41],
        [-25, -11, 47, 13.8, 12.2, 6.26],
        [-25, 3, 49.2, 12.01, 10.3, 5.12],
        [-22, 8.24, 52.5, 10.39, 9.4, 4.8],
        [-19, 12.1, 55.7, 7.31, 5.63, 4.1],
        [-14, 14.94, 59.08, 0.18, 0.1, 0.4],
      ]);
      fringe(
        "Long side part",
        [
          [4, -60, 15, 0.19, 0.23, 0],
          [19, -49, 31, 12.47, 8.75, -5],
          [29, -34, 42, 17.4, 12, -8.46],
          [34, -20, 45, 17.95, 10.9, -9.1],
          [37, -7, 46.4, 14.7, 9.66, -8.3],
          [39, 3, 46, 9.79, 7.94, -6.87],
          [43, 11, 44.2, 6.85, 6.52, -5.72],
          [47, 20, 42.31, 0.1, 0.18, -0.23],
        ],
        0.016,
      );
      fringe(
        "Sweep",
        [
          [4, -56, 21, 0.11, 0.12, 0],
          [11, -45, 38, 7, 6.52, -2],
          [16, -29, 53, 8.23, 8.9, -2.77],
          [18, -15, 57.6, 7.64, 8.6, -2.36],
          [19, -2, 61.6, 4.27, 6.24, -0.69],
          [21, 11.67, 61, 0.09, 0.16, -0.26],
        ],
        0.01,
      );
      fringe(
        "Crown thread",
        [
          [-2, -45, 39, 0.11, 0.1, 0],
          [-9, -28, 54, 2.73, 8.02, 0.32],
          [-9, -11, 63.1, 3.57, 5.66, 0.59],
          [-6, 1, 66.8, 3.24, 3.77, 0.26],
          [-3, 9.7, 67, 2.51, 2.15, -0.06],
          [0.17, 14.8, 64.8, 0.16, 0.13, -0.11],
        ],
        0.059,
      );
      for (const k of sides) {
        const tag = k < 0 ? "L" : "R";
        group("curl" + tag);
        const fall = (name, path, light = 0, axis = [1, 0, 0]) =>
          strand(name, mirror(k, path), light, { axis, sides: 16 });
        fall(
          "Straight fall",
          [
            [27, -37, -19, 3, 4],
            [42, -20, -36, 14, 18],
            [53, -1, -36, 21, 17],
            [61, 17, -32, 21, 16],
            [65, 36, -32, 17, 15.89],
            [67, 53, -40, 14, 15.54],
            [67, 59, -55, 12.88, 13.43],
            [64, 60, -72, 11.61, 9.32],
            [51, 60, -98, 8, 5],
            [39, 54, -111, 0.31, 0.24],
          ],
          -0.024,
        );
        fall(
          "Glossy trailing side",
          [
            [52, -20, 2, 0.12, 0.1],
            [62, -4, 7, 9.23, 9.85],
            [68, 14, 6, 10, 12],
            [71, 35, 7, 10.62, 13],
            [72, 52, 3, 11.05, 12.21],
            [70, 63, -9, 8.61, 10.82],
            [65, 65, -30, 6.24, 6.87],
            [57, 61, -50, 0.12, 0.12],
          ],
          0.035,
        );
        fall(
          "Ribbon of hair",
          [
            [61, -10, -13, 0.16, 0.25],
            [72, 12, -15, 7.42, 8.12],
            [79, 36, -17, 8.88, 9.05],
            [83, 56, -23, 8.7, 9.53],
            [82, 64, -42, 7.08, 7.18],
            [73, 66, -58, 4.64, 4.83],
            [69, 65, -72, 0.2, 0.13],
          ],
          0.002,
        );
        fall(
          "Hime side lock",
          [
            [42, -37, 23, 0.16, 0.23],
            [55, -20, 27, 11.36, 9],
            [57, -2, 32, 11.42, 11.64],
            [55, 18, 31.2, 10.34, 9.13],
            [53, 36, 33.5, 8.62, 7.94],
            [51, 48, 35, 8.54, 7.7],
            [51, 56, 33, 6.36, 5.81],
            [48, 66, 26, 0.12, 0.17],
          ],
          0.016,
          [0, 0, 1],
        );
        fall(
          "Fine hime wisp",
          [
            [51, -5, 42, 0.18],
            [51, 13, 42, 1.98, 2.88],
            [50, 32, 42.1, 2.51, 2.58],
            [49, 43, 43.2, 1.38, 1.8],
            [46, 53, 46.21, 0.16, 0.25],
          ],
          0.049,
          [0, 0, 1],
        );
        fall(
          "Wispy end",
          [
            [69, 7, -2, 0.12, 0.14],
            [79, 30, -4, 2.34, 3.4],
            [82, 50, -8, 2.6, 3.3],
            [83, 62, -13, 1.5, 2.37],
            [78, 67, -18, 0.1, 0.1],
          ],
          0.07,
        );
        fall(
          "Night wisp",
          [
            [65, -4, -12, 0.21],
            [80, 20, -13, 2.6, 3],
            [89, 39, -17, 2.52, 3.91],
            [98, 54, -21, 2.4, 3.06],
            [99, 62, -31, 1.66, 2.44],
            [96, 64, -42, 0.14, 0.19],
          ],
          0.052,
        );
      }
      function monogram(tr, r) {
        const frame = M(tr, S(r));
        plaque(frame, "Enamel edge", pewter, 9.59, 9.27, 1.98, 0.22);
        plaque(M(frame, T(0, 0, 1.54)), "Black enamel", ink, 8.62, 8.24, 1.03, 0.17);
        letter(M(tr, T(0, 0, 2.65 * r)), 1.21 * r, "Z");
      }
      group("head");
      equip("clip");
      const clip = M(T(58.51, -21.62, 44.41), Y(0.56), Z(-0.16));
      bead("Clip base", onyx, clip, 0, 0, -6.7, 10.2, 12.25, 10.2);
      bow(M(clip, T(11, 1, -2.43), Z(0.31)), 1.42, satin);
      bow(M(clip, T(2, 0.95, 2.61), Z(0.39)), 1.24, onyx);
      for (const k of sides) {
        const tab = M(clip, T(k * 10, 4, 1.25), Z(k * -0.53));
        cord("GLM fan ribbon", k < 0 ? ink : satin, tab, [
          [0, -1, -1, 2.81, 2.34],
          [2, 7, -0.4, 5.26, 2.71],
          [3, 16, -1, 6.03, 2.4],
          [4, 24, -3, 4.8, 1.21],
          [8, 30, -5, 4.31, 0.18],
        ]);
        cord("Blue hem", tape, tab, [
          [0, 1, 1.86, 0.31],
          [2, 7, 2.44, 0.88],
          [4, 15, 1.69, 0.8],
          [6, 23, -0.78, 0.14],
        ]);
      }
      monogram(M(clip, T(0, 0.66, 5.81)), 1.19);
      drop(M(clip, T(7, 11, 4), Z(-0.18)), 21, water, 3.65);
      const pin = M(T(35.3, -22.5, 56.2), Y(0.49), Z(-0.39));
      sparkle(pin, chalk, 4.21, 6.44);
      sparkle(M(pin, T(-5.48, 6.28, 2)), pewter, 2.77, 4.27);
      sparkle(M(pin, T(4.66, -5.48, 0)), pewter, 2.62, 3.62);
      equip();
      group("crest");
      equip("band");
      // Centre fold above the part.
      bead("Silk overlap", onyx, T(0, 5, -3), 0, 0, 0, 4.14, 3.02, 6.12);
      equip();
      group("brooch");
      bow(T(0, -0.35, 1.6), 1.19);
      monogram(M(T(0, -0.3, 6), Z(-0.09)), 0.67);
      group("sash");
      bow(M(T(0, 1, -2), Y(PI)), 1.45, onyx);
      group("torso");
      // The back of the robe supports the book. The cover and binding all
      // share this frame, but the little blue bookmark can swing freely.
      const book = M(T(-1.8, -32.2, -50.84), Y(PI), X(0.665), Z(-0.2));
      plaque(M(book, T(0, 0, -1.9)), "Z book pillow", tape, 20, 24, 7.41, 0.41);
      plaque(book, "Z book pages", satin, 19.86, 24.73, 4.28, 0.14);
      for (const k of sides) plaque(M(book, T(0, 0, 5.18 * k)), "Z book board", ink, 21, 25.3, 1.35, 0.18);
      plaque(M(book, T(-20.3, 0, 0)), "Z book spine", coat, 2.93, 25.66, 6.49, 0.41);
      monogram(M(book, T(0.6, -2.16, 7.18)), 1.02);
      for (const k of sides) {
        cord("Z book trim", pewter, book, [
          [-17.4, k * 21.3, 6.65, 0.35],
          [17.4, k * 21.3, 6.65, 0.35],
        ]);
        cord("Z book trim", pewter, book, [
          [k * 17.4, -21.3, 6.65, 0.35],
          [k * 17.4, 21.3, 6.65, 0.35],
        ]);
        sparkle(M(book, T(6 * k, 12.48, 6.72)), water, 1.9, 2.83);
        const side = M(T(k * 54, -11.12, -19.26), Y(k * 1.7), Z(0.08 * k));
        bow(M(side, Z(0.3 * k)), 0.84);
        drop(M(side, T(0, 1.62, 3.91)), 11, water, 2.48);
      }
      group("mount");
      cord("GLM bookmark", tape, T(0, 0, 0), [
        [4, -42, 6, 3.51, 1.34],
        [10, -47, -12, 3.52, 1.37],
        [15, -53, -25, 2.98, 1.2],
        [16, -58, -36, 2.53, 1.23],
        [18, -60, -47, 1.74, 1.12],
      ]);
      group("charm");
      drop(T(0, 0, 0), 9, water, 3.21);
    }

    function grok() {
      const cocoa = [colors.dress, 4, 0.61],
        collar = ["#54162a", 4, 0.54],
        garnet = [colors.ribbon, 4, 0.54],
        champagne = ["#ffda9f", 5, 0.28],
        obsidian = ["#241a27", 4, 0.83],
        satin = ["#493643", 4, 0.45],
        blush = ["#efae8a", 0, 0.28];
      for (const p of parts) {
        const g = p.group,
          n = p.name;
        if (n === "Skirt lace") repaint(p, garnet);
        if (n === "Lace cuff" || n === "Foot frill") repaint(p, [colors.fabric, 3, 0.53]);
        if (n === "Bib ruffle") repaint(p, satin);
        if (n === "Collar") repaint(p, collar);
        if (n === "Sleeve band" || n === "Shoe") repaint(p, obsidian);
        if (n === "Rounded outsole") repaint(p, collar);
        if (g.startsWith("sleeve")) repaint(p, cocoa);
        if (g.startsWith("leg")) repaint(p, satin);
      }

      // The broken orbit repeats at the crown, neck and waist.
      function orbit(tr, r, bar = true) {
        bead("Onyx", obsidian, tr, 0, 0, 0.7, 0.95 * r, 0.95 * r, 0.26 * r);
        const band = net(
          "Brass bezel",
          trim,
          9,
          32,
          (a, v) => {
            const t = tau * v;
            const d = r * (1 + 0.144 * cos(a));
            return xyz(tr, d * cos(t), d * sin(t), r * (0.15 + 0.144 * sin(a)));
          },
          true,
        );
        gradient(
          band,
          "#af7148",
          "#ffe5ab",
          (_x, _y, _z, u, v) => 0.46 + 0.45 * cos(tau * v * 2 - 1.1) + 0.13 * cos(tau * u),
        );
        if (bar)
          cord("Diagonal", champagne, tr, [
            [-1.15 * r, 1.15 * r, 0.42 * r, 0.027 * r],
            [0, 0, 0.42 * r, 0.19 * r],
            [1.15 * r, -1.15 * r, 0.42 * r, 0.027 * r],
          ]);
      }
      group("brooch");
      for (const k of sides) {
        lock(
          "Throat ribbon",
          obsidian,
          mirror(k, [
            [0, 1, 4, 1, 1],
            [9, -1, 2, 5, 3],
            [15, -3, 1, 6.9, 4],
            [17, 1, 2, 0.1, 0.1],
          ]),
        );
      }
      orbit(T(0, 1.2, 7), 5.7);

      // Tucked nape and the two long gathered locks are distinct pieces:
      // the crown stays rigid and the loops below each knot follow the curls.
      group("head");
      strand(
        "Gathered back",
        [
          [0, -62, -7, 1, 1],
          [-5, -55, -34, 17, 6],
          [-6, -32, -58, 22, 9],
          [-3, -7, -67, 22, 9],
          [3, 8, -64, 18, 10],
          [5, 28, -57, 7, 5],
          [0, 32, -51, 0.2, 0.1],
        ],
        0.027,
      );
      for (const k of sides) {
        strand(
          "Nape fan",
          mirror(k, [
            [5, -60, -14, 1, 1],
            [20, -50, -33, 12, 9],
            [39, -29, -45, 17, 13],
            [48, -9, -43, 16, 16],
            [48, 13, -37, 14, 16],
            [44, 34, -30, 11, 12],
            [35, 47, -15, 0.2, 0.2],
          ]),
          0.018,
        );
        strand(
          "Pale side lock",
          mirror(k, [
            [18, -54, 10, 0.1, 0.1],
            [39, -37, 19, 14, 12],
            [50, -18, 25, 18, 19],
            [57, 0, 23, 16, 17],
            [56, 22, 24, 14, 15],
            [51, 37, 30, 10, 11],
            [43, 47, 37, 0.2, 0.1],
          ]),
          0.015,
        );
        const label = k < 0 ? "L" : "R";
        group("curl" + label);
        const tress = (name, points, bias, axis = [0, 0, 1]) => {
          const lockMesh = strand(name, mirror(k, points), bias, { axis, rings: 5, sides: 20 });
          for (let i = 0; i < lockMesh.positions.length / 3; i++) {
            const u = lockMesh.uv[2 * i],
              v = lockMesh.uv[2 * i + 1];
            const crease =
              0.056 * smooth(0.19, 0.02, abs(sin(tau * u + 1.21 * v) - 0.18)) -
              0.08 * smooth(0.78, 0.96, cos(tau * u + 0.64 * v));
            const h = crease * sin(v * PI);
            for (let j = 0; j < 3; j++)
              lockMesh.vertexColors[3 * i + j] = unit(lockMesh.vertexColors[3 * i + j] - h);
          }
        };
        tress(
          "Honey twin tail",
          [
            [52, -34, -10, 6, 6],
            [63, -53, -13, 14, 14],
            [77, -54, -20, 17, 18],
            [84, -30, -24, 14, 18],
            [77, -1, -19, 15, 19],
            [73, 21, -25, 17, 21],
            [79, 39, -39, 17, 17],
            [87, 45, -57, 14, 13],
            [89, 42, -74, 9, 8],
            [76, 34, -86, 4, 4],
            [69, 33, -77, 0.1, 0.1],
          ],
          -0.005,
          [0.04, 0.17, 1],
        );
        tress(
          "Honeysuckle",
          [
            [63, -52, -21, 1, 1],
            [76, -54, -30, 11.3, 10],
            [86, -38, -36, 13, 11],
            [86, -13, -38, 13, 9],
            [81, 4, -39, 14, 13],
            [86, 21, -48, 12, 11],
            [94, 27, -67, 10, 10],
            [95, 22, -79, 6, 6],
            [86, 15, -86, 3, 3],
            [83, 10, -82, 0.1, 0.1],
          ],
          -0.025,
          [1, 0, 0],
        );
        tress(
          "Sunlit coil",
          [
            [53, -40, -3, 2, 1],
            [67, -56, -0.3, 10, 9],
            [80, -43, 1, 11, 11],
            [79, -16, 0, 12, 12],
            [67, 5, 5, 11, 9],
            [69, 26, 12, 11, 12],
            [80, 39, 4, 10, 9],
            [89, 46, -9, 7, 6],
            [98, 45, -17, 4, 3.8],
            [101, 40, -22, 2.7, 2],
            [98, 36, -25, 0.05, 0.1],
          ],
          0.039,
        );
        tress(
          "Trailing ringlet",
          [
            [65, -10, -23, 0.3, 0.2],
            [65, 11, -17, 12, 13],
            [68, 37, -12, 11, 12],
            [72, 52, -17, 10, 11],
            [79, 60, -37, 9, 8],
            [74, 62, -52, 7, 6],
            [63, 59, -57, 4, 3],
            [56, 53, -54, 0.2, 0.2],
          ],
          0.068,
          [1, 0, 0],
        );
        tress(
          "Braid highlight",
          [
            [59, 27, -20, 0.15, 0.16],
            [67, 47, 5, 2.23, 3],
            [75, 56, -3, 3, 4],
            [88, 56, -16, 4, 3],
            [98, 49, -27, 2.73, 2.8],
            [99, 45, -35, 1.8, 1.5],
            [94, 43, -38, 0.2, 0.1],
          ],
          0.087,
          [0.6, 0.82, 0.33],
        );
        tress(
          "Whip curl",
          [
            [68, -53, -7, 0.13, 0.14],
            [86, -51, -12, 3, 3],
            [97, -32, -17, 2.9, 3],
            [93, -8, -16, 2, 2.7],
            [86, 8, -8, 3.8, 4.7],
            [90, 21, -12, 4.17, 4.6],
            [101, 31, -19, 3.33, 2.41],
            [104, 36, -24, 1.88, 1.71],
            [108, 38, -31, 0.2, 0.12],
          ],
          0.052,
        );
        tress(
          "Pageboy curl",
          [
            [48, -21, 33, 0.2, 0.1],
            [53, -4, 35, 7, 7],
            [53, 13, 37, 8, 9],
            [48, 27, 43, 6, 6],
            [46, 38, 48, 5, 5],
            [51, 45, 46, 3.4, 3.2],
            [55, 52, 40, 2.7, 2.5],
            [53, 58, 38, 1.7, 1.2],
            [48, 59, 43, 0.09, 0.08],
          ],
          0.064,
        );
        group("head");
        lock(
          "Tapered ear",
          ["#ffe6d5", 6, 0.73],
          mirror(k, [
            [50, 9, 18, 2],
            [56, 14, 16, 8, 5],
            [66, 10, 16, 7, 4],
            [74, 4, 12, 4, 2],
            [80, 1, 10, 0.13, 0.12],
          ]),
        );
        lock(
          "Ear blush",
          blush,
          mirror(k, [
            [57, 14, 19, 0.1, 0.1],
            [64, 11, 20, 4, 1.43],
            [72, 6, 15, 2.36, 1.3],
            [76, 4, 13, 0.1, 0.07],
          ]),
        );
        bead("Earring", trim, T(0, 0, 0), k * 62, 18, 20, 1.91);
      }
      group("bang");
      for (const k of sides) {
        sheet(
          "Fan fringe",
          k,
          [
            [6 * k, -58, 14, 0.3, 0.2],
            [22 + 5 * k, -47, 30, 17, 10, -4.2],
            [35 + 4 * k, -32, 39, 20, 12, -7],
            [43, -12, 44, 17.5, 11, -10],
            [47, 2, 43, 15, 10, -10],
            [49, 19, 44, 11, 10, -6],
            [46, 28, 45, 6, 7, -4],
            [42.3, 35.1, 46, 0.23, 0.1, 0],
          ],
          0.02,
        );
      }
      fringe(
        "Left part",
        [
          [6, -59, 11, 0.3, 0.1, 0],
          [-8, -46, 36, 15, 9, 2],
          [-20, -29, 48, 18, 11, 6],
          [-27, -14, 52, 16, 11, 5],
          [-33, 1, 55, 13, 9, 6],
          [-36, 10, 52, 8.3, 6.2, 5],
          [-40, 16, 46, 0.1, 0.2, 0],
        ],
        -0.005,
      );
      fringe(
        "Windward fringe",
        [
          [5, -59, 14, 0.1, 0.2, 0],
          [16, -46, 34, 15.5, 9, -3],
          [23, -29, 49, 17, 11, -4],
          [27, -13, 57, 14.4, 10, -4],
          [31, 0, 58, 11.4, 7, -3],
          [36, 7, 54, 6, 5.7, -3],
          [43, 16, 45, 0.14, 0.1, 0],
        ],
        0.027,
      );
      fringe(
        "Wafer point",
        [
          [-4, -54, 24, 0.1, 0.3, 0],
          [-15, -42, 41, 10, 7, 3],
          [-18, -27, 53, 14.94, 11.3, 4],
          [-19, -10, 60, 12.1, 11.45, 3.2],
          [-17, 4, 62, 9.25, 7.8, 1.75],
          [-10, 12.34, 64, 6.27, 4, 1],
          [-5, 17, 61.4, 0.1, 0.13, 0.1],
        ],
        0.022,
      );
      fringe(
        "Crossing fringe",
        [
          [5, -58, 17, 0.2, 0.3, 0],
          [8, -44, 38, 12.7, 10, -1.1],
          [9, -29, 53, 15.34, 11, -1.9],
          [9, -14, 60, 14.2, 10.5, -2],
          [7, 0, 63.34, 10.45, 8.1, -1.2],
          [10, 8.4, 63.24, 7.32, 5.37, -1],
          [16.51, 15.82, 59, 0.1, 0.1, 0],
        ],
        0.013,
      );
      fringe(
        "Maple fringe",
        [
          [4, -56, 23, 0.01, 0.02, 0],
          [-1, -41, 45, 11, 9, 1],
          [-2, -23, 58.45, 12.5, 10.72, 1.38],
          [0, -7, 64.73, 12, 10, 0],
          [4, 6.7, 65, 8.7, 7, -1.2],
          [11, 14, 64, 5, 4.26, -2.1],
          [15.7, 17.21, 61.5, 0.09, 0.09, 0],
        ],
        0.049,
      );
      fringe(
        "Sunkissed tip",
        [
          [-13, -35, 51, 0.1, 0.16, 0],
          [-13, -19, 63.72, 3.4, 4.75, 1.1],
          [-11, 1, 67.85, 3.28, 4, 0.4],
          [-6, 9, 68.3, 2.2, 2.1, 0.3],
          [1.16, 14.81, 66, 0.1, 0.1, 0],
        ],
        0.015,
      );
      equip("crown");
      // A hollow five-point tiara, with warm piping following its edge.
      group("head");
      const coronet = M(T(-3, -54, -2), Z(-0.08), X(0.085));
      function diadem(a, v, lift = 0) {
        const scallop = (0.5 + 0.5 * cos(5 * a)) ** 5;
        const h = 14.3 + 14.5 * scallop;
        const r = 25 + 5.5 * v + lift;
        return xyz(coronet, r * sin(a), -v * h, r * 0.9 * cos(a));
      }
      for (const inside of [true, false]) {
        const surface = net(
          "Tiara",
          inside ? collar : obsidian,
          100,
          8,
          (a, v) => diadem(a, v, inside ? -1.13 : 0),
          !inside,
        );
        if (!inside)
          gradient(
            surface,
            "#251b27",
            "#594251",
            (_x, _y, _z, u, v) => 0.17 + 0.21 * cos(tau * u) + 0.26 * v + 0.23 * sin(tau * 5 * u - 0.52),
          );
      }
      for (const v of [0.09, 1]) {
        const band = Array.from({ length: 101 }, (_, i) => [
          ...diadem((i * tau) / 100, v, 0.18),
          v === 1 ? 0.95 : 1.35,
        ]);
        lock("Tiara hem", trim, band, { axis: [0, 1, 0], rings: 1, sides: 7 });
      }
      for (let j = 0; j < 5; j++)
        ball("Tiara stud", champagne, diadem((tau * j) / 5, 1), [1.71, 1.71, 1.71], null, 10, 7);
      const crest = M(coronet, T(-7, -10, 27), Z(-0.13));
      orbit(crest, 10.4);
      cord(
        "Crescent",
        trim,
        crest,
        [
          [-4.5, -6, 1.2, 1.51],
          [-10, -10, 2.1, 1.94],
          [-12, -16, 2.68, 2.64],
          [-9, -22, 2.52, 1.37],
          [-6, -23, 2.1, 0.14],
        ],
        5,
      );
      cord(
        "Tiara prong",
        champagne,
        crest,
        [
          [1, -6, 1.15, 1.42],
          [1.45, -14, 2.1, 2.48],
          [0, -19, 2, 0.1],
        ],
        4,
      );
      group("crest");
      bead("Tiara crystal", champagne, T(0, 0, 0), 4, -3, 4.8, 2.25, 3.17, 2.12, 0.48);
      equip();
      for (const k of sides) {
        group(k < 0 ? "bowL" : "bowR");
        const bow = M(T(-k * 5, -27, 5.7), Y(-k * 0.4), Z(0.185 * k));
        bead("Ribbon binding", obsidian, bow, 0, -1, -18, 9.44, 9.51, 22.72, 0.25 * k);
        const binding = M(bow, T(0, -0.4, -15.9), Y(k * 1.64), Z(-0.2 * k));
        bead("Binding clasp", satin, binding, 0, -0.92, 9.34, 6.83, 6.77, 1.52);
        orbit(M(binding, T(0, -0.83, 10.51)), 4.75);
        for (const j of sides) {
          const fold = M(bow, Z(j * 0.051 * k));
          const loop = cord(
            "Silk knot",
            obsidian,
            fold,
            [
              [0, 0, 0, 2.1, 3],
              [2 * k, -7 * j, 0, 7.78, 4],
              [4 * k, -14 * j, 1, 8.92, 5.32],
              [7 * k, -18 * j, -1, 6.53, 3.08],
              [11 * k, -26 * j, -2, 0.22, 0.17],
            ],
            4,
          );
          gradient(
            loop,
            "#231928",
            "#584455",
            (_x, _y, _z, u, v) => 0.22 + 0.18 * v + 0.17 * cos(tau * u * 2 + 0.22),
          );
          cord("Knot fold", satin, fold, [
            [k, -j, 4, 0.2],
            [5 * k, -9 * j, 5, 2, 0.47],
            [9 * k, -18 * j, 4, 0.12],
          ]);
        }
        bead("Ribbon knot", satin, bow, 0, 0, 4, 6, 5, 4);
        orbit(M(bow, T(0, 0, 8)), 3.98);
        group(k < 0 ? "earL" : "earR");
        // Scallops and hooked wingtip belong to the same membrane. The
        // guide points are the upper edge, lower edge and span depth.
        const web = [
          [-10, -19, -18, 18],
          [0, -12, -2, 21],
          [9, -13, -2.8, 20],
          [17, -17, 3.1, 18],
          [22, -24, -1, 17],
          [25, -20, -2.2, 14],
          [32, -14, 8.4, 10],
          [36, -9, 7.35, 7],
          [41, 0.5, 9.8, 3],
          [43, 15, 15.1, 0.92],
        ];
        const surface = (v, t, h = 0) => {
          const [x, upper, lower, z] = spline(web, v);
          return [k * x, mix(upper, lower, t), z + h + 2.48 * sin(t * PI) - 3.5 * t];
        };
        const membrane = net(
          "Night wing",
          obsidian,
          16,
          44,
          (a, v) => surface(v, 0.5 + 0.5 * sin(a), 1.15 * cos(a)),
          k > 0,
        );
        gradient(
          membrane,
          "#251b29",
          "#843744",
          (_x, _y, _z, u, v) => 0.14 + 0.49 * smooth(0.03, 0.95, sin(tau * u)) + 0.081 * cos(tau * 2 * v),
        );
        lock(
          "Ridge",
          obsidian,
          web.map(([x, y, , z], i) => [k * x, y, z, i === 9 ? 0.18 : i === 4 ? 1.6 : 2.3]),
          { axis: [0, 0, 1], rings: 5, sides: 9 },
        );
        for (const n of [3, 6])
          lock(
            "Wing rib",
            satin,
            Array.from({ length: 7 }, (_, j) => [
              ...surface((4.1 + ((n - 4.1) * j) / 6) / 9, j / 6, 0.95),
              0.98 - 0.115 * j,
            ]),
            { rings: 2, sides: 7 },
          );
      }
      // The oversized polearm is condensed into a double axe clasp on the
      // back. The small crossing arms and paired curved blades read at 92 px.
      group("torso");
      ball("Clasp backing", satin, [0, -6, -48], [33.21, 28.53, 14.43], null, 28, 16);
      ball("Ribbon mount", obsidian, [0, -46, -16], [8.42, 10.31, 11.14]);
      const emblem = M(T(0, -6, -61), Y(PI));
      for (const k of sides) {
        const crossing = [
          [-15 * k, -16, 2, 2.16, 2.5],
          [-6 * k, -7, 4, 4, 2.24],
          [8 * k, 9, 4, 4, 2.64],
          [15 * k, 16, 3, 2.13, 2.4],
        ];
        cord("Armature", trim, emblem, crossing, 4);
        cord(
          "Enamel",
          obsidian,
          emblem,
          crossing.map(([x, y, z]) => [x, y, z + 2, 1.61, 0.95]),
        );
        const head = M(emblem, T(k * 16, 0, 0.17));
        const blade = [
          [-2, -23, 0.2, 0.2],
          [4, -16, 3.91, 2.72],
          [9, 0, 4.74, 2.88],
          [4, 16, 3.91, 2.72],
          [-2, 23, 0.15, 0.14],
        ];
        cord(
          "Crescent blade",
          obsidian,
          head,
          blade.map(([x, y, w, d]) => [k * x, y, 1.43, w, d]),
          6,
        );
        cord(
          "Gilded blade",
          champagne,
          head,
          blade.map(([x, y, w]) => [k * (x + w * 0.8), y, 3.31, w * 0.28]),
          6,
        );
        for (const j of sides)
          cord("Gorget", trim, emblem, [
            [15 * k, 16 * j, 2, 1.46],
            [10 * k, 10 * j, 3.7, 2.96],
            [16 * k, 8 * j, 4, 1.91],
            [22 * k, 12 * j, 3.77, 1.24],
          ]);
      }
      orbit(M(emblem, T(0, 0, 6)), 4.32);
      for (const k of sides) {
        const frame = M(T(k * 53, -7, -18), Y(k * 1.58), Z(0.31 * k));
        silkTails(frame, obsidian, trim, 17);
        orbit(M(frame, T(0, 0, 3.75)), 5.72);
        cord(
          "Skirt chain",
          trim,
          frame,
          [
            [-20 * k, -14, -2, 0.48],
            [-19 * k, -4, 1, 0.57],
            [-14 * k, 8, 2, 0.67],
            [-8 * k, 10, 1, 0.53],
            [0, 0, 0, 0.51],
          ],
          4,
        );
        bead("Pendant", champagne, frame, -13 * k, 12, 2, 1.51, 2.3, 1.31, 0.06);
      }
      group("sash");
      silkTails(M(T(0, -1, 0), Y(PI)), satin, champagne, 27);
      orbit(M(T(0, -2, -4), Y(PI)), 5.76);
      // A train gathers on the back, then the gold-tipped ribbon sways freely.
      group("mount");
      const train = lock(
        "Wine silk",
        obsidian,
        [
          [0, -5, -20, 4, 2],
          [7, -27, -26, 8, 4],
          [3, -41, -29, 12, 5],
          [4, -48, -37, 8, 4],
          [18, -60, -47, 4.3, 3],
        ],
        { axis: [0.2, -0.54, 1], rings: 5 },
      );
      gradient(train, "#261f2c", "#7e303a", (_x, _y, _z, u, v) => 0.58 + 0.27 * sin(tau * u * 2 + v * 2));
      silkTails(M(T(10, -58, -44), Y(PI), Z(-0.21)), obsidian, trim, 23);
      group("charm");
      bead("Cuff", trim, T(0, 0, 0), 0, 0, 0, 4, 4.5, 4);
      cord(
        "Fishtail ribbon",
        garnet,
        T(0, 0, 0),
        [
          [0, 0, 0, 1],
          [5, 3, 0, 3.72],
          [9, 8, 0, 4.1, 1.63],
          [11, 14, 1, 5, 2.13],
          [9, 22, 1, 4.5, 1.5],
          [5, 25, 1, 0.14, 0.18],
        ],
        4,
      );
      bead("Tip stud", trim, T(0, 0, 0), 6, 24, 0, 1.8);
    }

    function kimi() {
      const { satin, pewter, onyx, water, chalk, iris, plaque, drop, bow, letter, sparkle } = maidKit();
      const enamel = ["#25264c", 4, 0.56],
        ice = ["#e4e6ff", 5, 0.19];
      // Long, airy curls on both sides. The narrow return sweeps are on the
      // curl joints so that the loops always move with the ends of the hair.
      for (const k of sides) {
        const tag = k < 0 ? "L" : "R";
        group("curl" + tag);
        const tuft = (name, path, value = 0, axis = [0, 0, 1]) =>
          strand(name, mirror(k, path), value, { axis, sides: 15 });
        tuft(
          "Long silver curl",
          [
            [31, -33, -28, 2, 3],
            [49, -14, -34, 14.54, 13.6],
            [57, 7, -42, 17.84, 16.85],
            [62, 25, -44, 15.2, 14.7],
            [65, 44, -54, 15.86, 11.67],
            [64, 55, -72, 13.9, 11.4],
            [54, 59, -84, 10.1, 9.43],
            [45, 59, -84, 5.2, 6.26],
            [41, 55, -79, 0.15, 0.12],
          ],
          -0.011,
          [1, 0, 0],
        );
        tuft(
          "Trailing strand",
          [
            [35, -19, -33, 0.14, 0.11],
            [52, 2, -49, 8, 11],
            [58, 18, -61, 9.15, 8.8],
            [61, 42, -77, 7.75, 8.87],
            [62, 54, -92, 7.3, 4.22],
            [57, 56, -101, 3.47, 3.81],
            [45, 52, -106, 0.18, 0.19],
          ],
          0.047,
          [1, 0, 0],
        );
        tuft(
          "Moonbow",
          [
            [53, -26, -21, 0.1, 0.1],
            [65, -3, -19, 10.6, 15.2],
            [70, 15, -19, 13.65, 16.46],
            [64, 34, -14, 14.37, 14.23],
            [68, 51, -11, 14.11, 13.8],
            [79, 59, -12, 11.6, 11.6],
            [87, 56, -15, 7.61, 8.23],
            [87, 49, -16, 4.95, 5.43],
            [81, 45, -12, 0.17, 0.22],
          ],
          0.014,
        );
        tuft(
          "Moonbow return",
          [
            [60, -19, -16, 0.21, 0.15],
            [70, 2, -12, 5.78, 5.3],
            [80, 17, -8, 7.61, 7.68],
            [87, 26, -9, 6.91, 7.01],
            [88, 35, -14, 5.43, 6.64],
            [85, 40, -19, 2.84, 3.37],
            [81, 41, -23, 0.09, 0.11],
          ],
          0.058,
        );
        tuft(
          "Fine moonbow",
          [
            [64, 2, -7, 0.1],
            [70, 23, -3, 2.16],
            [86, 36, -6, 2.64],
            [96, 47, -6, 2.28],
            [97, 55, -4, 1.89],
            [93, 59, -3, 0.11],
          ],
          0.064,
        );
        tuft(
          "Periwinkle-curl",
          [
            [51, -13, 6, 3.4, 4.8],
            [60, 3, 5, 11.7, 13.6],
            [61, 22, 10, 14.8, 16],
            [57, 41, 16, 11.62, 13.6],
            [62, 54, 19, 11.25, 12.63],
            [73, 59, 13, 8.87, 10.58],
            [82, 56, 9, 4.11, 6.61],
            [85, 51, 7, 0.14, 0.14],
          ],
          0.019,
        );
        tuft(
          "Wispy bell",
          [
            [63, 1, 18, 0.14],
            [73, 20, 16, 2.83],
            [72, 36, 22, 3.6],
            [75, 47, 21, 3.8],
            [84, 51, 20, 1.86],
            [87, 46, 19, 0.12],
          ],
          0.062,
        );
        tuft(
          "Long pale temple lock",
          [
            [46, -24, 24, 0.17],
            [54, -7, 28, 10.4, 9.87],
            [55, 13, 30, 11.36, 11.17],
            [55, 29, 30, 11.72, 10.7],
            [49, 39, 34, 9.18, 8.73],
            [44, 45, 37, 7.7, 7.19],
            [47, 52, 39, 5.11, 5.43],
            [55, 56, 36, 3.4, 3.8],
            [60, 54, 33, 0.13, 0.13],
          ],
          0.051,
        );
        tuft(
          "Temple loop",
          [
            [59, 2, 24, 0.15],
            [66, 20, 21, 2.37],
            [62, 34, 27, 2.19],
            [56, 45, 34, 1.97],
            [59, 51, 34, 1.66],
            [66, 50, 32, 0.1],
          ],
          0.021,
        );
      }
      group("bang");
      for (const k of sides) {
        sheet(
          "Pale arch",
          k,
          [
            [1, -58, 16, 0.28, 0.16, 0],
            [13, -47, 32, 11.41, 8.26, -6.2],
            [29, -33, 40, 15.26, 11.72, -8.12],
            [35, -18, 43.3, 15.9, 12.1, -10.34],
            [38, -2, 45, 12.77, 10.18, -8.73],
            [40, 8, 44.43, 7.71, 8.01, -4.97],
            [44, 13.6, 42.74, 3.31, 6.86, -3.52],
            [47, 18.11, 39.78, 0.16, 0.5, -0.24],
          ],
          0.027,
        );
        sheet(
          "Sidelight",
          k,
          [
            [2, -56, 24, 0.18, 0.17, 0],
            [15, -39, 39, 7.81, 10.32, -4],
            [23, -24, 50, 10.37, 8.73, -4.12],
            [25, -12, 51.3, 8.52, 8.94, -4.81],
            [28, -1, 52.64, 7.21, 9, -4.13],
            [30, 4.66, 53.1, 3.41, 5.38, -2.4],
            [35, 9.16, 51.8, 0.1, 0.15, -0.13],
          ],
          -0.001,
        );
      }
      fringe("Starlit fringe", [
        [0.4, -59, 17, 0.25, 0.1, 0.07],
        [7, -48, 32, 10.8, 9.52, -2.12],
        [11, -34, 47, 14.1, 11.72, -4.75],
        [14, -19, 52, 14.46, 11.08, -3.68],
        [17, -3, 56.92, 12.11, 10.63, -3.88],
        [20, 8, 59, 7.72, 7.66, -3.01],
        [21, 10.43, 58.6, 4.9, 5.81, -2.11],
        [18, 15.46, 59.2, 0.1, 0.13, 0],
      ]);
      fringe(
        "Moon path",
        [
          [0, -59, 15, 0.6, 0.1, 0],
          [-7, -47, 37, 11.53, 10.37, 2.1],
          [-11, -37, 46, 17.24, 11.02, 3.39],
          [-12, -20, 52.6, 18.2, 12.41, 3.73],
          [-10, -6, 57.6, 17.4, 12.42, 3.5],
          [-6, 6.1, 61, 14.43, 10.04, 2.12],
          [-2.1, 12.3, 62, 10.9, 8.1, 0.16],
          [4.1, 15.09, 63.44, 5.26, 6.3, -0.22],
          [11.5, 15.81, 65.71, 0.15, 0.17, 0.07],
        ],
        0.042,
      );
      fringe(
        "Spun silver",
        [
          [-2, -50, 34, 0.29, 0.2, 0],
          [2, -32, 52.5, 6.5, 8.2, -0.72],
          [1, -19.5, 58, 7.32, 10.6, -0.1],
          [-1, -7, 64, 8.13, 7.5, 0.69],
          [-6, 5.7, 64.73, 5.19, 6.54, 1.04],
          [-10.4, 13.5, 64.97, 3.82, 4.2, 1.43],
          [-17.36, 15.28, 61.8, 0.14, 0.18, 0],
        ],
        0.015,
      );
      fringe(
        "Loose silver filament",
        [
          [-22, -32, 47, 0.21, 0.18, 0],
          [-23, -16, 56, 2.18, 7.47, 1.23],
          [-22, -7, 60, 2.94, 6.87, 0.94],
          [-20, 3, 64, 2.86, 4.82, 0.21],
          [-17, 9.34, 64.29, 1.21, 1.72, 0.1],
          [-11, 13, 65, 0.08, 0.13, 0],
        ],
        0.066,
      );
      group("crest");
      strand(
        "Silver wisp",
        [
          [0, 15, -1, 0.14],
          [0, 7, 0, 2.4],
          [3, -6, 1, 2.77],
          [10, -15, 0, 1.92],
          [20, -19, -4, 1.16],
          [27, -19, -6, 0.1],
        ],
        0.041,
      );
      group("head");
      equip("clip");
      const mount = M(T(57, -21.8, 40.77), Y(0.59), Z(-0.08));
      bead("Kimi hat clasp", onyx, mount, 0, 2.14, -4.63, 11.66, 11.43, 10.1);
      bow(M(mount, T(7, 0, -2.1), Z(0.49)), 1.44, satin);
      bow(M(mount, T(1.62, 2.73, 1.88), Z(-0.11)), 1.44, onyx);
      for (const k of sides) {
        const tail = M(mount, T(7 + 6 * k, 4.41, 1.38), Z(-0.52 - 0.25 * k));
        cord("Moon silk", k < 0 ? enamel : satin, tail, [
          [0, 0, -1, 3, 2],
          [1.87, 7, -1, 4.72, 2.32],
          [1.51, 16, -1.68, 5.1, 2.14],
          [-2.1, 25, -1, 5.47, 2.11],
          [2.75, 31, -1, 4.5, 0.18],
        ]);
        sparkle(M(tail, T(1.21, 14.9, 1)), k < 0 ? chalk : iris, 2.69, 3.83);
      }
      drop(M(mount, T(8, 8, 8)), 24, pewter, 2.84);
      function moon(tr, r) {
        // Asymmetric horn widths give the crescent a point on each end.
        const arc = [
          [3, -13, 0.11],
          [-5, -12, 2.06],
          [-11, -5, 4.04],
          [-10, 4, 4.93],
          [-3, 10, 4.3],
          [5, 11, 2.94],
          [11, 6, 1.63],
          [12, -0.77, 0.12],
        ];
        const crescent = cord(
          "Crescent",
          pewter,
          tr,
          arc.map(([x, y, z]) => [x * r, y * r, 0, z * r, z * r * 0.68]),
          4,
        );
        gradient(
          crescent,
          "#6a6292",
          "#fffbff",
          (_x, _y, _z, u, v) => 0.44 + 0.25 * cos(4 * tau * v) + 0.24 * cos(tau * u),
        );
        sparkle(M(tr, T(0.9 * r, 1 * r, 0)), chalk, 3.89 * r, 5.7 * r);
        bead("Silvery gleam", chalk, tr, -10 * r, -3.86 * r, 2.8 * r, 1.13 * r, 2.32 * r, 0.62 * r, 0.47);
      }
      moon(M(mount, T(-3.4, -20.12, 7.4), Z(-0.58)), 1.22);
      const note = M(T(32, -25.66, 59.82), Y(0.41), Z(-0.16));
      for (const k of sides) {
        bead("Notehead", ["#6f688e", 4, 0.51], note, 5 * k - 0.8, 6 - k * 0.66, 0.2, 3.14, 2.16, 1.21, -0.44);
        cord("Note stem", iris, note, [
          [5 * k + 1, 6 - k * 0.63, 0, 0.83],
          [5 * k + 1, -6 - k * 0.62, 0, 0.83],
        ]);
      }
      cord("Beam", iris, note, [
        [-4, -5.3, 0, 1.42],
        [6, -6.6, 0, 1.46],
      ]);
      letter(M(mount, T(0.51, 3.53, 10.6)), 1.61, "K");
      bead("Cyan dot", water, mount, 7.13, -2.98, 10.5, 1.94);
      const charm = M(mount, T(7, 18, 10), Z(0.12));
      for (const k of sides) {
        cord(
          "Kimi orbit",
          pewter,
          charm,
          [
            [0, -6, 0, 0.42],
            [k * 4.68, -1.72, 0, 0.62],
            [k * 3.36, 1.83, 0, 0.52],
            [0, 6.03, 0, 0.39],
          ],
          3,
        );
      }
      sparkle(M(charm, T(0, 0, 0.97)), ice, 2.09, 3.63);
      equip();
      group("brooch");
      bow(T(0, 0, 0), 1.12);
      bead("Medallion rim", pewter, T(0, 0, 5), 0, 0, 0, 8.69, 8.69, 2.51);
      bead("K medallion", onyx, T(0, 0, 7), 0, 0, 0, 7.49, 7.49, 2.14);
      letter(T(0, 0, 9.52), 1.14, "K");
      bead("Blue enamel", water, T(0, 0, 9.99), 4.66, -4.3, 0, 1.24);
      group("sash");
      bow(M(Y(PI), Z(0.07)), 1.47, satin);
      group("torso");
      // Cut the dark cloak, the star field and the hem against the same
      // arc. Its front edge stops before the sleeves and allows both paws
      // to meet over the controller.
      function capeAt(a, v, offset = 0) {
        const w = sin(a);
        const under = smooth(-0.16, -0.73, cos(a));
        const r = (1 - 0.07 * v) * (56.42 + 1.06 * cos(a * 14));
        const z = -49 + 14 * cos(a) ** 2 + 7.82 * w * w + under * 13;
        const h = mix(r - 4.1, 29, under);
        return [(r + offset) * w, -(h + offset) * cos(a), mix(z, -3.64, v)];
      }
      const cloak = net("Midnight mantle", coat, 96, 13, (a, v) => capeAt(a, v));
      const sky = rgb("#31356a"),
        shade = rgb("#535383"),
        liner = rgb("#e3e5ff");
      pigment(cloak, (_x, _y, _z, u, v) => {
        const a = u * tau,
          field = tint(sky, shade, 0.56 + 0.3 * cos(a * 11) + 0.12 * v);
        return tint(field, liner, smooth(-0.22, -0.34, cos(a)));
      });
      for (const j of [0.024, 0.093])
        net("Constellation edging", pewter, 96, 1, (a, v) => capeAt(a, j + 0.032 * v, 0.41));
      for (const k of sides) {
        moon(M(T(...capeAt(k * 1.31, 0.52, 0.9)), Y(k * 1.57), Z(-k * 0.55)), 0.67);
        for (let i = 0; i < 9; i++) {
          const angle = k * (0.48 + i * 0.137);
          const depth = 0.29 + 0.48 * (0.5 + 0.5 * sin(i * 2.31));
          const pos = capeAt(angle, depth, 1.37);
          const frame = M(T(...pos), Z(angle), X(1.572));
          sparkle(frame, ice, i % 3 === 0 ? 2.42 : 1.23, i % 3 === 0 ? 3.64 : 2.11);
        }
      }
      // A faceted triangular glass prism bends the incoming white thread
      // into a small spread of silk colours on the rear shoulder panel.
      const frame = M(T(-1.63, -27.52, -61.01), Y(PI), X(0.54));
      plaque(M(frame, T(0, 0.51, -6.24)), "Velvet support", coat, 33, 18.6, 8.77, 0.55);
      const prism = net("Prism", ["#c2cff1", 0, 0.48], 3, 4, (a, v) => {
        const r = [0.01, 18.12, 18.12, 14.33, 0.01][Math.round(v * 4)];
        return xyz(frame, r * sin(a) - 4, 2.12 - r * cos(a), [-2.5, -2, 4, 7.7, 9.2][Math.round(v * 4)]);
      });
      const spectrum = ["#f898ae", "#ffc470", "#ffe8a8", "#88dfc0", "#8dbbfa", "#b996f3"];
      const cut = ["#fff8ff", "#9e8ac5", "#87cde8", "#fff8ff"].map(rgb);
      const shine = rgb("#ffffff");
      pigment(prism, (_x, _y, _z, u, v) => tint(cut[Math.round(3 * u)], shine, v === 1 ? 0.42 : 0.04));
      for (let j = 0; j < 3; j++) {
        const a = (tau * j) / 3,
          b = (tau * (j + 1)) / 3;
        cord("Glass edge", chalk, frame, [
          [18 * sin(a) - 4, 2.12 - 18 * cos(a), 4.6, 0.93],
          [18 * sin(b) - 4, 2.12 - 18 * cos(b), 4.6, 0.93],
        ]);
      }
      cord("Light ray", ice, frame, [
        [-31, 2.5, 2.46, 0.62],
        [-15, -0.7, 4, 1.07],
        [-9, -1.6, 6, 0.71],
      ]);
      spectrum.forEach((color, i) => {
        cord("Spectral silk", [color, 0, 0.09], frame, [
          [2, -2.9 + i * 0.66, 7, 0.52],
          [14, 1 + (i - 3) * 1.44, 4.87, 0.89],
          [27, 5 + (i - 3) * 2.06, 3.02, 1.19],
          [32, 6 + (i - 3) * 2.79, 1.31, 0.33],
        ]);
      });
      sparkle(M(frame, T(-5.4, -3.4, 10.1)), chalk, 2.48, 4.19);
      group("mount");
      cord("Astrolabe ribbon", iris, T(0, 0, 0), [
        [6, -39, -3, 3, 1.2],
        [11, -46, -12, 3.1, 1.42],
        [15, -51, -25, 3.6, 1.43],
        [17, -56, -40, 2.76, 1.09],
        [18, -60, -47, 1.1, 0.82],
      ]);
      group("charm");
      drop(T(0, 0, 0), 8, ice, 2.57);
    }

    function qwen() {
      const ink = [colors.dress, 4, 0.57],
        moon = ["#fcfcff", 3, 0.53],
        blue = [colors.ribbon, 4, 0.53],
        silk = ["#899cda", 4, 0.39],
        gold = [colors.trim, 5, 0.18],
        bronze = ["#bc865f", 4, 0.22],
        night = ["#272951", 4, 0.5],
        lagoon = ["#424d96", 4, 0.36];
      for (const m of parts) {
        const n = m.name;
        if (n === "Sleeve band") repaint(m, blue);
        else if (n === "Shoe" || n === "Collar" || n === "Lace cuff") repaint(m, ink);
        else if (m.group.startsWith("sleeve") || n === "Bib ruffle") repaint(m, moon);
        else if (n === "Rounded outsole") repaint(m, night);
        else if (n === "Skirt lace") repaint(m, silk);
      }

      // The parting follows the hat. The centre fringe falls to the left,
      // leaving a wide clear area above the plait and the right earring.
      group("bang");
      const panel = (name, rows, bias) => dye(hairPanel(name, hair, rows), bias);
      panel(
        "Iris veil",
        [
          [17, -58, 13, 0.2, 0.12, -1, 0],
          [8, -50, 32, 14, 9, -1, 0],
          [-4, -34, 49, 21, 10, 1, 0],
          [-10, -14, 57.4, 21.4, 10.4, 3.6, 0],
          [-9, 3, 60.4, 17, 9, 3.25, 0],
          [-4.1, 10, 61.1, 12.54, 7.42, 1.68, -0.94],
          [1.31, 14.62, 62.4, 8.12, 4.63, 0.56, -0.19],
          [11.47, 14.46, 65.2, 0.11, 0.12, 0, 0],
        ],
        0.025,
      );
      panel(
        "Petal fringe",
        [
          [13, -56, 17, 0.16, 0.15, 0],
          [17, -47, 35, 9, 6, -2],
          [15, -27, 54, 10.41, 10.1, -2],
          [12, -6, 58, 9.7, 9, -1.94],
          [12, 5, 59, 6.68, 6.7, -0.83],
          [15, 12, 58.9, 3.7, 4.11, -0.47],
          [18.7, 14, 58, 0.1, 0.11, 0],
        ],
        -0.017,
      );
      panel(
        "Fine crescent",
        [
          [-12, -42, 31, 0.2, 0.12, 0],
          [-24, -32, 44, 10, 9, 6],
          [-29, -10, 49, 12.3, 11, 6],
          [-26, 5, 54, 11.74, 10.1, 5.31],
          [-21, 12.4, 57.46, 6, 5.8, 3],
          [-12.2, 16.79, 60.72, 0.12, 0.11, 0.12],
        ],
        -0.034,
      );
      panel(
        "High swept fringe",
        [
          [18, -58, 11, 0.14, 0.12, 0],
          [24, -49, 28, 9, 9, -5],
          [31, -33, 44, 14, 10, -8],
          [37, -17, 47, 15, 11, -11],
          [47, -3, 41.7, 12.34, 11.45, -9],
          [52, 9, 36.6, 7, 8, -4],
          [57, 18, 34, 0.13, 0.13, 0],
        ],
        0.028,
      );
      for (const k of sides) {
        const tag = k < 0 ? "L" : "R";
        group("head");
        dye(
          hairPanel(
            "Swept temple",
            hair,
            [
              [10, -55, 8, 0.18, 0.15, 0],
              [30, -44, 26, 13, 11, -6],
              [46, -24, 34, 16, 14, -10.7],
              [52, -4, 35, 15, 15, -11],
              [54, 15, 35.6, 14.37, 12, -10.35],
              [50.2, 32, 37, 10.54, 9, -8],
              [43, 42, 43, 6.81, 6, -4.5],
              [36, 45, 47, 0.1, 0.1, -0.11],
            ],
            k,
          ),
          k < 0 ? -0.022 : 0.015,
        );
        const shade = k < 0 ? 0.02 : -0.023;
        const sweep = [
          [41, -42, -3, 0.17],
          [59, -21, 7, 12, 13],
          [67, -3, 6, 12, 14],
          [65, 12, 12, 11, 14],
          [58, 34, 20, 7.37, 7],
          [44, 44, 32, 0.1, 0.1],
        ];
        strand("Temporalis", mirror(k, sweep), shade);
        if (k < 0) {
          strand(
            "Loose cornflower curl",
            [
              [-45, -24, 38, 0.15],
              [-55, -7, 38, 7.4, 8],
              [-55, 11, 37, 6.6, 6],
              [-54, 29, 35, 6.35, 6.1],
              [-59, 41, 31, 4.6, 4],
              [-68, 43, 23, 2.11, 2.7],
              [-71, 39, 18, 0.13, 0.1],
            ],
            0.019,
          );
          strand(
            "Free forelock",
            [
              [-39, -23, 42, 0.12],
              [-48, -5, 42, 4.19, 5.1],
              [-46, 13, 46, 5.18, 6.41],
              [-42, 29, 46.88, 5.3, 6.24],
              [-37, 39, 47.86, 4.51, 4.5],
              [-31, 41.6, 52, 0.12],
            ],
            0.009,
          );
          strand(
            "Face tendril",
            [
              [-36, -21, 45, 0.21],
              [-44, -5, 49, 2, 2.1],
              [-43, 14, 50, 2.85, 2.8],
              [-47, 29, 47, 1.67, 1.7],
              [-54, 34, 42, 0.13],
            ],
            0.041,
          );
        }
        group("curl" + tag);
        strand(
          "Satin cascade",
          mirror(k, [
            [47, -30, -28, 0.2],
            [63, -14, -18, 8, 11],
            [73, 7, -18, 9, 12],
            [68, 28, -21, 8, 11],
            [70, 45, -24, 10, 13],
            [83, 51, -28, 7.4, 9.21],
            [96, 46, -32, 3, 5],
            [99, 39, -36, 0.11],
          ]),
          0.046,
        );
        strand(
          "Front curl tip",
          mirror(k, [
            [60, 8, 26, 0.2],
            [67, 20, 21, 7, 8],
            [65, 34, 16, 8.71, 10],
            [66, 45, 17, 7, 8],
            [76, 52, 12, 6, 7],
            [87, 51, 8, 3.67, 5.1],
            [93, 46, 4, 0.11],
          ]),
          -0.035,
        );
        strand(
          "Wispy tip",
          mirror(k, [
            [65, 21, -22, 0.21],
            [72, 36, -11, 2.7, 4.1],
            [89, 42, -9, 2.36, 3.1],
            [99, 37, -5, 1.51, 2.1],
            [98, 26, -8, 0.81, 1.13],
            [94, 22, -12, 0.11],
          ]),
          0.051,
        );
        strand(
          "Silk waterfall",
          mirror(k, [
            [25, -54, -29, 0.27],
            [40, -36, -40, 14, 13],
            [50, -12, -41, 23, 21],
            [58, 8, -37, 22, 25],
            [58, 26, -30, 20.41, 22],
            [63, 41, -22, 19, 22.6],
            [76, 51, -19, 14, 16],
            [91, 49, -23, 8, 9],
            [98, 41, -31, 3.2, 4],
            [97, 35, -34, 0.16],
          ]),
          0.015,
        );
        strand(
          "Curl return",
          mirror(k, [
            [53, -9, -31, 0.11],
            [64, 11, -31, 6.64, 10],
            [73, 25, -31, 10, 11],
            [88, 33, -37, 6.81, 8],
            [94, 42, -42, 4.04, 5.8],
            [89, 48, -43, 2.41, 3],
            [83, 47, -42, 0.11],
          ]),
          -0.042,
        );
        strand(
          "Lilac curl",
          mirror(k, [
            [45, -29, -19, 0.13],
            [56, -7, -22, 13, 17],
            [63, 17, -15, 14, 20],
            [61, 33, -7, 14.9, 15.8],
            [64.9, 52, -1, 15.7, 15.8],
            [76, 61, -4, 10.4, 11.3],
            [85, 60, -10, 4.65, 6],
            [90, 53, -17, 0.14],
          ]),
          -0.003,
        );
        strand(
          "Turn of the wave",
          mirror(k, [
            [48, -20, -4, 0.1],
            [58, 4, -10, 10, 16],
            [63, 23, -2, 12.24, 14.37],
            [60, 38, 8, 13, 16],
            [54, 52, 18, 12.1, 12],
            [58, 61, 20, 6.3, 8],
            [71, 63, 12, 0.13],
          ]),
          0.014,
        );
        strand(
          "Feather tip",
          mirror(k, [
            [56, 3, -7, 0.16],
            [62, 20, -3, 4, 7],
            [66, 36, -2, 3.72, 6.44],
            [80, 46, -8, 3.25, 5.4],
            [95, 45, -12, 1.96, 3.11],
            [102, 38, -18, 0.1],
          ]),
          0.049,
        );
      }
      group("head");
      for (let i = -2; i <= 2; i++) {
        const k = i < 0 ? -1 : 1,
          d = i / 2;
        strand(
          "Gathered locks",
          [
            [10, -61, -9, 0.12],
            [10 + 13 * d, -55, -31, 7, 5],
            [3 + 32 * d, -39, -56 + 8 * d * d, 15, 8],
            [47 * d - 6, -18, -65 + 12 * d * d, 17.76, 11],
            [48 * d - 4, 3, -62 + 13 * d * d, 17.31, 11],
            [50 * d + 4 * k, 18, -55 + 16 * d * d, 14, 13],
            [57 * d, 29, -48 + 12 * d * d, 11, 11],
            [63 * d, 37, -44, 0.18],
          ],
          0.012 * cos(3 * i),
        );
      }

      function brocade(tr, size) {
        const disc = (label, m, z, r, h) => bead(label, m, tr, 0, 0, z, size * r, size * r, size * h);
        disc("Gilded setting", bronze, 0, 1.18, 0.34);
        disc("Openwork", gold, size * 0.25, 1.13, 0.16);
        disc("Violet enamel", lagoon, size * 0.38, 0.97, 0.21);
        for (let i = 0; i < 3; i++) {
          const frame = M(tr, Z((tau * i) / 3), S(size));
          cord(
            "Three clouds",
            moon,
            frame,
            [
              [-0.444, -0.24, 0.58, 0.04],
              [-0.344, -0.41, 0.58, 0.148 * size],
              [-0.117, -0.457, 0.58, 0.218 * size],
              [0.21, -0.44, 0.58, 0.185 * size],
              [0.588, -0.581, 0.56, 0.02],
            ],
            3,
          );
        }
      }
      // The round cap is tilted into the waves and surrounded by a pleated
      // ivory strip. All the trim is cut in its own inclined coordinate frame.
      group("head");
      equip("hat");
      const hat = M(T(-47.2, -48.1, 8.92), Z(-0.794), X(-0.24));
      const roll = (name, material, shape, ripple = 0) => {
        return net(name, material, 80, (shape.length - 1) * 4, (a, v) => {
          const [y, r] = spline(shape, v);
          const fold = 1 + ripple * cos(18 * a);
          return xyz(hat, r * sin(a) * fold, y + 6 * ripple * sin(18 * a), r * cos(a) * fold * 0.93);
        });
      };
      const dome = roll("Indigo cap", ink, [
        [-23, 0.03],
        [-22.4, 13],
        [-20, 25],
        [-14, 30],
        [-8, 31.45],
        [-3, 31.74],
        [1, 32.49],
        [3, 32.62],
        [5, 31],
        [5.25, 0.04],
      ]);
      gradient(dome, "#333564", "#6775b1", (x, y, z, u, v) => 0.13 + 0.64 * (1 - v) + 0.13 * cos(u * tau));
      roll("Gold braid", gold, [
        [-16.62, 28.1],
        [-16.22, 29.65],
        [-15.32, 30.03],
        [-14.8, 28.8],
      ]);
      roll("Violet facing", blue, [
        [-6, 30.1],
        [-5.44, 32.11],
        [-2, 32.56],
        [-1.61, 31.74],
      ]);
      roll("Gold edge", gold, [
        [-2.67, 32.3],
        [-2.2, 32.91],
        [-1.53, 33],
        [-1.05, 32.14],
      ]);
      const frill = roll(
        "White ruche",
        moon,
        [
          [0.25, 31.7],
          [1.47, 34.3],
          [4.39, 36.31],
          [6.11, 35.55],
          [8.22, 33.21],
          [8.57, 29],
          [7.82, 21],
          [6.68, 9],
        ],
        0.045,
      );
      gradient(frill, "#b7b5df", "#fffaf6", (x, y, z, u, v) => 0.66 + 0.35 * cos(tau * 18 * u + v * 2));
      // The brooch joins the brim with the two layers of folded bow.
      const closer = M(hat, T(-10, -3, 31), Z(0.37));
      bead("Ribbon knot", moon, closer, -4.6, -0.3, 2.8, 9, 7.8, 4.3);
      for (const k of sides) {
        const loop = lock(
          "Silk bow",
          silk,
          mirror(k, [
            [0, 0, 0, 2, 2],
            [6, -1, 0, 4.3, 3.6],
            [13, -2, 0, 8.1, 4.1],
            [18, 0, -1, 8.3, 4.2],
            [21, 2, -2, 0.2, 0.2],
          ]).map(([x, y, z, w, h]) => [...xyz(closer, x, y, z), w, h]),
        );
        gradient(loop, "#7b7fb9", "#f0edfd", (_x, _y, _z, u, v) => 0.48 + 0.28 * sin(3 * u * tau) + 0.19 * v);
      }
      const capSeal = M(T(-58.7, -44.3, 42.58), Y(-0.26), X(0.12), Z(-0.25));
      brocade(capSeal, 12.41);
      for (let i = 0; i < 4; i++) {
        const q = M(capSeal, Z((i * PI) / 2 + 0.42));
        bead("Four leaves", gold, q, 0, -13.48, 0.71, 1.9, 4.81, 1.16);
      }
      // A pair of embroidered ribbons hangs from the left brim.
      for (let i = 0; i < 2; i++) {
        const m = i === 0 ? moon : silk;
        const x = -69 - 6 * i;
        const frame = M(T(x, -38, 35 - 3 * i), Y(-0.35), Z(0.1 + 0.13 * i));
        const strip = lock(
          "Violet hat ribbon",
          m,
          [
            [0, -6, 2, 3, 2],
            [0, 5, 1, 4.1, 1.8],
            [-1, 17, 1, 5.38, 2.1],
            [1, 27 - 6 * i, 1, 5.42, 1.21],
            [1, 30 - 6 * i, 1, 5.82, 0.19],
          ].map(([x, y, z, w, h]) => [...xyz(frame, x, y, z), w, h]),
          { axis: [-0.2, 0, 1], sides: 16 },
        );
        gradient(
          strip,
          i ? "#6476b7" : "#c3bad8",
          i ? "#a7b9ec" : "#fffaf6",
          (x, y, z, u, v) => 0.28 + 0.52 * v + 0.21 * sin(tau * 3 * u),
        );
      }
      group("bowL");
      const drop = M(T(-9.8, -17, 12.1), Y(0.51), Z(0.056));
      cord("Silk cord", gold, drop, [
        [0, -14, -2, 0.53],
        [0, 1, 0.1, 0.55],
        [0, 13, -1, 0.44],
      ]);
      bead("Thread bead", gold, drop, 0, 11.5, 0, 2.26);
      const pendantTail = lock(
        "Sapphire tassel",
        blue,
        [
          [0, 12, 0, 1.47],
          [0, 16, 0.1, 2.49],
          [0.2, 23, 1, 3.11],
          [0.65, 31, 1, 3.67],
          [0.65, 31.25, 1, 0.17],
        ].map(([x, y, z, r]) => [...xyz(drop, x, y, z), r]),
        { sides: 18 },
      );
      gradient(
        pendantTail,
        "#344387",
        "#a7c0ff",
        (x, y, z, u, v) => 0.44 + 0.2 * cos(tau * 6 * u) + 0.24 * v,
      );
      equip();
      group("earR");
      cord("Gilded hair pin", gold, T(0, 0, 0), [
        [4, -8, 14, 0.62],
        [10, -4, 15, 0.71],
        [14, 3, 16, 0.71],
      ]);
      const earring = M(T(14, 4, 16), Y(0.49));
      cord("Ear hoop", gold, earring, [
        [0, -1, 0, 0.63],
        [4, 3, 0, 0.74],
        [0, 8, 0, 0.64],
        [-4, 3, 0, 0.71],
        [0, -1, 0, 0.67],
      ]);
      bead("Earring crystal", gold, earring, 0, 12, 0, 2.76, 5.51, 2.91);
      bead("Drop sapphire", blue, earring, 0, 11.8, 1.51, 1.96, 3.87, 2.23);
      bead("Earring glint", moon, earring, -0.56, 10.7, 3.38, 0.74);

      // The side plait winds from a narrow temple braid into a broad,
      // three-part braid. The knot and loose tip move with its last loop.
      function plait(path, radius, loops, axis) {
        for (let i = 0; i < 3; i++) {
          const u = (tau * i) / 3,
            n = Math.ceil(loops * 17);
          const rows = Array.from({ length: n + 1 }, (_, j) => {
            const v = j / n;
            const [x, y, z] = spline(path, v);
            const r = radius * (0.36 + 0.64 * smooth(0, 0.23, v)) * (1 - 0.71 * smooth(0.68, 1, v));
            const a = u + v * loops * tau;
            return [
              x + axis[0] * cos(a) * r,
              y + axis[1] * cos(a) * r,
              z + 0.75 * sin(a * 2) * r,
              r * 1.14,
              r * 0.95,
            ];
          });
          strand("Woven plait", rows, 0.062 * sin(u) - 0.027, { axis: [0.19, 0.11, 1], sides: 12, rings: 2 });
        }
      }
      group("head");
      plait(
        [
          [31, -49, 20],
          [49, -35, 38.91],
          [65, -16, 35.71],
          [71, -4, 21],
          [74, -0.8, 1],
          [67, -4, -31],
        ],
        4.76,
        1.65,
        [0.56, -0.82],
      );
      group("curlR");
      plait(
        [
          [69, -4, 26],
          [67, 11, 40.75],
          [63, 25, 49.5],
          [56, 39, 52],
          [56, 52, 46],
        ],
        5.47,
        1.43,
        [1, 0.11],
      );
      strand(
        "Braid brush",
        [
          [55, 49, 43, 1],
          [58, 53, 42, 5],
          [66, 57, 40, 6],
          [74, 55, 36, 5.7],
          [79, 49, 30, 3.15],
          [76, 40, 25, 0.17],
        ],
        0.026,
      );
      const knot = M(T(57, 51.32, 46.44), Y(0.25), Z(-0.38));
      for (const k of sides) {
        bead("Satin loop", ink, knot, 6.32 * k, -1, 1, 6.6, 5.2, 2.7, -k * 0.21);
        bead("Fold", blue, knot, 6.67 * k, -0.81, 2.34, 4.77, 2.72, 1.64, -k * 0.21);
      }
      bead("Bow jewel", gold, knot, 0, 0, 3.11, 2.89);

      // Mount an open folding fan between the shoulder blades. Its ribs,
      // paper and gold border share the same alternating mountain folds.
      equip("fan");
      group("sash");
      const fan = M(T(-2, 49, -23.4), Y(PI), Z(0.12));
      // The velvet loop sits behind the hinge and secures it to the sash.
      for (const side of sides) {
        const loop = lock(
          "Velvet fan tie",
          ink,
          mirror(side, [
            [0, 7, -4, 2],
            [12, 8, -6, 7.3, 4.34],
            [20, 8, -9, 8.13, 4.81],
            [26, 10, -10, 8.3, 5],
            [30, 14, -13, 0.05],
          ]),
          { sides: 16 },
        );
        gradient(loop, "#2a2e61", "#667bb7", (_x, _y, _z, u, v) => 0.46 + 0.17 * sin(tau * u * 3) + v * 0.24);
      }
      const band = lock("Fan case", blue, [
        [0, 5, 0, 5, 2],
        [0, 12, -8, 8, 6],
        [0, 19, -13, 8, 5],
        [0, 29, -14, 9, 5],
        [0, 39, -16, 10, 5],
        [0, 46, -16, 7, 5],
        [0, 53, -9, 7, 8],
        [0, 62, -3, 1, 2],
      ]);
      gradient(band, "#2e3879", "#6f7bbd", (_x, _y, _z, u, v) => 0.52 + 0.31 * sin(tau * u * 2) + v * 0.09);
      const pleats = 12,
        span = 1.0;
      const paper = (u, radius, z) => {
        const a = (u * 2 - 1) * span;
        const wave = cos(tau * pleats * u);
        const lift = (0.15 + radius / 34) * wave;
        return xyz(
          fan,
          sin(a) * radius,
          -cos(a) * radius,
          z + lift + 0.018 * radius * (0.5 - u) - 0.0008 * (radius - 28) ** 2,
        );
      };
      function fold(label, mat, a, b) {
        return net(
          label,
          mat,
          8 * pleats,
          12,
          (phi, v) => {
            const p = phi / tau,
              u = 1 - abs(2 * p - 1);
            const arc = 0.71 * cos(tau * pleats * u);
            return paper(u, mix(a, b, v) + arc, (p < 0.5 ? 0.66 : -0.66) + 0.25 * sin(PI * v));
          },
          true,
        );
      }
      const leaf = fold("Pleated fan", ink, 14.7, 49.34);
      const navy = rgb("#3b4087"),
        iris = rgb("#819bd9"),
        apricot = rgb("#fff6e4");
      pigment(leaf, (_x, _y, _z, u, v) => {
        const a = 1 - abs(2 * u - 1),
          rise = cos(pleats * tau * a);
        const fade = tint(tint(navy, iris, smooth(0, 0.56, a)), apricot, smooth(0.45, 1, a));
        return tint(fade, rise > 0 ? apricot : navy, 0.19 * abs(rise) + 0.09 * sin(v * PI));
      });
      for (const [radius, width] of [
        [48.72, 1.04],
        [43.11, 0.48],
        [19.34, 0.32],
      ]) {
        const edge = Array.from({ length: pleats * 4 + 1 }, (_, i) => {
          const t = i / (4 * pleats);
          return [...paper(t, radius + 0.71 * cos(t * pleats * tau), 0.91), width];
        });
        lock("Gilt fan binding", gold, edge, { rings: 1, sides: 6 });
      }
      for (let i = 0; i <= pleats; i++) {
        const s = i / pleats,
          post = i === 0 || i === pleats;
        const ribs = [0, 5, 12, 17, 27, 41, 49.52].map((r, j) => [
          ...paper(s, r, 1),
          post ? 1.17 : j < 4 ? 0.72 : 0.273,
        ]);
        lock(post ? "Ivory guard" : "Split bamboo", post ? gold : bronze, ribs, { rings: 2, sides: 6 });
      }
      function plum(frame, size) {
        for (let j = 0; j < 5; j++) {
          const a = (tau * j) / 5;
          bead(
            "Plum petal",
            moon,
            frame,
            size * 0.54 * sin(a),
            -size * 0.54 * cos(a),
            0,
            size * 0.35,
            size * 0.49,
            0.46,
            a,
          );
        }
        bead("Anther", gold, frame, 0, 0, 0.61, (0.86 * size) / 3);
      }
      const branch = [
        [0.085, 38],
        [0.141, 39],
        [0.217, 34.67],
        [0.251, 35],
        [0.275, 32],
      ];
      lock(
        "Bamboo branch",
        gold,
        branch.map(([a, r]) => [...paper(a, r, 2.54), 0.465]),
        { sides: 6, rings: 2 },
      );
      for (const [u, r, size] of [
        [0.106, 40.2, 3.71],
        [0.23, 37.8, 2.94],
        [0.184, 30, 4.19],
        [0.3, 31.7, 2.12],
      ]) {
        const [x, y, z] = paper(u, r, 2.54);
        plum(M(T(x, y, z), Y(PI), X(0.21)), size);
      }
      bead("Pivot rim", bronze, fan, 0, 0, 0.2, 4.76, 4.76, 2);
      bead("Fan pivot", gold, fan, 0, 0, 1.38, 3.44, 3.44, 1.75);
      bead("Pivot gem", blue, fan, 0, 0, 2.1, 2.26, 2.26, 1.75);
      // A pair of pale gold cords and a silk drop below the fan.
      cord("Tassel knot", gold, fan, [
        [-1, 0, 2, 0.57],
        [-4, 5, 2, 0.62],
        [0, 10, 2, 0.63],
        [4, 5, 2, 0.62],
        [1, 0, 2, 0.57],
      ]);
      bead("Gold tassel cap", gold, fan, 0, 10, 2, 2.47);
      const dropSilk = lock(
        "Silk pendant",
        blue,
        [
          [0, 11, 2, 1],
          [0, 14, 2, 2.36],
          [-2, 21, 2, 4.1],
          [-2.3, 23, 2, 0.16],
        ].map(([x, y, z, r]) => [...xyz(fan, x, y, z), r]),
        { sides: 14, rings: 3 },
      );
      gradient(
        dropSilk,
        "#414487",
        "#aabff3",
        (_x, _y, _z, u, v) => 0.36 + 0.24 * cos(u * tau * 4) + v * 0.32,
      );

      equip();
      group("brooch");
      const diamond = M(T(0, -0.4, 5.87), Z(0.785));
      bead("Gilt setting", gold, diamond, 0, 0, 0, 6.71, 6.71, 3.3);
      net(
        "Sapphire",
        blue,
        4,
        9,
        (phi, v) => {
          const p = PI * (v - 0.5),
            r = cos(p) ** 0.52;
          return xyz(
            diamond,
            5.19 * sin(phi + PI * 0.25) * r,
            5.19 * cos(phi + PI * 0.25) * r,
            3 + 2.7 * sin(p),
          );
        },
        true,
      );
      bead("Glimmer", moon, diamond, -1.65, -0.5, 5.25, 0.78, 0.92, 0.5);
      for (const k of sides) {
        const tr = M(T(k * 8.6, -0.86, 4), Z(0.785));
        for (const side of sides) {
          bead("Knot leaf", gold, tr, 2.15 * side, 2.15 * side, 0, 2.1, 3, 1.1, 0.24 * side);
        }
      }

      group("torso");
      // Split shawl woven around the crown of the bell skirt; the same
      // curve carries the gilded edge and the embroidered iris curls.
      for (const k of sides) {
        const point = (a, v, d = 0) => {
          const theta = 0.68 + 0.77 * v + 0.56 * sin(a);
          const z = -41.5 + 44.7 * v + 6.3 * sin(a) + 1.9 * sin(3 * a) * v;
          const r = 47.2 + 6.64 * sin(PI * v) + d + 2.14 * cos(a) + 0.66 * cos(4 * a);
          return [k * (r + 6.1) * sin(theta), -r * cos(theta), z];
        };
        const drape = net("Chang'an mantle", ink, 32, 26, point, k < 0);
        gradient(
          drape,
          "#292860",
          "#5966ae",
          (_x, _y, _z, u, v) => 0.23 + 0.27 * cos(u * tau) + 0.17 * sin(u * 5 * tau) + 0.29 * v,
        );
        for (const b of [-1.21, 1.21]) {
          const border = Array.from({ length: 18 }, (_, i) => [...point(b, i / 17, 0.75), 0.54]);
          lock("Mantle binding", gold, border, { axis: [k, 0, 0], sides: 6, rings: 1 });
        }
        const bloom = M(
          T(...point(0.12, 0.34, 1.56)),
          Z(k * (0.68 + 0.77 * 0.34 + 0.56 * sin(0.12))),
          X(PI * 0.5),
        );
        for (let j = 0; j < 4; j++) {
          const frame = M(bloom, Z((PI * j) / 2));
          cord("Auspicious knot", gold, frame, [
            [0.07, -1.3, 1, 0.57],
            [2.1, -3.1, 0.46, 0.54],
            [0, -6.53, 0.04, 0.54],
            [-2.2, -3.1, 0.52, 0.54],
            [0, -1.1, 0.53, 0.57],
          ]);
        }
        bead("Knot pearl", moon, bloom, 0, 0, 1.6, 1.45);
        const vine = [
          [0.01, 0.01],
          [0.09, 0.08],
          [0.16, 0.1],
          [0.21, 0.04],
          [0.16, -0.01],
          [0.11, 0.03],
        ];
        for (const d of sides) {
          const rows = vine.map(([u, v], j) => [
            ...point(0.12 + u * d * 1.43, 0.34 + v * d * 1.59, 1.07),
            j === 5 ? 0.13 : 0.45,
          ]);
          lock("Curled cloud", gold, rows, { axis: [k, 0, 0], sides: 6, rings: 3 });
        }
      }
    }
    // The sleeve stretches from z=0 to 46. The hand starts at that same
    // point in its own space (z=0) so its profile stays round at full reach.
    function limb(name, mat, rows, shape, segments = 24, rings = (rows.length - 1) * 4) {
      return net(
        name,
        mat,
        segments,
        rings,
        (a, v) => {
          const [z, w, h, dx = 0, dy = 0] = spline(rows, v);
          const x = w * sin(a) + dx,
            y = h * cos(a) + dy;
          return shape ? shape(x, y, z) : [x, y, z];
        },
        true,
      );
    }
    // Reuse the grip joint for the flexible tip instead of adding humanoid
    // thumbs. The cuff and heel of the paw stay on the pointer anchor.
    function curlTip(mesh, k, flex) {
      const p = mesh.positions;
      mesh.secondary = k < 0 ? "thumbL" : "thumbR";
      mesh.weights = new Float32Array(p.length / 3);
      for (let i = 0; i < p.length; i += 3)
        mesh.weights[i / 3] = flex * smooth(0, 13, p[i + 2]) * (0.84 + 0.16 * smooth(-10, 10, -k * p[i]));
    }
    function zani() {
      // Her two oval eyes and long muzzle each own a separate island on
      // the expression atlas. Their foreshortening comes from the skull.
      const slate = [colors.hair, 4, 1.46],
        black = ["#1b1b28", 4, 0.9],
        white = [colors.fabric, 3, 1.1],
        navy = [colors.dress, 4, 1.28],
        red = [colors.ribbon, 0, 0.89],
        gold = [colors.trim, 5, 0.61],
        silver = ["#afb5c4", 4, 0.58];
      const small = { rings: 2, sides: 9 };
      group("head");
      const skull = (a, y, lift = 0) => {
        const q = (y + 2.5) / 56.5,
          r = max(0.00001, 1 - q * q) ** 0.44;
        const jaw = smooth(0, 51, y) * smooth(0.55, -0.85, cos(a));
        return [(74 * r + lift) * sin(a), y + 8 * jaw, -8 + (66 * r + lift) * cos(a) - 18 * jaw];
      };
      const head = net("Pony hood", slate, 52, 30, (a, v) =>
        skull(a, -2.5 + 56.5 * sin((v - 0.5) * (PI - 0.0001))),
      );
      gradient(head, "#565d74", "#44475e", (x, y, z) => smooth(-27, 52, y - 0.13 * z));
      const profile = [
        [-43, 0.1, 31, 0.1],
        [-40, 19, 36, 13],
        [-33, 34, 42, 20],
        [-19, 42, 46.5, 27.1],
        [-1, 47.5, 47.4, 33.9],
        [14, 50.7, 47, 36.8],
        [29, 50.3, 46.5, 34.4],
        [40, 45.6, 44, 27.8],
        [46, 36, 43, 19],
        [49, 19, 41, 11],
        [49.6, 0.1, 41, 0.1],
      ];
      const nose = (a, v) => {
        const [y, w, z, d] = spline(profile, v);
        return [w * sin(a), y, z + d * cos(a)];
      };
      // A narrow seam tucked under the white panel gives it the dark
      // outline of the hood where it meets the sky.
      net("Muzzle seam", ["#141421", 4, 1.9], 48, 30, (a, v) => {
        const [x, y, z] = nose(a, v);
        return [x * 0.992, y * 0.992, 43 + (z - 43) * 0.992];
      });
      const muzzle = net("Cheeks", [colors.skin, 7, 0], 48, 30, nose);
      for (let i = 0; i < muzzle.uv.length; i += 2) {
        const a = (muzzle.uv[i] - 0.5) * tau;
        muzzle.uv[i] = 0.5 + ((a + (a < 0 ? PI : -PI)) / tau) * 0.44;
        muzzle.uv[i + 1] = 0.025 + (0.95 * (muzzle.positions[1 + (3 * i) / 2] + 44)) / 93.6;
      }
      const hornShadow = rgb("#222536"),
        hornRidge = rgb("#5c6377");
      for (const k of sides) {
        const eye = net("Pony eye", [colors.hair, 7, 0.1], 24, 14, (a, v) => {
          const f = (v - 0.5) * (PI - 0.0001);
          return skull(k * 0.904 + 0.342 * sin(a) * cos(f), -4.3 + 26 * sin(f), 3 * cos(a) * cos(f) - 0.42);
        });
        for (let i = 0; i < eye.uv.length; i += 2) {
          const a = tau * eye.uv[i],
            f = (eye.uv[i + 1] - 0.5) * (PI - 0.0001);
          eye.uv[i] = 0.5 + (k * 79 + 23 * sin(a) * cos(f)) / 216;
          eye.uv[i + 1] = (41 + 26 * sin(f)) / 82;
        }
        // A single continuous bent horn on each side. Sweep up from the
        // forehead and fold back toward the mane. The lateral reference
        // axis stays transverse through the turn at the very top.
        const horn = lock(
          "Folded horn",
          ["#4a5267", 4, 1.84],
          mirror(k, [
            [25, -36, 12, 12.3, 13],
            [27, -51, 12, 12.9, 13.4],
            [29, -66, 10, 11.45, 11.73],
            [32, -79, 4, 9.2, 9.04],
            [35.4, -89, -5.8, 6.49, 6.74],
            [38, -92, -12.2, 4.7, 4.41],
            [42.28, -89.5, -19.3, 5.67, 5.57],
            [47.7, -81, -28.8, 7.4, 6.39],
            [49.7, -69, -35.3, 7.62, 7.33],
            [48.2, -55, -38.6, 7.04, 7.67],
            [44.3, -42.65, -37.45, 5.96, 5.73],
            [39, -34, -33, 0.24, 0.22],
          ]),
          { axis: [1, 0, 0], sides: 24, rings: 8 },
        );
        pigment(horn, (x, y, z, u, v) => {
          const d = 0.5 + 0.5 * cos(15.25 * PI * v + 0.38 * sin(u * tau));
          const shade = smooth(0, 0.135, d) * 0.56 + 0.28 * smooth(-39, 11, z) + 0.075 * cos(u * tau);
          return tint(hornShadow, hornRidge, shade);
        });
      }
      group("bang");
      lock("Forelock", white, [
        [-8, -48, 4, 13, 11],
        [-8, -58, 7, 11, 8],
        [-6, -64, 8, 7.3, 5],
        [-3, -69, 8, 3.4, 3],
        [1, -72, 9, 0.14, 0.14],
      ]);
      lock("Cowlick", white, [
        [7, -49, 6, 13, 8],
        [6, -58, 8, 10, 7],
        [10, -63, 7, 7, 5],
        [16, -66, 6, 4, 3],
        [21, -69, 4, 0.1, 0.1],
      ]);
      group("head");
      for (const [y, z, tuck] of [
        [-58, -19, 6],
        [-48, -45, 5],
        [-31, -65, 2],
        [-10, -73, 0],
        [10, -71, 0],
        [26, -65, -3],
      ]) {
        lock(
          "Scalloped mane",
          [colors.fabric, 0, 1.1],
          [
            [0, y, z + 12, 8, 9],
            [0, y + 2, z, 12, 11],
            [0, y + 9, z - 6, 11.6, 10.65],
            [0, y + 18, z - 7, 8, 9.5],
            [0, y + 28, z - 4 + tuck, 1.1, 1.9],
          ],
          { axis: [1, 0, 0], rings: 3 },
        );
      }
      for (const k of sides) {
        group(k < 0 ? "earL" : "earR");
        lock(
          "Pony ear",
          slate,
          mirror(k, [
            [-16, -5, -7, 10, 8],
            [-3, -8, -9, 9.3, 8.41],
            [5.3, -10, -13, 6.84, 6.34],
            [11, -12.51, -20, 3.5, 4.75],
            [14.7, -16.4, -25, 0.18, 0.13],
          ]),
        );
        lock(
          "Inner ear",
          ["#303044", 4, 0.1],
          mirror(k, [
            [-8, -7, 0.4, 2.16, 1.12],
            [-1, -8.16, -0.83, 2.8, 1.52],
            [6, -10.19, -6.7, 1.96, 1.06],
            [11, -13.56, -14, 0.13, 0.14],
          ]),
          small,
        );
      }
      // A barrel coat cut across the shoulders; the dark trousers narrow
      // toward the hocks, leaving a white panel visible from behind.
      group("torso");
      const barrel = [
        [72, 6, 1, 1],
        [58, 5, 31, 28],
        [29, 1, 41, 35],
        [6, -1, 42, 39],
        [-11, -1, 41, 39],
        [-31, 0, 40, 38],
        [-45, 2, 36, 35],
        [-55, 5, 28, 24],
        [-61, 6, 14, 10],
        [-62, 5, 0.1, 0.1],
      ];
      const barrelPoint = (a, row, lift = 0) => {
        const [z, y, w, h] = row;
        return [(w + lift) * sin(a), y + (h + lift) * cos(a), z];
      };
      net("Fatigues", navy, 36, 27, (a, v) => barrelPoint(a, spline(barrel, v)));
      const wrap = (name, mat, v0, v1, raised, start = 0.18) =>
        net(name, mat, 40, 8, (a, v) =>
          barrelPoint(a, spline(barrel, mix(v0, v1, v)), raised + start * sin(v * PI)),
        );
      wrap("Work shirt", white, 0, 0.4444, 0.53);
      wrap("Belt", black, 0.476, 0.552, 1.1, 0.48);
      wrap("Belt binding", silver, 0.55, 0.577, 1.26);
      wrap("Hem piping", black, 0.575, 0.587, 0.89);
      for (const k of sides) {
        const a = PI + k * 0.46;
        const tr = M(T(...barrelPoint(a, spline(barrel, 0.518), 1.2)), Z(-a));
        bead("Equipment loop", black, tr, 0, 0, 0, 3.7, 1.83, 6);
        bead("Red tab", red, tr, 0, 1.63, -4, 2.12, 0.9, 2.8);
        net("Shoulder harness", black, 12, 20, (arc, t) => {
          const a = k * mix(0.86, PI, t) + 0.036 * sin(arc);
          const v = mix(0.177, 0.424, t) - k * 0.027 * sin(arc);
          const bump = smooth(0, 0.14, t) * smooth(1, 0.925, t);
          return barrelPoint(a, spline(barrel, v), -1.6 + 2.8 * bump + 1.6 * cos(arc));
        });
        ball("Shirt shoulder", white, [k * 31, 18, 51], [13.3, 15.3, 34.3], Y(0.47 * k), 16, 10);
      }
      for (const k of sides) {
        const clasp = M(T(k * 42.37, -0.68, -22), Y((k * PI) / 2));
        bead("Keeper", black, clasp, 0, 0, 0, 7.2, 4.11, 1.81);
        bead("Latch", gold, clasp, 0, 0, 1.7, 5, 2.5, 0.72);
        bead("Release", red, clasp, 0, 0, 2.45, 1.57, 1.64, 0.81);
        if (k < 0) {
          cord(
            "Waist chain",
            gold,
            clasp,
            [
              [0, 0, 0, 1.23],
              [1, 6, 1.1, 1.22],
              [7, 10, 1, 1.12],
              [13, 9.5, 1.3, 1.2],
              [18, 6, 1.67, 1.16],
              [18, 1, -1, 1.3],
            ],
            3,
          );
        } else {
          cord("Adjuster", silver, clasp, [
            [-1, 5, -0.7, 1],
            [-1, 7, 0, 0.9],
            [-1, 10, -1.45, 1.1],
            [-1, 12, -2.3, 0.7],
          ]);
        }
      }
      const buckle = M(T(0, -41, -21), X(PI / 2));
      bead("Buckle frame", black, buckle, 0, 0, 0, 11, 6.2, 2.1);
      bead("Buckle", gold, buckle, 0, 0, 1.8, 9.4, 4.9, 1.19);
      bead("Buckle stud", black, buckle, 0, 0, 2.6, 4.7, 5.6, 1.6);
      bead("Buckle button", gold, buckle, 0, 0, 4.1, 3.47, 3.47, 1.5);
      group("brooch");
      ball("Collar band", black, [0, -7, 1], [32, 12.3, 17]);
      for (const k of sides) {
        lock(
          "Shirt collar",
          white,
          mirror(k, [
            [23, -13, 7, 4, 4],
            [16, -9, 14, 11, 5],
            [13, -4, 16, 8, 3],
            [11, 0, 18, 4, 2],
            [10, 3, 19, 0.1, 0.1],
          ]),
          { rings: 2, sides: 14 },
        );
      }
      equip("tie");
      lock("Red necktie", red, [
        [0, -13, 20, 4, 2],
        [0, -7, 22, 5.4, 3],
        [-1, -0.7, 23, 8, 2.8],
        [-1.7, 2.4, 23.5, 8, 2.65],
        [-2.7, 5.3, 24, 4.6, 1.7],
        [-3.7, 7.6, 24, 0.14, 0.14],
      ]);
      lock(
        "Piping on tie",
        gold,
        [
          [2.6, -6, 24.2, 0.45],
          [4.5, -0.7, 25, 0.82],
          [4, 2.4, 25.5, 0.82],
          [-3.6, 6.6, 24.85, 0.64],
        ],
        small,
      );
      ball("Four-in-hand knot", red, [0, -9, 23], [7.1, 4.6, 3.1], null, 14, 8);
      ball("Tie clip", gold, [-5, -3, 25], [4.3, 1.55, 1.2], null, 12, 8);
      equip();
      for (const k of sides) {
        const side = k < 0 ? "L" : "R";
        group("sleeve" + side);
        limb("Uniform sleeve", white, [
          [-19, 0.15, 0.15, 0, -2],
          [-12, 11.5, 10, 0, -2],
          [1, 16.7, 14.2, 0, -1.5],
          [11, 17.4, 14.5, 0, -1.5],
          [20, 16.8, 14, 0, -1.4],
          [29, 15.1, 13.1, 0, -1],
          [36, 13.7, 11.9, 0, -0.8],
          [43, 10, 10, 0, -0.6],
          [46, 0.1, 0.1, 0, -0.6],
        ]);
        limb("Upper armband", black, [
          [9, 17.2, 14.4, 0, -1.5],
          [10, 17.95, 15.1, 0, -1.5],
          [17, 17.6, 14.8, 0, -1.4],
          [18, 16.8, 13.9, 0, -1.4],
        ]);
        const badge = M(T(k * 13, -10, 4), Y(k * 1.04), X(0.6));
        bead("Patch border", black, badge, 0, 0, 0, 7.5, 8, 2.2);
        bead("Insignia", silver, badge, 0, 0, 1.5, 6.5, 7, 1.7);
        for (let d = -1; d <= 1; d++)
          cord("Grille", black, badge, [
            [d * 3 - 2.6, -4, 2.9, 0.42],
            [d * 3, 0, 3.25, 0.42],
            [d * 3 + 2.6, 4, 2.9, 0.42],
          ]);
        group("paw" + side);
        const cuff = limb("Turned cuff", white, [
          [-17, 12, 10.5, 0, -0.8],
          [-14.2, 16.1, 13.75, 0, -0.8],
          [-9.5, 15.9, 13.5, 0, -0.7],
          [-4.1, 15.5, 13.2, 0, -0.6],
          [-2.5, 14.5, 12.5, 0, -0.5],
          [-2.3, 9, 8, 0, -0.5],
        ]);
        gradient(cuff, white[0], "#c4c2d8", (_x, y, z) => 0.55 * smooth(3, 13, y) + 0.22 * smooth(-7, -2, z));
        limb("Cuff stripe", black, [
          [-7.8, 15.7, 13.3, 0, -0.7],
          [-7.3, 16.1, 13.6, 0, -0.7],
          [-5.4, 15.94, 13.55, 0, -0.6],
          [-4.9, 15.5, 13.1, 0, -0.6],
        ]);
        // Cut the cleft into the front wall and sole of a single tapered
        // hoof. It narrows towards the wrist, leaving the white cuff visible.
        const hoof = limb(
          "Forehoof",
          navy,
          [
            [-8, 5, 5],
            [-5, 10.4, 9.3],
            [0, 11.2, 10.35],
            [6, 12.4, 11.25],
            [10.8, 12.75, 10.95],
            [13.3, 10.8, 9.1],
            [14.2, 6.4, 5.9],
            [14.55, 0.1, 0.1],
          ],
          (x, y, z) => {
            const cleft = smooth(3.6, 0, abs(x)) * smooth(-4, 8, y) * smooth(4, 12, z);
            return [x, y - 2.9 * cleft, z + y * 0.145 - 4.8 * cleft];
          },
          40,
        );
        gradient(hoof, "#616680", "#171729", (x, y, z) => {
          const cleft = smooth(2.5, 0.3, abs(x)) * smooth(-4, 2, y) * smooth(5, 11, z);
          const sheen = smooth(3.2, 0, abs(y + 5.8 + 0.06 * x * x)) * smooth(9, 14, z);
          return 0.43 + 0.5 * smooth(-7, 9, y) + 0.5 * cleft - 0.21 * sheen;
        });
        curlTip(hoof, k, 0.38);
        group("leg" + side);
        ball("Trouser leg", navy, [0, 0, 14], [18, 17, 22]);
        group("foot" + side);
        ball("Heel", navy, [0, -1.5, 0], [17.51, 15.4, 17]);
        ball("Hind hoof", black, [0, 0.1, 8], [17.74, 15.8, 12.4]);
        ball("Heel pad", navy, [0, -0.6, 14.5], [13.3, 11.5, 6.2]);
      }
      group("tail");
      lock("Imp tail", slate, [
        [0, -2, -14, 2.4],
        [6, -6, -35, 2.3],
        [21, -11, -48, 2.1],
        [34, -24, -53, 2.1],
        [34, -37, -49, 2.1],
        [32, -42, -45, 1.9],
      ]);
      lock(
        "Arrowhead",
        slate,
        [
          [32, -38, -47, 0.31, 0.14],
          [31, -39.5, -46.2, 8.5, 3.27],
          [30, -42, -45, 7.62, 3.5],
          [28, -48, -42, 4.8, 2.93],
          [24, -57.5, -38, 0.19, 0.11],
        ],
        { rings: 3, sides: 16, axis: [1, 0, -1.2] },
      );
    }

    function penguin() {
      // The hood, bob and zip are separate layers. The penguin suit ends
      // in a rounded seat with two webbed slippers, no floating tail.

      const felt = ["#44495a", 4, 1.06],
        dusk = ["#292d3a", 4, 0.67],
        black = ["#181825", 0, 0.63],
        down = ["#fffcf9", 3, 0.52],
        alloy = ["#b4bdcd", 5, 0.55],
        ice = ["#efffff", 5, 0.1],
        mango = ["#ffce2b", 5, 0.8],
        mint = [colors.ribbon, 5, 0.45];
      const darken = (m, fn) =>
        pigment(m, (x, y, z, u, v) => {
          const d = fn(x, y, z, u, v);
          return m.color.map((c, i) => unit(c + d * [0.88, 0.94, 1][i]));
        });
      group("head");
      // The inner ring is buried in the hair. The opening turns back on
      // itself to leave a soft rolled seam around the penguin's face.
      const hoodRings = [
        [57, -24, 61, 56, 16, 29],
        [61, -27, 64, 62, 22, 34],
        [64, -31, 66, 64, 24, 35],
        [68, -45, 67, 58, 20, 28],
        [73, -63, 66, 40, 9, 14],
        [75, -74, 64, 15, -4, -4],
        [73, -76, 60, -9, -23, -23],
        [66, -71, 54, -34, -42, -41],
        [52, -58, 42, -57, -60, -56],
        [31, -37, 25, -73, -74, -70],
        [0.05, -7, -6.9, -80, -80, -80],
      ];
      function hoodAt(a, v) {
        const [w, top, bottom, front, mid, end] = spline(hoodRings, v);
        const s = sin(a),
          d = cos(a);
        return [w * s, mix(top, bottom, 0.5 - 0.5 * d), mid + (d > 0 ? front - mid : end - mid) * d * d];
      }
      const hood = net("Penguin hood", felt, 88, 54, hoodAt, true);
      darken(hood, (x, y, z, u, v) => {
        const piping = smooth(0.19, 0.115, v),
          rim = smooth(0.115, 0.162, v) * smooth(0.202, 0.172, v);
        const glow = smooth(-6, -63, y) * smooth(8, -12, z);
        const shade = smooth(31, 61, y);
        return 0.043 * rim - 0.082 * piping + 0.068 * glow - 0.086 * shade;
      });
      // A narrow panel seam runs over the crown and down the back.
      const crownLine = [
        [0, -74.1, 14, 0.15],
        [0, -76.15, -8, 0.69],
        [0, -71.1, -34, 0.7],
        [0, -57.8, -57, 0.7],
        [0, -37, -73, 0.72],
        [0, -7, -80, 0.65],
        [0, 24.9, -70, 0.63],
        [0, 42, -56, 0.15],
      ];
      lock("Hood panel seam", ["#383c50", 4, 0.17], crownLine, { axis: [1, 0, 0], sides: 8, rings: 5 });
      for (const k of sides) {
        const centre = hoodAt(k * 0.36, 0.375),
          orient = M(Y(k * 0.33), X(0.6), Z(-k * 0.014));
        const eye = M(T(...centre), orient);
        ball("Button eye backing", black, xyz(eye, 0, 0, 1.05), [7.74, 12.18, 2.77], orient, 24, 14);
        ball("White eye patch", down, xyz(eye, 0, 0, 2.35), [6.84, 11.24, 2.36], orient, 24, 14);
        ball("Black eye stitch", black, xyz(eye, -k * 0.15, -0.6, 4.23), [3.72, 6.75, 1.22], orient, 20, 12);
        ball(
          "Reflected sky",
          ["#6b7996", 4, 0],
          xyz(eye, -k * 0.97, -4.6, 5.19),
          [1.14, 1.39, 0.36],
          orient,
          10,
          6,
        );
      }
      const brim = Array.from({ length: 43 }, (_, j) => {
        const a = (j - 21) * 0.068,
          [x, y, z] = hoodAt(a, 0.213),
          t = abs(a);
        return [x, y, z + 0.83, 0.2 + 1.66 * smooth(1.45, 0.49, t)];
      });
      lock("Hood piping", dusk, brim, { rings: 2, sides: 10 });
      const bill = net("Folded yellow bill", mango, 36, 32, (a, v) => {
        const [y, z, w, h] = spline(
          [
            [-54, 49, 0.14, 0.16],
            [-51, 54, 10, 4],
            [-45, 59, 18, 7],
            [-39, 63, 23.5, 9.1],
            [-36, 64.4, 23.9, 9.21],
            [-33, 67.4, 15.6, 10.58],
            [-30.4, 71.2, 6.5, 7],
            [-29.6, 74.1, 0.12, 0.2],
          ],
          v,
        );
        return [sin(a) * w, y + 1.15 * abs(sin(a)) * sin(v * PI), z + h * cos(a) - 7.56 * abs(sin(a))];
      });
      pigment(bill, (x, y, z, u, v) =>
        tint(rgb("#e39418"), rgb("#fff137"), smooth(0.89, 0.59, v) * (0.82 + 0.18 * smooth(1, -1, x))),
      );
      // Cut straight across the forehead. Bright breaks in the reflected
      // band follow the lock edges instead of a second translucent shell.
      function bob(name, rows, k, bias = 0) {
        return darken(hairPanel(name, hair, rows, k, false), (x, y, z, u, v) => {
          const h = y + 8 + 0.0016 * x * x,
            shine = smooth(10, 1.3, abs(h)) * smooth(29, 51, z),
            rim = abs(sin(u * tau)) ** 8;
          const glint =
            smooth(4, 0.7, abs(h)) *
            smooth(48, 56, z) *
            (smooth(2.8, 0.4, abs(x + 22.7)) +
              0.72 * smooth(1.9, 0.3, abs(x + 17.4)) +
              0.56 * smooth(3.2, 0.7, abs(x - 15.8)));
          return (
            bias + 0.107 * shine * (1 - 0.42 * rim) + 0.215 * glint - 0.061 * rim + 0.031 * smooth(-14, 44, y)
          );
        });
      }
      group("bang");
      for (const k of sides) {
        for (const [i, pos] of [6.3, 18.8, 30.8, 41.1].entries()) {
          const s = pos / 44,
            b = 9.62 + sin(i * 1.9 + k * 0.6) * 0.78 + i * 0.18,
            w = i === 3 ? 5.8 : 6.5;
          bob(
            "Blunt fringe",
            [
              [pos * 0.77, -44, 29 - 11 * s * s, 0.28, 0.23, 0, 0],
              [pos * 0.86, -30, 49 - 13 * s * s, w * 1.19, 6, -4.6 * s, 0],
              [pos * 0.95, -16, 59.2 - 15 * s * s, w * 1.17, 7.7, -5 * s, 0],
              [pos - 0.5, -3, 62 - 16.2 * s * s, w * 1.11, 6.5, -5.8 * s, 0],
              [pos, b - 3.5, 62.3 - 17 * s * s, w * 1.04, 5, -5.86 * s, 0.6],
              [pos + 0.2, b - 0.4, 62.37 - 17.24 * s * s, w * 0.96, 4, -5.8 * s, 0.16 * k],
              [pos + 0.2, b, 61 - 17.24 * s * s, w * 0.86, 2, -5.14 * s, 0.15 * k],
              [pos, b - 1, 56 - 17 * s * s, w * 0.65, 0.13, -3.45 * s, 0.1],
            ],
            k,
            i % 2 ? 0.021 : 0.004,
          );
        }
        group(k < 0 ? "curlL" : "curlR");
        bob(
          "Cheek lock",
          [
            [28, -38, 30, 0.4, 0.3, 0, 0],
            [41, -19, 36, 12, 10, -9, 0],
            [50, 2, 33, 11, 14, -12, 0],
            [53, 14, 28, 10.8, 11, -8, 0],
            [55, 25, 25.5, 11, 11, -7, 0],
            [54, 37, 25.5, 10, 10.5, -6, 0],
            [50, 46, 30, 7.3, 8.5, -6, 0],
            [45, 50, 37, 4.1, 5, -4, 0],
            [38, 51.5, 44, 0.12, 0.1, 0, 0],
          ],
          k,
          0.019,
        );
        bob(
          "Loose side fringe",
          [
            [44, -16, 31, 0.09, 0.07, 0, 0],
            [46.5, -4, 39, 5.63, 8, -6.27, 0],
            [51, 12, 35, 5.6, 6.25, -4.25, 0],
            [52, 27, 32, 4.23, 5, -3.9, 0],
            [51, 37, 34, 3, 4.1, -2.6, 0],
            [45, 47, 42, 0.1, 0.11, 0, 0],
          ],
          k,
          0.057,
        );
        bob(
          "Rounded bob",
          [
            [45, -30, 13, 0.3, 0.5, 0, 0],
            [54, -8, 21, 12, 10, -8, 0],
            [63, 19, 18, 13.5, 15, -8, 0],
            [64, 33, 16, 13, 15, -8, 0],
            [60, 49, 19, 10, 12, -8, 0],
            [54, 55, 23, 5.7, 6.4, -3, 0],
            [49, 54, 26, 0.16, 0.1, 0, 0],
          ],
          k,
          0.035,
        );
        bob(
          "Turned end",
          [
            [54, -14, 18, 0.1, 0.22, 0, 0],
            [63, 6, 25, 5.7, 7, -5, 0],
            [69, 19, 24, 7.7, 8, -1, 0],
            [74, 35, 20, 5.3, 6, 0, 0],
            [73, 46, 16, 2.8, 3, 0, 0],
            [78, 48, 12, 0.15, 0.1, 0, 0],
          ],
          k,
          0.018,
        );
        strand(
          "Lifted strand",
          mirror(k, [
            [52, 1, 24, 0.1],
            [60, 11, 31, 4],
            [67, 19, 31, 3.5],
            [77, 24, 25, 1.5],
            [83, 22, 20, 0.09],
          ]),
          0.042,
        );
        strand(
          "Wind flick",
          mirror(k, [
            [67, 19, 28, 0.1],
            [71, 31, 27, 2.1],
            [74, 39, 23, 1.5],
            [79, 43, 20, 0.12],
          ]),
          0.046,
        );
        group("bang");
      }
      // The luminous double bar and its crossing clamp sit on the near lock.
      group("head");
      equip("clip");
      const clip = M(T(-46, -4, 54), Y(-0.75), Z(-0.54));
      for (const row of [-2.35, 2.35]) {
        const bar = M(clip, T(0, row, 0));
        cord("Barrette backing", black, bar, [
          [-14, 0, 0, 0.6],
          [-12.5, 0, 0, 2.08],
          [10.5, 0, 0, 2.08],
          [12, 0, 0, 0.6],
        ]);
        cord("Enamel stripe", mint, bar, [
          [-12.8, 0, 1.65, 0.25],
          [-11.3, 0, 1.65, 1.14],
          [10, 0, 1.65, 1.14],
          [11.8, 0, 1.65, 0.25],
        ]);
      }
      cord("Cross clamp", black, clip, [
        [0, -11.3, 3, 0.5],
        [0, -10, 3, 2.76],
        [0, 10, 3, 2.76],
        [0, 11.3, 3, 0.5],
      ]);
      cord("Clip inlay", ice, clip, [
        [0, -10.3, 5, 0.16],
        [0, -9, 5, 1.44],
        [0, 9, 5, 1.44],
        [0, 10.3, 5, 0.16],
      ]);
      equip();
      group("torso");
      const outline = (v) =>
        spline(
          [
            [-77, 0.2, 0.2, 6],
            [-71, 20, 19, 5],
            [-56, 35, 31, 3],
            [-33, 43, 38, 1],
            [-9, 45, 41, -0.5],
            [21, 43, 36, 0],
            [42, 33, 28, 3],
            [55, 14, 16, 7],
            [60, 0.15, 0.1, 12],
          ],
          v,
        );
      const bodyAt = (a, v, offset = 0) => {
        const [z, x, y, dy] = outline(v);
        return [(x + offset) * sin(a), dy + (y + offset) * cos(a), z];
      };
      const suit = net("Penguin onesie", felt, 48, 32, bodyAt, true);
      pigment(suit, (x, y, z) => tint(rgb("#323747"), rgb("#505669"), smooth(28, -28, y)));
      net(
        "Cream belly",
        down,
        48,
        36,
        (a, v) => {
          const u = 0.54 - 0.31 * cos(PI * v),
            w = 1.04 * sin(PI * v) ** 0.75;
          return bodyAt(w * sin(a), u, 0.14 + 0.45 * cos(a));
        },
        true,
      );
      const seam = Array.from({ length: 27 }, (_, i) => [...bodyAt(PI, 0.024 * i), i === 0 ? 0.1 : 0.52]);
      lock("Suit seam", dusk, seam, { axis: [1, 0, 0], sides: 7, rings: 1 });
      for (const k of sides) {
        const tag = k < 0 ? "L" : "R";
        // A soft shoulder pad bridges the gap under the hood. It stays on
        // the suit when the shorter, articulated wing waves or taps.
        group("torso");
        const shoulder = net(
          "Wing root",
          felt,
          24,
          20,
          (a, v) => {
            const [z, w, h, x, y] = spline(
              [
                [16, 0.2, 0.2, 20, 13],
                [36, 10, 11, 26, 16],
                [53, 13, 12.1, 31.5, 16.8],
                [72, 13.7, 11.6, 38.5, 22.5],
                [86, 12, 9.7, 39.6, 24.7],
                [92, 6, 6, 40, 24],
                [95, 0.12, 0.15, 41, 24],
              ],
              v,
            );
            return [k * x + w * sin(a), y + h * cos(a), z];
          },
          true,
        );
        darken(shoulder, (_x, y, z) => -0.045 * smooth(18, 35, y) - 0.052 * smooth(66, 35, z));
        group("sleeve" + tag);
        // A broad upper wing runs into a thin, inward-swept paddle.
        // The lower edge is lighter where the lining turns under.
        const wing = limb("Flipper", felt, [
          [-16, 0.2, 0.2, -4 * k, -3],
          [-10, 10.7, 8.2, -2 * k, -1.6],
          [-3, 15.4, 10.8, 0, -1],
          [6, 17.9, 11.3, 1.7 * k, -0.5],
          [17, 18.6, 10.9, 2 * k, 0],
          [28, 17.8, 10.1, 1.6 * k, 0.7],
          [37, 16.3, 9.3, 1 * k, 1.1],
          [43, 15, 8.7, 0.4 * k, 1.5],
          [46, 14.2, 8.36, 0, 1.7],
          [48, 11, 7, 0, 1.65],
          [49, 0.1, 0.1, 0, 1.4],
        ]);
        const lining = (x, y) =>
          0.065 * smooth(2, -10, y) - 0.046 * smooth(2, 7, y) + 0.17 * smooth(6.7, 9.4, y + 0.058 * x * k);
        darken(wing, (x, y, z) => lining(x, y) - 0.04 * smooth(1, -14, z));
        group("paw" + tag);
        const tip = limb("Flipper tip", felt, [
          [-11, 0.1, 0.1, 0, 1],
          [-5.2, 12.4, 6.8, 0, 1.45],
          [-1.7, 14.32, 8.52, 0.15 * k, 1.62],
          [0, 14.25, 8.41, 0, 1.72],
          [4, 13.1, 7.64, -0.84 * k, 2.17],
          [9, 10.8, 6.4, -2.4 * k, 3.18],
          [13.5, 7.5, 4.85, -4.35 * k, 4.25],
          [16.2, 4.1, 3, -5.8 * k, 5.1],
          [17.8, 0.1, 0.1, -7.2 * k, 5.33],
        ]);
        darken(tip, (x, y, z) => lining(x, y) - 0.037 * smooth(3, 17, z));
        curlTip(tip, k, 0.85);
        group("leg" + tag);
        ball("Padded knee", dusk, [0, -2, 13], [15, 15.2, 20], null, 22, 12);
        group("foot" + tag);
        const foot = net(
          "Webbed slipper",
          mango,
          48,
          24,
          (a, v) => {
            const [z, w, h, y] = spline(
              [
                [-16, 0.1, 0.1, -0.2],
                [-11, 8.6, 7.9, 1.4],
                [-3, 12, 8.7, 3.1],
                [6, 15.8, 8.3, 5.3],
                [14, 15.7, 6, 6.1],
                [18, 11.2, 4.2, 6],
                [20, 0.16, 0.1, 5.3],
              ],
              v,
            );
            const x = w * sin(a);
            const lobe = (1 - cos((PI * x) / 5.12)) * smooth(0.42, 0.85, v);
            return [x, y + cos(a) * h * (1 - 0.183 * lobe), z + 0.01875 * x * x - 2.82 * lobe];
          },
          true,
        );
        darken(foot, (x, y, z) => -0.096 * smooth(4, 13, y) - 0.055 * smooth(0, -11, z));
      }
      group("brooch");
      ball("Ribbed collar", dusk, [0, -2.4, -1], [37, 7, 20], null, 34, 12);
      cord(
        "Zipper track",
        alloy,
        T(0, -3.2, 19),
        [
          [-27, 0, -7, 0.5],
          [-19, 0, -3, 1.11],
          [0, 0, 0, 1.22],
          [19, 0, -3, 1.1],
          [27, 0, -7, 0.5],
        ],
        4,
      );
      ball("Red stop", ["#ee5556", 4, 0.49], [-16, -3, 17], [3.47, 2.74, 1.45], null, 12, 8);
      const slider = M(T(-5, -5.65, 22.2), Z(-0.988));
      bead("Slider base", alloy, slider, 0, 0, -1, 5.9, 5.3, 3.54);
      for (const [name, tone, r, z] of [
        ["Pull rim", dusk, 2.52, 0],
        ["Silver pull", alloy, 2.03, 1.39],
        ["Pull bevel", ice, 0.48, 3.22],
      ]) {
        const ring = Array.from({ length: 21 }, (_, j) => {
          const a = (tau * j) / 20;
          return [3.14 * Math.tanh(2 * sin(a)), 8.5 + 10.4 * Math.tanh(1.58 * cos(a)), z, r];
        });
        cord(name, tone, slider, ring, 2);
      }
    }

    function doro() {
      // The round muzzle has no nose ridge. Use the same
      // longitude and height convention as the human expression atlas.
      group("head");
      const muzzle = [
        [-31, 0.1, 18, 0.1],
        [-18, 48, 51, 40],
        [-3, 55, 59.8, 44],
        [13, 56.8, 59.8, 45],
        [24, 55.5, 59.5, 45],
        [35, 54.4, 59.8, 45],
        [44, 53.8, 59.7, 44],
        [50, 49.6, 58.7, 40.5],
        [56, 40, 55.7, 31],
        [61, 25, 49, 21],
        [63, 12, 42.5, 11],
        [63.5, 0.1, 36, 0.1],
      ];
      const face = net("Cheeks", [colors.skin, 7, 0.86], 72, 36, (a, v) => {
        const [y, w, z, d] = spline(muzzle, v);
        return [w * sin(a), y, z + d * (cos(a) - 1)];
      });
      for (let i = 0; i < face.uv.length; i += 2) {
        const longitude = face.uv[i] * tau;
        face.uv[i] = 0.5 + (longitude > PI ? longitude - tau : longitude) / 3.6;
        face.uv[i + 1] = (face.positions[i * 1.5 + 1] + 14) / 82;
      }
      const milk = [colors.fabric, 3, 1.38];
      const soft = [colors.fabric, 3, 0.48];
      const pink = [colors.hair, 1, 0.94];
      const plum = [colors.ribbon, 4, 0.87];
      group("torso");
      const belly = [
        [-70, 0.1, 0.1, -5],
        [-68, 12.7, 13.5, -5.3],
        [-61, 24, 25, -5.6],
        [-49, 34.5, 34, -5],
        [-31, 40.7, 40.5, -5],
        [-8, 41.7, 42.5, -4],
        [20, 39.5, 40.4, -4],
        [46, 39, 33, 1],
        [68, 42.2, 31.8, 5],
        [83, 39.7, 26, 10],
        [97, 27, 16, 18],
        [105, 0.2, 0.2, 21],
      ];
      const loaf = net(
        "Rice dumpling",
        milk,
        44,
        34,
        (a, v) => {
          const [z, w, d, y] = spline(belly, v);
          return [w * sin(a), y + d * cos(a), z];
        },
        true,
      );
      gradient(
        loaf,
        colors.fabric,
        "#e2d8ec",
        (_x, y, z) => 0.64 * smooth(1, 43, y) + 0.18 * smooth(-10, 75, z),
      );
      for (const k of sides) {
        const tag = k < 0 ? "L" : "R";
        group("sleeve" + tag);
        const foreleg = limb("Soft foreleg", soft, [
          [-26, 0.3, 0.3, -10 * k, -4],
          [-16, 10.6, 10.55, -6.7 * k, -3],
          [-5, 14.3, 13.6, -2.8 * k, -1.5],
          [6, 14.8, 13.45, -0.6 * k, -1],
          [18, 13.85, 12.4, 0, -0.3],
          [31, 12.55, 11.45, 0, 0],
          [40, 11.8, 10.87, 0, 0.17],
          [46, 11.65, 10.8, 0, 0.3],
          [48, 9, 8.2, 0, 0.3],
          [49.5, 0.2, 0.2, 0, 0.3],
        ]);
        gradient(foreleg, milk[0], "#e4d9ee", (_x, y, z) => 0.59 * smooth(1, 13, y) + 0.37 * smooth(20, -18, z));
        group("paw" + tag);
        // Shallow notches in one soft paw keep the three toes connected.
        const crease = (x, y, z) =>
          smooth(2.5, 0.1, abs(abs(x) - 3.84)) * smooth(-2, 6, y) * smooth(5, 12, z);
        const paw = limb(
          "Rounded paw",
          [milk[0], 3, 0.83],
          [
            [-10, 0.1, 0.1, 0, 0.1],
            [-6, 9, 8.7, 0, 0.2],
            [-2.5, 11.42, 10.62, 0, 0.26],
            [0, 11.72, 10.83, 0, 0.3],
            [4.8, 11.96, 10.8, 0, 0.52],
            [8.5, 11.14, 9.7, 0, 1.1],
            [11.5, 8.8, 7.3, 0, 1.7],
            [13.5, 5.2, 4.3, 0, 2.3],
            [14.4, 0.1, 0.1, 0, 2.55],
          ],
          (x, y, z) => {
            const fold = crease(x, y, z);
            return [x, y - 0.99 * fold, z - 1.84 * fold];
          },
          40,
        );
        gradient(paw, milk[0], "#b9a7ce", (x, y, z) => 0.24 * smooth(1, 12, y) + 0.56 * crease(x, y, z));
        curlTip(paw, k, 0.65);
        group("leg" + tag);
        limb(
          "Back leg",
          soft,
          [
            [-16, 0.4, 0.4],
            [-5, 15, 16.4],
            [7, 18.2, 18.8],
            [19, 17.6, 16.8],
            [28, 14.2, 14],
            [34, 0.3, 0.3],
          ],
          null,
          22,
          18,
        );
        group("foot" + tag);
        ball("Hind paw", milk, [0, -0.7, -2.2], [15.1, 15.85, 18.9], null, 24, 16);
      }

      // A round bob. The outline returns behind the cheeks, with one
      // outward flick opposite the side bun.
      group("head");
      const shell = net("Crown", pink, 78, 36, (a, v) => {
        const phi = (v - 0.5) * (PI - 0.0002);
        const s = sin(phi),
          c = cos(phi);
        const fall = smooth(-1, -0.2, s) * smooth(0.93, 0.11, s);
        const fold = cos((a - 0.12 - 0.1 * sin(phi * 2)) * 9);
        const width = 1 + 0.016 * fold * fall;
        return [68.2 * sin(a) * c * width, 55.3 * s - 3, 57.2 * cos(a) * c * width - 7];
      });
      gradient(shell, "#ffc2db", "#d46299", (x, y, z, u, v) => {
        const fold = cos(9 * (tau * u - 0.12 - 0.1 * sin((v - 0.5) * tau)));
        const ridges = (0.1 * (1 - fold) + 0.084 * smooth(0.71, 1, -fold)) * smooth(-58, -20, y);
        return 0.58 * smooth(-36, 49, y) + 0.135 * smooth(14, -53, z) + ridges;
      });
      for (const k of sides) {
        const tag = k < 0 ? "L" : "R";
        group("curl" + tag);
        const bob = lock(
          "Bob",
          pink,
          mirror(k, [
            [11, -49, -16, 0.4, 0.4],
            [29, -32, -25, 20, 20],
            [45, -8, -18, 23, 28],
            [51, 19, -5, 17, 27],
            [48, 40, 12, 10, 18],
            [42, 48, 20, 0.3, 0.3],
          ]),
          { sides: 20 },
        );
        gradient(bob, "#ffaccc", "#ca609c", (_x, y, z) => 0.75 * smooth(0, 48, y) + 0.1 * smooth(-8, -43, z));
        const sweep = hairPanel(
          "Turned-in ends",
          pink,
          [
            [7, -53, 10, 0.1, 0.1, 0],
            [28, -42.6, 24, 15, 14, -8],
            [44, -20, 26, 19.3, 26, -6],
            [52, 4, 23, 15.5, 24, -6.6],
            [55, 27, 22, 11.2, 17, -7.4],
            [51, 44, 31, 9.6, 13.6, -6.8],
            [44, 55, 39, 6.3, 11.1, -4.6],
            [31, 60, 50.2, 0.12, 0.12, 0],
          ],
          k,
          false,
        );
        gradient(
          sweep,
          "#ffb2d2",
          "#ed79ac",
          (_x, y, z) => 0.8 * smooth(-13, 64, y) + 0.14 * smooth(54, 9, z),
        );
      }
      group("curlL");
      strand(
        "Flick",
        [
          [-13, -48, 9, 0.2],
          [-36, -39, 19, 11],
          [-52, -23, 23, 9.5],
          [-65, -7.2, 22, 5.6],
          [-75, -4, 21, 0.14],
        ],
        0.03,
      );
      group("bang");
      const bang = (name, rows, k = 1) =>
        dye(
          hairPanel(
            name,
            pink,
            rows.map(([x, y, z, w, d, s = 0]) => [x, y, z, w, d, s]),
            k,
            false,
          ),
          0.02,
        );
      for (const k of sides) {
        bang(
          "Parted fringe",
          [
            [4, -54.4, 13, 0.5, 0.4],
            [17, -51.5, 27.8, 13.8, 9.1, -6.1],
            [30, -39, 42, 18.4, 12.3, -10.5],
            [37, -19, 48, 17.4, 12.7, -10.8],
            [40.5, -2, 46.4, 13.1, 10.4, -7.8],
            [42, 14, 43.8, 9.1, 8, -7.8],
            [47, 23, 38.2, 5, 5.8, -3.2],
            [47.4, 33, 36.9, 0.1, 0.1],
          ],
          k,
        );
      }
      bang("Petal", [
        [10, -52.9, 16.5, 0.35, 0.4],
        [16, -44, 40, 12.5, 11.8, -4.2],
        [19, -26, 54, 15.9, 11.4, -6],
        [19, -6, 58.5, 15, 9.3, -4],
        [17, 7.6, 59, 11.9, 6, -3.4],
        [13.4, 14.5, 61, 6, 3.5, -1.4],
        [10.1, 22.2, 60, 0.3, 0.3],
      ]);
      bang("Centre petal", [
        [2, -53, 15.5, 0.15, 0.3],
        [-4, -44, 40, 12, 9],
        [-8, -28, 54.2, 17, 12, 1],
        [-9, -8, 62.4, 18.2, 10.5, 2],
        [-7, 9, 63.4, 17.5, 8.2, 1.6],
        [-2.5, 19.8, 62.8, 10.3, 5.3],
        [-0.4, 24.8, 62, 0.2, 0.2],
      ]);

      // Only one rose, curled from the outside in. The coils have depth
      // so the whorl is still legible when seen from above or behind.
      group("head");
      const rose = M(T(62, -26.5, -6), Y(0.91), X(0.22), Z(-0.19));
      bead("Rose base", ["#e575a9", 1, 0.95], rose, 0, 0, -2, 25.5, 25.1, 19);
      const coil = [];
      for (let i = 0; i <= 56; i++) {
        const f = i / 56,
          r = 22 * (1 - f) + 1.45;
        const a = -1.67 + f * PI * 3.21;
        const h = 1.3 + 16 * Math.sqrt(1 - (r / 24) ** 2);
        const w = (7.7 - 3.5 * f) * (0.06 + 0.94 * smooth(0, 0.12, f) * smooth(1, 0.89, f));
        coil.push([...xyz(rose, r * cos(a), r * sin(a), h), w, w * 0.95]);
      }
      const whorl = lock("Rolled bun", pink, coil, {
        axis: [rose[8], rose[9], rose[10]],
        sides: 14,
        rings: 2,
      });
      gradient(whorl, "#fcc0d7", "#ee74aa", (_x, _y, _z, u, v) => 0.43 * (1 - cos(tau * u)) + 0.14 * v);
      equip("bow");
      const tr = M(rose, T(0.8, 23, 11), Z(0.26));
      for (const k of sides) {
        cord(
          "Bow lining",
          ["#fffcff", 3, 0.9],
          tr,
          mirror(k, [
            [0.6, 0, -2, 1],
            [8, -1, -3, 6.3, 3],
            [14, -1.5, -4, 7.1, 3],
            [18.8, -1, -4, 0.2, 0.2],
          ]),
        );
        cord(
          "Ribbon loop",
          plum,
          tr,
          mirror(k, [
            [0, 0, 0.2, 1.5],
            [5.5, -1, 1.1, 4.5, 2.5],
            [11.4, -1.4, 1.7, 5.4, 3],
            [14, -1, 1, 0.24, 0.2],
          ]),
        );
        cord(
          "Ribbon end",
          plum,
          tr,
          mirror(k, [
            [0, 2, 0.6, 1.8, 1],
            [4, 9, 0.9, 3.2, 1.8],
            [9, 16, 1.2, 3.8, 2.2],
            [11.4, 19, 0.6, 0.12, 0.12],
          ]),
        );
        cord(
          "Fold",
          ["#b28dca", 4, 0.1],
          tr,
          mirror(k, [
            [2, 0, 2, 0.23],
            [5, -0.63, 3.5, 0.7],
            [9, -0.6, 4.36, 0.59],
            [11, -0.25, 4.5, 0.09],
          ]),
        );
      }
      bead("Knot", plum, tr, 0, 0, 3, 4.2, 4.1, 3.5);
      bead("Bow catchlight", ["#e2bfff", 0, 0.1], tr, -0.65, -1.25, 6.25, 1.36, 0.77, 0.4);
      equip();
    }
  };
})(globalThis.Fuwa);
