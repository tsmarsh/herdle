import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeJourney, progressKey, restoreJourney } from '../dist/progress.js';
import { scoreChapter } from '../dist/score.js';

function restore(values) {
    return restoreJourney(key => JSON.stringify(values[key]) ?? null);
}

test('saves from the 23 chapters keep their place and marks without counting the old prefix twice', () => {
    const legacy = { 'herdle-route-version': 2, 'herdle-current': [17], 'herdle-chapters': [0, 1] };
    assert.deepEqual(restore(legacy), { current: 2, finished: new Set([0, 1]), best: new Map() });
    const latest = { current: 22, chapters: [0, 1, 2] };
    assert.deepEqual(restore({ ...legacy, [progressKey]: latest }), { current: 22, finished: new Set([0, 1, 2]), best: new Map() });
});

test('an old selection outside the story resumes at the first unfinished lesson', () => {
    const legacy = { 'herdle-route-version': 2, 'herdle-current': [14], 'herdle-completed': [1], 'herdle-chapters': [0, 2] };
    assert.deepEqual(restore(legacy), { current: 1, finished: new Set([0, 2]), best: new Map() });
    legacy['herdle-chapters'] = Array.from({length: 23}, (_, i) => i);
    assert.equal(restore(legacy).current, 23);
    legacy['herdle-chapters'].push(23, 24, 25);
    assert.equal(restore(legacy).current, 0);
});

test('original story saves keep the matching skills and continue beyond the old homecoming', () => {
    const old = { 'herdle-current': [21], 'herdle-chapters': [0, 1, 2, 3, 4, 5, 6] };
    assert.deepEqual(restore(old), { current: 11, finished: new Set([0, 3, 4, 7, 9, 10]), best: new Map() });
    old['herdle-current'] = [16];
    assert.equal(restore(old).current, 3);
});

test('the story opens with missing, corrupt or inaccessible storage', () => {
    assert.equal(restore({}).current, 0);
    assert.equal(restoreJourney(() => '{').current, 0);
    assert.equal(restoreJourney(() => { throw new Error('offline'); }).current, 0);
    const damaged = { current: 42, chapters: [0, 0, 40, '1', -1] };
    assert.deepEqual(restore({ [progressKey]: damaged }), { current: 1, finished: new Set([0]), best: new Map() });
});

test('the chapter menu restores one real run alongside older ungraded checkmarks', () => {
    const stats = { elapsedTicks: 169, clicks: 1, dogsUsed: 1 };
    const best = new Map([[4, scoreChapter(4, stats)]]);
    const finished = new Set([0, 4]);
    const save = encodeJourney(5, finished, best);
    assert.deepEqual(JSON.parse(save).best, { 4: stats });
    assert.deepEqual(restoreJourney(() => save), { current: 5, finished, best });
});

test('a damaged score never costs a checkmark or creates a grade for an unfinished chapter', () => {
    const run = { elapsedTicks: 548, clicks: 3, dogsUsed: 1 };
    const saved = { current: 5, chapters: [0, 1, 2, 3, 4], best: {
        0: { ...run, dogsUsed: 2 }, 1: { ...run, clicks: '3' }, 2: { ...run, elapsedTicks: -1 },
        3: null, 4: { ...run, sheep: 99, parSeconds: 0 }, 5: run
    } };
    const {finished, best} = restore({ [progressKey]: saved });
    assert.deepEqual([...finished], saved.chapters);
    assert.deepEqual(best, new Map([[4, scoreChapter(4, run)]]));
});
