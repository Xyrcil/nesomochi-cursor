NesoMochi Cursor · Linux x64 · 1.0.0 beta
nesomochi-cursor_1.0.0-beta.1_amd64.deb  /  NesoMochiCursor-1.0.0-beta-Linux-x64.tar.gz

简体中文　·　English guide below

角色署名与许可请见顶层的 CREDITS.md、LICENSE 和 LICENSE-ASSETS.md。使用 .deb 安装后位于 /usr/share/doc/nesomochi-cursor/，使用 .tar.gz 的 ./install.sh 安装后位于 ~/.local/share/fuwa-cursor/。

下载后请先核对发布页 SHA256SUMS.txt 中的整包 SHA-256。Debian / Ubuntu / Linux Mint 推荐直接安装 .deb（自动处理运行依赖）：

    sudo apt install ./nesomochi-cursor_1.0.0-beta.1_amd64.deb
    fuwa-cursor --doctor
    fuwa-cursor

启动

需要已登录的 Hyprland 桌面或启用了合成器的原生 X11 桌面，以及 WebGL 2。解压后在图形终端中运行，无需 sudo。

    ./fuwa-cursor --doctor
    ./fuwa-cursor --self-test
    ./fuwa-cursor

第一条命令检查依赖和显示环境。第二条在离屏窗口中检查主界面、3D 绘制和模拟输入，不读写人偶设置。退出码 0 表示通过，2 表示缺少 WebGL 2。

默认打开主界面。鼠标进入前台主窗口时，桌面人偶会暂时让位给预览。关窗后人偶继续跟随，重新运行命令或点击托盘中的「打开主界面」即可返回。加 --background 可以直接在后台启动。

语言与角色

主界面和托盘中的「语言」菜单可选「跟随系统」、简体中文或 English。系统界面语言以 zh 开头时显示中文，其余显示英文。--language 单独使用时打印实际语言，加上选项后保存偏好。主界面、托盘和命令行共用设置。托盘的「角色」「人偶大小」「语言」子菜单分别用于切换角色、调整大小和切换语言；开启实际键位显示时，菜单还会出现「关闭实际键位显示」。

可在主界面或托盘切换人偶。点主界面的衣架图标「配饰」，或打开「设置 → 显示与跟随」，点按配饰名称即可摘下或戴上。每位人偶单独记住自己的搭配。角色 ID 和命令行示例见文末。

桌面帧率默认跟随鼠标所在屏幕，自动模式最高 120 fps。也可将上限设为 30、60、90、120、144、165 或 240 fps。手动上限受屏幕刷新率限制，系统未报告刷新率时按 60 Hz 处理。长队伍或高分辨率屏幕上如有卡顿，可以先试 60 或 30 fps。

停止操作或切换动作后，人偶会继续流畅过渡约 1.5 秒。静止后单个人偶最多约 30 fps、列车约 15 fps、睡眠约 10 fps。降频时仍检查输入，移动鼠标即可唤醒。暂停会停止桌面动画和输入检测。

桌面定位

人偶、键盘和手柄可分别定位。进入设置中的位置选择器，点击「在桌面上调整」，主窗口会暂时让位。可直接在指针所在屏幕上拖动人偶或点按目标位置，用方向键逐像素微调，按住 Shift 时每次移动 10 px。点「保存」或按 Enter 确认。点「取消」、按 Esc 或切换到其他应用都会放弃修改。

保存人偶位置会切换为固定位置并退出外设互动。保存键盘或手柄位置只固定所选设备。要让人偶重新跟随，可在托盘勾选「跟随鼠标」。Hyprland 需要第 4 版或更高版本的 Layer Shell 协议，点按编辑区后可用键盘操作。若桌面定位不可用，可在设置内的小地图调整。

动作与队伍

• 按住鼠标拖动时，人偶会做出「抓握」动作。开启「右手指针」后，右手的小圆点标记实际点击位置。
• 「主界面快捷键」默认开启。开启时，在「指针试玩」交替连按 6 和 7 三次（6 7 6 7 6 7），相邻点按间隔不超过 0.4 秒，可触发「67 摇摆」。「设置 → 按键与表情」可设置单键或 Shift + R 等组合快捷键；动作快捷键仅在主界面生效。
• 点击「开火车」开启列车跟随。点头像增减队员，用左右箭头调整顺序，拖动滑块改变间距。队伍沿指针轨迹移动，跟随鼠标切换显示器。
• 滚动滚轮、点击或拖动鼠标时，领队先做动作，后面的队员每隔约 0.1 秒依次跟上。支持键盘反应的桌面开启「桌面敲键时出现」后，敲键动作也会接力。固定位置和外设互动只显示单个人偶。
• 「设置 → 输入设备 → 自动识别手柄」默认开启。跟随鼠标、固定位置或开火车时，按下实体手柄按键或拨动摇杆，人偶就会拿起手柄。持续按住也算操作，松开后闲置 5 秒会恢复原来的跟随、列车或固定位置。
• 手动进入「外设互动」可选择手柄或键盘，保持单人预览。手动预览时还可开启「自动收放手柄」，闲置 5 秒收起手柄并保留外设互动。选择键盘会停用实体手柄检测。若要让键盘响应桌面上的敲键活动，仍需在支持的桌面上单独开启「桌面敲键时出现」。
• 「键盘位置」和「手柄位置」可以分别设置。两者默认都在「指针旁」，改为「固定位置」后可为它们选择不同的屏幕位置。
• 程序通过 SDL2 使用首个可识别的标准手柄，未连接时最多每秒查找一次。暂停跟随或退出时会释放输入设备。要停用自动检测，请关闭「自动识别手柄」并退出手动手柄预览。

输入与隐私

日常跟随时，桌面层不拦截点击或抢占键盘焦点。程序不读取屏幕文字、不录屏，不申请额外设备权限。键盘反应、外设互动和全屏隐藏默认关闭。

• 在支持的 X11 桌面上，开启「设置 → 输入设备 → 桌面敲键时出现」后，人偶会根据键盘空闲计时器模拟敲键，不显示实际键位。
• 另行开启「显示实际键位」后，在其他应用中按住的键也会映射到人偶键盘上。它按物理位置显示，切换输入法不会改变键帽。仅在本地人偶可见并可展示键盘时检查当前按下的键，不订阅按键事件，不获取输入文字，不记录或上传键序。暂停、切换设备或隐藏人偶会清空显示。左右 Win 键共用一个键帽，主键盘回车和小键盘回车也会合并。短到落在两帧之间的敲击只触发匿名动作。
• 「显示实际键位」默认关闭。开启时，旁观者或看直播的人也可能看出你按了哪些键，密码框也不例外。输入敏感内容前，可在托盘点击「关闭实际键位显示」立即清空键帽并切回匿名动作，也可以暂停跟随。
• X11 通过 XInput2 获取鼠标按键和滚轮，用 XFixes 文本光标名称避让编辑位置。全屏隐藏依赖窗口管理器提供活动窗口和全屏状态。
• 默认保留系统指针。支持 XFixes 4 的 X11 桌面可在「右手指针」下选择「隐藏系统箭头」。程序只在确认普通箭头、常规应用窗口和可见右手后临时隐藏箭头。遇到文本、菜单、全屏、暂停或绘制中断时恢复。
• Hyprland 读取当前会话的指针坐标，按需检查活动工作区的全屏标记。它保留系统箭头，不支持全局敲键反应。已有设备权限允许时只处理三个鼠标键和滚轮。触摸板轻点和远程虚拟点击可能无效。
• --status 显示 motion-only 时只能跟随位置。--motion-only 关闭鼠标按键和滚轮，--mouse 恢复。--reduced-motion 减少动态效果，--full-motion 恢复并遵循系统动画偏好。

安装与远程测试

运行 ./install.sh 安装到当前用户的 XDG 数据目录，默认是 ~/.local/share。可从应用菜单或 ~/.local/bin/fuwa-cursor 启动。退出后在解压目录运行 ./install.sh --uninstall 卸载。个人设置保留在 XDG 配置目录，默认是 ~/.config/fuwa-cursor/settings.json。

通过 SSH 将 --hyprland 放在最前面，用 Python 3 和 hyprctl 定位本用户唯一的 Hyprland 会话。可先运行 ./fuwa-cursor --hyprland --self-test，再用 ./fuwa-cursor --hyprland --background 在目标桌面显示人偶。若有多个会话，请从目标桌面的终端运行。纯终端、XWayland 和其他 Wayland 合成器暂不支持全局跟随。

English

See CREDITS.md, LICENSE and LICENSE-ASSETS.md at the top of the package for character credits and license terms (under /usr/share/doc/nesomochi-cursor/ for .deb installs, or ~/.local/share/fuwa-cursor/ for ./install.sh).

Verify the archive SHA-256 against SHA256SUMS.txt on the release page first. On Debian, Ubuntu and Linux Mint, the .deb package installs runtime dependencies automatically:

    sudo apt install ./nesomochi-cursor_1.0.0-beta.1_amd64.deb
    fuwa-cursor --doctor
    fuwa-cursor

Start the app

Use a logged-in Hyprland desktop or a native X11 session with compositing and WebGL 2. Extract the archive and run these commands from a desktop terminal as your regular user.

    ./fuwa-cursor --doctor
    ./fuwa-cursor --self-test
    ./fuwa-cursor

The first command checks the libraries and display. The second checks the main window, 3D rendering and simulated input offscreen without reading or writing your preferences. Exit code 0 means success. Code 2 means WebGL 2 is unavailable.

The main window opens by default. The desktop companion steps aside when the pointer enters the active preview. Close the window to keep the companion running, then launch the command again or choose Open Main Window in the tray to return. Use --background to start with the window closed.

Language and characters

Choose System, 简体中文 or English in the main window, or use Language in the tray. System selects Chinese for UI locales beginning with zh and English for all others. Run --language alone to print the active language or pass a value to save it. The main window, tray and command line share the same preferences. Use the tray's Character, Size and Language submenus to change those settings. While actual keys are shown, Turn off actual keys appears in the menu.

Pick a character in the main window or tray. Select the Accessories hanger icon in the main window, or open Settings → Display, then click an accessory to take it off or put it back on. The app remembers each character’s choices. See the IDs and commands below.

The desktop frame rate follows the display under the pointer, up to 120 fps in Auto. You can set a cap of 30, 60, 90, 120, 144, 165 or 240 fps. The display refresh rate also limits the target. If the system reports no refresh rate, the app assumes 60 Hz. Try 60 or 30 fps if long trains or large displays cause stuttering.

After input stops or an action changes, the companion keeps the active frame rate for about 1.5 seconds. Once still, a single companion runs at up to 30 fps, a train at 15 fps and sleeping companions at 10 fps. Input checks continue so a small movement can wake them. Pausing stops desktop animation and input detection.

Position on desktop

The companion, keyboard and gamepad each have their own position. Select Position on desktop in the placement controls. The main window steps aside so you can drag the companion or click a spot on the screen under your pointer. Use the arrow keys to move 1 px at a time, or hold Shift to move 10 px. Choose Save or press Enter. Cancel, Esc or switching to another app discards the change.

Saving the companion’s position pins it and exits Devices. Saving a keyboard or gamepad position pins only that device. Choose Follow pointer in the tray to resume following. Hyprland requires Layer Shell protocol version 4 or later. Click the editor to use the keyboard. If desktop positioning is unavailable, use the map in Settings.

Actions and trains

• Hold the mouse button and drag to trigger Grip. Enable Right paw to mark the exact click point with the dot on the character’s right hand.
• With Action shortcuts enabled (the default), alternate 6 and 7 three times in Play (6 7 6 7 6 7), with no more than 0.4 seconds between taps, to trigger Six Seven. In Settings → Shortcuts, bind an action to a single key or a combination such as Shift + R. Action shortcuts work only in the main window.
• Open Train to start a line of companions. Click portraits to add or remove members, use the arrows to reorder them and adjust the slider to set the gap. The train follows your pointer across monitors.
• On a click, drag or scroll, the leader acts first and each companion follows about 0.1 seconds later. React to typing adds the same effect on supported desktops. Pinning and Devices mode show one companion.
• Settings → Input → Detect gamepad is on by default. While following, pinned or leading a train, press a controller button or move a stick to have the companion pick up the gamepad. Holding a button keeps it active. After five idle seconds the companion resumes its previous train, pointer path or pinned position.
• Open Devices to preview a controller or keyboard with one companion. The optional Auto-hide gamepad setting stows the controller after five idle seconds and keeps Devices mode open. Choosing the keyboard stops physical controller detection. To respond to typing in other apps, enable React to typing on a supported desktop.
• Keyboard position and Gamepad position both default to By pointer. Choose Fixed for either device to give it a separate spot on the screen.
• SDL2 selects the first recognized standard controller. With none connected, the app checks at most once per second. Pausing or quitting releases input devices. To disable automatic polling, turn off Detect gamepad and leave the manual controller preview.

Input and privacy

During normal use the desktop layer passes clicks through and leaves keyboard focus with your apps. The companion does not read screen text, record the screen or request extra device permissions. Typing reactions, Devices mode and fullscreen hiding are off by default.

• On supported X11 desktops, Settings → Input → React to typing uses the keyboard idle timer to animate typing without showing which keys you pressed.
• Also enable Show actual keys to mirror keys held in other apps. The keycaps match physical positions, even if you switch input languages. The app checks the current state only while the companion is visible and can show the keyboard. It does not subscribe to key events, read typed text, or record or send key sequences. Pausing, switching devices or hiding the companion clears the display. Both Super keys share one keycap, as do Enter and numeric keypad Enter. A tap between frames triggers an anonymous motion.
• Show actual keys is off by default. When it is on, people watching your screen or stream may see what you press, even in password fields. Before entering sensitive information, choose Turn off actual keys in the tray to clear the display and return to anonymous motion, or pause following.
• X11 uses XInput2 for mouse buttons and wheel input. XFixes cursor names help avoid text entry. Fullscreen detection uses the window manager’s active window and fullscreen state.
• The system pointer stays visible by default. With XFixes 4 on X11, enable Right paw and Hide system cursor to replace an ordinary arrow while the paw is visible over a regular app window. Text cursors, menus, fullscreen apps, pauses and stalled rendering restore the arrow.
• Hyprland provides the current pointer position and, when needed, a fullscreen flag for the active workspace. It keeps the system pointer and has no global typing reactions. Existing device access can enable three mouse buttons and the wheel. Touchpad taps and remote clicks may be unavailable.
• A motion-only status means position tracking only. Use --motion-only to disable mouse buttons and the wheel or --mouse to restore them. Use --reduced-motion for less animation or --full-motion to follow the system preference.

Installation and SSH

Run ./install.sh to install under your XDG data directory, normally ~/.local/share. Start from the application menu or ~/.local/bin/fuwa-cursor. Quit first and run ./install.sh --uninstall in the extracted folder to remove the app. Your XDG settings file stays in place, normally at ~/.config/fuwa-cursor/settings.json.

Over SSH, put --hyprland first. Python 3 and hyprctl locate your only Hyprland session. Try ./fuwa-cursor --hyprland --self-test, then ./fuwa-cursor --hyprland --background to show the companion there. If you have multiple sessions, launch from the target desktop terminal. Global tracking is unavailable on a headless terminal, XWayland or other Wayland compositors.

命令行参考 / Command reference

    ./fuwa-cursor --version
    ./fuwa-cursor --language
    ./fuwa-cursor --language auto
    ./fuwa-cursor --language zh-CN
    ./fuwa-cursor --language en
    ./fuwa-cursor --character deepseek --size 92
    ./fuwa-cursor --status
    ./fuwa-cursor --pause
    ./fuwa-cursor --resume
    ./fuwa-cursor --quit

角色 ID / Character IDs                      大小 / Size  44–240 px

    deepseek    大肥鱼             Big Fish
    gpt         白龙娘             White Dragon
    claude      克劳德大小姐       Lady Claude
    gemini      极其猫             Gemini Cat
    phrolova    弗懦懦             Phrolova
    phoebe      菲比啾比           Phoebe
    glm         GLM 娘             GLM
    grok        Grok 娘            Grok
    kimi        Kimi 娘            Kimi
    qwen        Qwen 娘            Qwen
    zani        牛马赞妮           Zani
    penguin     管理员小企鹅       Penguin Endmin
    doro        doro               doro

运行依赖 / Runtime libraries

GTK 3, WebKitGTK 4.1 (≥ 2.40), gtk-layer-shell (≥ 0.6), Ayatana AppIndicator 3, dbusmenu GTK 3,
JSON-GLib (≥ 1.6), SDL2, libudev, libX11, libXi, libXext, libXfixes.

预编译二进制面向 Ubuntu 24.04 / GLIBC 2.34+ 环境的动态库 ABI，不保证覆盖所有发行版。若预编译程序与本机动态库不兼容，请准备上述依赖的开发头文件、pkg-config 和 C++17 编译器，在解压后的 .tar.gz 目录运行 ./install.sh --build。
Prebuilt binaries target Ubuntu 24.04 / GLIBC 2.34+ shared-library ABIs and are not universal across all distributions. If the binary is incompatible with your libraries, install their development headers, pkg-config and a C++17 compiler, then run ./install.sh --build inside the extracted .tar.gz folder.
