// Pack the runtime's actual geometry and articulated poses as a self-contained GLB.
// Use the same character id for --face and export (default: deepseek).
// swift scripts/render.swift /tmp/face.png --face deepseek
// node scripts/export-plush.mjs /tmp/face.png /tmp/fuwa.glb deepseek
import { readFileSync, writeFileSync } from "node:fs";
import "../character.js";
import "../assets/motion.js";
import "../assets/companions.js";
import "../assets/plush.js";
import "./plush-preview.js";
const F = globalThis.Fuwa,
  P = F.plush;
const [texturePath, output, id = F.characters[0].id] = process.argv.slice(2);
if (!texturePath || !output) throw Error("Usage: node scripts/export-plush.mjs <atlas.png> <new.glb> [id]");
const character = F.selectCharacter(id);
const png = readFileSync(texturePath);
if (!png.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) throw Error("Expected PNG.");
const meshes = P.sculpt(id, { bake: true });
// Rigid signs are child meshes of the solved wrists, not extra skin joints.
const signs = new Map([
  ["six", { wrist: "pawL", name: "Sign 6" }],
  ["seven", { wrist: "pawR", name: "Sign 7" }],
]);
const used = new Set();
for (const m of meshes) {
  for (let key of [m.group, m.secondary])
    while (key && !used.has(key)) {
      used.add(key);
      key = key === "Fuwa" ? null : P.parentOf(key);
    }
}
const { columns, cells } = F.faceAtlas;
const expressions = cells.slice(1).map(([label]) => label);
const rows = Math.ceil(cells.length / columns);
if (png.readUInt32BE(16) !== 864 * columns || png.readUInt32BE(20) !== 328 * rows)
  throw Error(`Recreate the face atlas with --face ${id}.`);
const gltf = {
  asset: { version: "2.0", generator: "NesoMochi Cursor" },
  extensionsUsed: ["KHR_materials_unlit"],
  scene: 0,
  scenes: [{ name: character.name, nodes: [0], extras: { character: id } }],
  nodes: [{ name: "Fuwa", children: [] }],
  materials: [],
  accessors: [],
  bufferViews: [],
  meshes: [],
  animations: [],
  buffers: [{ byteLength: 0 }],
};
const pad = (buf, ch = 0) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, ch)]);
const binary = [];
function view(data, target) {
  const byteOffset = gltf.buffers[0].byteLength;
  const block = pad(data);
  const entry = { buffer: 0, byteOffset, byteLength: data.length };
  if (target) entry.target = target;
  binary.push(block);
  gltf.buffers[0].byteLength += block.length;
  return gltf.bufferViews.push(entry) - 1;
}
function put(flat, type, width, target, range = false, ctype = 5126) {
  const buf =
    ctype === 5126 ? new Float32Array(flat) : ctype === 5125 ? new Uint32Array(flat) : new Uint16Array(flat);
  const acc = {
    bufferView: view(Buffer.from(buf.buffer), target),
    componentType: ctype,
    count: flat.length / width,
    type,
  };
  if (range) {
    acc.min = Array(width).fill(Infinity);
    acc.max = Array(width).fill(-Infinity);
    for (let i = 0; i < buf.length; i++) {
      const k = i % width;
      acc.min[k] = Math.min(acc.min[k], buf[i]);
      acc.max[k] = Math.max(acc.max[k], buf[i]);
    }
  }
  return gltf.accessors.push(acc) - 1;
}
gltf.images = [{ name: "NesoMochi expressions", mimeType: "image/png", bufferView: view(png) }];
gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
gltf.textures = [{ sampler: 0, source: 0 }];
const dot = (a, b) => a.reduce((v, n, i) => v + n * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const div = (a, n) => a.map((v) => v / n);
const unit = (a) => div(a, Math.hypot(...a) || 1);
const vec = (m, i) => m.slice(4 * i, 4 * i + 3);
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const transpose = (m) => m.map((_, i) => m[(i % 4) * 4 + Math.floor(i / 4)]);
function inverse(m) {
  const [a, b, c, t] = [0, 1, 2, 3].map((i) => vec(m, i));
  const det = dot(a, cross(b, c));
  if (Math.abs(det) < 0.000001) throw Error("Singular bind");
  const rows = [cross(b, c), cross(c, a), cross(a, b)].map((r) => div(r, det));
  return transpose([...rows.flatMap((r) => [...r, -dot(r, t)]), 0, 0, 0, 1]);
}
const product = (m, n) =>
  n.map((_, i) => {
    const c = i & 12,
      r = i & 3;
    return m[r] * n[c] + m[4 + r] * n[c + 1] + m[8 + r] * n[c + 2] + m[12 + r] * n[c + 3];
  });
const transform = (m, v, w = 1) =>
  [0, 1, 2].map((i) => v[0] * m[i] + v[1] * m[i + 4] + v[2] * m[i + 8] + m[i + 12] * w);
function decompose(m) {
  const a = unit(vec(m, 0)),
    d = unit(cross(a, vec(m, 1))),
    b = cross(d, a);
  const R = [...a, 0, ...b, 0, ...d, 0, 0, 0, 0, 1];
  const trace = R[0] + R[5] + R[10];
  let q;
  if (trace > 0) {
    const f = Math.sqrt(1 + trace) * 2;
    q = [(R[6] - R[9]) / f, (R[8] - R[2]) / f, (R[1] - R[4]) / f, f * 0.25];
  } else {
    let i = R[5] > R[0] ? 1 : 0;
    if (R[10] > R[i * 5]) i = 2;
    const j = (i + 1) % 3,
      k = (i + 2) % 3,
      f = Math.sqrt(1 + R[i * 5] - R[j * 5] - R[k * 5]) * 2;
    q = [0, 0, 0, (R[j * 4 + k] - R[k * 4 + j]) / f];
    q[i] = 0.25 * f;
    q[j] = (R[i * 4 + j] + R[j * 4 + i]) / f;
    q[k] = (R[i * 4 + k] + R[k * 4 + i]) / f;
  }
  return { translation: vec(m, 3), rotation: unit(q), scale: [0, 1, 2].map((i) => Math.hypot(...vec(m, i))) };
}
// Choose one printed face per frame. A thought can include a blink, and a
// cheer closes both eyes, so concurrent morphs would leave overlapping prints.
function expression(p) {
  if (p.zzz > 0.5) return "Sleep";
  if (p.dazed > 0.35) return "Dazed";
  if (p.unfocused > 0.31) return "Dizzy";
  if (p.mellow > 0.45) return "Mellow";
  if (p.heartEye > 0.36) return "Hearts";
  if (p.starEye > 0.35) return "Stars";
  if (p.joy > 0.45) return "Cheer";
  if (Math.max(p.leftEye, p.rightEye) < 0.5) return "Blink";
  if (Math.min(p.leftEye, p.rightEye) < 0.5) return "Wink";
  if (p.thought > 0.35) return "Think";
  if (p.pout > 0.5) return "Pout";
  if (p.mouth > 0.24) return "Smile";
  return null;
}
// Y-up, metres. The camera pitch is not part of the exported rig.
function frame(act, t) {
  // Wave closes the eye on the waving side, tap the opposite one. Match the wink row.
  const p = F.sample(act, t, { vx: 0, vy: 0, side: act === "wave" ? -1 : 1 });
  const { bones, numbers } = P.pose(p, 0, 0, t, F.contact(p, 0), -0.025);
  const result = { Fuwa: identity };
  if (numbers) Object.assign(bones, numbers);
  for (const [name, m] of Object.entries(bones)) {
    if (!used.has(name) && !signs.has(name)) continue;
    // Store joints at their true pivots in glTF. The runtime skin matrices
    // include a translation back into the parent's rest space.
    const pivot = P.pivots[name];
    const j = pivot ? [...m.slice(0, 12), ...transform(m, pivot.slice(1)), 1] : m;
    const a = j.map((x, i) => ((i % 4 === 1) !== (Math.floor(i / 4) === 1) ? -x : x));
    a[12] *= 0.001;
    a[13] = (194 - j[13]) * 0.001;
    a[14] *= 0.001;
    result[name] = a;
  }
  return { bones: result, expression: expression(p) };
}
const bind = frame("idle", 0).bones,
  names = Object.keys(bind);
const parent = name => signs.get(name)?.wrist ?? P.parentOf(name);
const local = (f, n) => decompose(product(inverse(f[parent(n)]), f[n]));
for (const name of names.slice(1)) gltf.nodes.push({ name, ...local(bind, name) });
for (const name of names.slice(1)) {
  const p = gltf.nodes[names.indexOf(parent(name))];
  (p.children ??= []).push(names.indexOf(name));
}
const joints = names.slice(1).map((_, i) => i + 1);
gltf.skins = [
  {
    joints,
    skeleton: 0,
    name: character.name,
    inverseBindMatrices: put(
      names.slice(1).flatMap((n) => inverse(bind[n])),
      "MAT4",
      16,
    ),
  },
];
const buckets = new Map();
const smooth = (v) => Math.min(1, Math.max(0, v));
const linear = (c) => (c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function pigment(m, n, offset) {
  const color = m.vertexColors ? m.vertexColors.slice(offset, offset + 3) : m.color;
  const light = smooth(0.45 * n[1] - 0.16 * n[0] + 0.28 * n[2] + 0.55);
  // Preserve the independent root, tip and fold colours. The live
  // shader also keeps its moving light much weaker than the painted wash.
  const hair = [1, 2, 8, 9].includes(m.style);
  const cotton = [3, 10, 11].includes(m.style);
  const shadow = 1 - light;
  return Array.from(color, (c, i) => {
    const reflected = hair
      ? 0.018 * light - 0.032 * shadow
      : cotton
        ? 0.01 * light - [0.109, 0.118, 0.073][i] * shadow
        : 0.027 * light - 0.06 * shadow;
    return linear(smooth(c + reflected));
  });
}
for (const m of [...meshes, ...P.sculpt(id, { numbers: true })]) {
  const sign = signs.has(m.group);
  const surface =
    m.style === 7
      ? "Face"
      : m.style === 6
        ? "Hands"
        : [3, 10, 11].includes(m.style)
          ? "Lace"
          : m.style === 4
            ? "Indigo"
            : m.style === 5
              ? "Jewelry"
              : "Hair & fins";
  const key = sign ? m.group : m.slot ? m.slot + "/" + surface : surface;
  if (!buckets.has(key)) buckets.set(key, { slot: m.slot, p: [], n: [], c: [], j: [], w: [], u: [], ix: [] });
  const g = buckets.get(key),
    mat = sign ? identity : bind[m.group],
    normal = transpose(inverse(mat));
  const index = names.indexOf(m.group) - 1,
    secondary = m.secondary ? names.indexOf(m.secondary) - 1 : 0,
    base = g.p.length / 3;
  if (!sign && (index < 0 || secondary < 0)) throw Error(m.group);
  for (let j = 0; j < m.positions.length; j += 3) {
    const xyz = m.positions.slice(j, j + 3),
      N = m.normals.slice(j, j + 3);
    g.p.push(...transform(mat, [xyz[0] * 0.001, -xyz[1] * 0.001, xyz[2] * 0.001]));
    const n = unit(transform(normal, [N[0], -N[1], N[2]], 0));
    g.n.push(...n);
    if (!sign) {
      const weight = m.weights?.[j / 3] ?? 0;
      g.j.push(weight < 1 ? index : 0, weight > 0 ? secondary : 0, 0, 0);
      g.w.push(1 - weight, weight, 0, 0);
    }
    if (key === "Face") g.u.push(m.uv[(j / 3) * 2], m.uv[(j / 3) * 2 + 1]);
    else g.c.push(...pigment(m, n, j));
  }
  // Reverse winding after the basis reflection.
  for (let j = 0; j < m.indices.length; j += 3)
    g.ix.push(base + m.indices[j], base + m.indices[j + 2], base + m.indices[j + 1]);
}
// glTF viewers need no browser shader. Additional expressions are thin,
// skinned cheek surfaces just inside the neutral one. A discrete key lifts
// only the selected print by a fraction of a millimetre. No material extensions
// or per-frame texture loading are needed for the expression keys.
function cheekLayers(face) {
  const count = face.p.length / 3,
    depth = 0.00058;
  const layers = { p: [], n: [], j: [], w: [], ix: [], u: [] };
  const deltas = expressions.map(() => new Float32Array(cells.length * count * 3));
  for (let row = 0; row < cells.length; row++) {
    for (let i = 0; i < face.p.length; i++) {
      const offset = row ? face.n[i] * depth : 0;
      layers.p.push(face.p[i] - offset);
      if (row) deltas[row - 1][row * count * 3 + i] = offset * 1.38;
    }
    layers.n.push(...face.n);
    layers.j.push(...face.j);
    layers.w.push(...face.w);
    for (let i = 0; i < face.u.length; i += 2)
      layers.u.push(
        ((row % columns) + F.clamp(face.u[i], 0.003, 0.997)) / columns,
        (Math.floor(row / columns) + F.clamp(face.u[i + 1], 0.003, 0.997)) / rows,
      );
    for (const index of face.ix) layers.ix.push(index + row * count);
  }
  const targets = deltas.map((d) => ({ POSITION: put(d, "VEC3", 3, 34962, true) }));
  return { ...layers, targets };
}
buckets.set("Face", cheekLayers(buckets.get("Face")));
const primitives = [];
const detachable = new Map();
let faceMesh;
for (const [key, g] of buckets) {
  const indexType = g.p.length / 3 > 65535 ? 5125 : 5123;
  const attr = {
    POSITION: put(g.p, "VEC3", 3, 34962, true),
    NORMAL: put(g.n, "VEC3", 3, 34962),
  };
  if (g.j.length) {
    attr.JOINTS_0 = put(g.j, "VEC4", 4, 34962, false, 5123);
    attr.WEIGHTS_0 = put(g.w, "VEC4", 4, 34962);
  }
  const mat = {
    name: key,
    extensions: { KHR_materials_unlit: {} },
    pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.88 },
  };
  if (key === "Face") {
    attr.TEXCOORD_0 = put(g.u, "VEC2", 2, 34962);
    mat.pbrMetallicRoughness.baseColorTexture = { index: 0 };
  } else attr.COLOR_0 = put(g.c, "VEC3", 3, 34962);
  const primitive = {
    attributes: attr,
    indices: put(g.ix, "SCALAR", 1, 34963, false, indexType),
    material: gltf.materials.push(mat) - 1,
  };
  if (key === "Face") {
    faceMesh = {
      name: "Expressions",
      primitives: [{ ...primitive, targets: g.targets }],
      weights: expressions.map(() => 0),
      extras: { targetNames: expressions },
    };
  } else if (signs.has(key)) {
    signs.get(key).primitive = primitive;
  } else if (g.slot) {
    if (!detachable.has(g.slot)) detachable.set(g.slot, []);
    detachable.get(g.slot).push(primitive);
  } else primitives.push(primitive);
}
gltf.meshes = [{ name: "NesoMochi • " + character.name, primitives }, faceMesh];
gltf.scenes[0].nodes.push(gltf.nodes.push({ name: character.name, mesh: 0, skin: 0 }) - 1);
const faceNode = gltf.nodes.push({ name: "Face", mesh: 1, skin: 0 }) - 1;
gltf.scenes[0].nodes.push(faceNode);
// Each removable item is a regular skinned object. Hiding it in a glTF
// editor leaves the other accessories, facial keys and animations intact.
for (const [slot, primitives] of detachable) {
  const name = character.accessories[slot];
  const mesh = gltf.meshes.push({ name, primitives }) - 1;
  const node = gltf.nodes.push({ name, mesh, skin: 0, extras: { accessory: slot } }) - 1;
  gltf.scenes[0].nodes.push(node);
}
// Keep the original mesh and accessory indices. The resting pose and every
// other clip stow the signs, even when the trick is interrupted halfway.
const stowed = () => ({ rotation: [0, 0, 0, 1], scale: [0, 0, 0] });
for (const sign of signs.values()) {
  const { name, wrist, primitive } = sign;
  const mesh = gltf.meshes.push({ name, primitives: [primitive] }) - 1;
  sign.node = gltf.nodes.push({ name, mesh, ...stowed() }) - 1;
  (gltf.nodes[names.indexOf(wrist)].children ??= []).push(sign.node);
}
// Retain the original seven names and indices for existing animation players.
// The live clip list supplies durations and any additional actions.
const legacyNames = {
  idle: "Breathe",
  walk: "Paddle",
  run: "Pounce",
  tap: "Tap",
  sleep: "Nap",
  roll: "Roll",
  hug: "Grip",
};
const loops = new Set(["idle", "walk", "run", "sleep", "hug", "sit"]);
for (const action of new Set([...Object.keys(legacyNames), ...Object.keys(F.clips)])) {
  const title = action === "sixseven" ? "Six Seven" : legacyNames[action] ?? action[0].toUpperCase() + action.slice(1);
  const duration = F.clips[action][2];
  const steps = Math.ceil(duration * (duration < 1 ? 60 : 30));
  const animation = { name: title, extras: { action }, samplers: [], channels: [] };
  const times = Array.from({ length: steps + 1 }, (_, i) => (duration * i) / steps);
  const input = put(times, "SCALAR", 1, undefined, true);
  // Close only cyclic clips. A one-shot such as Wake must finish awake.
  const all = times.map((t, i) => frame(action, i === steps && loops.has(action) ? 0 : t));
  for (const name of [...names.slice(1), ...signs.keys()]) {
    const sign = signs.get(name);
    const node = sign?.node ?? names.indexOf(name);
    const keys = all.map(({ bones }) => sign && !bones[name] ? stowed() : local(bones, name));
    for (let k = 1; k < keys.length; k++)
      if (dot(keys[k - 1].rotation, keys[k].rotation) < 0) keys[k].rotation = keys[k].rotation.map((f) => -f);
    const paths = sign ? (action === "sixseven" ? ["rotation", "scale"] : ["scale"])
      : ["translation", "rotation", "scale"];
    for (const path of paths) {
      const stride = keys[0][path].length;
      const out = keys.flatMap((k) => k[path]);
      if (!out.every(Number.isFinite)) throw Error("Non-finite channels");
      const sampler =
        animation.samplers.push({
          input,
          output: put(out, "VEC" + stride, stride),
          interpolation: "LINEAR",
        }) - 1;
      animation.channels.push({ sampler, target: { node, path } });
    }
  }
  const weights = all.flatMap((f) => expressions.map((name) => Number(name === f.expression)));
  const expressionSampler =
    animation.samplers.push({ input, output: put(weights, "SCALAR", 1), interpolation: "STEP" }) - 1;
  animation.channels.push({ sampler: expressionSampler, target: { node: faceNode, path: "weights" } });
  gltf.animations.push(animation);
}
const word = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const json = pad(Buffer.from(JSON.stringify(gltf)), 32),
  data = Buffer.concat(binary);
const glb = Buffer.concat([
  Buffer.from("glTF"),
  word(2),
  word(28 + json.length + data.length),
  word(json.length),
  Buffer.from("JSON"),
  json,
  word(data.length),
  Buffer.from("BIN\0"),
  data,
]);
writeFileSync(output, glb, { flag: "wx" });
console.log(output, glb.length, "bytes,", joints.length, "joints,", gltf.animations.length, "actions");
