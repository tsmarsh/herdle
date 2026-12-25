# Do the turns teach anything?

Compare The Stone Wall and The Switchback with matching aim errors and decision schedules. The player still reacts to whatever the sheep does, so actual orders can diverge. Leave the controller and simulation timing unchanged across builds.

Use two checkouts containing the original learning [playtester](README.md), with the revised checkout as the working directory. Each checkout needs its own built `visionOS/Herdle/Simulation.js`. Use fresh result directories. For example, with the original game in `../before`, run

```sh
node ../before/playtest/run.mjs playtest-results/old 64 4000
node playtest/run.mjs playtest-results/new 64 4000
node playtest/turns.mjs skip playtest-results/old ../before
node playtest/turns.mjs skip playtest-results/new . ../before
node playtest/turns.mjs compare playtest-results/old playtest-results/new > playtest-results/turns.json
```

Repeat on unused seeds in new directories after selecting the layouts. The two cadences share seeds. Treat them as sensitivity checks. Each run is a simulation, and there is no observation of whether a player would choose to replay.

## What to inspect

The first group pools both decision speeds. The others separate them. Each comparison matches chapter, seed, cadence, visit and memory. `wall` and `switchback` cover all attempts. `firstWall` and `firstSwitchback` use only the learner's first visit in story order.

- Compare `helped` with `triedSwitch`. A player that changed tactics after difficulty finished at least five seconds sooner or avoided timing out when compared with continuing the original approach. The benefit can include several decisions.
- Check the number of attempts that finished and the numbers gaining and losing a finish. Mean times include the full 60 seconds for a timeout. `stalled` counts attempts with at least one five-second stall.
- `repeatedWins` counts finishes with at least three similar orders while the sheep barely moved. `repeatedBefore` and `repeatedAfter` count those outcomes among the exact same pairs that finished both ways. This isolates a change in repetition from a change in who finished.

## Separate the lesson from the terrain

The skip command repeats the first visit through chapters 5–8 and checks each result against the original run. It also copies each learner's memory after chapter 6 to make alternative histories. These extra attempts are stored in `controls.json` and excluded from the main count.

In `transferBefore` and `transferAfter`, `before` skips the wall and `after` visits it, always on the same build. In `sameSwitchback`, `before` plays the old wall and `after` plays the revised one. Both face the **same revised chapter 8**. This last comparison requires the optional older checkout argument in the second skip command. A change in chapter 8 completion by itself says little about what chapter 7 taught.
