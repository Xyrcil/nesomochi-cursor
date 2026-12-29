#!/usr/bin/env bash
# Cross-build Windows x64 from macOS/Linux with dotnet 8, curl, unzip, zip and sha256sum or shasum.
set -euo pipefail
cd "$(dirname "$0")/.."
if command -v sha256sum >/dev/null 2>&1; then
    hash=(sha256sum)
elif command -v shasum >/dev/null 2>&1; then
    hash=(shasum -a 256)
else
    echo 'sha256sum or shasum is required' >&2
    exit 1
fi
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_ROLL_FORWARD=Major
out="$PWD/build/NesoMochiCursor-1.0.0-beta-Windows-x64.zip"
mkdir -p build
work=$(mktemp -d "${TMPDIR:-/tmp}/fuwa-win.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
cache=${FUWA_NUGET_CACHE:-"$work"}
mkdir -p "$cache"
fetch() {
    local package=$1 version=$2 expected=$3 name="$1.$2.nupkg"
    if [[ ! -f "$cache/$name" ]]; then
        curl -fLsS --proto '=https' --proto-redir '=https' -o "$work/download" \
            "https://api.nuget.org/v3-flatcontainer/$package/$version/$name"
        mv "$work/download" "$cache/$name"
    fi
    local actual
    actual=$("${hash[@]}" "$cache/$name" | awk '{print $1}')
    if [[ "$actual" != "$expected" ]]; then
        echo "SHA-256 mismatch for $name: expected $expected, got $actual" >&2
        exit 1
    fi
    unzip -q "$cache/$name" "${@:4}" -d "$work/$package"
}
fetch microsoft.net.compilers.toolset 4.11.0 db165c75f0d0386d078d01448f96c93f8222320633e4fe828f5d1bf8c99b7d6f 'tasks/netcore/bincore/*'
fetch microsoft.netframework.referenceassemblies.net48 1.0.3 8a7e348538e7eb91351696911689f49e3d4f63f8bab517432bbe159b8b1104a2 'build/.NETFramework/v4.8/*'
fetch microsoft.web.webview2 1.0.3537.50 5ea526bbd728adda0da4d31219267e96460494a427e4894c4e09d9f320f4b9aa 'lib/net462/*' 'runtimes/win-x64/native/WebView2Loader.dll' 'LICENSE.txt'
sdk="$work/microsoft.web.webview2"
ref="$work/microsoft.netframework.referenceassemblies.net48/build/.NETFramework/v4.8"
dir="$work/NesoMochiCursor"
mkdir -p "$dir/assets"
cp "$sdk/lib/net462"/Microsoft.Web.WebView2.{Core,Wpf}.dll "$dir/"
cp "$sdk/runtimes/win-x64/native/WebView2Loader.dll" "$dir/"
cp "$sdk/LICENSE.txt" "$dir/WebView2-LICENSE.txt"
cp windows/{README.txt,SelfTest.cmd,Software3D.cmd} desktop/overlay.{html,js} character.js index.html CREDITS.md LICENSE LICENSE-ASSETS.md "$dir/"
cp assets/{motion,follower,companions,paint,plush,play,settings,controls,gamepad,keyboard,i18n}.js assets/play.css "$dir/assets/"
refs=()
for lib in mscorlib System System.Core System.Xaml System.Drawing System.Windows.Forms System.Web.Extensions WindowsBase PresentationCore PresentationFramework UIAutomationProvider UIAutomationTypes WindowsFormsIntegration; do
    refs+=("-r:$ref/$lib.dll")
done
for lib in "$dir"/*.WebView2.*.dll; do refs+=("-r:$lib"); done
dotnet "$work/microsoft.net.compilers.toolset/tasks/netcore/bincore/csc.dll" \
    -nologo -noconfig -nostdlib+ -utf8output -codepage:65001 -langversion:latest -deterministic+ -optimize+ \
    -target:winexe -platform:x64 "-out:$dir/NesoMochiCursor.exe" -win32icon:windows/Fuwa.ico \
    -win32manifest:windows/Fuwa.manifest "${refs[@]}" windows/{Main,Native,Gamepad,Keycaps,LocalPage,Placement,Settings,UiText,FrameClock}.cs
(cd "$dir"; "${hash[@]}" NesoMochiCursor.exe Microsoft.Web.WebView2.{Core,Wpf}.dll WebView2Loader.dll > SHA256SUMS.txt)
(cd "$work"; zip -qXr fuwa.zip NesoMochiCursor)
mv "$work/fuwa.zip" "$out"
echo "$out"
