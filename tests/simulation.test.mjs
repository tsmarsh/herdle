import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { LEVELS } from '../dist/levels.js';
import { DEFAULT_CONFIG } from '../dist/config.js';

const script = readFileSync(new URL('../visionOS/Herdle/Simulation.js', import.meta.url), 'utf8');

// Exercise the actual app resource, with no browser, Node APIs or module loader.
function openGame() {
    const api = runInNewContext(script + '\nHerdle');
    const frame = (seconds = 0) => JSON.parse(api.step(seconds));
    return { api, frame };
}

test('native level picker and scene data match every campaign layout', () => {
    const { api, frame } = openGame();
    assert.deepEqual(JSON.parse(api.levels()), LEVELS.map(level => level.name));
    assert.equal(LEVELS.length, 15);
    LEVELS.forEach((level, index) => {
        const field = JSON.parse(api.load(index));
        const {pen, obstacles, cliffs = []} = level.setupEnvironment(1200, 900);
        assert.deepEqual(field.pen, { x: pen.x, y: pen.y, width: pen.width, height: pen.height });
        assert.deepEqual(field.obstacles, obstacles.map(r => ({...r.pos, radius: r.radius})));
        assert.deepEqual(field.cliffs, cliffs.map(c => ({...c.pos, width: c.width, height: c.height})));
        const start = frame();
        assert.equal(start.sheep.length, level.numSheep);
        const team = DEFAULT_CONFIG.dogs.filter(d => level.availableDogs.includes(d.key));
        assert.deepEqual(start.dogs.map(d => d.id), team.map(d => d.id));
        assert.deepEqual(start.dogs.map(d => d.selected), team.map((_, i) => i === 0));
        assert.equal(start.complete, false);
        assert.deepEqual(frame(), start);
        const next = frame(1 / 60);
        for (const animal of [...next.dogs, ...next.sheep]) {
            assert.ok([animal.x, animal.y, animal.angle].every(Number.isFinite));
            assert.equal(typeof animal.state, 'string');
            assert.equal(typeof animal.moving, 'boolean');
        }
    });
    assert.throws(() => api.load(15), /Unknown level/);
});

test('pinches command only selected dogs and a repeated target cancels the order', () => {
    const { api, frame } = openGame();
    api.load(2);
    api.toggle('ace');
    api.toggle('duke');
    api.move(470, 540);
    const start = frame();
    assert.deepEqual(start.dogs.map(d => d.destination), [null, {x:470, y:540}]);
    const after = frame(1 / 30);
    assert.ok(after.dogs[1].x > start.dogs[1].x);
    assert.equal(after.dogs[0].x, start.dogs[0].x);
    api.toggle('ace');
    api.move(360, 425);
    api.move(-1, 700);
    assert.deepEqual(frame().dogs.map(d => d.destination), Array(2).fill({x:360, y:425}));
    api.move(360, 425);
    assert.ok(frame().dogs.every(d => !d.destination));
    api.load(0);
    assert.equal(frame().dogs[0].selected, true);
});
