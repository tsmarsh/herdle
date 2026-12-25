# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Herdle is a TypeScript herding game with a 3D voxel pasture rendered through Canvas 2D. Players guide up to four sheepdogs through 23 chapters of The Way Home and 15 Classic levels on web, Mac and Vision Pro.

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
  ├── session.ts   Shared setup, commands and fixed simulation clock
  │   ├── passages.ts  Story cards and lesson groups
  │   ├── story.ts    Chapter layouts and rescue rules
  │   └── entities.ts  Entity system & AI
  ├── renderer.ts  Camera and drawing
  │   ├── meadow.ts   Scenery and depth sorting
  │   └── animals.ts  Animated voxel animals
  └── vector.ts    2D vector math (shared utility)
```

**game.ts** — Initializes canvas, entities, and input handlers. Runs the `requestAnimationFrame` loop: update dogs → update sheep AI → check pen containment → render.

**session.ts** — Browser and Mac use the same mutable game session as visionOS. Edit the shared passages in `src/passages.ts`. The JavaScriptCore bridge supplies them to Swift. Browser and Mac saves keep story completions (`herdle-chapters`) separate from classic (`herdle-completed`). Rebuild the Mac app with `macOS/build.sh` after changing browser code.

**entities.ts** — Base `Entity` class with physics (position, velocity, acceleration). `Dog` extends it (player-controlled, destination-seeking). `Sheep` extends it (AI-driven with FSM: GRAZING → FLOCKING → SPOOKED → PENNED). Also defines `Obstacle` (static circular colliders) and `Pen` (rectangular goal zone, bottom-right).

**renderer.ts** — Fits a fixed 1200 × 900 pasture to the space between the controls and inverts the ground projection for input. Keep the projection consistent across the renderer, meadow and animal models.

**vector.ts** — 2D vector math class used throughout for physics and positioning.

## Key Design Details

- **Sheep AI** uses boid-like flocking (separation, alignment, cohesion, flee, wander, obstacle avoidance). State transitions depend on dog proximity: 150px → flocking, 60px → spooked.
- **Dog controls:** A/S/D/F selects dogs; left-click sets destination. Multiple dogs can be selected at once.
- **`dist/` is committed** for GitHub Pages deployment — keep it in sync with source.
- **ESM throughout:** `"type": "module"` in package.json, `NodeNext` resolution in tsconfig.

## visionOS

The volumetric app lives in `visionOS/Herdle.xcodeproj`. After edits to shared simulation code, run `npm run build:visionos` and `node --test tests/simulation.test.mjs`. Keep the JavaScriptCore resource `visionOS/Herdle/Simulation.js` in sync. The Mac app instead embeds a self-contained version of the web game. See README for simulator setup.

The first 15 simulator entries are the classic levels. The 23 chapters of The Way Home follow in the order defined by `src/story.ts`. Keep `src/passages.ts` and scene landmarks in that order. The field’s `chapter` is zero-based for story mode and -1 for classic. Save story progress in `campaignChapter` and `completedCampaignChapters`, separately from the Classic `level` and `finished` keys. Preserve migration from the original seven chapters.
