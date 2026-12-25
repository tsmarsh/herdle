# How much time can a practiced player save?

Run the full campaign from the repository root with Node.js 22 or later.

```sh
node playtest/speedrun.mjs playtest-results/campaign 32
node --test tests/speedrun.test.mjs tests/campaign.test.mjs
```

The first command is a repeatable offline experiment. It runs every field in the bundled game. The second command checks the timing rules and the shared player routes. After changes to the simulation, rebuild its committed bundle with `npm run build:visionos`. Give each version its own output directory.

## The race

The robot starts with the known dog orders in `routes.mjs`, also used by the campaign tests. It selects dogs with the public toggle command and gives each a destination. Only the shipped game's completion signal can end a successful run. This includes finding all lost dogs, getting every sheep inside and covering any required watches.

The clock starts with the first destination. It samples completion every 0.05 simulated seconds, with the game still running at 60 Hz. Successive destinations are at least 0.5 seconds apart. The robot can change the selection immediately before an order. The timing excludes menus, reading, and any time a person might need to select a dog. An attempt ends unsuccessfully if it waits eight seconds for an order to finish or reaches sixty seconds in total.

## Practice and validation

1. On seeds 3101–3104, send one dog at a time. Reissue orders as soon as the active destination clears. If the route fails, try a pause of 0.5, 1, 2 or 4 seconds after each arrival and keep the first reliable option. This is the reference run.
2. Try turning up to 30, 60 or 100 field units before each target. Try dispatching a teammate while the previous dog is still moving. Then try skipping one waypoint at a time in the original order, keeping successful cuts. Every accepted route must finish on all four practice seeds. Prefer the lowest total time, breaking ties with fewer orders.
3. Freeze both plans for every field in `routes.json`. Test exact orders on a fresh set of seeds beginning at 8700. A separate test beginning at 19700 adds an aim error of up to six field units on each axis. The same original waypoint receives the same error in both plans, even when earlier orders are cut. The second CLI argument sets the number of pairs per field in each test. It defaults to 32.
4. Independently try just each dog's final destination, in order of its last appearance. This uses four separate seeds, 31001–31004. A successful probe flags a possible simplification. A one-order win may be entirely appropriate in an introductory field.

Both runs in a pair share a stream of dog movement noise for each 0.05-second window. Active dogs consume those draws in update order. A different number of moving dogs can change which dog gets a particular draw within that window. Neither control changes dog personalities or sheep behaviour.

## Reading the files

- `pairs.csv` and `aim-pairs.csv` record elapsed seconds, completion, destination orders and selection toggles for each pair. On a failure, elapsed time is the time spent trying.
- `summary.json` and `aim-summary.json` give per-field results. Each side's medians include its successful finishes only. Faster, slower, tied and median seconds saved compare only pairs where both finished. Gained and lost count pairs where only one finished. Omitted IDs refer to the original orders in `routes.json`.
- `direct.json` records the separate final-destination probe with actual orders and times.

Check completion under imprecise aim before recommending a faster route. A time saving with many lost finishes can indicate a narrow line that depends on accurate input. The bot knows the route and cannot improvise a recovery if it misses. These results establish which shortcuts worked under the test conditions. A beginner's ability to discover them, enjoyment and willingness to replay still need separate observation.
