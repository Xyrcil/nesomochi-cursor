NesoMochi Cursor 1.0.0 beta  |  Windows x64
简体中文  /  English below

开始使用
  提供两种安装方式：
  - 便携版（NesoMochiCursor-1.0.0-beta-Windows-x64.zip）：完整解压后双击 NesoMochiCursor.exe。
  - 安装版（NesoMochiCursor-1.0.0-beta-Setup-x64.exe）：默认安装到当前用户目录，无需管理员权限，自动创建开始菜单快捷方式与卸载入口。

  首次启动会打开主界面，大肥鱼会跟随系统指针。从顶部切换角色。点主界面的衣架图标「配饰」，或打开「设置 → 显示与跟随」，点按配饰名即可摘戴，选择会按角色保存。

  角色署名和许可见 NesoMochiCursor.exe 同一目录下的 CREDITS.md、LICENSE 和 LICENSE-ASSETS.md。

  用顶部的语言菜单选择「跟随系统」「简体中文」或 English。跟随系统时，中文 Windows 显示简体中文，其余语言显示英文。托盘菜单、角色名和主界面会一起切换。

  关闭主界面后，人偶会留在桌面。右键点击任务栏托盘里的 NesoMochi Cursor 图标，选择「打开主界面」即可返回。托盘的「角色」「人偶大小」「语言」子菜单分别用于更换角色、调整大小和切换语言，也可选择「减少动态效果」。开启实际键位显示时，菜单还会出现「关闭实际键位显示」。双击图标可暂停或继续。选择「退出 NesoMochi Cursor」可完全退出。

跟随与互动
  移动鼠标看转身，左键轻点，按住拖动触发抓握，双击欢呼。向前或向后滚动滚轮可以翻滚。主界面在前台时，指针移入窗口会暂时隐藏桌面上的人偶，移出后恢复。

  「主界面快捷键」默认开启。开启时，在「指针试玩」交替连按 6 和 7 三次（6 7 6 7 6 7），相邻点按间隔不超过 0.4 秒，可触发「67 摇摆」。在「设置 → 按键与表情」可设置单键或 Shift + R 等组合快捷键；动作快捷键仅在主界面生效。

  开启「开火车」后，领队带着队友沿指针的轨迹前进。领队先响应滚轮、点击、拖动和已启用的敲键反馈，队友每隔约 0.1 秒依次跟上。你可以调整队员顺序和间距。跨屏时，整支队伍移到指针所在的屏幕。固定人偶或使用「外设互动」时只显示一位人偶。若键盘设为固定位置，打字时会暂时只显示领队，停下后队伍恢复。

  开启「右手指针」后，人偶在跟随时用右手指向实际点击位置。主界面的试玩区可以隐藏箭头，Windows 桌面和其他应用仍保留系统光标。

  「设置 → 输入设备 → 自动识别手柄」默认开启。跟随鼠标、固定位置或开火车时，按下 XInput 手柄按钮或拨动摇杆，人偶会拿起手柄。松手后闲置 5 秒，人偶会收起手柄，恢复原来的跟随、队伍或固定位置。Windows 的 XInput 接口不提供手柄中央的 Guide 键。

  进入「外设互动」可持续显示手柄或键盘。手动选择手柄时，无需开启自动识别。可另行开启「自动收放手柄」，让人偶闲置 5 秒后收起手柄，仍留在「外设互动」。

  选择键盘时，程序暂停手柄检测。在其他应用打字时，开启「设置 → 输入设备 → 桌面敲键时出现」，人偶就会交替挥动双手敲键。再开启「显示实际键位」，模型上的对应键帽会随按键按下和松开。两个开关默认都关闭。

在桌面上调整位置
  在「设置 → 显示与跟随」中调整普通人偶的位置。在「设置 → 输入设备」中分别调整「键盘位置」和「手柄位置」，两者默认都在「指针旁」。

  选择「在桌面上调整」后，在指针所在屏幕拖动人偶，或点击要放置的位置。方向键微调，按住 Shift 再按方向键可加大步长。点「保存」或按 Enter 确认，点「取消」或按 Esc 放弃。切到其他应用或改变显示器配置也会退出定位。

  定位时桌面跟随和输入采样会暂停，退出后恢复之前的状态。正常使用时，人偶会让鼠标点击穿透。跨屏时会沿用相同的相对位置。

  保存普通人偶的位置会退出「外设互动」，改用「固定位置」。在托盘里勾选「跟随鼠标」即可恢复跟随。保存键盘或手柄的位置只影响对应设备。

输入与隐私
  程序读取鼠标位置、三个鼠标按键和滚轮，利用菜单状态和 I 形光标帮助人偶避让。程序不截图、不读取屏幕文字，也不添加开机启动项。

  只开启「桌面敲键时出现」时，程序只判断是否有键盘活动。按下和松开都可能触发动画，不读取具体按键。主界面的动作快捷键只在该窗口内生效。

  开启「显示实际键位」后，程序只在本机检查模型上 63 个键位当前是否按下。它不读取输入文字，不保存按键或输入顺序，也不把按键信息发送到网络。主界面在前台、人偶隐藏、手柄接管或托盘暂停时，键帽反馈会停止并清空。托盘暂停还会停止桌面输入采样。

  旁观者或录屏可能看见实际键位。输入密码等敏感信息前，请右键点击托盘图标，选择「关闭实际键位显示」。这会立即清空键帽，并保留匿名敲键动画。选择「暂停」可停止所有桌面反馈。

  左右 Win 键共用一个键帽，主键盘和小键盘回车也共用一个键帽。两帧之间完成的快速点按只触发匿名动作。部分键盘布局和重映射按键可能与模型键位不完全对应。

  全屏隐藏默认关闭。启用后，程序比较前台窗口的内容区域和当前屏幕边界。个别特殊窗口可能无法识别。

设置与启动
  在「设置 → 显示与跟随 → 刷新率上限」中调整桌面人偶的帧率。自动模式跟随指针所在屏幕的刷新率，最高 120 帧/秒。也可选 30、60、90、120、144、165 或 240 帧/秒。手动上限受当前屏幕刷新率限制，无法读取刷新率时按 60 Hz 计算。实际帧率还取决于显卡和渲染负载。

  停止操作后，人偶会先完成动作，再降低待机时的绘制频率。移动鼠标、操作手柄或触发已开启的敲键反馈可恢复跟随。在托盘手动暂停后，需要从托盘恢复。

  主界面和托盘共用 %LOCALAPPDATA%\FuwaCursor\settings.json。退出后删除这个文件即可重置。要完全移除，可在退出后删除程序目录和 %LOCALAPPDATA%\FuwaCursor（含 WebView2 缓存）。

  NesoMochiCursor.exe --background --character phoebe --size 128

  --background  本次直接在托盘运行。
  --character   指定角色 ID。可在同一目录的 character.js 中查看每位角色的 id。
  --size        尺寸为 44 至 240 的整数。
  --reduced-motion 或 --full-motion  调整动态效果。系统的减少动态效果偏好优先。
  角色、尺寸和动态效果参数会更新本地设置。

运行要求与自测
  需要 Windows 11 x64 或已安装 .NET Framework 4.8 的 Windows 10 x64，以及 Microsoft Edge WebView2 Runtime。可从文末的微软链接获取 Evergreen x64 运行时。便携包和安装程序均没有代码签名，可能触发 Windows SmartScreen 提醒；安装与运行都不需要管理员权限。

  解压或运行前，请先确认下载来自官方发布页，在 PowerShell 中核对下载文件与发布页 SHA256SUMS.txt 中的整包哈希：

    Get-FileHash NesoMochiCursor-1.0.0-beta-Windows-x64.zip -Algorithm SHA256
    Get-FileHash NesoMochiCursor-1.0.0-beta-Setup-x64.exe -Algorithm SHA256

  解压或安装后，也可在程序目录用以下命令复核可执行文件与包内 SHA256SUMS.txt（列出 NesoMochiCursor.exe 与 3 个 WebView2 DLL）：

    Get-FileHash NesoMochiCursor.exe -Algorithm SHA256

  校验不符或来源不可信时不要运行。包内校验表仅作解压后复核，本身不能证明下载来源。

  如果无法启用 WebGL 2，先退出程序，再双击 Software3D.cmd，或使用 --software 尝试 WARP 软件渲染。软件渲染更耗 CPU。

  双击 SelfTest.cmd 检查模拟输入、键帽映射、桌面定位、帧率调度、3D 渲染、隐藏主界面、语言切换和设置通信。自测使用临时浏览器目录，不读取或修改现有设置，也不采集真实输入。报告在 %TEMP%\FuwaCursor-self-test.txt。退出码 0 表示通过，2 表示 WebGL 2 不可用，1 表示出错，3 表示另一轮自测仍在运行。


English

Get started
  Two packages are provided:
  - Portable ZIP (NesoMochiCursor-1.0.0-beta-Windows-x64.zip): extract the entire folder and double-click NesoMochiCursor.exe.
  - Setup EXE (NesoMochiCursor-1.0.0-beta-Setup-x64.exe): installs per-user without administrator rights and adds Start Menu shortcuts and an uninstaller.

  The main window opens and Big Fish follows your pointer. Choose a character at the top. Select the Accessories hanger icon in the main window, or open Settings → Display, then select an accessory to put it on or take it off. Each character keeps its own accessories.

  For character credits and license terms, open CREDITS.md, LICENSE and LICENSE-ASSETS.md next to NesoMochiCursor.exe.

  Use the language menu at the top to choose System, 简体中文 or English. By default, a Chinese Windows display language selects Simplified Chinese. Other display languages select English. The main window, tray menu and character names switch together.

  Closing the main window leaves the companion on your desktop. Right-click the NesoMochi Cursor icon in the system tray and choose Open main window to return. Use the tray's Character, Size and Language submenus to change those settings; Reduce motion is also available. While actual keys are shown, Turn off actual keys appears in the menu. Double-click the icon to pause or resume. Choose Quit NesoMochi Cursor to exit.

Play
  Move the mouse to turn, left-click to tap, drag to grip, and double-click to cheer. Scroll the wheel in either direction to roll. While the main window is active, the desktop companion hides when your pointer enters the window and returns when it leaves.

  With Action shortcuts enabled (the default), alternate 6 and 7 three times in Play (6 7 6 7 6 7), with no more than 0.4 seconds between taps, to trigger Six Seven. In Settings → Shortcuts, bind an action to a single key or a combination such as Shift + R. Action shortcuts work only in the main window.

  In Train mode, teammates follow the leader along your pointer's path. The leader responds first to scrolling, clicks, drags and optional typing feedback. Each teammate follows about 0.1 seconds later. You can reorder the team and adjust spacing. The entire train moves to the display under your pointer. Pinning a companion or switching to Devices shows only the leader. A keyboard set to Fixed position also hides the other teammates temporarily while you type.

  Enable Right paw to point at the actual click position. You can hide the arrow in the main window's play area. The Windows desktop and other apps keep their usual pointer.

  Settings → Input → Detect gamepad is on by default. While your companion follows the pointer, stays in a fixed position or leads a train, press an XInput button or move a stick to bring out the controller. After five seconds without input, your companion returns to following, the train or its pinned position. XInput does not report the central Guide button.

  For a dedicated preview, open Devices and choose Gamepad or Keyboard. The gamepad preview works even with automatic detection off. Turn on Auto-hide gamepad to put the controller away after five seconds of inactivity without leaving Devices.

  Selecting Keyboard stops gamepad polling. Turn on Settings → Input → React to typing for alternating taps while you type in other apps. Also turn on Show actual keys to make the model's keycaps follow the keys you hold and release. Both options are off by default.

Position on desktop
  For the companion, open Settings → Display. For Keyboard position or Gamepad position, open Settings → Input. Both devices default to By pointer.

  Choose Position on desktop, then drag the companion or click a spot on the display under the pointer. Use the arrow keys for small adjustments or hold Shift for larger steps. Click Save or press Enter to confirm. Click Cancel or press Esc to discard. Switching apps or changing your display configuration also cancels the edit.

  Following and desktop input sampling pause while you edit. Both return to their previous state when you leave the editor. During normal use, clicks pass through the companion. The relative position stays the same across displays.

  Saving the companion's position exits Devices and selects Fixed position. Select Follow pointer in the tray menu to resume following. Saving a keyboard or gamepad position affects only that device.

Input and privacy
  The app uses the pointer position, three mouse buttons and the wheel. It checks menu state and the I-beam cursor to help keep the companion out of your way. It does not capture the screen, read on-screen text or add itself to Windows startup.

  With React to typing alone, the app checks only for keyboard activity. Presses and releases can both trigger taps. The app does not identify individual keys in this mode. Action shortcuts work only in the main window.

  With Show actual keys on, the app checks which of the model's 63 keys are currently down. It does this locally, without reading typed text, saving keystrokes or their order, or sending key data over the network. The display clears when the main window is active, the companion hides, the gamepad takes over or you pause from the tray. Pausing also stops desktop input sampling.

  People nearby or watching a screen recording may see the keys you press. Before entering passwords or other sensitive information, right-click the tray icon and select Turn off actual keys. This immediately clears the keycaps and keeps anonymous typing feedback. Choose Pause to stop all desktop reactions.

  Both Windows keys share a keycap. The main and numeric keypad Enter keys also share one. A quick tap between frames triggers an anonymous motion. Some layouts and remapped keys may differ from those shown.

  Fullscreen hiding is off by default. When enabled, the app compares the active window's content area with the display bounds. It may miss windows with unusual layouts.

Settings and startup
  Set the desktop frame rate in Settings → Display → Frame rate limit. Auto follows the display under the pointer, up to 120 fps. You can also select 30, 60, 90, 120, 144, 165 or 240 fps. A manual limit cannot exceed the display refresh rate. If Windows does not report a rate, the app assumes 60 Hz. Actual performance also depends on graphics hardware and rendering load.

  The companion finishes its motion before lowering the idle frame rate. Moving the mouse, using the controller or triggering enabled typing feedback wakes it. If you pause from the tray, resume there too.

  The main window and tray share %LOCALAPPDATA%\FuwaCursor\settings.json. Quit the app and delete this file to reset your settings. To remove the app and its WebView2 cache, quit and delete the extracted folder and %LOCALAPPDATA%\FuwaCursor.

  NesoMochiCursor.exe --background --character phoebe --size 128

  --background  Start in the tray for this session.
  --character   Use the character’s id from character.js in this folder.
  --size        Use an integer from 44 to 240.
  --reduced-motion or --full-motion  Change motion settings. Windows reduced motion takes priority.
  Character, size and motion options update your saved settings.

Requirements and diagnostics
  Use Windows 11 x64 or Windows 10 x64 with .NET Framework 4.8. Microsoft Edge WebView2 Runtime is required. Microsoft's Evergreen x64 installer is linked below. Both the portable ZIP and Setup EXE are unsigned and may trigger Windows SmartScreen; neither requires administrator rights.

  Before extracting or running, verify the download source and compare the downloaded file's SHA-256 against SHA256SUMS.txt on the official release page in PowerShell:

    Get-FileHash NesoMochiCursor-1.0.0-beta-Windows-x64.zip -Algorithm SHA256
    Get-FileHash NesoMochiCursor-1.0.0-beta-Setup-x64.exe -Algorithm SHA256

  After extracting or installing, you can also check NesoMochiCursor.exe against the packaged SHA256SUMS.txt (which covers the executable and the three WebView2 DLLs):

    Get-FileHash NesoMochiCursor.exe -Algorithm SHA256

  Do not run the download if the hash differs or the source is untrusted. A checksum bundled inside the download cannot prove its origin on its own.

  If WebGL 2 is unavailable, quit and double-click Software3D.cmd or start with --software to try WARP software rendering. This uses more CPU.

  Double-click SelfTest.cmd to check simulated input, keycap mapping, desktop positioning, frame pacing, 3D rendering, a hidden main window, language changes and settings communication. The test uses a temporary browser profile. It leaves saved settings untouched and does not sample real input. Read the report at %TEMP%\FuwaCursor-self-test.txt. Exit code 0 means success, 2 means WebGL 2 is unavailable, 1 indicates an error, and 3 means another test is running.


Microsoft Edge WebView2 Runtime
  https://developer.microsoft.com/microsoft-edge/webview2/#download
