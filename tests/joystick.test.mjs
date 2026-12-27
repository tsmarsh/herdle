import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stickVector } from '../dist/joystick.js';

test('small thumb wobbles stay still and slow movement starts smoothly', () => {
    assert.equal(stickVector(0, 0, 25).mag(), 0);
    assert.equal(stickVector(2, -3, 25).mag(), 0);
    assert.equal(stickVector(4, 0, 25).mag(), 0);
    const creep = stickVector(4.01, 0, 25).x;
    assert.ok(creep > 0 && creep < .001);
    assert.equal(stickVector(0, -14.5, 25).y, -.5);
});

test('diagonal drags stay on course and never run faster than straight ones', () => {
    const edge = stickVector(-15, 20, 25);
    assert.equal(edge.mag(), 1);
    const outside = stickVector(-150, 200, 25);
    assert.deepEqual(outside, edge);
    assert.equal(outside.x, -.6);
    assert.equal(outside.y, .8);
});

test('the same fraction of thumb travel on phone and tablet gives the same speed', () => {
    const small = stickVector(12, 9, 25);
    const large = stickVector(18, 13.5, 37.5);
    assert.ok(small.dist(large) < 1e-10);
});
