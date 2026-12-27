import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../dist/config.js';
import { Dog, Obstacle, Pen, Sheep, splitPen } from '../dist/entities.js';
import { stepFlock } from '../dist/flock.js';
import Vector from '../dist/vector.js';

const field = { pen: new Pen(850, 300, 290, 300), water: [], obstacles: [] };
const lamb = (x = 500, y = 450) => new Sheep(x, y, 150);

function dog(x, y, id = 'ace') {
    const { name, key, color, personality } = DEFAULT_CONFIG.dogs.find(d => d.id === id);
    return new Dog(id, name, key, color, x, y, { ...personality, distractibility: 0 });
}

function advance(flock, dogs, frames, pasture = field) {
    for (let i = 0; i < frames; i++) stepFlock(flock, dogs, pasture, 1/60);
}

test('the same pressure steers away from either side, wherever the pen or the order is', () => {
    const left = dog(400, 450), right = dog(600, 450);
    left.setDestination(900, 700);
    right.setDestination(900, 700);
    const a = lamb(), b = lamb(), c = lamb(), d = lamb();
    advance([a], [left], 20);
    advance([b], [right], 20);
    advance([c], [left, right], 20);
    advance([d], [left], 20, { ...field, pen: new Pen(60, 300, 290, 300) });
    assert.ok(a.pos.x > 525 && b.pos.x < 475);
    assert.deepEqual(a.pos, d.pos);
    assert.deepEqual(c.pos, lamb().pos, 'equal and opposite pressure cancels');
    advance([c], [right], 20);
    assert.deepEqual(c.pos, b.pos, 'lifting one side of the pressure turns the sheep');
});

test('a sheep coasts after the dog leaves, then grazes without drifting towards the gate', () => {
    const ewe = lamb();
    advance([ewe], [dog(430, 450)], 10);
    assert.equal(ewe.state, 'flocking');
    const atRelease = ewe.pos;
    advance([ewe], [], 120);
    assert.ok(ewe.pos.x > atRelease.x && ewe.pos.x < 650);
    assert.equal(ewe.state, 'grazing');
    const atRest = ewe.pos;
    advance([ewe], [], 600);
    assert.deepEqual(ewe.pos, atRest);
});

test('an approaching dog can guide a long drive off centre, or turn the sheep by flanking', () => {
    function drive(y, target) {
        const ace = dog(235, y), ewe = lamb();
        ace.setDestination(...target);
        for (let i = 0; i < 240; i++) {
            ace.updateDog(1/60, [], 1200, 900);
            stepFlock([ewe], [ace], field, 1/60);
        }
        return ewe;
    }
    assert.equal(drive(460, [780, 460]).state, 'penned');
    assert.ok(drive(450, [480, 365]).pos.y > 485);
    assert.ok(drive(450, [480, 535]).pos.y < 415);
});

test('a timid ewe bolts from Shep but responds gently to Fido at the same distance', () => {
    const timid = { ...field, timid: true };
    const a = lamb(), b = lamb();
    advance([a], [dog(400, 450, 'shep')], 10, timid);
    advance([b], [dog(400, 450, 'fido')], 10, timid);
    assert.equal(a.state, 'spooked');
    assert.equal(b.state, 'flocking');
    assert.ok(a.pos.x > b.pos.x && b.pos.x > 500);
});

test('neighbours close ranks, leave each other room and match pace regardless of iteration order', () => {
    const pair = [lamb(), lamb(620)];
    pair[1].vel = new Vector(0, 100);
    const reverse = [lamb(620), lamb()];
    reverse[0].vel = new Vector(0, 100);
    advance(pair, [], 10);
    advance(reverse, [], 10);
    assert.ok(pair[0].pos.y > 450);
    assert.ok(pair[0].pos.x > 500 && pair[1].pos.x < 620);
    assert.deepEqual(pair, reverse.reverse());
    const close = [lamb(), lamb(520)];
    advance(close, [], 10);
    assert.ok(close[0].pos.x < 500 && close[1].pos.x > 520);
    const far = [lamb(), lamb(750)];
    advance(far, [], 30);
    assert.deepEqual(far, [lamb(), lamb(750)]);
});

test('sustained pressure cannot force a sheep through rock, water or a closed rail', () => {
    const rock = new Obstacle(600, 450, 65);
    const bank = { x: 535, y: 0, width: 180, height: 560 };
    for (const [pasture, ewe, dogPosition, outside] of [
        [{ ...field, obstacles: [rock] }, lamb(), [425, 450], s => s.pos.dist(rock.pos) >= rock.radius + s.radius],
        [{ ...field, water: [bank] }, lamb(), [425, 450], s => s.pos.x <= bank.x - s.radius],
        [field, lamb(950, 260), [950, 195], s => s.pos.y <= 300 - s.radius],
        [field, lamb(950, 640), [950, 705], s => s.pos.y >= 600 + s.radius],
        [field, lamb(1160, 450), [1185, 450], s => s.pos.x >= 1140 + s.radius],
    ]) {
        const ace = dog(...dogPosition);
        const start = ewe.pos;
        for (let i = 0; i < 120; i++) {
            advance([ewe], [ace], 1, pasture);
            assert.ok(outside(ewe));
            assert.notEqual(ewe.state, 'penned');
        }
        assert.ok(ewe.pos.dist(start) > 5);
    }
});

test('sheep can enter either mirrored gate, and make room for one another inside', () => {
    for (const mirror of [false, true]) {
        const pasture = mirror ? { ...field, pen: new Pen(60, 300, 290, 300) } : field;
        const flock = [lamb(600), lamb(mirror ? 650 : 550)];
        const ace = dog(mirror ? 840 : 360, 450);
        ace.heading = mirror ? Math.PI : 0;
        ace.setDestination(mirror ? 180 : 1020, 450);
        for (let i = 0; i < 180; i++) {
            ace.updateDog(1/60, [], 1200, 900);
            stepFlock(flock, [ace], pasture, 1/60);
        }
        assert.ok(flock.every(s => s.state === 'penned' && pasture.pen.contains(s)));
        assert.ok(flock[0].pos.dist(flock[1].pos) > 30);
        assert.ok(flock.every(s => s.vel.mag() === 0));
    }
});

test('each sheep balks at the wrong gate and can turn back through the matching gate', () => {
    const split = { ...field, blackPen: new Pen(60, 300, 290, 300) };
    for (const black of [false, true]) {
        const wrongGate = black ? 850 : 350;
        const toward = black ? 1 : -1;
        const ewe = new Sheep(wrongGate - toward * 50, 450, 150, black);
        const ace = dog(ewe.pos.x - toward * 75, 450);
        advance([ewe], [ace], 90, split);
        assert.ok((wrongGate - ewe.pos.x) * toward >= ewe.radius);
        assert.notEqual(ewe.state, 'penned');
        ace.pos.x = wrongGate + toward * 60;
        ace.heading = black ? Math.PI : 0;
        ace.setDestination(black ? 200 : 1000, 450);
        for (let i = 0; i < 250; i++) {
            ace.updateDog(1/60, [], 1200, 900);
            stepFlock([ewe], [ace], split, 1/60);
        }
        assert.equal(ewe.state, 'penned');
        assert.ok((black ? split.blackPen : split.pen).contains(ewe));
    }
});

test('mixed neighbours flock normally before a dog separates them', () => {
    const split = { ...field, blackPen: new Pen(60, 300, 290, 300) };
    const pair = [lamb(), new Sheep(610, 450, 150, true)];
    const white = [lamb(), lamb(610)];
    advance(pair, [], 15, split);
    advance(white, [], 15);
    assert.ok(pair[0].pos.x > 500);
    assert.deepEqual(pair.map(s => s.pos), white.map(s => s.pos));
});

test('the black pen has three solid rails too', () => {
    const split = { ...field, blackPen: new Pen(60, 300, 290, 300) };
    for (const [x, y, dx, dy, outside] of [
        [190, 260, 0, -70, s => s.pos.y <= 300 - s.radius],
        [190, 640, 0, 70, s => s.pos.y >= 600 + s.radius],
        [38, 450, -25, 0, s => s.pos.x <= 60 - s.radius]
    ]) {
        const ewe = new Sheep(x, y, 150, true);
        advance([ewe], [dog(x + dx, y + dy)], 100, split);
        assert.ok(outside(ewe));
        assert.notEqual(ewe.state, 'penned');
    }
});

test('a dog between two neighbours can split them even with the same fleece', () => {
    const pair = [lamb(525, 390), lamb(525, 510)];
    const ace = dog(445, 450);
    ace.setDestination(565, 460);
    for (let i = 0; i < 90; i++) {
        ace.updateDog(1/60, [], 1200, 900);
        stepFlock(pair, [ace], field, 1/60);
    }
    assert.ok(pair[0].pos.y < 315 && pair[1].pos.y > 575);
});

test('a divider always belongs to both halves and can never be a gate', () => {
    const horizontal = splitPen(75, 100, 290, 300, 'horizontal', 'top', 'right');
    assert.deepEqual(horizontal.pen, new Pen(75, 100, 290, 150, 'top'));
    assert.deepEqual(horizontal.blackPen, new Pen(75, 250, 290, 150, 'right'));
    const vertical = splitPen(75, 100, 290, 300, 'vertical', 'bottom', 'right');
    assert.deepEqual(vertical.pen, new Pen(75, 100, 145, 300, 'bottom'));
    assert.deepEqual(vertical.blackPen, new Pen(220, 100, 145, 300, 'right'));
    for (const gates of [['horizontal','bottom','left'], ['horizontal','left','top'],
                         ['vertical','right','top'], ['vertical','top','left']]) {
        assert.throws(() => splitPen(75, 100, 290, 300, ...gates), /outside/);
    }
});

test('each gate admits its own fleece from the configured side and blocks the other', () => {
    for (const gates of [['horizontal','top','bottom'], ['horizontal','right','left'],
                         ['vertical','left','right'], ['vertical','bottom','top']]) {
        const pasture = { ...field, ...splitPen(455, 300, 290, 300, ...gates) };
        for (const [pen, black] of [[pasture.pen,false], [pasture.blackPen,true]]) {
            const outward = pen.gate.sub(pen.center).normalize();
            const start = pen.gate.add(outward.mul(35));
            const pressure = start.add(outward.mul(40));
            const ace = dog(pressure.x, pressure.y);
            const matched = new Sheep(start.x, start.y, 150, black);
            const wrong = new Sheep(start.x, start.y, 150, !black);
            advance([matched], [ace], 90, pasture);
            advance([wrong], [ace], 90, pasture);
            assert.equal(matched.state, 'penned', pen.gateSide);
            assert.ok(pen.contains(matched));
            assert.notEqual(wrong.state, 'penned');
            assert.ok(!pen.contains(wrong));
        }
    }
});

test('opening a top gate closes the old left entrance', () => {
    const pasture = { ...field, pen: new Pen(850, 300, 290, 300, 'top') };
    const ewe = lamb(795);
    advance([ewe], [dog(755, 450)], 120, pasture);
    assert.ok(ewe.pos.x <= pasture.pen.x - ewe.radius);
    assert.notEqual(ewe.state, 'penned');
});
