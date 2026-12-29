#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
name=$(plutil -extract CFBundleName raw macos/Info.plist)
executable=$(plutil -extract CFBundleExecutable raw macos/Info.plist)
arch=$(uname -m)
version=$(plutil -extract CFBundleShortVersionString raw macos/Info.plist)
dist="build/NesoMochiCursor-$version-beta-macOS-$arch"
app="$dist/$name.app"
rm -rf -- "$dist" "$dist.dmg" "$dist.zip"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/assets"
cp macos/Info.plist "$app/Contents/Info.plist"
cp macos/Fuwa.icns CREDITS.md LICENSE LICENSE-ASSETS.md index.html character.js desktop/overlay.html desktop/overlay.js "$app/Contents/Resources/"
cp assets/{motion,follower,companions,plush,paint,i18n,settings,controls,gamepad,keyboard,play}.js assets/play.css "$app/Contents/Resources/assets/"
xcrun swiftc -parse-as-library -O -target "$arch-apple-macosx14.0" -framework AppKit -framework WebKit -framework GameController macos/main.swift -o "$app/Contents/MacOS/$executable"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
cp macos/README.txt CREDITS.md LICENSE LICENSE-ASSETS.md "$dist/"
stage=$(mktemp -d "${TMPDIR:-/tmp}/fuwa-dmg.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
ditto "$app" "$stage/$name.app"
ln -s /Applications "$stage/Applications"
cp macos/README.txt CREDITS.md LICENSE LICENSE-ASSETS.md "$stage/"
hdiutil create -volname "$name $version beta" -srcfolder "$stage" -ov -format UDZO "$dist.dmg" >/dev/null
printf '%s\n' "$PWD/$app" "$PWD/$dist.dmg"
