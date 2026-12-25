import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../dist/session.js';
import { chapters, weatherForChapter } from '../dist/story.js';
import { DEFAULT_CONFIG } from '../dist/config.js';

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

test('the first solo sheep move as soon as Ace reaches the right side, before he brakes', () => {
    const settings = structuredClone(DEFAULT_CONFIG);
    settings.dogs[0].personality.distractibility = 0;
    for (const [n, deadline] of [[5, .5], [6, 1.2], [7, 1], [8, 1]]) {
        const game = lesson(n, settings);
        const [ace] = game.dogs;
        const [sheep] = game.sheep;
        const start = sheep.pos;
        const paw = game.journey.guidePoint;
        const toward = start.sub(paw).normalize();
        game.move(paw.x, paw.y);
        for (let frame = 0; frame < deadline * 60; frame++) {
            game.step(1/60);
            const away = start.sub(ace.pos);
            const behind = away.x * toward.x + away.y * toward.y >= away.mag() * .5;
            if (behind && away.mag() <= sheep.warnRadius) break;
            assert.deepEqual(sheep.pos, start, 'wait until Ace is in position');
        }
        assert.ok(ace.destination, 'Ace is still heading towards the paw');
        assert.equal(sheep.state, 'flocking', chapters[n - 1]);
        assert.ok(sheep.pos.dist(start) > 0);
        assert.equal(game.journey.guidePoint, undefined);
    }
    const game = lesson(5, settings);
    const paw = game.journey.guidePoint;
    game.move(paw.x, paw.y);
    assert.equal(wait(game, 3.25).penned, 1, 'the lamb trots straight home');
});

test('cancelling just outside the pressure zone keeps the lamb grazing as Ace coasts in', () => {
    const game = lesson(5);
    const [ace] = game.dogs;
    const [sheep] = game.sheep;
    const paw = game.journey.guidePoint;
    game.move(paw.x, paw.y);
    wait(game, .4);
    assert.ok(ace.pos.dist(sheep.pos) > sheep.warnRadius);
    game.move(paw.x, paw.y);
    wait(game, 1);
    assert.ok(ace.pos.dist(sheep.pos) < sheep.warnRadius);
    assert.equal(sheep.state, 'grazing');
    assert.equal(send(game, paw).penned, 1);
});

test('the ewe needs a position behind her, with room for an off-centre approach', () => {
    const game = lesson(5);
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
    const game = lesson(8);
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
    const game = lesson(9);
    const [duke, fido] = game.journey.lostDogs;
    assert.equal(send(game, duke.pos).penned, 1);
    assert.equal(send(game, fido.pos).complete, false);
    assert.equal(game.journey.rescuer(duke), undefined);
    game.dogs[1].selected = true;
    assert.equal(send(game, duke.pos).complete, false);
    assert.equal(game.journey.arrived, 1);
});

test('a solo push exposes the escape route and group orders leave the gate unguarded', () => {
    const game = lesson(11);
    const {guidePoint, gaps:[gap]} = game.journey;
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
    assert.equal(game.journey.guards[0], undefined);
    assert.equal(send(game, gap).complete, false);
});

test('either dog can hold the gap, but leaving midway stops the drive until the team regroups', () => {
    const game = lesson(11);
    const [ace, shep] = game.dogs;
    const [ewe] = game.sheep;
    const [gap] = game.journey.gaps;
    ace.selected = false;
    shep.selected = true;
    send(game, gap);
    assert.equal(game.journey.guards[0], shep);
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

test('the left-facing drive needs Ace on the other side', () => {
    const game = lesson(6);
    assert.equal(send(game, {x:520, y:490}).complete, false);
    assert.equal(send(game, {x:720, y:490}).complete, true);
});

test('timid sheep shy away from Shep even when Fido joins the same order', () => {
    for (const n of [15,16,21]) {
        const game = lesson(n);
        const {x,y} = game.journey.guidePoint;
        const start = game.sheep.map(s => s.pos);
        direct(game, ['shep','fido'], x, y);
        assert.deepEqual(game.sheep.map(s => s.pos), start);
        assert.match(game.journey.feedback, /Shep/);
        position(game, 'shep', {x:150,y:150});
        assert.notDeepEqual(game.sheep.map(s => s.pos), start);
    }
});

test('The Quiet Fold requires regrouping and a gentle dog on both approaches', () => {
    const game = lesson(21);
    const [leader, stray] = game.sheep;
    const start = leader.pos;
    position(game, 'fido', {x:start.x - 90, y:start.y});
    assert.deepEqual(leader.pos, start, 'the leader waits for the stray');
    assert.equal(game.journey.regrouping, true);
    position(game, 'shep', game.journey.guidePoint);
    assert.equal(game.journey.regrouping, true);
    position(game, 'shep', {x:160,y:200});
    position(game, 'fido', game.journey.guidePoint);
    assert.equal(game.journey.regrouping, false);
    assert.ok(leader.pos.dist(stray.pos) < 70);
    position(game, 'shep', game.journey.guidePoint);
    assert.deepEqual(leader.pos, start);
    position(game, 'shep', {x:160,y:200});
    assert.equal(position(game, 'fido', game.journey.guidePoint).penned, 2);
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

test('The Broken Ford needs a dry detour and a guard who stays across the water', () => {
    const game = lesson(22);
    const [gap] = game.journey.gaps;
    position(game, 'ace', gap);
    assert.equal(game.journey.guards[0], undefined);
    assert.equal(position(game, 'shep', game.journey.guidePoint).penned, 0);
    position(game, 'shep', {x:120,y:430});
    position(game, 'ace', {x:215,y:795});
    position(game, 'ace', {x:780,y:795});
    position(game, 'ace', gap);
    assert.equal(game.journey.guards[0].id, 'ace');
    assert.equal(position(game, 'shep', game.journey.guidePoint).complete, true);
});

test('The Last Pasture needs each posted dog, a regroup, a turn and a change of watch', () => {
    const game = lesson(23);
    const j = game.journey;
    const [a,b,c] = j.gaps;
    position(game, 'ace', a);
    position(game, 'shep', b);
    position(game, 'fido', j.guidePoint);
    assert.equal(j.regrouping, true, 'an undefended gap lets the stray bolt');
    position(game, 'fido', {x:125,y:630});
    position(game, 'duke', c);
    position(game, 'fido', {x:535,y:220});
    assert.equal(j.regrouping, true, 'guarding alone cannot replace gathering');
    position(game, 'fido', j.guidePoint);
    assert.equal(j.regrouping, false);
    assert.deepEqual(j.gaps, [a,b,c]);
    assert.equal(position(game, 'fido', j.guidePoint).complete, false);
    assert.notDeepEqual(j.gaps[1], b);
    assert.deepEqual(j.guards.map(d => d?.id), ['ace',undefined,'duke']);
    assert.equal(position(game, 'fido', j.guidePoint).penned, 0, 'the old guard is out of position');
    assert.equal(position(game, 'shep', j.gaps[1]).penned, 2);
    assert.ok(game.sheep.every(s => game.field.pen.contains(s)));
});

// Explicit playable routes cover the remaining second lessons, including ones
// without permanent hints. Each coordinate is an order on the actual field.
test('every remaining field has a route through to the pen', () => {
    for (const [n, moves] of [
        [7, [['ace',410,175], ['ace',310,610]]],
        [10,[['ace',460,85], ['ace',740,120], ['ace',960,215], ['shep',415,815], ['shep',755,814], ['shep',960,685]]],
        [12,[['ace',705,175], ['shep',395,245], ['shep',295,610]]],
        [13,[['ace',392,744], ['ace',390,400]]],
        [14,[['ace',344,549], ['ace',450,180], ['ace',350,578]]],
        [15,[['fido',385,465]]],
        [16,[['fido',425,745], ['fido',325,240]]],
        [18,[['ace',365,205], ['ace',265,683]]],
        [19,[['ace',640,190], ['shep',650,725], ['duke',370,455]]],
        [20,[['ace',330,110], ['shep',820,140], ['duke',795,785], ['fido',440,230], ['shep',365,805], ['fido',340,568]]]
    ]) {
        const game = lesson(n);
        for (const [id,x,y] of moves) {
            assert.equal(game.step(0).complete, false, 'unexpected shortcut in ' + n);
            direct(game,[id],x,y);
        }
        assert.equal(game.step(0).complete, true, chapters[n - 1]);
        assert.ok(game.sheep.every(s => game.field.pen.contains(s)));
    }
});
