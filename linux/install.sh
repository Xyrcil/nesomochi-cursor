#!/usr/bin/env bash
# Per-user installation only. Keep a pre-existing command or another app's files intact.
set -euo pipefail
cd "$(dirname "$0")"
say() {
    case "${LANGUAGE:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}" in [Zz][Hh]*) echo "$1" ;; *) echo "$2" ;; esac
}
if (( EUID == 0 )); then
    say "请用登录桌面的普通用户安装，无需 sudo。" "Install as your desktop user without sudo." >&2
    exit 1
fi
data="${XDG_DATA_HOME:-$HOME/.local/share}"
base="$data/fuwa-cursor"
bin="$HOME/.local/bin/fuwa-cursor"
desktop="$data/applications/org.fuwacursor.Desktop.desktop"
action=${1:-install}
case "$action" in
    install|--uninstall|--build) ;;
    *) say '用法  ./install.sh [--uninstall | --build]' 'Usage  ./install.sh [--uninstall | --build]' >&2;exit 64;;
esac
files=(fuwa-host fuwa-cursor overlay.js overlay.html index.html character.js fuwa.png CREDITS.md LICENSE LICENSE-ASSETS.md
       assets/{motion,follower,companions,paint,plush,play,controls,gamepad,keyboard,settings,i18n}.js assets/play.css)
if [[ -L "$base" || ( -e "$base" && ! -f "$base/.fuwa-installed" ) ]];then
    say "目标目录已由其他文件占用，保留原状。$base" "Keeping the existing directory at $base" >&2;exit 1
fi
if [[ -L "$bin" ]];then
    [[ "$(readlink "$bin")" == "$base/fuwa-cursor" ]] || {
        say "保留现有的 $bin" "Keeping the existing link at $bin" >&2;exit 1;
    }
elif [[ -e "$bin" ]];then say "保留现有的 $bin" "Keeping the existing file at $bin" >&2;exit 1;fi
if [[ -L "$desktop" || ( -e "$desktop" && ! -f "$base/.fuwa-installed" ) ]];then
    say "保留现有的 $desktop" "Keeping the existing launcher at $desktop" >&2;exit 1
fi
if [[ "$action" == --uninstall ]];then
    if [[ ! -f "$base/.fuwa-installed" ]];then
        say "当前目录下未安装 NesoMochi Cursor。" "NesoMochi Cursor is not installed here.";exit 0
    fi
    if [[ -L "$base/assets" ]];then
        say "资源目录已被替换，已取消卸载。" "The assets folder was replaced. Uninstall canceled." >&2;exit 1
    fi
    [[ ! -L "$bin" ]] || unlink "$bin"
    if [[ -f "$desktop" ]] && grep -q '^X-Fuwa-Cursor=true$' "$desktop";then rm -- "$desktop";fi
    for f in "${files[@]}" .fuwa-installed;do rm -f -- "$base/$f";done
    rmdir "$base/assets" "$base" 2>/dev/null || true
    say '已卸载。若程序仍在运行，请从托盘退出。' \
        'Uninstalled. If the app is still running, quit from its tray menu.'
    exit 0
fi
if [[ -f "$desktop" ]] && ! grep -q '^X-Fuwa-Cursor=true$' "$desktop";then
    say "保留其他应用的快捷方式。" "Keeping another app’s launcher." >&2;exit 1
fi
if [[ -L "$base/assets" ]];then
    say '请检查安装目录中的资源链接。' 'Check the assets link in the installation directory.' >&2;exit 1
fi
mkdir -p "$data/applications" "$HOME/.local/bin"
stage=$(mktemp -d "$data/.fuwa-install.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
if [[ "$action" == --build ]];then
    src/build.sh "$stage"
else
    mkdir -p "$stage/assets"
    for f in "${files[@]}"; do cp -- "$f" "$stage/$f"; done
fi
chmod +x "$stage/fuwa-cursor" "$stage/fuwa-host"
if ! "$stage/fuwa-host" --version >/dev/null;then
    say "请检查 README.txt 中的系统依赖，或安装编译依赖后使用 ./install.sh --build。" \
        "Check the libraries in README.txt or install the development packages and run ./install.sh --build." >&2
    exit 1
fi
mkdir -p "$base/assets"
touch "$base/.fuwa-installed"
for f in "${files[@]}";do mv -Tf -- "$stage/$f" "$base/$f";done
if [[ ! -L "$bin" ]];then ln -s "$base/fuwa-cursor" "$bin";fi
# Escape path characters according to the Desktop Entry Exec grammar.
execPath=$(printf '%s' "$base/fuwa-cursor" | sed 's/[\\`"$]/\\\\&/g;s/%/%%/g')
cat >"$stage/launcher.desktop" <<ENTRY
[Desktop Entry]
Type=Application
Name=NesoMochi Cursor
X-NesoMochi-Version=1.0.0-beta
Comment=Desktop cursor companion
Comment[zh]=透明桌面人偶指针
Exec="$execPath"
Icon=$base/fuwa.png
Terminal=false
Categories=Utility;
StartupNotify=false
X-Fuwa-Cursor=true
Actions=Pause;Resume;Quit;

[Desktop Action Pause]
Name=Pause Following
Name[zh]=暂停跟随
Exec="$execPath" --pause

[Desktop Action Resume]
Name=Resume Following
Name[zh]=继续跟随
Exec="$execPath" --resume

[Desktop Action Quit]
Name=Quit
Name[zh]=退出
Exec="$execPath" --quit
ENTRY
mv -Tf -- "$stage/launcher.desktop" "$desktop"
say "已安装到 $base" "Installed in $base"
say "从应用菜单启动，或在图形终端运行 $bin" "Use the application menu or start $bin from a desktop terminal."
say "通过 SSH 连接同一用户的 Hyprland 会话时，可先运行 $bin --hyprland --self-test" \
    "To check your Hyprland session over SSH, run $bin --hyprland --self-test"
