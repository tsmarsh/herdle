import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { chapters, lessons, storyField, weatherForChapter } from '../dist/story.js';

const script = readFileSync(new URL('../visionOS/Herdle/Simulation.js', import.meta.url), 'utf8');

// Exercise the actual app resource, with no browser, Node APIs or module loader.
function openGame() {
    const api = runInNewContext(script + '\nHerdle');
    const frame = (seconds = 0) => JSON.parse(api.step(seconds));
    return { api, frame };
}

test('the native chapter list opens the story directly, from the storm to the farmhouse', () => {
    const { api } = openGame();
    const names = JSON.parse(api.levels());
    assert.deepEqual(names, chapters);
    assert.equal(names.length, 29);
    assert.equal(names[0], 'Caught in the Storm');
    assert.equal(names[22], 'The Last Pasture');
    assert.equal(names[25], 'The Honey Tree');
    assert.equal(names.at(-1), 'The Breakfast Bell');
    for (const invalid of [-1, 0.5, names.length]) {
        assert.throws(() => api.load(invalid), /Unknown chapter/);
    }
});

test('pinches command only selected dogs and a repeated target cancels the order', () => {
    const { api, frame } = openGame();
    api.load(10);
    api.toggle('ace');
    api.toggle('shep');
    api.move(470, 540);
    const start = frame();
    assert.equal(start.voice, 'shep-ack');
    assert.equal(frame().voice, null);
    assert.deepEqual(start.dogs.map(d => d.destination), [null, {x:470, y:540}]);
    const after = frame(1 / 30);
    assert.equal(after.clicks, 1);
    assert.equal(after.elapsedTicks, 2);
    assert.ok(after.dogs[1].x > start.dogs[1].x);
    assert.equal(after.dogs[0].x, start.dogs[0].x);
    api.toggle('ace');
    api.move(360, 425);
    api.move(-1, 700);
    assert.deepEqual(frame().dogs.map(d => d.destination), Array(2).fill({x:360, y:425}));
    api.move(360, 425);
    assert.ok(frame().dogs.every(d => !d.destination));
    api.load(0);
    const fresh = frame();
    assert.equal(fresh.dogs[0].selected, true);
    assert.equal(fresh.voice, null);
    assert.equal(fresh.clicks, 0);
    assert.equal(fresh.elapsedTicks, 0);
    assert.equal(fresh.dogsUsed, 0);
    assert.equal(fresh.scorecard, null);
});

function advance(frame, seconds) {
    for (let i = 0; i < seconds * 20; i++) frame(.05);
    return frame();
}

test('the bridge delivers each lesson’s weather, team and waiting friends', () => {
    const {api, frame} = openGame();
    const passages = JSON.parse(api.passages());
    assert.deepEqual(passages.map(p => p.name), chapters);
    const pack = ['ace', 'shep', 'duke', 'fido'];
    lessons.forEach(({team, friends, flock = [], blackFlock = [], timid, water}, chapter) => {
        const waiting = pack.slice(team, team + (friends?.length ?? 0));
        const field = JSON.parse(api.load(chapter));
        assert.equal(field.chapter, chapter);
        assert.equal(field.weather, weatherForChapter(chapter));
        const {pen, blackPen, obstacles} = storyField(chapter);
        assert.deepEqual(field.pen, { x: pen.x, y: pen.y, width: pen.width, height: pen.height, gateSide: pen.gateSide });
        assert.deepEqual(field.blackPen, blackPen && {
            x: blackPen.x, y: blackPen.y, width: blackPen.width, height: blackPen.height, gateSide: blackPen.gateSide
        });
        assert.deepEqual(field.obstacles, obstacles.map(r => ({...r.pos, radius: r.radius})));
        const start = frame();
        assert.equal(start.complete, false);
        assert.equal(start.voice, null);
        assert.deepEqual(frame(), start);
        assert.deepEqual(start.dogs.filter(d => d.selected).map(d => d.id), [timid ? 'shep' : 'ace']);
        for (const animal of [...start.dogs, ...start.sheep]) {
            assert.ok([animal.x, animal.y, animal.angle].every(Number.isFinite));
            assert.equal(typeof animal.state, 'string');
            assert.equal(typeof animal.moving, 'boolean');
        }
        assert.deepEqual(field.water, water ?? []);
        assert.equal(start.regrouping, !blackPen && flock.length > 1);
        assert.deepEqual(start.sheep.map(s => [s.x, s.y, s.black]), [
            ...flock.map(p => [p.x, p.y, false]), ...blackFlock.map(p => [p.x, p.y, true])
        ]);
        assert.deepEqual(start.dogs.filter(d => d.state === 'dog').map(d => d.id), timid ? ['shep', 'fido'] : pack.slice(0, team));
        assert.deepEqual(start.dogs.filter(d => d.state === 'lost').map(d => d.id), waiting);
        for (const id of waiting) api.toggle(id);
        api.move(500, 450);
        assert.ok(frame().dogs.filter(d => d.state === 'lost').every(d => !d.selected && !d.destination));
    });
});

test('pinching each heart with a different dog reunites the whole pack', () => {
    const {api, frame} = openGame();
    api.load(8);
    const [duke, fido] = frame().dogs.filter(d => d.state === 'lost');
    api.move(duke.x, duke.y);
    const first = advance(frame, 6);
    assert.equal(first.dogs.find(d => d.id === duke.id).matchedBy, 'ace');
    assert.equal(first.penned, 1);
    assert.equal(first.dogsUsed, 1);
    assert.equal(first.scorecard, null);
    api.toggle('ace');
    api.toggle('shep');
    api.move(fido.x, fido.y);
    const reunion = advance(frame, 6);
    assert.equal(reunion.complete, true);
    assert.deepEqual(reunion.scorecard, {
        sheep: 3, clicks: 2, dogsUsed: 2, elapsedTicks: reunion.elapsedTicks,
        parSeconds: 15, parClicks: 3, parDogs: 2
    });
    assert.ok(reunion.dogs.every(d => d.state === 'dog'));
});

test('the native gap and driving markers can be used to bring the last sheep home', () => {
    const {api, frame} = openGame();
    const {pen} = JSON.parse(api.load(10));
    const [gap] = frame().gaps;
    assert.equal(gap.guard, undefined);
    api.move(gap.x, gap.y);
    const guarded = advance(frame, 4);
    assert.equal(guarded.gaps[0].guard, 'ace');
    api.toggle('ace');
    api.toggle('shep');
    const paw = frame().guidePoint;
    api.move(paw.x, paw.y);
    const first = advance(frame, 4);
    assert.equal(first.complete, false);
    assert.equal(first.gaps[0].guard, 'ace');
    assert.ok(first.guidePoint.x > paw.x);
    assert.ok(first.sheep[0].x > guarded.sheep[0].x);
    api.move(760, 490);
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
    const last = 22;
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
    for (const chapter of chapters.keys()) {
        api.load(chapter);
        const pack = frame().dogs.filter(d => d.state === 'dog');
        for (let i = 1; i < pack.length; i++) {
            assert.ok(Math.abs(pack[i].x - pack[i - 1].x) >= 75);
            assert.ok(pack[i].y - pack[i - 1].y >= 115);
        }
        assert.ok(advance(frame, 1).sheep.every(s => s.state === 'grazing'));
    }
});

test('a startled lamb’s pile crosses the bridge once without changing gameplay or dog randomness', () => {
    function chase(seed) {
        let strides = 0;
        const math = Object.create(Math);
        math.random = () => { strides++; return .5; };
        const api = runInNewContext(script + '\nHerdle', { Date: { now: () => seed }, Math: math });
        api.load(14);
        api.move(900, 450);
        const frames = [], piles = [];
        for (let i = 0; i < 20; i++) {
            const { droppings, ...frame } = JSON.parse(api.step(.05));
            if (droppings.length) assert.equal(frame.sheep[0].state, 'spooked');
            piles.push(...droppings);
            frames.push(frame);
        }
        api.load(14);
        assert.deepEqual(JSON.parse(api.step(0)).droppings, []);
        return { piles, gameplay: { frames, strides } };
    }
    const hit = chase(0), miss = chase(1);
    assert.equal(hit.piles.length, 1);
    assert.ok(Number.isFinite(hit.piles[0].x) && Number.isFinite(hit.piles[0].y));
    assert.deepEqual(miss.piles, []);
    assert.deepEqual(hit.gameplay, miss.gameplay);
});

test('the native game reports live guard counts and clears assignments on replay', () => {
    const { api, frame } = openGame();
    api.load(22);
    assert.deepEqual(frame().predators, []);
    api.load(24);
    const [wolf] = frame().predators;
    assert.equal(wolf.kind, 'wolf');
    assert.equal(wolf.required, 2);
    assert.equal(wolf.guardRadius, 160);
    assert.equal(wolf.guardedBy, 0);
    assert.equal(wolf.held, false);
    assert.equal(wolf.moving, false);
    assert.ok(Number.isFinite(wolf.angle));
    api.move(wolf.x, wolf.y);
    const [approach] = advance(frame, 2).predators;
    assert.equal(approach.guardedBy, 1);
    assert.equal(approach.moving, true);
    api.toggle('ace');
    api.toggle('shep');
    api.move(approach.x, approach.y);
    const [held] = advance(frame, 3).predators;
    assert.equal(held.held, true);
    assert.equal(held.moving, false);
    assert.equal(held.guardedBy, 2);
    api.load(24);
    assert.deepEqual(frame().predators, [wolf]);
});

test('on the tabletop a held left stick hands a running team over to Fido', () => {
    const { api, frame } = openGame();
    api.load(25);
    const selected = state => state.dogs.filter(d => d.selected).map(d => d.id);
    const moving = state => state.dogs.filter(d => d.moving).map(d => d.id);
    const guards = ['ace', 'shep', 'duke'];
    for (let i = 0; i < 10; i++) api.gamepad(0, 0, .33, 0, false, 1/60);
    const ready = frame(.05);
    assert.deepEqual(selected(ready), guards);
    assert.equal(ready.elapsedTicks, 0);
    assert.equal(ready.silver, undefined);
    assert.equal(ready.dogsUsed, 0);
    api.gamepad(.58, 0, 0, 0, false, 1/60);
    const running = frame(.05);
    assert.deepEqual(moving(running), guards);
    assert.ok(running.dogs[0].x > ready.dogs[0].x);
    assert.equal(running.dogs[0].y, ready.dogs[0].y);
    api.gamepad(.58, 0, -1, 0, false, 1/60);
    const handoff = frame(.05);
    assert.deepEqual(selected(handoff), ['fido']);
    assert.deepEqual(moving(handoff), ['fido']);
    assert.equal(handoff.dogsUsed, 4);
    assert.equal(handoff.clicks, 0);
    assert.equal(handoff.silver, true);
    api.resetGamepad();
    api.gamepad(.58, 0, -1, 0, false, 1/60);
    assert.deepEqual(moving(frame(.05)), []);
    api.gamepad(0, 0, 0, 0, false, 1/60);
    api.gamepad(0, -1, 0, 0, false, 1/60);
    assert.ok(frame(.05).dogs[3].y < handoff.dogs[3].y);
    api.gamepad(0, 0, 0, 0, false, 1/60);
    assert.deepEqual(moving(frame(.05)), []);
});

test('All excludes lost dogs, and only driving with a stick switches a rescue to silver', () => {
    const { api, frame } = openGame();
    api.load(8);
    api.gamepad(0, 0, 0, 0, true, .05);
    assert.deepEqual(frame().dogs.map(d => d.selected), [true, true, false, false]);
    api.load(0);
    api.gamepad(1, 0, 0, 0, false, .05);
    assert.equal(frame(.05).elapsedTicks, 0);
    api.gamepad(0, 0, 0, 0, false, .05);
    api.gamepad(1, -150/740, 0, 0, false, .05);
    let state = frame();
    for (let i = 0; i < 100 && !state.complete; i++) state = frame(.05);
    assert.equal(state.scorecard.silver, true);
    assert.equal(state.scorecard.sheep, 3);
    assert.equal(state.scorecard.dogsUsed, 1);
    assert.equal(state.scorecard.clicks, 0);
});

test('All or a right-stick flick recalls a solo dog deselected by pinch, with no score cost', () => {
    const { api, frame } = openGame();
    api.load(0);
    for (const [tilt, all] of [[0, true], [1, false]]) {
        api.toggle('ace');
        api.gamepad(0, 0, 0, 0, false, .05);
        assert.deepEqual(frame().dogs.map(d => d.selected), [false, false]);
        api.gamepad(0, 0, tilt, 0, all, .05);
        const ready = frame(.05);
        assert.deepEqual(ready.dogs.map(d => d.selected), [true, false]);
        assert.equal(ready.elapsedTicks, 0);
        assert.equal(ready.dogsUsed, 0);
        assert.equal(ready.silver, undefined);
    }
});
