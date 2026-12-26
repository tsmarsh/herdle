import test from 'node:test';
import assert from 'node:assert/strict';
import { droppingPose } from '../dist/meadow.js';

test('a tiny dropping lands, puffs, bounces once and fades off the pasture', () => {
    const frame = age => droppingPose(age, false);
    assert.ok(frame(0).lift > 0);
    assert.equal(frame(240).lift, 0);
    const bounce = frame(360);
    assert.ok(bounce.lift > 0 && bounce.lift < frame(0).lift);
    assert.ok(bounce.puff > 0 && bounce.puff < 1);
    assert.deepEqual(frame(360), bounce, 'pausing fixes the entire pose');
    assert.equal(frame(480).lift, 0);
    assert.deepEqual(frame(900), frame(3500));
    assert.ok(frame(3800).opacity < 1);
    assert.equal(frame(4000), null);
});

test('Reduce Motion shows a still smile for the same four seconds', () => {
    const still = droppingPose(1000, false);
    for (const age of [0, 300, 480, 3850]) assert.deepEqual(droppingPose(age, true), still);
    assert.equal(droppingPose(4000, true), null);
});
