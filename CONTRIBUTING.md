# 一起做一只趴趴 / Contributing

[简体中文](README.md) · [English](README.en.md) · [制作 Skill](SKILL.md) · [原作与署名 / Credits](CREDITS.md)

## 从一个想法开始

- **想看一个角色**　用「角色提案 / Character」Issue 写下名字、三处最像它的特征、希望保留的动作或配饰。附原作者和首发页链接即可。只分享自己有权公开的内容。
- **想补充署名**　选择「署名与出处 / Credits」Issue。请说明哪一版造型、作者做了哪一部分，并附上原帖或可靠存档。原设、表情改绘与转载可分别注明。
- **遇到异常**　用「问题反馈 / Bug」Issue 说明系统、输入方式、操作、预期和实际结果。截图前请裁掉无关窗口、文件路径或账号。
- **愿意改代码或翻译**　从一个小改动开始。提交 PR 时说明用户能看到的变化、做过哪些检查。视觉改动可以附一张小尺寸正面图和一张侧面图。

### 有立绘，怎么做成可动人偶

把整个项目目录作为 `nesomochi` 加载，保留脚本和资源。只试一次时，可以在项目内直接告诉 Codex「请按根目录 SKILL.md 执行」，再附上 [README 的提示词](README.md)。想在其他项目里复用，见下方的安装命令。也可以手动生成。

1. 把 [SKILL.md](SKILL.md) 中的栗子示例存成 `design.json`。在仓库根目录准备好 `build` 文件夹，用 Node.js 18+ 运行 `node scripts/create.mjs design.json build/chestnut`，再打开 `build/chestnut/index.html`。`chestnut` 需要是新目录。
2. 生成器先替换名字与配色。发型、耳朵、衣服与尾巴要对照立绘调整网格。主项目新增角色时，在 [character.js](character.js) 登记唯一 ID、中英文名、配色和配饰。名字较长时可附上 `shortName` 和 `shortNameEn`。在 [companions.js](assets/companions.js) 登记同一 ID 的造型函数。关节和表情在 [plush.js](assets/plush.js)，公用动作在 [motion.js](assets/motion.js)。
3. 在 [i18n.js](assets/i18n.js) 补充配饰、动作和手势的译文。保留 `{pet}` 等变量、动作 ID 与存储键。切换中英文，检查小尺寸、侧面、右手落点、摘戴、翻滚和抓握。加入多人项目时再试列车接力。
4. 在 [CREDITS.md](CREDITS.md) 写明原作者、原作链接、授权依据和修改内容。分别核对应用内使用、网页展示、生成网格的源代码、演示图和独立 GLB 的授权。尚未明确的范围请直接标注，先讨论再提交相应素材。原始设定图、外部模型包与本地测试记录请留在仓库外。

目前使用程序化网格与共用骨架。导出的单角色页面仍包含共用脚本中的其他造型实现。公开前需要检查实际分发文件，隐藏头像无法移除这些代码。

## Ways to help

- **Suggest a character.** Open a Character issue with a name, three recognizable features, a favorite gesture or accessory, and a link to the original artist. Share only material you have permission to publish.
- **Help credit an artist.** Choose the Credits issue form. Tell us which design and what contribution you mean. Link the original post or an archive and distinguish the artist from a reposter.
- **Report a bug.** Include the OS, input device, steps, expected result and actual behavior. Remove unrelated windows, paths and account details from screenshots.
- **Contribute code or translations.** Start small. Explain the visible change and how you checked it. Front and side views at cursor size help with visual changes.

### From an illustration to a moving companion

Keep the scripts and assets beside [SKILL.md](SKILL.md). For a one-off try, open the project in Codex and ask it to follow the root SKILL.md with the [English prompt](README.en.md). To reuse the Skill elsewhere, see the installation command below. You can also start manually.

1. Save the Chestnut example in the Skill as `design.json`. Create a `build` folder in the project root if needed. Run `node scripts/create.mjs design.json build/chestnut` with Node.js 18+ and open `build/chestnut/index.html`. Use a new output folder.
2. The generator changes labels and colors. Sculpt the hair, ears, outfit and optional tail to match the design. For a new project character, register a unique ID, `name`, `nameEn`, palette and accessories in [character.js](character.js). For long names, add `shortName` and `shortNameEn` for the compact character strip. Use the same ID for a sculpt in [companions.js](assets/companions.js). Reuse the rig and expressions in [plush.js](assets/plush.js) and the clips in [motion.js](assets/motion.js).
3. Translate new accessories, actions and gestures in [i18n.js](assets/i18n.js). Preserve placeholders like `{pet}`, IDs and storage keys. Test both languages, small sizes, side views, right-paw contact, accessories, grips and rolls. Check the relay in the full app.
4. Add the artist, first publication, permissions and changes to [CREDITS.md](CREDITS.md). Distinguish app use, web display, geometry source, preview images and standalone GLB files. Discuss unclear rights before submitting those assets. Keep source illustrations, third-party model packs and local logs outside the repository.

This project uses procedural meshes on a shared rig. The single-character demo still contains other shapes in shared scripts. Review the actual files before distribution. Hiding a portrait leaves the code intact.

## 在其他项目中使用 / Install for other projects

macOS 或 Linux 上使用 Codex 时，在这个仓库的根目录执行一次。命令只在目标不存在时创建目录链接。保留本仓库的位置，之后可用 `$nesomochi` 调用。Windows 也可以直接指定完整的 `SKILL.md` 路径。

For Codex on macOS or Linux, run this once in the project root. It links the whole project only if the destination is free. Keep the project in place and invoke `$nesomochi`. On Windows you can give Codex the full path to `SKILL.md`.

```sh
skills="${CODEX_HOME:-$HOME/.codex}/skills"
mkdir -p "$skills"
if [ ! -e "$skills/nesomochi" ] && [ ! -L "$skills/nesomochi" ]; then
  ln -s "$PWD" "$skills/nesomochi"
fi
```

## 本地开发 / Local development

从仓库根目录运行。网页直接打开 `index.html` 即可。以下命令仅在本机生成文件，不发布网站。

Run from the repository root. Open `index.html` for a local preview. The commands below only build local files.

| 用途 / Task | 命令 / Command | 要求 / Requirements |
| --- | --- | --- |
| 测试 / Tests | `node --test tests/*.test.cjs` | Node.js 18+ |
| 试玩站点 / Static site | `node scripts/create.mjs --site build/site-preview` | 已有 `build`，新子目录 / new folder in `build` |
| macOS | `./macos/build.sh` | Xcode Command Line Tools (outputs `.app` and `.dmg`) |
| [Windows x64](windows/README.txt) | `./windows/build.sh` | macOS, Linux or Windows Bash, .NET 8 SDK, curl, zip, unzip (optional Inno Setup 6 with `windows/installer.iss` for Setup `.exe`) |
| [Linux](linux/README.txt) | `./linux/build.sh [--deb]` | 见平台说明 / see the Linux build dependencies (`--deb` requires `dpkg-deb`) |

### 导出带动作的 GLB / Export an animated GLB

在 macOS 运行。换角色时一并替换两处 `deepseek`，并使用新的输出路径。导出的模型包含蒙皮、动作片段和独立配饰节点。播放「Six Seven」时，手腕上的 6 和 7 会交替举起，切换动作后自动收起。实时描线、气泡、键盘与手柄由应用绘制。

On macOS, replace both occurrences of `deepseek` with the same character ID and choose fresh paths. The export includes skinning, clips and accessory nodes. Play **Six Seven** to see the signs rise and fall with the wrists. Switching to another clip puts both signs away. Outlines, bubbles, the keyboard and the gamepad are rendered at runtime.

```sh
mkdir -p build
swift scripts/render.swift build/face.png --face deepseek
node scripts/export-plush.mjs build/face.png build/puppet.glb deepseek
```

### 制作动图 / Record GIFs

在 macOS 用项目内的渲染器录制。演示使用模拟轨迹、键位和手柄输入。位置编辑器在隔离的本地页面中录制，不读取个人设置或真实按键。输出路径需要空闲。

The macOS renderer uses synthetic pointer paths, key positions and controller input. The placement examples record the actual editor in a temporary local session. Choose unused file paths.

```sh
mkdir -p build
swift scripts/render.swift build/train.gif --train
swift scripts/render.swift build/chain.gif --chain
swift scripts/render.swift build/actions.gif --actions
swift scripts/render.swift build/sixseven.gif --sixseven
swift scripts/render.swift build/gamepad.gif --gamepad
swift scripts/render.swift build/keyboard.gif --keyboard
swift scripts/render.swift build/paw.gif --paw
swift scripts/render.swift build/studio.gif --studio
swift scripts/render.swift build/positions.gif --positions
swift scripts/render.swift build/placement.gif --placement
swift scripts/render.swift build/placement-en.gif --placement-en
swift scripts/render.swift build/desktop.gif --desktop
swift scripts/render.swift build/desktop-en.gif --desktop-en
```
