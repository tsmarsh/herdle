#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
output=${1:?"Usage: macOS/test.sh OUTPUT_DIRECTORY OFFLINE_HTML"}
mkdir -p "$output"
testDir=$(mktemp -d "$output/test.XXXXXXXX")
app="$testDir/HerdleTest.app/Contents"
mkdir -p "$app/Resources" "$app/MacOS"
cp "$2" "$app/Resources/Herdle.html"
cp macOS/Info.plist "$app/Info.plist"
plutil -replace CFBundleIdentifier -string "com.tailoredshapes.herdle.test.$(uuidgen)" "$app/Info.plist"
xcrun swiftc macOS/Application.swift macOS/Smoke.swift -o "$app/MacOS/Herdle"
"$app/MacOS/Herdle" write
"$app/MacOS/Herdle" read
