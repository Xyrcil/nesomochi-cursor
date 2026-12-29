#!/usr/bin/env bash
# Run in the project to stage a complete Linux release (add --deb to also build a .deb),
# or from the included src/ to rebuild just the runtime on a distribution with different libraries.
set -euo pipefail
cd "$(dirname "$0")"
deb=0
if [[ ${1:-} == --deb ]]; then
    deb=1
    shift
fi
archive=
if [[ $# == 0 && -f ../desktop/overlay.html ]];then
    arch=$(uname -m)
    if [[ $arch == x86_64 ]];then arch=x64;fi
    archive="NesoMochiCursor-1.0.0-beta-Linux-$arch"
    work=$(mktemp -d "${TMPDIR:-/tmp}/fuwa-build.XXXXXXXX")
    trap 'rm -rf -- "$work"' EXIT
    target="$work/$archive"
else
    target=${1:-../build}
fi
mkdir -p "$target/assets"
libs=(gtk+-3.0 'gtk-layer-shell-0 >= 0.6' 'webkit2gtk-4.1 >= 2.40' ayatana-appindicator3-0.1 libudev
      x11 xi xfixes xext dbusmenu-gtk3-0.4 'json-glib-1.0 >= 1.6' sdl2)
pkg-config --print-errors --exists "${libs[@]}"
if [[ -f ../desktop/overlay.html ]]; then
    cp fuwa-cursor install.sh README.txt "$target/"
    cp ../index.html ../character.js ../desktop/overlay.{html,js} ../desktop/fuwa.png "$target/"
    mkdir -p "$target/src"
    cp main.cpp pointer.hpp activity.hpp settings.hpp placement.hpp build.sh "$target/src/"
else
    cp ../{fuwa-cursor,index.html,character.js,overlay.html,overlay.js,fuwa.png} "$target/"
fi
cp ../CREDITS.md ../LICENSE ../LICENSE-ASSETS.md "$target/"
cp ../assets/{follower,motion,companions,plush,paint,play,controls,gamepad,keyboard,settings,i18n}.js \
    ../assets/play.css "$target/assets/"
"${CXX:-g++}" -std=c++17 -O2 -Wall -Wextra -Wformat=2 -fstack-protector-strong -D_FORTIFY_SOURCE=2 \
  $(pkg-config --cflags "${libs[@]}") main.cpp -o "$target/fuwa-host" $(pkg-config --libs "${libs[@]}")
outputs=()
if [[ -n "$archive" ]];then
    mkdir -p ../build
    tar --owner=0 --group=0 --numeric-owner --mode='u+rwX,go+rX' -C "$work" \
        -czf "$work/$archive.tar.gz" "$archive"
    mv -T -- "$work/$archive.tar.gz" "../build/$archive.tar.gz"
    outputs+=("../build/$archive.tar.gz")
    if (( deb )); then
        command -v dpkg-deb >/dev/null 2>&1 || { echo 'dpkg-deb is required for --deb' >&2; exit 1; }
        if command -v dpkg >/dev/null 2>&1; then
            deb_arch=$(dpkg --print-architecture)
        else
            case "$(uname -m)" in
                x86_64) deb_arch=amd64 ;;
                aarch64) deb_arch=arm64 ;;
                *) deb_arch=$(uname -m) ;;
            esac
        fi
        pkg_root="$work/deb"
        mkdir -p "$pkg_root/DEBIAN" "$pkg_root/usr/lib/fuwa-cursor/assets" \
            "$pkg_root/usr/bin" "$pkg_root/usr/share/applications" "$pkg_root/usr/share/doc/nesomochi-cursor"
        cp "$target"/{fuwa-host,fuwa-cursor,index.html,character.js,overlay.html,overlay.js,fuwa.png,CREDITS.md,LICENSE,LICENSE-ASSETS.md} \
            "$pkg_root/usr/lib/fuwa-cursor/"
        cp "$target"/assets/* "$pkg_root/usr/lib/fuwa-cursor/assets/"
        chmod 0755 "$pkg_root/usr/lib/fuwa-cursor/fuwa-host" "$pkg_root/usr/lib/fuwa-cursor/fuwa-cursor"
        ln -s ../lib/fuwa-cursor/fuwa-cursor "$pkg_root/usr/bin/fuwa-cursor"
        cp "$target"/{README.txt,CREDITS.md,LICENSE,LICENSE-ASSETS.md} "$pkg_root/usr/share/doc/nesomochi-cursor/"
        cat > "$pkg_root/usr/share/applications/org.fuwacursor.Desktop.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=NesoMochi Cursor
X-NesoMochi-Version=1.0.0-beta
Comment=Desktop cursor companion
Comment[zh]=透明桌面人偶指针
Exec=/usr/bin/fuwa-cursor
Icon=/usr/lib/fuwa-cursor/fuwa.png
Terminal=false
Categories=Utility;
StartupNotify=false
X-Fuwa-Cursor=true
Actions=Pause;Resume;Quit;

[Desktop Action Pause]
Name=Pause Following
Name[zh]=暂停跟随
Exec=/usr/bin/fuwa-cursor --pause

[Desktop Action Resume]
Name=Resume Following
Name[zh]=继续跟随
Exec=/usr/bin/fuwa-cursor --resume

[Desktop Action Quit]
Name=Quit
Name[zh]=退出
Exec=/usr/bin/fuwa-cursor --quit
DESKTOP
        cat > "$pkg_root/DEBIAN/control" <<CONTROL
Package: nesomochi-cursor
Version: 1.0.0~beta1
Section: utils
Priority: optional
Architecture: $deb_arch
Maintainer: NesoMochi Cursor Contributors
Depends: libgtk-3-0t64 | libgtk-3-0, libwebkit2gtk-4.1-0, libgtk-layer-shell0, libayatana-appindicator3-1, libdbusmenu-gtk3-4, libjson-glib-1.0-0, libsdl2-2.0-0, libudev1, libx11-6, libxi6, libxext6, libxfixes3
Description: Plush 3D desktop cursor companion for X11 and Hyprland
 Pure WebGL 2 procedural 3D plush companion that follows your pointer,
 forms trains, and reacts to keyboard and gamepad input.
CONTROL
        deb_out="../build/nesomochi-cursor_1.0.0-beta.1_${deb_arch}.deb"
        dpkg-deb --build --root-owner-group "$pkg_root" "$work/pkg.deb" >/dev/null
        mv -T -- "$work/pkg.deb" "$deb_out"
        outputs+=("$deb_out")
    fi
else
    outputs+=("$target/fuwa-host")
fi
for output in "${outputs[@]}"; do
    case "${LANGUAGE:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}" in
        [Zz][Hh]*) echo "已生成 $output" ;;
        *) echo "Built $output" ;;
    esac
done
