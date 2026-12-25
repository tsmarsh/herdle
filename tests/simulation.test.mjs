import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { chapters, lessons, weatherForChapter } from '../dist/story.js';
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
        assert.equal(field.weather, weatherForChapter(-1));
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
    assert.throws(() => api.load(LEVELS.length + chapters.length), /Unknown level/);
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

test('the bridge delivers each lesson’s weather, team and waiting friends', () => {
    const {api, frame} = openGame();
    const passages = JSON.parse(api.passages());
    assert.equal(passages.length, 23);
    assert.deepEqual(JSON.parse(api.levels()).slice(LEVELS.length), passages.map(p => p.name));
    const pack = ['ace', 'shep', 'duke', 'fido'];
    lessons.forEach(({team, friends, drive, stray, timid, water}, chapter) => {
        const waiting = pack.slice(team, team + (friends?.length ?? 0));
        const field = JSON.parse(api.load(15 + chapter));
        assert.equal(field.chapter, chapter);
        assert.equal(field.weather, weatherForChapter(chapter));
        const start = frame();
        assert.equal(start.complete, false);
        assert.deepEqual(field.water, water ?? []);
        assert.equal(start.regrouping, !!stray);
        assert.equal(start.sheep.length, Number(!!drive) + Number(!!stray));
        assert.deepEqual(start.dogs.filter(d => d.state === 'dog').map(d => d.id), timid ? ['shep', 'fido'] : pack.slice(0, team));
        assert.deepEqual(start.dogs.filter(d => d.state === 'lost').map(d => d.id), waiting);
        for (const id of waiting) api.toggle(id);
        api.move(500, 450);
        assert.ok(frame().dogs.filter(d => d.state === 'lost').every(d => !d.selected && !d.destination));
    });
});

test('pinching each heart with a different dog reunites the whole pack', () => {
    const {api, frame} = openGame();
    api.load(23);
    const [duke, fido] = frame().dogs.filter(d => d.state === 'lost');
    api.move(duke.x, duke.y);
    const first = advance(frame, 6);
    assert.equal(first.dogs.find(d => d.id === duke.id).matchedBy, 'ace');
    assert.equal(first.penned, 1);
    api.toggle('ace');
    api.toggle('shep');
    api.move(fido.x, fido.y);
    const reunion = advance(frame, 6);
    assert.equal(reunion.complete, true);
    assert.ok(reunion.dogs.every(d => d.state === 'dog'));
});

test('the native gap and driving markers can be used to bring the last sheep home', () => {
    const {api, frame} = openGame();
    const {pen} = JSON.parse(api.load(25));
    const [gap] = frame().gaps;
    assert.equal(gap.guard, undefined);
    api.move(gap.x, gap.y);
    const guarded = advance(frame, 4);
    assert.equal(guarded.gaps[0].guard, 'ace');
    api.toggle('ace');
    api.toggle('shep');
    api.move(guarded.guidePoint.x, guarded.guidePoint.y);
    const home = advance(frame, 6);
    assert.equal(home.guidePoint, undefined);
    assert.equal(home.penned, 1);
    assert.equal(home.complete, true);
    const [ewe] = home.sheep;
    assert.equal(ewe.state, 'penned');
    assert.ok(ewe.x > pen.x && ewe.x < pen.x + pen.width && ewe.y > pen.y && ewe.y < pen.y + pen.height);
});

test('the last pasture resets the whole pack, flock and guards when replayed', () => {
    const {api, frame} = openGame();
    const last = LEVELS.length + chapters.length - 1;
    api.load(last);
    const opening = frame();
    assert.equal(opening.dogs.length, 4);
    assert.equal(opening.gaps.length, 3);
    assert.equal(opening.regrouping, true);
    const {x, y} = opening.gaps[0];
    api.move(x, y);
    assert.equal(advance(frame, 3).gaps[0].guard, 'ace');
    api.load(last);
    assert.deepEqual(frame(), opening);
});

test('story dogs start in staggered rows without sending sheep off before the first pinch', () => {
    const {api, frame} = openGame();
    for (let level = LEVELS.length; level < LEVELS.length + chapters.length; level++) {
        api.load(level);
        const pack = frame().dogs.filter(d => d.state === 'dog');
        for (let i = 1; i < pack.length; i++) {
            assert.ok(Math.abs(pack[i].x - pack[i - 1].x) >= 75);
            assert.ok(pack[i].y - pack[i - 1].y >= 115);
        }
        assert.ok(advance(frame, 1).sheep.every(s => s.state === 'grazing'));
    }
});
