import assert from 'node:assert/strict';
import test from 'node:test';
import { guardLabel, predatorPose } from '../dist/predator-art.js';
import { spawnPredator } from '../dist/predators.js';

test('a stalking visitor takes measured steps, then sits up and keeps watch', () => {
    const visitor = spawnPredator({kind:'wolf', x:300, y:450});
    const frame = time => predatorPose(visitor,time,0,false);
    const idle = frame(160);
    assert.equal(idle.stride, 0);
    visitor.moving = true;
    const stalk = frame(160);
    assert.ok(stalk.stride > .8 && frame(480).stride < -.8);
    assert.ok(stalk.head < idle.head);
    visitor.held = true;
    const held = frame(160);
    assert.equal(held.stride, 0);
    assert.ok(held.sit && held.head > idle.head);
    assert.notEqual(held.look, frame(810).look);
});

test('reduced motion retains the held pose without swaying, stepping or blinking', () => {
    const visitor = {kind:'bear', angle:1.5, moving:true, held:false};
    const frame = t => predatorPose(visitor,t,1,true);
    const still = frame(160);
    assert.deepEqual(still,frame(2300));
    assert.equal(still.stride, 0);
    assert.equal(still.blink, false);
    visitor.held = true;
    assert.ok(frame(160).sit);
    assert.deepEqual(frame(160),frame(600));
});

test('the badge counts guards already in place against the team this animal needs', () => {
    const label = (kind,guardedBy) => guardLabel({kind, guardedBy});
    assert.equal(label('coyote',0), '0/1');
    assert.equal(label('wolf',1), '1/2');
    assert.equal(label('bear',3), '3/3');
});
