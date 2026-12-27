# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Herdle is a TypeScript herding game with a 3D voxel pasture rendered through Canvas 2D. Players guide up to four sheepdogs through 29 chapters of The Way Home on web, Mac, Vision Pro and Apple TV.

## Commands

| Command | What it does |
|---------|-------------|
| `npm run build` | Compile TypeScript → `dist/` |
| `npm run lint` | ESLint on `src/**/*.ts` |

Run `npm run build:visionos` after shared changes, then `node --test tests/*.test.mjs` to check ground picking and simulation behavior. A Husky pre-push hook runs `lint && build` automatically.

To play, serve the repository over HTTP (loads `dist/game.js` as an ES module).

## Architecture

TypeScript source files in `src/`, compiled to `dist/`:

```
game.ts          Game loop orchestrator
  ├── browser-controller.ts  Standard gamepad polling for the game and designer
  ├── gamepad.ts   Shared analog steering and dog selection
  ├── joystick.ts  On-screen steering for touch, keyboard and gamepads
  ├── pack-stick.ts  Select dogs with the right thumb, even while steering
  ├── progress.ts  Browser and Mac saves and migration
  ├── session.ts   Shared setup, commands and fixed simulation clock
  │   ├── passages.ts  Story cards and lesson groups
  │   ├── story.ts    Chapter layouts and rescue rules
  │   ├── predators.ts Predator movement and guarding
  │   ├── flock.ts    Sheep steering, contact with terrain and pen entry
  │   └── entities.ts  Dogs, sheep, obstacles and pens
  ├── renderer.ts  Camera and drawing
  │   ├── meadow.ts   Scenery and depth sorting
  │   └── animals.ts  Animated voxel animals
  └── vector.ts    2D vector math (shared utility)
```

**game.ts** — Initializes canvas, entities, and input handlers. Runs the `requestAnimationFrame` loop to advance the session and render the pasture.

**session.ts** — Browser and Mac use the same mutable game session as visionOS and tvOS. Edit the shared passages in `src/passages.ts`. The JavaScriptCore bridge supplies them to Swift. Browser and Mac each save the current chapter and completed chapters in `herdle-journey`. Only the save migration should know about previous chapter offsets. Rebuild the Mac app with `macOS/build.sh` after changing browser code.

**entities.ts** — Dog movement and steering, sheep state, circular obstacles and rectangular pens.

**renderer.ts** — Fits a fixed 1200 × 900 pasture to the space between the controls and inverts the ground projection for input. Keep the projection consistent across the renderer, meadow and animal models.

**vector.ts** — 2D vector math class used throughout for physics and positioning.

## Key Design Details

- **Night Watch** adds three herding fields after the original 23. A coyote needs one dog nearby, a wolf two and a bear three. Use the shared rules in `src/predators.ts` in story levels and designer playtests. Complete the field with all predators held and all sheep penned.
- **Two flocks** adds chapters 27–29 after Night Watch. A sorting field has one pen with an equal divider. The designer stores the whole footprint. Use `splitPen` to derive the two physical halves (`pen` for white sheep and `blackPen` for black sheep). The white half is above or to the left of the black half. Keep both gates on exterior edges, use `gateSide` for collision, cues and drawing, and draw the shared rail once on web and tabletop. Sheep of both colours move by the same rules and can enter only their matching gate.
- **Sheep movement** comes from the dogs’ current positions and velocities, nearby sheep and physical terrain. Keep steering in `src/flock.ts` independent of chapter numbers, dog destinations, hints and intended solutions. The pen has three solid sides and an open gate.
- **Lessons** in `src/story.ts` specify the starting flock, field and team objectives. The gold paw is a suggestion for the player. Withdrawing a dog should let a lone sheep slow down. Approaching from opposite sides should turn her in opposite directions. Test both through the shared session.
- **Dog controls:** A/S/D/F selects dogs; left-click sets destination. Multiple dogs can be selected at once. On touch devices, convert stick displacement with `groundSteering` before calling the session’s `steer`. The first accepted stick movement switches that attempt to silver sheep. Score and save silver runs separately using time and dogs. Destination-only runs keep the golden sheep and click target. The right stick selects only controllable dogs and keeps its position on release. Pass selection changes to `joystick.retarget()` to hand off a held direction immediately. Selecting dogs alone is free. Reset both pointers before switching fields, pausing, issuing destination orders or changing selection outside the right stick.
- **Gamepads** use the same steering and pack selection callbacks. Poll even during menus for button presses, then wait for both sticks to center before steering again. The selection persists when the right stick springs back. R3 or the top face button selects the whole team.
- **`dist/` is committed** for GitHub Pages deployment — keep it in sync with source.
- **ESM throughout:** `"type": "module"` in package.json, `NodeNext` resolution in tsconfig.

## visionOS

The volumetric app lives in `visionOS/Herdle.xcodeproj`. After edits to shared simulation code, run `npm run build:visionos` and `node --test tests/simulation.test.mjs`. Keep the JavaScriptCore resource `visionOS/Herdle/Simulation.js` in sync. The Mac app instead embeds a self-contained version of the web game. See README for simulator setup.

The simulator loads the 29 chapters of The Way Home directly by zero-based index. Keep `src/story.ts`, `src/passages.ts` and scene landmarks in that order. Save progress in `campaignChapter` and `completedCampaignChapters`. Preserve migration from the original seven chapters.

## tvOS

Open `tvOS/Herdle.xcodeproj` and use the Herdle scheme with tvOS 26 or later. The project builds the shared Swift simulation, RealityKit pasture, animal animation, sounds and bundled JavaScript directly from their existing locations. Keep TV presentation and input in `tvOS/Herdle/`. Keep the Vision Pro build working when editing the shared scene. The simulator and unsigned device builds both run `tvOS/check-bundle.sh` against the compiled app.

To check TV input and session state, boot an Apple TV simulator and run `tvOS/check-session.sh <simulator-UDID>` from the repository root. Use `xcrun simctl list devices booted` to find the identifier. The check uses a separate executable so it can exercise chapter loading, pause, selection and controller handoff without changing the installed game’s saves.
