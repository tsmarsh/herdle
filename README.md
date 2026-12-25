# Herdle

Direct up to four sheepdogs across a floating voxel pasture. Guide the flock into the fenced pen without spooking the sheep over a cliff.

## How to Play

Serve the project directory over HTTP, for example with `npx serve .`, and open the local URL it prints. The game starts on level one with Ace selected.

- Click or tap the field to send selected dogs there. Pick another spot to redirect them, or the same spot to cancel.
- Select dogs with **A/S/D/F**. Hold several keys together to select a group, or toggle dogs by tapping them or their portraits.
- With the field focused, use the arrow keys to aim and **Enter** to send the dogs.
- Use the magnifying glass to zoom in on a selected dog. Drag the enlarged pasture to pan.
- Pick a level from the top menu. Open settings with **Escape** or the gear button to adjust dog personalities and sheep behavior.

## Apple Vision Pro

Open `visionOS/Herdle.xcodeproj` in Xcode 16 or newer with the visionOS SDK installed. Choose the **Herdle** scheme and an Apple Vision Pro simulator running visionOS 2 or newer, then press **Run**. For a headset, select your signing team in the target’s Signing & Capabilities settings.

**The Way Home** opens after a storm scatters the farm’s four sheepdogs. Follow the heart to reunite Ace with Shep, Duke and Fido. On the way back, pinch just behind each stray sheep to guide it to fresh grass and water. When the last flock is safe, send all four dogs to the farmhouse together.

The pasture opens in a movable volume. Place it below eye level and resize it using the system controls. Ace starts selected. Look at the grass and pinch to send him there, or click the grass in Simulator. Pinch a different patch to redirect him. Pinch his destination again to stop. Use the dog buttons to select several dogs together.

Pinch **Chapters** or the field name on the front panel to revisit a chapter or switch to the 15 **Classic levels**. The game remembers the last mode you played and saves checkmarks separately for each mode. Reopening a chapter starts it over. Finish a chapter and the next one is ready when you return. After the dogs get home you can replay the story.

SwiftUI and RealityKit draw the game in 3D. JavaScriptCore runs the shared TypeScript simulation offline. The Xcode project includes the built script, so you can run it without installing Node. After changing the shared rules, run these commands from the repository root and commit the updated `dist/` and `visionOS/Herdle/Simulation.js` files. The visionOS build uses esbuild because JavaScriptCore needs one script without browser module imports.

```sh
npm ci
npm run build:visionos
node --test tests/simulation.test.mjs
```

## Levels

The first 10 levels form a progressive curriculum in game theory, from basic leader-follower dynamics to multi-agent equilibrium.

| Lvl | Name | Sheep | Dogs | Concept | What You Learn |
|-----|------|------:|-----:|---------|----------------|
| 1 | The Stackelberg Shepherd | 5 | 1 | Leader-follower | Sheep react to where you *are*, not where you're going. Loop behind them. |
| 2 | Best Response | 7 | 1 | Best response | Only one approach angle avoids the obstacles. Find the optimal response. |
| 3 | The Coordination Game | 10 | 2 | Coordination game | Flanking from two sides strictly dominates pushing from one. |
| 4 | Subgame Perfect | 13 | 2 | Backward induction | Two separated groups and one gap — solve the far subgame first. |
| 5 | Prisoner's Dilemma | 14 | 3 | Prisoner's dilemma | Herding one group scatters the other. Cooperate: contain one, herd the other. |
| 6 | Dominant Strategy | 12 | 2 | Dominant strategy | Three corridors, but only the middle one reaches the pen. The rest are traps. |
| 7 | Mechanism Design | 15 | 3 | Mechanism design | Obstacles form a V-funnel with gaps. Dogs *become* the mechanism by plugging them. |
| 8 | Information Cascade | 25 | 2 | Information cascade | Nudge the right edge gently. Cohesion ripples through the flock. Push too hard and they scatter. |
| 9 | Minimax | 15 | 3 | Minimax | Tight maze where wrong moves cause maximum scatter. Block the worst-case escapes first. |
| 10 | Nash Equilibrium | 20 | 4 | Nash equilibrium | Four gaps need four dogs. Once all hold position, no dog wants to deviate — and the sheep funnel in. |

Five more levels introduce cliffs. Approach slowly so sheep have time to avoid the edges.

| Level | Name | Sheep | Dogs |
|---|---|---:|---:|
| 11 | The Precipice | 8 | 1 |
| 12 | Narrow Ridge | 10 | 2 |
| 13 | The Switchback | 12 | 2 |
| 14 | Island Pen | 15 | 3 |
| 15 | Cliffhanger | 20 | 4 |

## Development

```bash
npm run build    # Compile TypeScript → dist/
npm run lint     # ESLint
node --test tests/camera.test.mjs    # Test picking against the compiled camera
npm run build:ios    # Build the web assets for Capacitor
```

A pre-push hook runs `lint && build` automatically. The `dist/` directory is committed for GitHub Pages deployment.

## Architecture

```
src/
  game.ts        Game loop, input, state management
  story.ts       The Way Home chapter layouts and rescue rules for visionOS
  entities.ts    Entity system, dog controls, sheep AI (boid flocking + FSM)
  renderer.ts    Orthographic camera, ground picking, selection and destinations
  meadow.ts      Cached voxel scenery and depth sorting
  animals.ts     Animated block models for dogs and sheep
  levels.ts      Level definitions (obstacles, pens, spawns)
  config.ts      Dog personality config + localStorage persistence
  vector.ts      2D vector math
```
