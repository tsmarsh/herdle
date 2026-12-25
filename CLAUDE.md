# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Herdle is a TypeScript herding game with a 3D voxel pasture rendered through Canvas 2D. Players guide up to four sheepdogs through 23 chapters of The Way Home on web, Mac and Vision Pro.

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
  ├── progress.ts  Browser and Mac saves and migration
  ├── session.ts   Shared setup, commands and fixed simulation clock
  │   ├── passages.ts  Story cards and lesson groups
  │   ├── story.ts    Chapter layouts and rescue rules
  │   └── entities.ts  Dogs, sheep, obstacles and pens
  ├── renderer.ts  Camera and drawing
  │   ├── meadow.ts   Scenery and depth sorting
  │   └── animals.ts  Animated voxel animals
  └── vector.ts    2D vector math (shared utility)
```

**game.ts** — Initializes canvas, entities, and input handlers. Runs the `requestAnimationFrame` loop to advance the session and render the pasture.

**session.ts** — Browser and Mac use the same mutable game session as visionOS. Edit the shared passages in `src/passages.ts`. The JavaScriptCore bridge supplies them to Swift. Browser and Mac each save the current chapter and completed chapters in `herdle-journey`. Only the save migration should know about previous chapter offsets. Rebuild the Mac app with `macOS/build.sh` after changing browser code.

**entities.ts** — Dog movement and steering, sheep state, circular obstacles and rectangular pens.

**renderer.ts** — Fits a fixed 1200 × 900 pasture to the space between the controls and inverts the ground projection for input. Keep the projection consistent across the renderer, meadow and animal models.

**vector.ts** — 2D vector math class used throughout for physics and positioning.

## Key Design Details

- **Sheep movement** follows the paths in `src/story.ts`. A dog must approach from behind to start each stretch. The same journey rules handle guards, floodwater, timid sheep and strays.
- **Dog controls:** A/S/D/F selects dogs; left-click sets destination. Multiple dogs can be selected at once.
- **`dist/` is committed** for GitHub Pages deployment — keep it in sync with source.
- **ESM throughout:** `"type": "module"` in package.json, `NodeNext` resolution in tsconfig.

## visionOS

The volumetric app lives in `visionOS/Herdle.xcodeproj`. After edits to shared simulation code, run `npm run build:visionos` and `node --test tests/simulation.test.mjs`. Keep the JavaScriptCore resource `visionOS/Herdle/Simulation.js` in sync. The Mac app instead embeds a self-contained version of the web game. See README for simulator setup.

The simulator loads the 23 chapters of The Way Home directly by zero-based index. Keep `src/story.ts`, `src/passages.ts` and scene landmarks in that order. Save progress in `campaignChapter` and `completedCampaignChapters`. Preserve migration from the original seven chapters.
