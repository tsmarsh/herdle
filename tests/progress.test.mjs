import assert from 'node:assert/strict';
import { test } from 'node:test';
import { progressKey, restoreJourney } from '../dist/progress.js';

function restore(values) {
    return restoreJourney(key => JSON.stringify(values[key]) ?? null);
}

test('saves from the 23 chapters keep their place and marks without counting the old prefix twice', () => {
    const legacy = { 'herdle-route-version': 2, 'herdle-current': [17], 'herdle-chapters': [0, 1] };
    assert.deepEqual(restore(legacy), { current: 2, finished: new Set([0, 1]) });
    const latest = { current: 22, chapters: [0, 1, 2] };
    assert.deepEqual(restore({ ...legacy, [progressKey]: latest }), { current: 22, finished: new Set([0, 1, 2]) });
});

test('an old selection outside the story resumes at the first unfinished lesson', () => {
    const legacy = { 'herdle-route-version': 2, 'herdle-current': [14], 'herdle-completed': [1], 'herdle-chapters': [0, 2] };
    assert.deepEqual(restore(legacy), { current: 1, finished: new Set([0, 2]) });
    legacy['herdle-chapters'] = Array.from({length: 23}, (_, i) => i);
    assert.equal(restore(legacy).current, 0);
});

test('original story saves keep the matching skills and continue beyond the old homecoming', () => {
    const old = { 'herdle-current': [21], 'herdle-chapters': [0, 1, 2, 3, 4, 5, 6] };
    assert.deepEqual(restore(old), { current: 11, finished: new Set([0, 3, 4, 7, 9, 10]) });
    old['herdle-current'] = [16];
    assert.equal(restore(old).current, 3);
});

test('the story opens with missing, corrupt or inaccessible storage', () => {
    assert.equal(restore({}).current, 0);
    assert.equal(restoreJourney(() => '{').current, 0);
    assert.equal(restoreJourney(() => { throw new Error('offline'); }).current, 0);
    const damaged = { current: 42, chapters: [0, 0, 40, '1', -1] };
    assert.deepEqual(restore({ [progressKey]: damaged }), { current: 1, finished: new Set([0]) });
});
