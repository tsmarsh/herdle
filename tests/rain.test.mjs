import test from 'node:test';
import assert from 'node:assert/strict';
import { rain } from '../dist/weather.js';

// Record the streaks in screen coordinates. No pixel snapshots or DOM needed.
function streaks(weather, time, width, height) {
    const drops = [];
    rain({
        beginPath() {}, stroke() {},
        moveTo(x, y) { drops.push([x, y]); },
        lineTo(x, y) { drops.at(-1).push(x, y); }
    }, weather, time, width, height);
    return drops;
}

test('the orchard stays rainy but less intense than the opening storm', () => {
    for (const [w, h] of [[390, 844], [1440, 900], [3840, 2160]]) {
        const orchard = streaks('rain', 0, w, h);
        assert.ok(orchard.length > 0);
        assert.ok(orchard.length < streaks('storm', 0, w, h).length);
    }
});

test('rain follows the scene clock, with repeatable stills and wind-driven motion', () => {
    const frame = t => streaks('storm', t, 1440, 900);
    const start = frame(1000);
    const next = frame(1016);
    assert.deepEqual(frame(1000), start);
    for (const [i, [x, y, tailX, tailY]] of start.entries()) {
        if (x > 1400 || y > 850) continue; // A drop can wrap at the edge.
        const [u, v] = next[i];
        assert.ok(u > x && v > y);
        assert.ok(x > tailX && y > tailY);
    }
});
