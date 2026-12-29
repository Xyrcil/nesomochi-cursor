const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const vm = require("node:vm");

const root = join(__dirname, "..");
const read = (dir, name) => readFileSync(join(dir, name), "utf8");

test("the static site and the Skill work offline with the same assets and credits", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "nesomochi-web-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  function generate(folder, design) {
    const dest = join(dir, folder);
    execFileSync(process.execPath, [join(root, "scripts/create.mjs"), design ? "-" : "--site", dest], {
      cwd: dir,
      input: JSON.stringify(design),
      stdio: "pipe",
    });
    const page = read(dest, "index.html");
    for (const [, file] of page.matchAll(/(?:href|src)="(assets\/[^"]+)"/g)) {
      assert.equal(read(dest, file), read(root, file), file);
    }
    for (const doc of ["CREDITS.md", "LICENSE", "LICENSE-ASSETS.md"]) {
      assert.equal(read(dest, doc), read(root, doc), doc);
    }
    const context = {};
    vm.runInNewContext(read(dest, "character.js"), context);
    vm.runInNewContext(read(dest, "assets/i18n.js"), context);
    return context.Fuwa;
  }

  const full = generate("site");
  assert.equal(read(join(dir, "site"), "index.html"), read(root, "index.html"));
  assert.equal(read(join(dir, "site"), ".nojekyll"), read(root, ".nojekyll"));
  const model = full.characters.find((c) => c.id === "gemini");
  const solo = generate("solo", {
    profile: model.id, name: "栗子", nameEn: "Chestnut", shortName: "栗", colors: { hair: "#a7604c" },
  });
  assert.equal(solo.characters.length, 1);
  const actor = solo.selectCharacter(model.id);
  assert.equal(actor.colors.hair, "#a7604c");
  assert.equal(actor.shortName, "栗");
  assert.equal(actor.shortNameEn, undefined);
  assert.equal(actor.paletteBase.hair, model.colors.hair);
  for (const [locale, name] of [["en", "Chestnut"], ["zh-CN", "栗子"]]) {
    solo.i18n.set(locale);
    assert.equal(solo.i18n.nameOf(actor), name);
  }
  assert.throws(() => generate("solo"), /EEXIST/);
  assert.match(read(join(dir, "solo"), "character.js"), /Chestnut/);
});
