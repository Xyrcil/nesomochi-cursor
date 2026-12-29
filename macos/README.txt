NesoMochi Cursor 1.0.0 beta  |  macOS 14+ · Apple 芯片 / Apple silicon
简体中文  /  English below

安装与首次打开
  下载后先在终端运行以下命令，将结果与发布页的 SHA256SUMS.txt 对照：

    shasum -a 256 NesoMochiCursor-1.0.0-beta-macOS-arm64.dmg

  确认校验一致后，双击打开 .dmg 镜像，将 NesoMochi Cursor.app 拖入「应用程序（Applications）」。

  此测试版仅作本地 ad-hoc 签名、未经 Apple 公证。在 macOS 15（Sequoia）及更新系统上，右键菜单不再提供「打开」覆盖，系统会拦截首次启动：
  1. 双击 NesoMochi Cursor.app，看到拦截提示后点「取消」或「完成」。
  2. 前往「系统设置 → 隐私与安全性」，在底部安全区域点击「仍要打开」并验证密码。
  3. 若系统直接提示「已损坏」且未在隐私与安全性中出现「仍要打开」按钮，这通常是未公证 ad-hoc 签名叠加浏览器下载隔离属性所致。请先重新确认下载来自官方发布页且上方 SHA-256 完全匹配；仅在确认来源可信后，可选择：
     - 方案 A（推荐，零 Gatekeeper 拦截）：从源码仓库运行 ./macos/build.sh 本机编译（需 Xcode Command Line Tools）；
     - 方案 B（手动移除隔离标记）：在终端执行

       xattr -dr com.apple.quarantine "/Applications/NesoMochi Cursor.app"

     此命令只移除下载隔离标记，不会修复真正损坏的文件；校验不符时切勿运行。

使用与隐私
  点击菜单栏图标可打开主界面、暂停或继续、更换角色与退出。开启「显示实际键位」时，菜单提供「关闭实际键位显示」：点击后立即清空键帽，保留匿名敲键动画。输入密码、直播或共享屏幕前请关闭实际键位显示。

  如需跨应用敲键反馈：
  - 仅开启「设置 → 输入设备 → 桌面敲键时出现」时，人偶只随敲击节奏响应，不需要额外开启「输入监控」授权。
  - 若需要同步具体键帽，请继续开启「显示实际键位」（默认关闭）。若尚未授权，设置页会出现「打开输入监控设置」按钮；点按并在「系统设置 → 隐私与安全性 → 输入监控」允许 NesoMochi Cursor，然后重新打开应用。

  设置保存在 ~/Library/Application Support/NesoMochi Cursor/settings.json。角色署名与许可见 CREDITS.md、LICENSE 和 LICENSE-ASSETS.md。

English

Install and first launch
  First run this in Terminal and compare the result with SHA256SUMS.txt on the release page:

    shasum -a 256 NesoMochiCursor-1.0.0-beta-macOS-arm64.dmg

  Once the checksum matches, open the .dmg disk image and drag NesoMochi Cursor.app into Applications.

  This beta is locally ad-hoc signed and not notarized by Apple. Starting with macOS 15 (Sequoia), Control-click → Open no longer overrides Gatekeeper, so macOS will block the first launch:
  1. Double-click NesoMochi Cursor.app and dismiss the Gatekeeper alert.
  2. Open System Settings → Privacy & Security, scroll to the Security section, click Open Anyway, and confirm.
  3. On macOS 15+, an unnotarized ad-hoc app carrying the browser quarantine flag may show an "is damaged" alert without an Open Anyway button. First confirm that the file came from the official release page and its SHA-256 matches. Only if you trust the verified download, choose one of:
     - Option A (recommended, no Gatekeeper prompt): build locally from source with ./macos/build.sh (requires Xcode Command Line Tools).
     - Option B (clear quarantine flag): run in Terminal:

       xattr -dr com.apple.quarantine "/Applications/NesoMochi Cursor.app"

     This removes the download quarantine marker; it does not repair a genuinely corrupted file. Never run a download whose hash does not match.

Use and privacy
  Use the menu bar icon to open the main window, pause or resume, change characters or quit. When Show actual keys is enabled, select Turn off actual keys in the menu to clear the keycaps immediately while keeping anonymous typing animation. Turn it off before entering passwords, streaming or sharing your screen.

  For cross-app keyboard interaction:
  - Turning on Settings → Input → React to typing alone animates typing rhythm without requiring Input Monitoring permission.
  - To mirror held keycaps, also enable Show actual keys (off by default). When permission is missing, an Open Input Monitoring button appears in Settings. Allow NesoMochi Cursor under System Settings → Privacy & Security → Input Monitoring, then reopen the app.

  Settings are stored at ~/Library/Application Support/NesoMochi Cursor/settings.json. See CREDITS.md, LICENSE and LICENSE-ASSETS.md for character credits and license terms.
