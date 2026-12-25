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
    assert.deepEqual(JSON.parse(api.levels()).slice(0, LEVELS.length), LEVELS.map(level => level.name));
    assert.equal(LEVELS.length, 15);
    LEVELS.forEach((level, index) => {
        const field = JSON.parse(api.load(index));
        assert.equal(field.chapter, -1);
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
    assert.throws(() => api.load(22), /Unknown level/);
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

function advance(frame, seconds) {
    for (let i = 0; i < seconds * 20; i++) frame(.05);
    return frame();
}

test('Ace finds the stranded dogs in order and each joins the next search', () => {
    const {api, frame} = openGame();
    assert.equal(JSON.parse(api.levels()).length, 22);
    const pack = ['ace', 'shep', 'duke', 'fido'];
    for (let chapter = 0; chapter < 3; chapter++) {
        assert.equal(JSON.parse(api.load(15 + chapter)).chapter, chapter);
        const start = advance(frame, 1);
        assert.equal(start.complete, false);
        assert.deepEqual(start.dogs.filter(d => d.state === 'dog').map(d => d.id), pack.slice(0, chapter + 1));
        const lost = start.dogs.find(d => d.state === 'lost');
        assert.equal(lost.id, pack[chapter + 1]);
        api.toggle(lost.id);
        api.move(lost.x, lost.y);
        assert.equal(frame().dogs.at(-1).destination, null);
        const reunion = advance(frame, 6);
        assert.equal(reunion.complete, true);
        assert.ok(reunion.dogs.every(d => d.state === 'dog'));
    }
});

test('a dog can guide every escaped flock through the gate and the sheep stay safe', () => {
    const {api, frame} = openGame();
    for (const [index, size] of [[18, 3], [19, 5], [20, 7]]) {
        const {pen} = JSON.parse(api.load(index));
        const start = advance(frame, 1);
        assert.equal(start.sheep.length, size);
        assert.equal(start.penned, 0);
        assert.equal(start.complete, false);
        const safe = new Set();
        for (const {x, y} of start.sheep) {
            api.move(x - 75, y);
            for (let i = 0; i < 90; i++) {
                for (const s of frame(.05).sheep) {
                    if (safe.has(s.id)) assert.equal(s.state, 'penned');
                    if (s.state === 'penned') {
                        assert.ok(s.x > pen.x && s.x < pen.x + pen.width && s.y > pen.y && s.y < pen.y + pen.height);
                        safe.add(s.id);
                    }
                }
            }
        }
        assert.equal(safe.size, size);
        assert.equal(frame().penned, size);
        assert.equal(frame().complete, true);
    }
});

test('the farmhouse waits for the last dog and restarting restores the whole pack', () => {
    const {api, frame} = openGame();
    const {pen} = JSON.parse(api.load(21));
    assert.equal(frame().dogs.length, 4);
    assert.ok(frame().dogs.every(d => d.selected));
    api.toggle('fido');
    api.move(pen.x + pen.width / 2, pen.y);
    const early = advance(frame, 7);
    assert.equal(early.penned, 3);
    assert.equal(early.complete, false);
    api.toggle('fido');
    api.move(pen.x + pen.width / 2, pen.y);
    const home = advance(frame, 8);
    assert.equal(home.complete, true);
    assert.equal(home.penned, 4);
    assert.equal(new Set(home.dogs.map(d => d.x)).size, 4);
    api.load(21);
    assert.equal(frame().penned, 0);
    assert.equal(frame().complete, false);
});

test('story dogs start in staggered rows without sending sheep off before the first pinch', () => {
    const {api, frame} = openGame();
    for (let level = 16; level <= 21; level++) {
        api.load(level);
        const pack = frame().dogs.filter(d => d.state === 'dog');
        for (let i = 1; i < pack.length; i++) {
            assert.ok(Math.abs(pack[i].x - pack[i - 1].x) >= 75);
            assert.ok(pack[i].y - pack[i - 1].y >= 115);
        }
        assert.ok(advance(frame, 1).sheep.every(s => s.state === 'grazing'));
    }
});
