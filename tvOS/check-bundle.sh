#!/bin/bash
# Check the actual product so a missing Xcode target membership fails the build.
set -euo pipefail

app=${1:?"Usage: tvOS/check-bundle.sh path/to/Herdle.app"}
root=$(cd "$(dirname "$0")/.." && pwd)
info="$app/Info.plist"
check_key() {
    local value
    value=$(plutil -extract "$1" raw -o - "$info")
    if [[ "$value" != "$2" ]]; then
        echo "Expected $1 to be $2, found $value" >&2
        exit 1
    fi
}

check_key UIDeviceFamily.0 3
check_key GCSupportedGameControllers.0.ProfileName ExtendedGamepad
check_key GCSupportedGameControllers.1.ProfileName MicroGamepad
check_key CFBundleIcons.CFBundlePrimaryIcon Home
check_key TVTopShelfImage.TVTopShelfPrimaryImage Shelf
check_key TVTopShelfImage.TVTopShelfPrimaryImageWide Wide
test -s "$app/Assets.car"
cmp "$root/visionOS/Herdle/Simulation.js" "$app/Simulation.js"
diff -qr "$root/sounds" "$app/sounds"
echo "Apple TV controller profiles, icon, Top Shelf artwork, shared simulation and sounds verified."
