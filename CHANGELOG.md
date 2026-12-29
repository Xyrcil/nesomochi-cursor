# 更新日志 / Changelog

## 1.0.0-beta

### 简体中文

- 首个测试版：中英界面、3D 指针跟随、动作与表情、列车接力和搭脚、桌面定位、可拆配饰，以及键盘和手柄互动。
- 多格式分发：macOS Apple 芯片 `.dmg` 镜像、Windows x64 便携 `.zip` 与免管理员 `.exe` 安装器、Linux x64 `.deb` 与通用 `.tar.gz`（含源码自编支持）。
- 已有本地验证：macOS 27.0（Apple 芯片）WebKit 试玩与隐藏窗口自测；Windows 11 x64 断网虚拟机的默认及 `--software` 渲染自测；隔离 X11 定位与点击穿透、KWin 离屏渲染及模拟 Hyprland 坐标。实体手柄已初步测试；Windows 10 与真实 Hyprland 桌面仍待验证。详见 [README.md](README.md)。
- 解压或运行前，请先核对发布页 `SHA256SUMS.txt` 中的整包校验值。macOS 应用仅本地签名、未公证，请按 [macOS 说明](macos/README.txt) 首次打开；Windows 安装器与便携版未签名，可能触发 SmartScreen，请按 [Windows 说明](windows/README.txt) 操作。

### English

- First beta: bilingual UI, 3D pointer following, actions and expressions, train relays and hand-to-foot chains, desktop placement, removable accessories, and keyboard and gamepad interaction.
- Multi-format packaging: macOS Apple silicon `.dmg`, Windows x64 portable `.zip` and non-admin Setup `.exe`, and Linux x64 `.deb` plus `.tar.gz` (with local source rebuild support).
- Local validation so far: macOS 27.0 (Apple silicon) WebKit preview and hidden-window self-test; offline Windows 11 x64 VM self-tests with default and `--software` rendering; isolated X11 placement and click-through, plus KWin offscreen rendering and simulated Hyprland coordinates. A physical controller received initial testing; Windows 10 and a real Hyprland desktop remain untested. See [README.en.md](README.en.md).
- Verify the archive hash against `SHA256SUMS.txt` on the release page before extracting or running. The macOS build is ad-hoc signed without notarization (see [macOS guide](macos/README.txt)); Windows builds are unsigned and may trigger SmartScreen (see [Windows guide](windows/README.txt)).
