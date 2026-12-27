import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packAt } from '../dist/pack-stick.js';

test('four portraits select one dog each and the space between selects adjacent pairs', () => {
    const pick = (x, y) => packAt(4, x, y);
    assert.deepEqual(pick(0, -.7), [0]);
    assert.deepEqual(pick(.7, 0), [1]);
    assert.deepEqual(pick(0, .7), [2]);
    assert.deepEqual(pick(-.7, 0), [3]);
    assert.deepEqual(pick(.35, -.35), [0, 1]);
    assert.deepEqual(pick(.4, .3), [1, 2]);
    assert.deepEqual(pick(-.65, .65), [2, 3]);
    assert.deepEqual(pick(-.23, -.29), [0, 3]);
});

test('sliding a little off center drops the dog opposite the thumb', () => {
    const pick = (x, y) => packAt(4, x, y);
    assert.deepEqual(pick(0, 0), [0, 1, 2, 3]);
    assert.deepEqual(pick(.11, -.09), [0, 1, 2, 3]);
    assert.deepEqual(pick(0, -.7 / 3), [0, 1, 3]);
    assert.deepEqual(pick(.34, .04), [0, 1, 2]);
    assert.deepEqual(pick(-.02, .4), [1, 2, 3]);
    assert.deepEqual(pick(-.32, -.1), [0, 2, 3]);
});

test('in a three dog field each edge of the triangle selects a pair', () => {
    const pick = (x, y) => packAt(3, x, y);
    assert.deepEqual(pick(0, 0), [0, 1, 2]);
    assert.deepEqual(pick(0, -.7), [0]);
    assert.deepEqual(pick(.61, .35), [1]);
    assert.deepEqual(pick(-.61, .35), [2]);
    assert.deepEqual(pick(.3, -.17), [0, 1]);
    assert.deepEqual(pick(0, .35), [1, 2]);
    assert.deepEqual(pick(-.3, -.17), [0, 2]);
});

test('two dogs share a horizontal track with a broad middle for both', () => {
    assert.deepEqual(packAt(2, -.7, 0), [0]);
    assert.deepEqual(packAt(2, .7, 0), [1]);
    assert.deepEqual(packAt(2, -.21, .32), [0, 1]);
    assert.deepEqual(packAt(2, .13, -.72), [0, 1]);
});
