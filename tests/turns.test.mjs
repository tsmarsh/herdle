import test from 'node:test';
import assert from 'node:assert/strict';
import {runStudy, runEpisode} from '../playtest/run.mjs';
import {paired, replayControls, compareLessons} from '../playtest/turns.mjs';

function attempt(seed, complete, repeats) {
    return {chapter:8, cadence:.7, arm:'memory', pass:1, seed,
        complete, repeats, seconds:complete ? 15 : 60, stalls:repeats ? 1 : 0,
        switchAt:repeats ? 5 : null, discovery:complete && repeats > 0};
}

test('a timeout can remove a repetitive win without helping anyone who still finishes', () => {
    const before = [attempt(1,true,3), attempt(2,true,9), attempt(3,false,6)];
    const after = [attempt(3,true,0), attempt(2,false,15), attempt(1,true,3)];
    const change = paired(before, after);
    assert.equal(change.before.repeatedWins, 2);
    assert.equal(change.after.repeatedWins, 1);
    assert.equal(change.gained, 1);
    assert.equal(change.lost, 1);
    assert.equal(change.bothFinished, 1);
    assert.equal(change.repeatedBefore, 1);
    assert.equal(change.repeatedAfter, 1);
    assert.equal(change.after.meanSeconds, 30, 'failures count toward time');
    assert.equal(change.after.triedSwitch, 2);
    assert.equal(change.after.helped, 1);
    assert.equal(change.after.stalled, 2);
});

test('switching the decision pace, visit or memory breaks a match even for equal seeds', () => {
    const row = attempt(1,true,0);
    for (const change of [{cadence:1.4}, {pass:2}, {arm:'fresh'}, {chapter:7}])
        assert.throws(() => paired([row], [{...row, ...change}]), /one match/);
    assert.throws(() => paired([row,row], [row,row]), /one match/);
});

test('skipping the wall isolates the first learner visit and verifies the original history', () => {
    const study = runStudy(1, 12);
    Object.assign(study, replayControls(study,runEpisode,runEpisode));
    const {groups:[both,fast,slow]} = compareLessons(study,study);
    assert.equal(both.wall.attempts, 8);
    assert.equal(both.firstWall.attempts, 2);
    assert.equal(both.transferAfter.attempts, 2);
    assert.equal(fast.transferBefore.attempts, 1);
    assert.equal(slow.switchback.attempts, 4);
    assert.deepEqual(both.transferAfter.after, both.firstSwitchback.after);
    assert.deepEqual(both.sameSwitchback.before, both.sameSwitchback.after, 'an identical wall cannot affect chapter 8');
    assert.equal(both.switchback.gained + both.switchback.lost, 0);
    const bad = structuredClone(study);
    bad.rows.find(r => r.chapter === 7).seconds++;
    assert.throws(() => replayControls(bad,runEpisode), /diverged/);
    bad.config.aimJitter++;
    assert.throws(() => compareLessons(study,bad), /settings/);
});
