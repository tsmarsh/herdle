#!/bin/bash
# Run against a booted Apple TV simulator without installing or launching Herdle.
set -euo pipefail

if [[ $# -lt 1 || $# -gt 2 || -z "$1" ]]; then
    echo "Usage: $0 <booted-tvOS-simulator-UDID> [scratch-directory]" >&2
    exit 2
fi
device=$1
scratch=${2:-${TMPDIR:?Set TMPDIR or supply a scratch directory}}
mkdir -p "$scratch"
scratch=$(cd "$scratch" && pwd -P)
work=$(mktemp -d "$scratch/herdle-session.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
export TMPDIR="$work"

cd "$(dirname "$0")/.."
sdk=$(xcrun --sdk appletvsimulator --show-sdk-path)
cp visionOS/Herdle/Simulation.js "$work/"
echo 'Compiling the tvOS controller checks'
xcrun --sdk appletvsimulator swiftc -sdk "$sdk" \
    -target "$(uname -m)-apple-tvos26.0-simulator" -parse-as-library \
    visionOS/Herdle/{Simulation,FarmSounds,Pasture,AnimalMotion,PredatorActor}.swift \
    tvOS/Herdle/{TVGame,TVScenery}.swift tests/TVSession.swift -o "$work/check"

cd "$work"
echo 'Checking the TV session and controls'
xcrun simctl spawn "$device" "$work/check"
