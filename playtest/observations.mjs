// All times are simulated seconds. A distance is measured in the 1200 × 900
// pasture, regardless of the screen size used to inspect a replay.
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function behaviour(field, frames, commands) {
    const {pen} = field;
    const gate = {x: pen.x + (pen.x + pen.width / 2 < 600 ? pen.width : 0), y: pen.y + pen.height / 2};
    const start = distance(frames[0].sheep, gate);
    let best = start, anchor = frames[0], paused = false, lastSpook = -Infinity;
    let challengeAt = null, reversal = false, stalledAfterProgress = false;
    let previous, repeats = 0, longestStill = 0;
    const stallTimes = [];
    for (const frame of frames) {
        const {t, sheep} = frame;
        const remaining = distance(sheep, gate);
        best = Math.min(best, remaining);
        const advanced = start - best >= 80;
        if (sheep.state === 'spooked') lastSpook = t;
        // Going wide around rocks is normal. Only count a retreat as a
        // setback when a visible fright coincides with the loss of ground.
        if (advanced && remaining - best >= 80 && t - lastSpook <= 2) {
            reversal = true;
            challengeAt ??= t;
        }
        if (distance(sheep, anchor.sheep) >= 15) {
            anchor = frame;
            paused = false;
        }
        const still = Math.round((t - anchor.t) * 20) / 20;
        longestStill = Math.max(still, longestStill);
        if (still >= 5 && !paused) {
            paused = true;
            stallTimes.push(t);
            if (advanced) {
                stalledAfterProgress = true;
                challengeAt ??= t;
            }
        }
    }
    for (const command of commands) {
        const sheep = frames[Math.round(command.t * 20)].sheep;
        if (previous && previous.command.tactic === command.tactic &&
            distance(previous.command, command) <= 40 && distance(previous.sheep, sheep) < 15) repeats++;
        previous = {command, sheep};
    }
    return {stallTimes, repeats, longestStill, challengeAt, reversal, stalledAfterProgress};
}
