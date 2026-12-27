import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GamepadSticks } from '../dist/gamepad.js';

test('a resting controller leaves the starting dog alone and the left stick scales smoothly', () => {
    const sticks = new GamepadSticks();
    const move = (x, y) => sticks.sample(x, y, .1, -.08, false, 4, 1/60);
    assert.deepEqual(move(.08, -.1), { x: 0, y: 0 });
    assert.ok(Math.abs(move(.58, 0).x - .5) < .001);
    const diagonal = move(1, -1);
    assert.equal(diagonal.x, -diagonal.y);
    assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < .001);
    assert.deepEqual(move(0, 0), { x: 0, y: 0 });
});

test('flicking to Shep and releasing through the three-dog zone never commands the other dogs', () => {
    const sticks = new GamepadSticks();
    const seen = [];
    for (const x of [.28, .41, .72, 1, .9, .46, .36, .31, .25, .12, 0, -.1, 0]) {
        const {selection} = sticks.sample(0, 0, x, 0, false, 4, 1/60);
        if (selection) seen.push(selection);
    }
    assert.deepEqual(seen, [[1]]);
});

test('a deliberate shallow tilt chooses three dogs at different polling rates', () => {
    for (const fps of [30, 60, 120]) {
        const sticks = new GamepadSticks();
        const choose = (x, y) => sticks.sample(0, 0, x, y, false, 4, 1/fps).selection;
        assert.deepEqual(choose(.7, -.7), [0, 1]);
        const changes = [];
        for (let i = 0; i < fps / 4; i++) {
            const next = choose(.33, 0);
            if (next) changes.push({ next, seconds: i / fps });
        }
        assert.equal(changes.length, 1);
        assert.deepEqual(changes[0].next, [0, 1, 2]);
        assert.ok(changes[0].seconds >= .099 && changes[0].seconds <= .14);
    }
});

test('rocking near a diagonal boundary keeps the pair until the new direction settles', () => {
    const sticks = new GamepadSticks();
    const select = y => sticks.sample(0, 0, .8, y, false, 4, 1/60).selection;
    assert.deepEqual(select(.8), [1, 2]);
    for (const y of [.36, .39, .355, .4, .351]) assert.equal(select(y), undefined);
    assert.deepEqual(Array.from({length: 10}, () => select(0)).filter(Boolean), [[1]]);
});

test('pressing All overrides a tilted stick even while steering and stays latched on release', () => {
    const sticks = new GamepadSticks();
    const next = (x, all = false) => sticks.sample(.58, 0, x, 0, all, 4, 1/60);
    assert.deepEqual(next(-1).selection, [3]);
    const held = next(-1, true);
    assert.deepEqual(held.selection, [0, 1, 2, 3]);
    assert.ok(held.x > 0);
    assert.equal(next(-1, true).selection, undefined);
    for (let i = 0; i < 20; i++) assert.equal(next(-1).selection, undefined);
    assert.equal(next(0).selection, undefined);
    assert.deepEqual(next(1).selection, [1]);
});

test('on two-dog fields a vertical flick never selects the whole team', () => {
    const sticks = new GamepadSticks();
    for (let i = 0; i < 20; i++) {
        assert.equal(sticks.sample(0, 0, .05, 1, false, 2, 1/60).selection, undefined);
    }
    assert.deepEqual(sticks.sample(0, 0, -1, 0, false, 2, 1/60).selection, [0]);
});

test('suspension and invalid samples require a neutral controller before rearming', () => {
    const sticks = new GamepadSticks();
    const next = (lx, rx, all = false) => sticks.sample(lx, 0, rx, 0, all, 4, 1/60);
    const idle = { x: 0, y: 0 };
    assert.equal(next(1, 1).x, 1);
    sticks.reset();
    assert.deepEqual(next(1, 0), idle);
    assert.deepEqual(next(0, 1), idle);
    assert.deepEqual(next(0, 0, true), idle);
    assert.deepEqual(next(.05, .08), idle);
    assert.deepEqual(next(-1, 1), {x: -1, y: 0, selection: [1]});
    assert.deepEqual(next(NaN, 1), idle);
    assert.deepEqual(next(1, 1), idle);
});
