# NesoMochi Cursor

**1.0.0 beta**　·　[简体中文](README.md) / English　·　[Meet the cast](preview/characters.png)　·　[Make a companion](CONTRIBUTING.md)

**[WebGL 2 browser demo](https://xyrcil.github.io/nesomochi-cursor/)** · **[Download 1.0.0 beta](https://github.com/Xyrcil/nesomochi-cursor/releases/tag/v1.0.0-beta.1)** · macOS 14+ (Apple silicon) / Windows x64 / Linux X11 & Hyprland · Offline desktop apps · Click-through

Bring a plush companion along for the ride, or invite your favorites to form a train. Draw a curve and watch the train follow your path. Flick the scroll wheel once and a wave of somersaults travels down the line.

![A train of plush companions moves from left to right, rolling one after another](preview/train.gif)

## Take it for a spin

**[Open the GitHub Pages demo →](https://xyrcil.github.io/nesomochi-cursor/)**　You’ll need a browser with WebGL 2. No desktop install required.

1. Pick a portrait in **Play**. Move quickly, then stop short. Watch the hair and tails catch up.
2. Open **Train**, turn it on and add companions in order. Use the arrows to change the leader and the slider to adjust spacing. Once the train settles, everyone turns to face the same way as the leader.
3. In **Studio**, drag to orbit, press Space to pause and step through frames with `←` and `→`. Compare eight views of the same pose or turn on the skeleton to see how the limbs move.

| Right paw · Follow the dot | Studio · See the rig in motion |
| --- | --- |
| ![White Dragon taps two targets with her right paw](preview/paw.gif) | ![Big Fish turns through a full circle, showing the head, limb and tail joints](preview/studio.gif) |

Choose System, 简体中文 or English in the top bar. The web demo and desktop apps store preferences separately on your device.

## Hold on to feet

In **Train**, turn on **Hold on to feet**. Each rider rests both hands on the feet ahead. They let go for tight turns and gestures. Click, drag or scroll to start a relay, with about a tenth of a second between riders. They join hands to feet again as they land. Turn it off to restore your previous spacing.

![AI companions release their grip, roll in turn and hold on again](preview/chain.gif)

## What can they do?

![Big Fish naps, White Dragon waves, Lady Claude grips, Gemini Cat gets dizzy and Qwen cheers](preview/actions.gif)

| In Play | What happens | Default keys in the main window |
| --- | --- | --- |
| Stop, move slowly, move quickly | Idle, walk, run | `1` `2` `3` |
| Left click, right click, hold and drag | Tap, wave, grip with both paws | `4` `5` `6` |
| Double or middle click, scroll | Cheer, roll | Space or `7`, `8` |
| Wiggle gently, shake quickly | Nuzzle, get dizzy | `9` `0` |
| Let the companion fall asleep after about 6, 8 and 14 seconds | Rest, think, nap | `-` `=` `[` |
| Move during a nap, type a letter | Wake, type | `]`, `A–Z` |
| Tap `67` three times | Alternate a 6 in one paw and a 7 in the other | `6 7 6 7 6 7` |

**Try Six Seven.** With **Action shortcuts** enabled (the default), alternate 6 and 7 in Play with no more than 0.4 seconds between taps. The last 7 starts an eight-beat dance. Holding a key counts once. Select **Six Seven** in the action strip for a loop, or tap the on-screen keys in **Devices → Keyboard**. With reduced motion enabled, the companion holds both signs still.

![Big Fish lifts a blue 6 and a coral 7 in turn after six quick taps](preview/sixseven.gif)

- **Pick your shortcuts.** In **Settings → Shortcuts**, select a binding and press a key or a combination such as `Shift + R`. If another action already uses that shortcut, the two actions swap bindings. Backspace clears the binding, Esc cancels, and **Reset this key** restores the selected action’s default.
- **Choose a reaction.** Pick an expression for each action on the same tab. Change the left, right, middle and double-click actions in **Input**.
- **Point with a paw.** In **Display**, enable **Right paw**. The small dot marks the click target. It’s on your left when the character faces you. You can hide the arrow in Play.
- **Tune the frame rate.** Choose **Settings → Display → Frame rate limit** to follow the display up to 120 FPS or choose a cap from 30 to 240 FPS. The frame rate drops at rest and rises again on input. Actual frame rates depend on your display, browser and available processing power.
- **Keep the page readable.** Adjust size and opacity, pin your companion anywhere, hide on idle or fullscreen, or avoid text and menus. Pinning your companion or opening Devices pauses the train. Following the pointer again restores the lineup.

## Pick up a gamepad or type along

| Move a stick | Tap the keys |
| --- | --- |
| ![Gemini Cat picks up the controller, moves the sticks and puts it away](preview/gamepad.gif) | ![Lady Claude types F, U, W, A, presses two keys together, then tries the arrows and Enter](preview/keyboard.gif) |

**Just press a button.** While following, pinned or in a train, press a gamepad button or move a stick. Your companion picks up a controller. Just plugging one in leaves the train alone. After five seconds without input, your previous setup returns. To turn this off, go to **Settings → Input → Detect gamepad**.

**Try the keyboard.** Type a letter in Play, or open **Devices → Keyboard**. Hold `W` and press Space. One paw stays on `W` while the other taps the spacebar. Key labels show modifiers first. If you hold more than three keys, `+N` counts the remaining keys. Try clicking the on-screen keys too. You see physical key positions, even when an input method composes a word or character.

**No controller handy?** In **Devices → Gamepad**, drag the virtual sticks or use `WASD` and `IJKL`. Press `Z X C V` for A, B, X and Y. In this manual preview, **Auto-hide gamepad** puts the prop away after five seconds while keeping the preview open.

## Place your companion on the desktop

In the desktop app, go to **Settings → Display → Position** and select **Position on desktop**. Drag your companion or click a spot. Use the arrow keys for small adjustments, or hold `Shift` for steps ten times as large. Press Enter to save. Press Esc or switch apps to cancel. Once you leave the editor, clicks pass through the companion again.

![Dragging Big Fish across a simulated desktop while the toolbar shows the new position](preview/desktop-en.gif)

### Choose a spot for each device

Both devices start **By pointer**. To keep the keyboard in one spot, open **Settings → Input**, set **Keyboard position** to **Fixed** and leave **Gamepad position** on **By pointer**. Both cursors follow the same path: the gamepad companion follows the pointer on the left, while the keyboard companion stays put on the right.

![Gemini Cat follows the pointer with a controller on the left. Lady Claude types in one spot on the right.](preview/positions.gif)

In **Input**, each device has its own **Position on desktop** button. The browser and desktop versions both have a map where you can drag, click or pick one of nine alignment points. When both devices are fixed, a dashed marker shows the other device. Switching to **By pointer** keeps the saved spot. A fixed keyboard pauses the train while you type. The train returns when you stop.

![Dragging Lady Claude in the keyboard position preview](preview/placement-en.gif)

**Devices** opens with a close-up. Select **Position** to adjust where the current device appears. For a fixed device, **Show position** lets you check the actual size and drag the companion. **Reset view** only changes the viewing angle.

## Typing in other apps

Both switches in **Settings → Input** are off by default.

- **React to typing** animates alternating taps in time with your typing. It does not show specific keys.
- **Show actual keys** requires the first switch. The companion holds and releases the corresponding keycaps. Current switch states are processed locally. The app saves no typed text or keystroke history. To trigger Six Seven in another app, turn on both switches and tap the top number row while your companion is visible. If a tap goes undetected, try the sequence again.

On macOS, select **Open Input Monitoring**, allow the app, then reopen it. Windows and native X11 desktops also support key labels. Hyprland does not support cross-app typing. Both Command or Windows keys share a keycap, as do Enter and Numpad Enter. When a quick tap falls between samples, the companion can still move a paw without guessing which key you pressed.

> [!TIP]
> **Hide key labels before typing passwords, streaming or sharing your screen.** Select **Hide keys** in the main window, or turn off actual keys from the menu bar or tray. Your companion can still tap along.

## Meet the cast

In Play, select the hanger icon for **Accessories**. Take off Phoebe’s hat, then switch to another companion. Each character remembers their outfit. You can also change accessories in **Settings → Display**.

| Companions | How to spot them |
| --- | --- |
| Big Fish and White Dragon | Fin ears and a whale tail, or two horns and a pair of dragon wings. Look from the side. |
| Lady Claude and Gemini Cat | An orange flower and a book for Claude. Mismatched eyes and a star clip for Gemini. |
| GLM and Grok | Black hair, white lace and a blue pendant, or blond twin tails, a crown and bat wings. |
| Kimi and Qwen | Silver hair, a crescent and a night-sky cape, or a blue side braid and a folding fan. |
| Phrolova, Phoebe and Zani | Look for a red spider lily, a wide blue-and-white hat and a pair of swept-back horns. |
| Penguin Endmin and doro | Short bangs under a penguin hood, or pink buns on a little white ball with tiny legs. |

## Desktop builds and tested environments

Close the main window and the companion stays on your desktop. Clicks pass through to the app underneath. Reopen, pause or quit from the menu bar or system tray. Download packages from [Releases](https://github.com/Xyrcil/nesomochi-cursor/releases/tag/v1.0.0-beta.1) and verify each archive against `SHA256SUMS.txt` before extracting or running.

| Platform | Packages and getting started | Tested environments |
| --- | --- | --- |
| Browser (WebGL 2) | GitHub Pages demo or open `index.html` locally | macOS WebKit preview; `Node 22 / 24` passing all 54 automated tests (including static-site export) |
| [macOS 14+ · Apple silicon](macos/README.txt) | `.dmg` disk image (drag into Applications), or build locally with `./macos/build.sh` | Apple silicon (`arm64`), `macOS 27.0 (26A428)`, `Xcode 26.6`: hidden-window self-test, dual-display placement save/cancel and menu switching. Ad-hoc signed only; not notarized |
| [Windows x64](windows/README.txt) | Portable `.zip` (`NesoMochiCursor.exe`) or non-admin `Setup-x64.exe` installer; requires .NET Framework 4.8 and Edge WebView2 | Offline `Windows 11 x64` VM with default and `--software` (WARP) rendering, placement messages and XInput mapping. Unsigned; Windows 10 untested |
| [Linux x64](linux/README.txt) | `.deb` (auto-installs dependencies on Debian/Ubuntu) or `.tar.gz` (includes `src/` and `./install.sh --build`); composited X11 or Hyprland | Isolated X11 drag/save/cancel/click-through; KWin offscreen rendering with simulated Hyprland coordinates. Built for `GLIBC 2.34+` / `WebKitGTK 4.1 ≥ 2.40`; real Hyprland desktop pending |

All three desktop self-tests cover rendering, train relays, hand-to-foot chains, right-paw targeting, simulated key presses, Six Seven, device positioning and automatic controller pickup. Initial testing with a physical controller succeeded. Reports on additional controller models and platforms are welcome via Issues. Automated tests used simulated input, including a virtual SDL controller on Linux. The offscreen Linux test does not imply general Wayland support.

**Input and privacy**　Action shortcuts work inside the main window. The web demo responds only to input on its own page. Cross-app keycap display requires a separate opt-in on the desktop. Text and menu avoidance uses system cursor or UI state. It never takes screenshots or reads the text. Some apps may lack these signals. macOS, Windows and Hyprland keep the system cursor outside Play. Native X11 can temporarily hide the arrow with XFixes 4.

## Make a companion

Start with an original illustration or a description. Load this project as the [nesomochi Skill](SKILL.md) and try this prompt.

> Use $nesomochi to make a cat-eared plush named Chestnut (栗子) with chestnut hair, green eyes, a removable leaf clip on the left and no tail. Make an offline preview in English and Simplified Chinese. Check turns, grips and rolls.

The [contribution guide](CONTRIBUTING.md) explains how to suggest a character, translate the UI, contribute a sculpt or build the apps.

## Roadmap

- **Available now**　English and Simplified Chinese, train relays, hand-to-foot chains, frame rate controls, right-paw targeting, removable accessories, gamepad detection, physical key mapping, keyboard shortcuts with modifiers and desktop placement.
- **Next up**　Refine how long hair and hat brims meet the ground during rolls. Give each character more distinctive grips and expressions. Test more controller models, Windows 10 and a live Hyprland desktop.
- **Planned**　Stretches, hair adjustments and interactions between teammates, with individual idle animations.
- **Exploring**　A desktop pet that walks around and perches on windows, plus short mini-games.

## Thanks to the artists

- **Pointer interactions**　[Bitan Paul](https://x.com/bitan_builds/status/2136065279038029899) came up with the Cat cursor concept. [Cat Cursor](https://cat-cursor-xi.vercel.app/) and [brocketdesign/cat-cursor](https://github.com/brocketdesign/cat-cursor) inspired the movement and timing.
- **Big Fish and the AI companions**　[上善无形](https://space.bilibili.com/4456176) created the whale girl. [ZipZipPipe](https://www.bilibili.com/video/BV1tE9XBbErS/) designed her maid outfit and the other AI characters. [木子恶魔](https://space.bilibili.com/95816706)’s 3D interpretation informed the hair and expressions.
- **Penguin Endmin and doro**　The yellow-beaked costume draws on [贱兔死顺盖](https://www.bilibili.com/opus/1176910056622391313)’s fan design. [댕댕댕](https://web.archive.org/web/20220612115342/https://arca.live/e/8249) drew the white four-legged body behind doro. [수어리해변야스마렵다](https://web.archive.org/web/20230807091825/https://arca.live/e/32606) released an early Dorothy sticker set.
- **Wuthering Waves fan art**　Thanks to [赤鬼 / akaoni](https://www.youtube.com/watch?v=sQxr298C9FU&t=56s) for Phrolova’s sleepy face, [miratsu](https://www.bilibili.com/opus/1162219112421654550) and [Binci](https://arca.live/b/breaking/122003526) for Phoebe’s sticker lineage, and [@大傻椿真不傻](https://www.bilibili.com/video/BV1Vte8zLE9d/) for horse-headed Zani.

This is an unofficial fan project. General program code is licensed under the [MIT License](LICENSE); character and visual asset terms are in [LICENSE-ASSETS.md](LICENSE-ASSETS.md). The Big Fish adaptation follows [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). See [full credits, usage notes and corrections](CREDITS.md).
