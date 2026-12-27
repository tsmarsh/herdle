import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../dist/session.js';
import { chapters, weatherForChapter } from '../dist/story.js';
import { DEFAULT_CONFIG } from '../dist/config.js';
import { plays } from '../playtest/routes.mjs';

test('the storm follows the story when a player revisits a lesson', () => {
    const skies = chapters.map((_, index) => weatherForChapter(index));
    assert.deepEqual(skies.slice(0, 3), ['storm', 'rain', 'clearing']);
    assert.deepEqual(skies.slice(16, 18), ['rain', 'clearing']);
    assert.ok(skies.slice(3, 16).concat(skies.slice(18)).every(sky => sky === 'clear'));
    assert.equal(weatherForChapter(0), 'storm', 'replaying the story brings back the storm');
});

test('the web game carries dog preferences into the story and reports only new orders for barking', () => {
    const settings = structuredClone(DEFAULT_CONFIG);
    settings.dogs[0].personality.speed = 0.5;
    const game = createSession(0, settings);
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

function lesson(number, config) {
    return createSession(number - 1, config);
}

function wait(game, seconds) {
    for (let i = 0; i < 20 * seconds; i++) game.step(.05);
    return game.step(0);
}

function send(game, point) {
    game.move(point.x, point.y);
    return wait(game, 8);
}

test('one click directs the whole team, including redirects and cancellations', () => {
    const game = lesson(9);
    const [ace, shep, lost] = game.dogs;
    game.move(-1, 450);
    game.move(500, NaN);
    ace.selected = false;
    game.move(500, 450);
    lost.selected = true;
    game.move(500, 450);
    const ready = wait(game, 1);
    assert.equal(ready.clicks, 0);
    assert.equal(ready.elapsedTicks, 0);
    assert.equal(ready.dogsUsed, 0);
    assert.equal(ready.scorecard, null);

    ace.selected = shep.selected = true;
    assert.deepEqual(game.move(500, 450), [ace, shep]);
    assert.equal(game.step(0).clicks, 1);
    game.move(300, 330);
    assert.equal(game.step(0).clicks, 2);
    assert.deepEqual(game.move(300, 330), []);
    assert.equal(game.step(0).clicks, 3);
    assert.equal(game.step(0).dogsUsed, 2, "count each working dog only once");
    assert.equal(wait(game, 1).elapsedTicks, 60, 'the clock keeps running while the dogs wait');
});

test('the stopwatch counts only active simulation ticks through the reunion', () => {
    const game = lesson(1);
    const friend = game.journey.lostDogs[0].pos;
    wait(game, 2);
    game.move(friend.x, friend.y);
    assert.equal(game.step(0).elapsedTicks, 0);
    assert.equal(game.step(1 / 120).elapsedTicks, 0);
    assert.equal(game.step(1 / 120).elapsedTicks, 1);
    assert.equal(game.step(0).elapsedTicks, 1);
    let ticks = 1;
    let finish;
    do {
        finish = game.step(1 / 60);
        ticks++;
    } while (!finish.complete && ticks < 600);
    assert.equal(finish.complete, true);
    assert.equal(finish.elapsedTicks, ticks);
    game.move(100, 100);
    assert.deepEqual(wait(game, 1), finish, 'orders and time after the win leave the result intact');
});

test('the orchard blocks a straight run, but the two turns lead Ace to Shep', () => {
    const game = lesson(4);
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

test('By the Brook responds before Ace stops, then keeps responding to changes of direction', () => {
    const settings = structuredClone(DEFAULT_CONFIG);
    settings.dogs[0].personality.distractibility = 0;
    function approach() {
        const game = lesson(5, settings);
        const paw = game.journey.guidePoint;
        game.move(paw.x, paw.y);
        wait(game, .5);
        assert.ok(game.dogs[0].destination, 'Ace is still running');
        assert.equal(game.sheep[0].state, 'flocking');
        assert.ok(game.journey.guidePoint.x > paw.x, 'the paw follows the lamb');
        return game;
    }

    const above = approach(), below = approach(), away = approach();
    const start = above.sheep[0].pos;
    for (const [game, x, y] of [[above, 600, 220], [below, 600, 680], [away, 50, 760]]) {
        assert.equal(send(game, {x, y}).complete, false);
        assert.equal(game.sheep[0].state, 'grazing');
    }
    assert.ok(above.sheep[0].pos.y > start.y + 20);
    assert.ok(below.sheep[0].pos.y < start.y - 20);
    assert.ok(away.sheep[0].pos.dist(start) < 60, 'the lamb settles when Ace leaves');

    const follow = approach();
    assert.equal(wait(follow, 5).penned, 0, 'the initial nudge cannot deliver the lamb');
    assert.equal(send(follow, {x:760, y:450}).complete, true);
    assert.equal(follow.journey.guidePoint, undefined);
    assert.ok(follow.field.pen.contains(follow.sheep[0]));
});

// Sample the moving paw as a player would, leaving a pending order alone
// until the target has moved far enough that another tap won't cancel it.
function drive(number, target) {
    const settings = structuredClone(DEFAULT_CONFIG);
    settings.dogs[0].personality.distractibility = 0;
    const game = lesson(number, settings);
    const {pen, obstacles} = game.field;
    const [ewe] = game.sheep;
    const approach = Math.min(...obstacles.map(o => o.pos.x));
    let crossing;
    for (let tick = 0; tick < 600; tick++) {
        if (tick % 14 === 0) {
            const point = target ? target(ewe, pen) : game.journey.guidePoint;
            const pending = game.dogs[0].destination;
            if (!pending || pending.dist(point) > 22) game.move(point.x, point.y);
        }
        const score = game.step(.05);
        if (ewe.pos.x >= approach) crossing ??= ewe.pos;
        if (score.complete) break;
    }
    return {crossing, pen, ewe, obstacles, complete: game.step(0).complete};
}

test('following the paw turns the ewe round the foot of the stone wall directly into the lane', () => {
    const {crossing, pen, ewe, obstacles, complete} = drive(7);
    const end = Math.max(...obstacles.map(o => o.pos.y + o.radius));
    assert.ok(crossing && crossing.y > end, 'take the open end of the wall');
    assert.ok(crossing.y > pen.y && crossing.y < pen.y + pen.height, 'already lined up with the gate');
    assert.ok(complete && pen.contains(ewe));
});

test('the switchback rewards swinging wide and then turning back towards the pen', () => {
    const direct = drive(8, (ewe, pen) => ewe.pos.add(ewe.pos.sub(pen.center).normalize().mul(85)));
    assert.equal(direct.crossing, undefined, 'pushing directly towards the pen stalls at the stones');
    const {crossing, pen, ewe, obstacles, complete} = drive(8);
    const end = Math.min(...obstacles.map(o => o.pos.y - o.radius));
    assert.ok(crossing && crossing.y < end, 'the paw takes the opposite bend this time');
    assert.ok(crossing.y < pen.y, 'the ewe must come back down to reach the gate');
    assert.ok(complete && pen.contains(ewe));
});

test('a cancelled order still puts pressure on a lamb if Ace coasts close enough', () => {
    const game = lesson(5);
    const [ace] = game.dogs;
    const [sheep] = game.sheep;
    const start = sheep.pos;
    const paw = game.journey.guidePoint;
    game.move(paw.x, paw.y);
    wait(game, .4);
    assert.ok(ace.pos.dist(start) > sheep.warnRadius);
    assert.deepEqual(game.move(paw.x, paw.y), []);
    wait(game, 1);
    assert.ok(ace.pos.dist(start) < sheep.warnRadius);
    assert.ok(sheep.pos.x > start.x);
    assert.equal(game.step(0).complete, false);
});

test('neither one dog visiting both friends nor the pair travelling together can cover both stops', () => {
    const game = lesson(9);
    const [duke, fido] = game.journey.lostDogs;
    assert.equal(send(game, duke.pos).penned, 1);
    assert.equal(send(game, fido.pos).complete, false);
    assert.equal(game.journey.rescuer(duke), undefined);
    game.dogs[1].selected = true;
    assert.equal(send(game, duke.pos).complete, false);
    assert.equal(game.journey.arrived, 1);
});

test('the open gate needs a second dog even if one dog pens the sheep and then stands watch', () => {
    const game = lesson(11);
    const [gap] = game.journey.gaps;
    position(game, 'shep', {x:265, y:490});
    const home = position(game, 'shep', {x:750, y:490});
    assert.equal(home.penned, 1);
    assert.equal(home.complete, false);
    assert.equal(game.journey.guards[0], undefined);
    assert.equal(position(game, 'shep', gap).complete, false);
    assert.equal(game.journey.guards[0].id, 'shep');
    assert.equal(position(game, 'ace', {x:820, y:490}).complete, true);
});

test('the tutorial waits for an order even at the widest flock radius', () => {
    const settings = structuredClone(DEFAULT_CONFIG);
    settings.settings.sheepFlockRadius = 300;
    for (const chapter of chapters.keys()) {
        const game = createSession(chapter, settings);
        wait(game, .5);
        assert.ok(game.sheep.every(s => s.state === 'grazing'));
    }
});

function direct(game, which, x, y) {
    game.dogs.forEach(dog => dog.selected = which.includes(dog.id));
    game.move(x, y);
    return wait(game, 12);
}

function position(game, dog, point) {
    return direct(game, [dog], point.x, point.y);
}

test('Shep keeps running until Ace catches up a third time', () => {
    const game = lesson(2);
    const [shep] = game.journey.lostDogs;
    const places = new Set();
    for (let visit = 1; visit <= 3; visit++) {
        places.add(Math.round(shep.pos.x));
        assert.equal(send(game, shep.pos).complete, visit === 3);
    }
    assert.equal(places.size, 3);
});

test('the route round the hedge and the split paths to Clover Field each need detours', () => {
    const hedge = lesson(3);
    const [shep] = hedge.journey.lostDogs;
    assert.equal(send(hedge, shep.pos).complete, false);
    send(hedge, {x:445, y:735});
    send(hedge, {x:755, y:735});
    assert.equal(send(hedge, shep.pos).complete, true);
    const game = lesson(10);
    const [duke, fido] = game.journey.lostDogs;
    position(game, 'ace', duke.pos);
    position(game, 'shep', fido.pos);
    assert.equal(game.journey.arrived, 0);
});

test('a timid sheep reacts to the approaching dog, even before that dog reaches its destination', () => {
    for (const n of [15, 16, 21]) {
        for (const id of ['shep', 'fido']) {
            const game = lesson(n);
            const sheep = game.sheep.at(-1);
            game.dogs.forEach(dog => dog.selected = dog.id === id);
            game.move(sheep.pos.x, sheep.pos.y);
            for (let i = 0; i < 180 && sheep.state === 'grazing'; i++) game.step(1/60);
            assert.equal(sheep.state, id === 'shep' ? 'spooked' : 'flocking', chapters[n - 1]);
            if (id === 'shep') assert.match(game.journey.feedback, /Shep/);
        }
    }
});

test('either sheep can move before the flock gathers in The Quiet Fold', () => {
    const game = lesson(21);
    const [leader, stray] = game.sheep;
    const start = leader.pos;
    position(game, 'fido', {x:start.x - 70, y:start.y});
    assert.ok(leader.pos.dist(start) > 20);
    assert.ok(leader.pos.dist(stray.pos) > 150);
    assert.equal(game.journey.regrouping, true);
});

test('the rising brook stops a direct order, even on the fastest setting', () => {
    const settings = structuredClone(DEFAULT_CONFIG);
    settings.dogs[0].personality.speed = 2;
    const game = lesson(17, settings);
    const [shep] = game.journey.lostDogs;
    assert.equal(send(game, shep.pos).complete, false);
    assert.ok(game.dogs[0].pos.x < game.field.water[0].x);
    assert.match(game.journey.feedback, /water/);
    send(game, {x:370,y:730});
    send(game, {x:785,y:730});
    assert.equal(send(game, shep.pos).complete, true);
});

test('a direct order to the guard post at the Broken Ford is blocked by the brook', () => {
    const game = lesson(22);
    const [gap] = game.journey.gaps;
    position(game, 'ace', gap);
    assert.equal(game.journey.guards[0], undefined);
    assert.ok(game.dogs[0].pos.x < game.field.water[0].x);
});

test('the paw splits the lambs, then works behind the fleece still outside', () => {
    const settings = structuredClone(DEFAULT_CONFIG);
    settings.dogs[0].personality.distractibility = 0;
    const pair = lesson(28, settings);
    const [a, b] = pair.sheep;
    const between = a.pos.add(b.pos).mul(.5);
    assert.deepEqual(pair.journey.guidePoint, between);
    const distance = a.pos.dist(b.pos);
    assert.equal(send(pair, between).penned, 0);
    assert.ok(a.pos.dist(b.pos) > distance + 100);
    assert.equal(pair.journey.regrouping, false);

    const game = lesson(27, settings);
    const [white, black] = game.sheep;
    assert.deepEqual([white.black, black.black], [false, true]);
    const first = send(game, game.field.pen.gate);
    assert.equal(first.penned, 1);
    assert.equal(first.complete, false);
    assert.equal(white.state, 'penned');
    assert.match(game.journey.feedback, /black sign/);
    assert.ok(game.journey.guidePoint.x < black.pos.x, 'the paw points back towards the second lane');
});

test('The Breakfast Bell needs a watch and a second dog near either gate after sorting', () => {
    const settings = structuredClone(DEFAULT_CONFIG);
    for (const dog of settings.dogs) dog.personality.distractibility = 0;
    for (const finalPen of ['pen', 'blackPen']) {
        const game = lesson(29, settings);
        const [shield] = game.journey.gaps;
        // Stop just short of the shield. The flocks can still go home.
        position(game, 'ace', { x:shield.x - 85, y:shield.y });
        const [, [driver, orders]] = plays[game.chapter];
        for (const [x,y] of orders) position(game, driver, { x,y });
        assert.equal(game.step(0).penned, 4);
        assert.equal(game.step(0).complete, false);
        assert.match(game.journey.feedback, /shield/);
        const gate = game.field[finalPen];
        position(game, driver, { x:105, y:545 });
        position(game, driver, { x:105, y:gate.center.y });
        assert.equal(position(game, 'ace', shield).complete, false);
        assert.match(game.journey.feedback, /either gate/);
        assert.equal(position(game, driver, { x:gate.x, y:gate.center.y }).complete, true);
    }
});
