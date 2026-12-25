# Herdle for Mac

The universal app runs on Apple silicon and Intel Macs with macOS 13 or later.
AppKit hosts the same game as the website in a persistent WKWebView. All levels,
fonts, graphics and sound effects work offline. The app keeps its own progress
on that Mac. It doesn't sync with browsers or Vision Pro.

Use the game’s mouse and keyboard controls. The Game menu offers **⌘L** for
chapters and classic levels, **⌘Z** for zoom, and **⌘P** for pause or restart.
**⌘,** opens settings and **⌘1** reopens the game window.

## Build and check

Run these commands from the repository root. Use Node with npm for the web
assets, and Xcode with the macOS SDK for the app.

```sh
npm ci
npm run build
node macOS/bundle.mjs Herdle.html
macOS/build.sh /Volumes/Secondary/herdle-scratch/output Herdle.html
macOS/test.sh /Volumes/Secondary/herdle-scratch/output Herdle.html
```

The standalone HTML file is also playable in a browser. The offline build uses
the project's esbuild dependency because local file URLs can block ES module
imports. The normal website continues to load its modules directly.

For a two-machine build, run the first three commands on the source machine.
Transfer `Herdle.html`, `macOS/` and `visionOS/Herdle/Assets.xcassets/` to the
Mac with those relative paths intact. Only Xcode is needed there. The Mac icon
combines the existing Vision Pro artwork at each required resolution.

The build prints the generated app path and writes `Herdle-Mac.zip` in the
output directory. It checks both executable slices and applies an ad hoc
signature for local testing. Public distribution requires a Developer ID
signature and notarization. The smoke test launches two isolated WKWebView
sessions, exercises native menu shortcuts and checks that saved data survives
a relaunch without touching the player's progress.
