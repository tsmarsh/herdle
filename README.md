# Herdle

A storm has scattered four sheepdogs across a voxel farm. [Play The Way Home](https://hurdle.tildarc.com/) to help Ace find his friends, guide the escaped sheep back to grass and water, and bring the pack home.

## How to Play

Serve the project directory over HTTP, for example with `npx serve .`, and open the local URL it prints. The story opens with Ace selected. Choose **Find Shep** and follow the heart. A gold paw shows where to send a dog. The blue shield marks a gap that needs guarding.

- Click or tap the field to send selected dogs there. Pick another spot to redirect them, or the same spot to cancel.
- Select dogs with **A/S/D/F**. Hold several keys together to select a group, or toggle dogs by tapping them or their portraits.
- With the field focused, use the arrow keys to aim and **Enter** to send the dogs.
- Use the magnifying glass to zoom in on a selected dog. Drag the enlarged pasture to pan.
- Pick a chapter or switch to the original 15 **Classic** levels from the top menu. Progress is saved separately for each mode on that device.
- Press **P** to pause, resume with the button or restart the field. Open settings with **Escape** or the gear button to adjust dog personalities and sheep behavior.

## The Way Home

The first 20 fields come in pairs. Try a new skill in the first field, then use it in a trickier situation in the next. Pick any field from the chapter menu. If you played the shorter story, your checkmarks follow the skills you learned.

| Fields | Lesson | First try | Next challenge |
| --- | --- | --- | --- |
| 1–2 | One dog | Send Ace to the heart above Shep. | Change direction when Shep runs ahead. |
| 3–4 | Finding a route | Go round the end of a hedge. | Weave between the rows of apple trees. |
| 5–6 | One sheep | Send Ace behind a lamb to guide her to the pen. | Work out where to stand when the pen faces the other way. |
| 7–8 | Turning a sheep | Change sides at a stone wall. | Turn again on the switchback. |
| 9–10 | Two dogs | Leave a dog at each heart. | Find a separate route through the rocks for each dog. |
| 11–12 | Guard and drive | Keep one dog at the blue shield while the other herds. | Hold the gap through a turn. |
| 13–14 | Flock behaviour | Bring a stray back to her companion. | Turn the pair together. |
| 15–16 | Dog personalities | Watch how a shy lamb reacts to Shep and Fido. | Give the lamb room at a bend. |
| 17–18 | Floodwater | Find a dry path to Shep across the flooded meadow. | Guide a sheep along the bank. |
| 19–20 | The whole pack | Cover two gaps while a third dog herds. | Use all four dogs and change the watch at the bend. |

The last three fields put familiar skills together for the first time. In **The Quiet Fold**, a scattered flock is easily startled. In **The Broken Ford**, the gap in the fence is across the flood. In **The Last Pasture**, a flock needs gathering and the guards have to change positions on the way to the farmhouse.

The gold paw steps back during practice and in the last three fields. To see it again, choose **Pause → Show gold paw** on web and Mac or **Hint** on Vision Pro.

The storm lasts through the first two fields. A second shower swells the brook in field 17. Rain and puddles are harmless, but dogs need to go round deep floodwater. Reduce Motion keeps the rain still. On web and Mac, soft rain sounds start after you interact and fade when you pause or leave the game.

The story gives each sheep a guided path. In Classic, sheep react continuously to the dogs and to each other.

## Mac

The [universal Mac app](macOS/README.md) includes the same story, classic levels and controls offline. Its saves are separate from browser saves.

## Apple Vision Pro

Open `visionOS/Herdle.xcodeproj` in Xcode 16 or newer with the visionOS SDK installed. Choose the **Herdle** scheme and an Apple Vision Pro simulator running visionOS 2 or newer, then press **Run**. For a headset, select your signing team in the target’s Signing & Capabilities settings.

The pasture opens in a movable volume. Place it below eye level and resize it using the system controls. Ace starts selected. Look at the grass and pinch to send him there, or click the grass in Simulator. Pinch a different patch to redirect him. Pinch his destination again to stop. Use the dog buttons to select several dogs together.

Pinch **Chapters** or the field name on the front panel to revisit a chapter or switch to the 15 **Classic levels**. The game remembers the last mode you played and saves checkmarks separately for each mode. Reopening a chapter starts it over. Finish a chapter and the next one is ready when you return. After the dogs get home you can replay the story.

SwiftUI and RealityKit draw the game in 3D. JavaScriptCore runs the shared TypeScript simulation offline. The Xcode project includes the built script, so you can run it without installing Node. After changing the shared rules, run these commands from the repository root and commit the updated `dist/` and `visionOS/Herdle/Simulation.js` files. The visionOS build uses esbuild because JavaScriptCore needs one script without browser module imports.

```sh
npm ci
npm run build:visionos
node --test tests/simulation.test.mjs
```

## Classic levels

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
npm run build:visionos    # Refresh the shared simulation after rules changes
node --test tests/*.test.mjs    # Check camera, game sessions and native bundle
npm run build:ios    # Build the web assets for Capacitor
```

A pre-push hook runs `lint && build` automatically. The `dist/` directory is committed for GitHub Pages deployment.

## Architecture

```
src/
  game.ts        Game loop, input, state management
  session.ts     Common field setup, commands and simulation clock
  simulation.ts  JavaScriptCore bridge for visionOS
  story.ts       The Way Home chapter layouts and rescue rules
  passages.ts    Field names, lesson groups, clues and story cards shared by all platforms
  entities.ts    Entity system, dog controls, sheep AI (boid flocking + FSM)
  renderer.ts    Orthographic camera, ground picking, selection and destinations
  meadow.ts      Cached voxel scenery and depth sorting
  weather.ts     Cloud banks, rain, splashes and puddle ripples
  animals.ts     Animated block models for dogs and sheep
  levels.ts      Level definitions (obstacles, pens, spawns)
  config.ts      Dog personality config + localStorage persistence
  vector.ts      2D vector math
```
