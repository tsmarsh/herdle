import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    Workspace, changeGoal, draftKey, palette, place, placement, position, replacePiece
} from '../dist/designer-workspace.js';
import { blankLevel, issues, levelFromChapter, starterLevel } from '../dist/level.js';
import { chapters } from '../dist/story.js';

function browser() {
    const saved = new Map();
    return {
        getItem: key => saved.get(key) ?? null,
        setItem: (key, value) => saved.set(key, value)
    };
}

test('opening templates, duplicates and imports keeps each named draft and the current level across reload', () => {
    const store = browser();
    store.setItem('herdle-journey', 'story progress');
    const a = new Workspace(() => store);
    assert.equal(a.level.name, 'Clover Bend');
    a.edit({ ...a.level, weather: 'rain' });
    a.add(starterLevel());
    assert.equal(a.level.name, 'Clover Bend (2)');
    assert.equal(a.canUndo, false);
    a.add(a.level);
    const file = blankLevel();
    a.add(file);
    file.pieces.length = 0;
    assert.equal(a.level.pieces.length, 3);
    assert.equal(a.active, 3);
    a.open(1);
    const b = new Workspace(() => store);
    assert.equal(b.active, 1);
    assert.equal(b.level.weather, 'clear');
    assert.equal(new Set(b.names).size, 4);
    b.open(0);
    assert.equal(b.level.weather, 'rain');
    assert.equal(store.getItem('herdle-journey'), 'story progress');
});

test('all story chapters can be opened as copies, edited, and reopened independently', () => {
    const store = browser();
    const w = new Workspace(() => store);
    chapters.forEach((_, i) => {
        w.add(levelFromChapter(i));
        w.edit({ ...w.level, name: 'Test ' + i });
    });
    const loaded = new Workspace(() => store);
    assert.equal(loaded.names.length, chapters.length + 1);
    chapters.forEach((name, i) => {
        loaded.open(i+1);
        assert.equal(loaded.level.name, 'Test ' + i);
        const original = levelFromChapter(i);
        assert.equal(original.name, name);
        assert.deepEqual(loaded.level.pieces, original.pieces);
    });
});

test('a malformed import cannot replace the current draft or destroy undo history', () => {
    const store = browser();
    const w = new Workspace(() => store);
    w.edit({ ...w.level, name: 'The Knoll' });
    const before = store.getItem(draftKey);
    assert.throws(() => w.add({ ...starterLevel(), version: 9 }));
    assert.throws(() => w.edit({ ...w.level, par: { clicks: 0 } }));
    assert.equal(store.getItem(draftKey), before);
    assert.equal(w.level.name, 'The Knoll');
    assert.equal(w.canUndo, true);
});

test('an unfinished pasture is kept and can be resumed', () => {
    const store = browser();
    const w = new Workspace(() => store);
    w.edit({ ...w.level, pieces: [] });
    assert.ok(issues(w.level).length);
    assert.deepEqual(new Workspace(() => store).level.pieces, []);
});

test('switching objectives keeps shared terrain and dogs as one reversible edit', () => {
    const store = browser();
    const w = new Workspace(() => store);
    const original = w.level;
    w.edit(changeGoal(w.level, 'reunion'));
    const reunion = w.level;
    assert.deepEqual(issues(reunion), []);
    assert.equal(reunion.pieces.filter(p => p.kind === 'friend').length, 1);
    assert.equal(reunion.pieces.some(p => p.kind === 'pen' || p.kind === 'sheep'), false);
    assert.deepEqual(reunion.pieces.filter(p => p.radius), original.pieces.filter(p => p.radius));
    w.history(false);
    assert.deepEqual(w.level, original);
    w.history(true);
    assert.deepEqual(w.level, reunion);
    w.edit(changeGoal(reunion, 'herd'));
    assert.deepEqual(issues(w.level), []);
    assert.equal(w.level.pieces.some(p => p.kind === 'friend'), false);
    assert.deepEqual(palette('reunion').filter(k => !palette('herd').includes(k)), ['friend', 'trail', 'chase']);
});

test('switching a four-dog pasture designates the last dog as lost', () => {
    let pasture = starterLevel();
    for (const y of [180, 740]) {
        pasture = place(pasture, placement(pasture, 'dog', {x: 80, y})).level;
    }
    const result = changeGoal(pasture, 'reunion');
    assert.deepEqual(result.pieces.filter(p => p.kind === 'friend').map(p => p.dog), ['fido']);
    assert.equal(pasture.pieces.filter(p => p.kind === 'dog').length, 4);
});

test('relocating the pen preserves size, snaps to the grid and keeps the old level intact', () => {
    const original = blankLevel();
    const sized = replacePiece(original, 2, {width: 220});
    const at = {x: 441.2, y: 623.7};
    assert.deepEqual(position(at, false), {x: 441, y: 624});
    const result = place(sized, placement(sized, 'pen', position(at, true)));
    assert.equal(result.index, 2);
    assert.equal(result.level.pieces.length, 3);
    assert.deepEqual(result.level.pieces[2], {kind:'pen', x:450, y:600, width:220, height:300});
    assert.equal(original.pieces[2].width, 290);
    assert.equal(sized.pieces[2].x, 995);
});

test('an edit after undo replaces only the redo branch and a no-op does not affect history', () => {
    const store = browser();
    const w = new Workspace(() => store);
    w.edit(starterLevel());
    assert.equal(w.canUndo, false);
    w.edit({ ...w.level, weather: 'storm' });
    w.history(false);
    assert.equal(w.canRedo, true);
    w.edit({ ...w.level, weather: 'rain' });
    assert.equal(w.canRedo, false);
    w.history(false);
    assert.equal(w.level.weather, 'clear');
});

test('removing drafts keeps the selected draft when possible and always leaves a working field', () => {
    const store = browser();
    const w = new Workspace(() => store);
    w.add(blankLevel());
    w.add(levelFromChapter(0));
    w.remove(0);
    assert.equal(w.active, 1);
    assert.equal(w.level.name, chapters[0]);
    w.remove(1);
    assert.equal(w.level.name, blankLevel().name);
    w.remove(0);
    assert.deepEqual(issues(w.level), []);
    assert.deepEqual(new Workspace(() => store).names, ['Clover Bend']);
});

test('an 80-character duplicate still gets a distinct valid name', () => {
    const store = browser();
    const w = new Workspace(() => store);
    w.edit({ ...w.level, name: 'a'.repeat(80) });
    w.add(w.level);
    assert.equal(w.level.name, 'a'.repeat(76) + ' (2)');
    assert.deepEqual(issues(w.level), []);
});

test('blocked storage, existing damaged data and failed writes all keep a usable in-memory draft', () => {
    const store = browser();
    store.setItem(draftKey, 'incomplete JSON');
    for (const access of [
        () => { throw Error('no storage permission'); },
        () => store,
        () => ({ getItem: () => null, setItem: () => { throw Error('quota'); } })
    ]) {
        const w = new Workspace(access);
        w.edit({ ...w.level, name: 'Offline' });
        assert.equal(w.level.name, 'Offline');
        assert.match(w.warning, /Export/);
    }
    assert.equal(store.getItem(draftKey), 'incomplete JSON');
});

test('a stale tab cannot silently overwrite newer work from another tab', () => {
    const store = browser();
    const a = new Workspace(() => store);
    const b = new Workspace(() => store);
    a.edit({ ...a.level, name: 'Keep this' });
    b.edit({ ...b.level, name: 'Other tab' });
    assert.match(b.warning, /another tab/);
    assert.equal(b.level.name, 'Other tab');
    assert.equal(new Workspace(() => store).level.name, 'Keep this');
});
