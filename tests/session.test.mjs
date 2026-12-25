import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../dist/session.js';
import { chapters, weatherForChapter } from '../dist/story.js';
import { LEVELS } from '../dist/levels.js';
import { DEFAULT_CONFIG } from '../dist/config.js';

test('the storm follows the story when a player revisits a lesson', () => {
    const skies = chapters.map((_, index) => weatherForChapter(index));
    assert.deepEqual(skies, ['storm', 'rain', 'clearing', 'clear', 'clear', 'clear', 'clear']);
    assert.equal(weatherForChapter(-1), 'clear', 'Classic has its usual sunshine');
    assert.equal(weatherForChapter(0), 'storm', 'replaying the story brings back the storm');
});

test('the web game carries dog preferences into the story and reports only new orders for barking', () => {
    const settings = structuredClone(DEFAULT_CONFIG);
    settings.dogs[0].personality.speed = 0.5;
    const game = createSession(LEVELS.length, settings);
    const companion = game.journey.lostDogs[0];
    const point = companion.pos;
    const direct = () => game.move(point.x, point.y).map(dog => dog.id);
    assert.deepEqual(direct(), ['ace']);
    for (let i = 0; i < 100; i++) game.step(.05);
    assert.equal(game.step(0).complete, false, 'Ace is still on his way at half speed');
    assert.deepEqual(direct(), [], 'repeating the command cancels it silently');
    assert.equal(game.dogs[0].destination, null);
    assert.deepEqual(direct(), ['ace']);
    for (let i = 0; i < 100; i++) game.step(.05);
    assert.equal(game.step(0).complete, true);
    assert.deepEqual(direct(), [], 'no orders after a reunion');
});

function wait(game, seconds) {
    for (let i = 0; i < 20 * seconds; i++) game.step(.05);
    return game.step(0);
}

function send(game, point) {
    game.move(point.x, point.y);
    return wait(game, 8);
}

test('the orchard blocks a straight run, but the two turns lead Ace to Shep', () => {
    const game = createSession(LEVELS.length + 1);
    const shep = game.journey.lostDogs[0];
    assert.equal(send(game, shep.pos).complete, false);
    for (let i = 0; i < 2; i++) {
        const turn = game.journey.guidePoint;
        assert.equal(send(game, turn).complete, false);
        assert.ok(game.dogs[0].pos.dist(turn) < 10);
    }
    assert.equal(game.journey.guidePoint, undefined);
    assert.equal(send(game, shep.pos).complete, true);
});

test('the ewe needs a position behind her, with room for an off-centre approach', () => {
    const game = createSession(LEVELS.length + 2);
    const [ewe] = game.sheep;
    const {x, y} = ewe.pos;
    assert.equal(send(game, {x:x + 80, y}).complete, false, 'the pen side is wrong');
    assert.equal(send(game, {x:x - 230, y}).complete, false, 'too far away');
    assert.equal(send(game, {x:x - 75, y:y + 65}).complete, true);
    assert.ok(game.field.pen.contains(ewe));
    assert.equal(ewe.state, 'penned');
    assert.equal(wait(game, 5).penned, 1);
});

test('each bend needs fresh pressure and the whole sheep route clears the rocks', () => {
    const game = createSession(LEVELS.length + 3);
    const [ewe] = game.sheep;
    for (let leg = 1; leg <= 4; leg++) {
        const start = ewe.pos;
        const {x,y} = game.journey.guidePoint;
        game.move(x, y);
        for (let i = 0; i < 480; i++) {
            game.step(1/60);
            for (const rock of game.field.obstacles) {
                assert.ok(rock.pos.dist(ewe.pos) > rock.radius + ewe.radius);
            }
        }
        assert.ok(ewe.pos.dist(start) > 150);
        assert.equal(game.step(0).complete, leg === 4);
        assert.equal(ewe.state, leg === 4 ? 'penned' : 'grazing');
    }
    assert.ok(game.field.pen.contains(ewe));
});

test('neither one dog visiting both friends nor the pair travelling together can cover both stops', () => {
    const game = createSession(LEVELS.length + 4);
    const [duke, fido] = game.journey.lostDogs;
    assert.equal(send(game, duke.pos).penned, 1);
    assert.equal(send(game, fido.pos).complete, false);
    assert.equal(game.journey.rescuer(duke), undefined);
    game.dogs[1].selected = true;
    assert.equal(send(game, duke.pos).complete, false);
    assert.equal(game.journey.arrived, 1);
});

test('a solo push exposes the escape route and group orders leave the gate unguarded', () => {
    const game = createSession(LEVELS.length + 5);
    const {guidePoint, gap} = game.journey;
    const [ewe] = game.sheep;
    const start = ewe.pos;
    game.move(guidePoint.x, guidePoint.y);
    for (let i = 0; i < 80 && ewe.state !== 'spooked'; i++) game.step(.05);
    assert.equal(ewe.state, 'spooked');
    assert.ok(ewe.pos.dist(gap) < start.dist(gap));
    assert.equal(wait(game, 6).complete, false);
    assert.deepEqual(ewe.pos, start, 'another try is possible without restarting');
    assert.equal(send(game, gap).complete, false);
    game.dogs[1].selected = true;
    assert.equal(send(game, guidePoint).complete, false);
    assert.equal(game.journey.guarded, false);
    assert.equal(send(game, gap).complete, false);
});

test('either dog can hold the gap, but leaving midway stops the drive until the team regroups', () => {
    const game = createSession(LEVELS.length + 5);
    const [ace, shep] = game.dogs;
    const [ewe] = game.sheep;
    const {gap} = game.journey;
    ace.selected = false;
    shep.selected = true;
    send(game, gap);
    assert.equal(game.journey.guard, shep);
    ace.selected = true;
    shep.selected = false;
    const {x, y} = game.journey.guidePoint;
    game.move(x, y);
    wait(game, 2);
    assert.equal(ewe.state, 'flocking');
    const interrupted = ewe.pos;
    ace.selected = false;
    shep.selected = true;
    assert.equal(send(game, {x:200, y:200}).complete, false);
    assert.deepEqual(ewe.pos, interrupted);
    assert.equal(ewe.state, 'grazing');
    send(game, gap);
    ace.selected = true;
    shep.selected = false;
    assert.equal(send(game, game.journey.guidePoint).complete, true);
});

test('the tutorial waits for an order even at the widest flock radius', () => {
    const settings = structuredClone(DEFAULT_CONFIG);
    settings.settings.sheepFlockRadius = 300;
    for (const chapter of [2, 3, 5]) {
        const game = createSession(LEVELS.length + chapter, settings);
        wait(game, .5);
        assert.equal(game.sheep[0].state, 'grazing');
    }
});
