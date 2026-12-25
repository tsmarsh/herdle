#!/bin/bash
# Supply a prepared HTML file for a two-machine build with no Node install on the Mac.
set -euo pipefail
cd "$(dirname "$0")/.."
output=${1:?"Usage: macOS/build.sh OUTPUT_DIRECTORY [OFFLINE_HTML]"}
mkdir -p "$output"
output=$(cd "$output" && pwd)
build=$(mktemp -d "$output/build.XXXXXXXX")
app="$build/Herdle.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$build/Herdle.iconset"
if [ -n "${2:-}" ]; then
    cp "$2" "$app/Contents/Resources/Herdle.html"
else
    npm run build
    node macOS/bundle.mjs "$app/Contents/Resources/Herdle.html"
fi
cp macOS/Info.plist "$app/Contents/"
plutil -lint "$app/Contents/Info.plist"
xcrun swift macOS/Icon.swift "$build/Herdle.iconset"
iconutil -c icns "$build/Herdle.iconset" -o "$app/Contents/Resources/Herdle.icns"
for arch in arm64 x86_64; do
    xcrun swiftc -target "$arch-apple-macosx13.0" -O -module-name Herdle \
        macOS/Application.swift macOS/Herdle.swift -o "$build/$arch"
done
exe="$app/Contents/MacOS/Herdle"
xcrun lipo -create "$build/arm64" "$build/x86_64" -output "$exe"
architectures=$(xcrun lipo -archs "$exe")
echo "Architectures: $architectures"
for arch in x86_64 arm64; do grep -qw "$arch" <<< "$architectures"; done
codesign --force --sign - "$app"
codesign --verify --strict --all-architectures "$app"
ditto -c -k --keepParent "$app" "$build/Herdle-Mac.zip"
mv "$build/Herdle-Mac.zip" "$output/Herdle-Mac.zip"
echo "$app"
echo "$output/Herdle-Mac.zip"
