import assert from 'node:assert/strict';
import test from 'node:test';
import { animalPose } from '../dist/animal-motion.js';
import { createSession } from '../dist/session.js';

const { dogs, sheep } = createSession(22);
const [ace, shep, duke, fido] = dogs;
const [lamb] = sheep;
const times = Array.from({ length: 151 }, (_, i) => 20 * i);
const finish = { at: 4000, replay: 0 };
function routine(animal, replay = 0, chapter = 0) {
    return times.map(t => animalPose(animal, 0, chapter, finish.at + t, { ...finish, replay }));
}
const peak = (poses, key) => Math.max(...poses.map(p => p[key]));
const minimum = (poses, key) => Math.min(...poses.map(p => p[key]));

test('while waiting, a dog sniffs and scans, and the flock grazes at staggered times', () => {
    const idle = (animal, index) => times.map(t => animalPose(animal, index, 0, 3 * t));
    const watch = idle(ace, 0);
    assert.ok(minimum(watch, 'head') < -13 && peak(watch, 'head') > 4);
    assert.ok(minimum(watch, 'look') < -.5 && peak(watch, 'look') > .5);
    assert.ok(peak(watch, 'wag') > 5);
    assert.ok(watch.some(p => p.blink));
    const [a, b] = sheep.map(idle);
    assert.ok(a.some((p, i) => p.head < -10 && b[i].head > 2));
    assert.ok(peak(a, 'ear') > .8);
    assert.equal(peak(a, 'jump'), 0);
});

test('each dog has a signature celebration and the sheep spring off the turf', () => {
    const bow = routine(ace), turn = routine(shep), stamp = routine(duke), spin = routine(fido);
    assert.ok(bow.findIndex(p => p.bow > .8) < bow.findIndex(p => p.jump > 20));
    assert.ok(peak(bow, 'bow') > .9);
    assert.ok(peak(turn, 'angle') - turn[0].angle > 2 && peak(turn, 'jump') > 35);
    assert.ok(peak(stamp, 'left') > 10 && peak(stamp, 'right') > 10);
    assert.ok(peak(spin, 'angle') - spin[0].angle > 6);
    const pronk = routine(lamb);
    const takeoff = pronk.findIndex(p => p.jump > 0);
    const landing = pronk.findIndex((p, i) => i > takeoff && p.jump === 0);
    assert.ok(pronk.slice(0, takeoff).some(p => p.back < -4));
    assert.ok(pronk.slice(landing, landing + 10).some(p => p.back < -4));
    assert.ok(peak(pronk, 'jump') > 38);
    assert.ok(pronk.every(p => p.jump >= 0 && (p.jump > 0) === (p.tuck > 0)));
});

test('a replay changes the actual poses, including for the same dog in the next chapter', () => {
    for (const animal of [...dogs, lamb]) {
        // Different peak lifts, paw gestures or turning direction, independent of timing.
        const extremes = poses => ['jump', 'left', 'right', 'angle'].flatMap(key =>
            [Math.round(peak(poses, key)), Math.round(minimum(poses, key))]);
        assert.notDeepEqual(extremes(routine(animal)), extremes(routine(animal, 1)));
        assert.deepEqual(extremes(routine(animal)), extremes(routine(animal, 2)));
    }
    assert.ok(peak(routine(ace, 0, 1), 'jump') > peak(routine(ace), 'jump') + 10);
});

test('the finish clock stops the last stride, settles, and resets without moving the dog', () => {
    const { dogs: [runner] } = createSession(4);
    runner.vel.x = 100;
    runner.animTime = .37;
    const before = JSON.stringify(runner);
    const frame = (ms, win) => animalPose(runner, 0, 0, ms, win);
    const midair = frame(5000, finish);
    assert.ok(midair.jump > 24);
    assert.deepEqual(frame(5000, finish), midair, 'paused scene');
    assert.equal(frame(5000).jump, 0, 'fresh field');
    assert.ok(frame(5000).stride > .5);
    const still = frame(8000, finish);
    assert.equal(still.stride, 0);
    assert.equal(still.jump, 0);
    assert.deepEqual(still, frame(8000, { at: 100, replay: 1 }), 'settled idle no longer depends on victory');
    assert.equal(JSON.stringify(runner), before);
});

test('Reduce Motion has no idle cycle, body turn or victory animation', () => {
    for (const animal of [...dogs, ...sheep]) {
        const quiet = animalPose(animal, 0, 0, 1500, undefined, true);
        for (const elapsed of [0, 400, 980, 1250, 4000]) {
            assert.deepEqual(animalPose(animal, 0, 0, finish.at + elapsed, finish, true), quiet);
        }
    }
});
