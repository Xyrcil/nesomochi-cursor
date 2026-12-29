// Export the web app or build an editable single-character page. Both work offline.
import { constants, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import "../character.js";

const [input, out] = process.argv.slice(2);
if (!input || !out) throw Error("Usage: node scripts/create.mjs <design.json | - | --site> <new directory>");
const site = input === "--site";
const src = dirname(dirname(fileURLToPath(import.meta.url)));

function singleCharacter(input) {
  const spec = JSON.parse(readFileSync(input === "-" ? 0 : input, "utf8"));
  const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  if (!object(spec)) throw Error("Expected a JSON object.");
  for (const key of Object.keys(spec)) {
    if (!["profile", "name", "nameEn", "shortName", "shortNameEn", "theme", "colors"].includes(key))
      throw Error("Unknown design field: " + key);
  }

  const { characters } = globalThis.Fuwa;
  const base = characters.find((model) => model.id === spec.profile);
  if (!base) throw Error("profile must be " + characters.map((c) => c.id).join(" | "));
  const { name, nameEn = name, theme = "NesoMochi", colors = {} } = spec;
  if (typeof name !== "string" || !name.trim()) throw Error("Give the character a name.");
  if (typeof nameEn !== "string" || !nameEn.trim()) throw Error("Provide a translated name or omit it.");
  for (const key of ["shortName", "shortNameEn"])
    if (key in spec && (typeof spec[key] !== "string" || !spec[key].trim()))
      throw Error("Provide a short label or omit " + key + ".");
  if (typeof theme !== "string" || !theme.trim()) throw Error("Give the theme a label or omit it.");
  if (!object(colors)) throw Error("colors must be an object.");
  const fields = new Set(characters.flatMap((model) => Object.keys(model.colors)));
  for (const [key, hex] of Object.entries(colors)) {
    if (!fields.has(key)) throw Error("Unknown color: " + key);
    if (typeof hex !== "string" || !/^#[0-9a-f]{6}$/i.test(hex))
      throw Error("colors." + key + " must be #RRGGBB");
  }

  // Preserve the template's ID and joint options. The original palette is the
  // reference for tinting meshes that use several shades of a single color.
  const model = {
    ...base,
    name: name.trim(),
    nameEn: nameEn.trim(),
    shortName: spec.shortName?.trim(),
    shortNameEn: spec.shortNameEn?.trim(),
    theme: theme.trim(),
    colors: { ...base.colors, ...colors },
  };
  if (Object.keys(colors).some((key) => colors[key].toLowerCase() !== base.colors[key]?.toLowerCase())) {
    model.paletteBase = base.colors;
  }
  return `// The id binds the model to its sculpt and attachment points.
(function (F) {
  "use strict";
  const model = ${JSON.stringify(model, null, 2).replaceAll("\n", "\n  ")};
  F.characters = [model];
  F.selectCharacter = (id) => {
    if (id !== model.id) throw new RangeError("Unknown character: " + id);
    globalThis.FuwaCharacter = model;
    return model;
  };
  F.selectCharacter(model.id);
})((globalThis.Fuwa ||= {}));
`;
}

const original = readFileSync(join(src, "index.html"), "utf8");
const config = site ? readFileSync(join(src, "character.js"), "utf8") : singleCharacter(input);
// Keep one portrait as a badge. User-supplied labels stay in character.js and
// reach the page through textContent, never through a template interpolation.
const page = site ? original : original
  .replace(/<meta name="description"[^>]*>/, '<meta name="description" content="NesoMochi Cursor · 3D">')
  .replace(/<div id="characters"[^>]*>/, '<div id="characters" inert style="display:flex">');
const dest = resolve(out);
mkdirSync(dest); // Refuse existing destinations, including the source project.
for (const file of ["CREDITS.md", "LICENSE", "LICENSE-ASSETS.md"]) {
  copyFileSync(join(src, file), join(dest, file), constants.COPYFILE_EXCL);
}
if (site) copyFileSync(join(src, ".nojekyll"), join(dest, ".nojekyll"), constants.COPYFILE_EXCL);
mkdirSync(join(dest, "assets"));
for (const file of [
  "motion.js",
  "settings.js",
  "i18n.js",
  "controls.js",
  "gamepad.js",
  "keyboard.js",
  "follower.js",
  "companions.js",
  "plush.js",
  "paint.js",
  "play.js",
  "play.css",
]) {
  copyFileSync(join(src, "assets", file), join(dest, "assets", file), constants.COPYFILE_EXCL);
}
writeFileSync(join(dest, "character.js"), config, { flag: "wx" });
writeFileSync(join(dest, "index.html"), page, { flag: "wx" });
console.log(join(dest, "index.html"));
