# What did the first four sheep teach?

Run two simulated beginners through By the Brook, Across the Lane, The Stone Wall and The Switchback. Watch what happens when a tactic that worked in one field runs into trouble in the next.

## Run locally

Use Node.js 22 or later at the repo root. The committed game bundle lets you run this without installing packages. If you change the game, rebuild the bundle first with `npm run build:visionos`.

```sh
node playtest/run.mjs playtest-results 64 4000
node playtest/report.mjs playtest-results
```

Open `playtest-results/index.html` in a browser. The report works offline. The two numbers set the number of seeds per decision interval and the first seed. Use a new output directory for each comparison you want to keep. Smaller runs help check changes quickly. Keep the seed range and other settings fixed when comparing two level designs.

## What the bots know

The public simulation supplies the geometry of the pen, rocks and water, plus the animals' visible poses. Ace is already selected. The player issues a movement order or waits. It receives no chapter number, gold paw, successful route or future state. A simulated player can judge coordinates much more accurately than a person. This test skips pointer picking, screen layout, instructions and the pause menu.

The player starts with four possible tactics. It can chase the sheep, aim behind it relative to the gate, circle wide to change sides, or plan a detour around visible obstacles. The tactics are provided. The player learns which one to try. Its early choices favour chasing. It can explore an alternative while moving or change course after a stall. It updates its preferences from the result of each tactic, including changes in the sheep's position and whether the sheep reached the pen. Successful moves in similar terrain have more influence.

## What varies

Both players learn during a field. One carries recent experience across fields. The other starts each field with an empty memory. Each plays chapters 5 through 8 in order twice. A fresh attempt starts even after a timeout, so late chapters are represented equally. The second visit is required by the experiment and says nothing about a person's willingness to replay.

Each pair starts in the same field with matched sources of variation for aim, timing, exploration and Ace's distracted movements. The two decision intervals are 0.7 and 1.4 seconds, with up to 0.15 seconds of variation. Aim can drift by up to 12 field units on either axis of a 1200 × 900 pasture. Each attempt ends at 60 simulated seconds or when the sheep is safely inside. These settings are hypotheses about a beginner. They have yet to be calibrated against real players.

## Reading the evidence

- **Agency.** Once the sheep is moving, omit the next order in a replay and keep the other actual orders fixed. Measure how far apart the sheep end up after at most 1.5 seconds. This measures the influence of that order. It cannot tell us whether the effect was easy to anticipate.
- **Discovery.** Fork the run at the first tactic change triggered by difficulty. Compare continued experimentation with keeping the original tactic from that point. A useful change lets the learner finish when the other run times out, or finish at least five seconds faster. Credit applies to the entire sequence of choices after that moment. It may take several attempts to find a better approach.
- **Mastery.** Compare the same visit, seed and decision pace with and without earlier experience. Look for fewer orders when both finish, and inspect the pairs where memory helps one player finish or makes the other one fail. A habit learned on easy terrain can work against the learner later.
- **Possible tension.** Look for a setback after the sheep has gained at least 80 field units towards the gate. A stall lasts five seconds within 15 units of the same spot. A reversal requires losing at least 80 units from the best approach around a visible fright. This avoids counting every wide turn as a failure.
- **Recovery.** Count how often the player finishes after such a setback. Check the replay to see whether the learner changed tactics, escaped by chance or kept issuing similar orders.
- **Repetition.** Two consecutive orders with the same tactic, targets within 40 units and sheep displacement under 15 units count as a repeat. A stationary dog waiting for an opportunity is different from repeated commands.

These are observable behaviours. They have no validated conversion to a fun score. A player may love a difficult recovery or find the exact same experience irritating. Use the examples to choose moments to watch with first-time players. Let them play without coaching, then ask when they felt in control, when they wanted to stop, and which field they would choose to retry.

## Reproducibility

`runs.csv` has one row per attempt. `results.json` contains the settings, all rows and selected replay frames. Additional replays for withheld orders and old tactics do not inflate the attempt count. Pairs on chapter 5 of the first visit should match exactly. Examples are selected to illustrate different decisions when possible. Use the tables for frequencies, since the highlighted runs deliberately favour informative differences.

The simulation samples every 0.05 seconds. An order too close to an active destination would cancel it, so the bots wait instead. The five-second rule for a player's decision uses that player's observations. The independent stall detector sees the finer-grained simulation frames, so its timestamps may differ.

```sh
node --test tests/player.test.mjs tests/playtest.test.mjs tests/report.test.mjs
```

## Choice model

The player can keep 12 recent tactic outcomes. It stores the tactic, whether obstacles were present and the outcome, without coordinates. A pen entry earns one point. Otherwise the player takes the net decrease in distance to a point inside the gate, divides it by 300, subtracts 0.55 and limits the result to the range −1 to 0.5. A result on the same terrain type counts fully and one on a different terrain type counts 40%. This reward guides the bot. It does not estimate a person's enjoyment.

The initial relative preferences for chase, behind, circle and detour are 4, 3, 2 and 1. Detour is available only when there are obstacles or floodwater. On 15% of openings the player favours unfamiliar tactics instead. It can reconsider after five seconds of little movement or nine seconds without gaining 25 units. It can also try something new out of curiosity while making progress. These are hand-set assumptions. A bot can prefer an inefficient technique because it previously led to a win.

## All 23 chapters

The [campaign speedrun experiment](speedrun.md) starts with known routes, tries quicker turns and fewer commands, then checks whether the gains survive small aiming errors. Run it separately to compare practiced play across the whole story.
