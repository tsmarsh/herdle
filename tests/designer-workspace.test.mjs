import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bounds, groups, members } from '../dist/boundaries.js';
import {
    Workspace, changeGoal, draftKey, legacyDraftKey, palette, place, placement, position, replacePiece, removeFeature, setMeasurement, transform
} from '../dist/designer-workspace.js';
import { blankLevel, issues, levelFromChapter, penLayout, starterLevel } from '../dist/level.js';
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

test('predators belong to herding fields and return with an undone objective change', () => {
    const store = browser();
    const draft = new Workspace(() => store);
    for (const kind of ['coyote', 'wolf', 'bear']) {
        assert.ok(palette('herd').includes(kind), kind);
        assert.ok(!palette('reunion').includes(kind), kind);
        draft.edit(place(draft.level, placement(draft.level, kind, {x: 700, y: 120})).level);
        draft.edit(changeGoal(draft.level, 'reunion'));
        assert.ok(!draft.level.pieces.some(p => p.kind === kind));
        draft.history(false);
        assert.deepEqual(new Workspace(() => store).level.pieces.at(-1), {kind, x: 700, y: 120});
        draft.edit(removeFeature(draft.level, draft.level.pieces.length - 1));
    }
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

function orchard() {
    const rocks = [300, 400, 500, 800].map(x => ({ kind: 'rock', x, y: 200, radius: 50 }));
    return { ...blankLevel(), pieces: [...rocks, { kind: 'tree', x: 285, y: 245, radius: 58 }] };
}

test('dragging previews a join but moving past the next rock does not pick it up', () => {
    const store = browser();
    const workspace = new Workspace(() => store);
    workspace.add(orchard());
    const before = workspace.level;
    const selected = members(before.pieces, 1);
    const preview = transform(before, selected, { x: 202, y: 1 }, true);
    assert.deepEqual(members(preview.pieces, 1), [0, 1, 2, 3]);
    assert.equal(workspace.canUndo, false);
    const past = transform(before, selected, { x: 400, y: 255 }, false);
    assert.equal(past.pieces[3].x, 800);
    assert.equal(past.pieces[3].y, 200);
    workspace.edit(past);
    assert.deepEqual(workspace.level.pieces.map(p => p.x), [700, 800, 900, 800, 285]);
    workspace.history(false);
    assert.deepEqual(workspace.level, before);
    assert.equal(workspace.canUndo, false);
});

test('a corner drag applies its delta to the bounds, even when the grip is offset on a phone', () => {
    const starting = orchard();
    const selected = members(starting.pieces, 2);
    const result = transform(starting, selected, { x: 60, y: 20 }, false, 'se');
    assert.deepEqual(bounds(result.pieces, selected), { x: 430, y: 210, width: 360, height: 120 });
    assert.equal(result.pieces[0].radius, 60);
    assert.deepEqual(result.pieces.slice(3), starting.pieces.slice(3));
});

test('numeric edits address the entire joined feature and survive autosave', () => {
    const store = browser();
    const workspace = new Workspace(() => store);
    workspace.add(orchard());
    workspace.edit(setMeasurement(workspace.level, 2, 'width', 390));
    workspace.edit(setMeasurement(workspace.level, 0, 'y', 615));
    const { pieces } = new Workspace(() => store).level;
    assert.deepEqual(bounds(pieces, members(pieces, 0)), { x: 400, y: 615, width: 390, height: 130 });
    assert.equal(pieces[2].x, 530);
    assert.deepEqual(pieces.slice(3), orchard().pieces.slice(3));
    assert.equal(setMeasurement(orchard(), 3, 'radius', 75).pieces[3].radius, 75);
});

test('a joined pond can widen from the inspector and keeps its inlet', () => {
    const level = { ...blankLevel(), pieces: [[300, 200], [400, 200], [300, 300]].map(([x, y]) =>
        ({ kind: 'water', x, y, width: 100, height: 100 })) };
    const next = setMeasurement(level, 1, 'width', 400);
    assert.deepEqual(next.pieces.map(p => [p.x, p.y, p.width, p.height]), [
        [250, 200, 200, 100], [450, 200, 200, 100], [250, 300, 200, 100]
    ]);
    assert.deepEqual(groups(next.pieces), [[0, 1, 2]]);
});

test('erase splits a wall, undo rejoins it and Delete removes the connected wall', () => {
    const store = browser();
    const workspace = new Workspace(() => store);
    workspace.add(orchard());
    workspace.edit(removeFeature(workspace.level, 1, true));
    assert.deepEqual(groups(workspace.level.pieces), [[0], [1], [2], [3]]);
    workspace.history(false);
    assert.deepEqual(members(workspace.level.pieces, 0), [0, 1, 2]);
    workspace.edit(removeFeature(workspace.level, 2));
    assert.deepEqual(workspace.level.pieces, orchard().pieces.slice(3));
    workspace.history(false);
    assert.deepEqual(workspace.level, orchard());
});

test('a horizontal nudge after a corner resize does not disturb the vertical position', () => {
    const level = orchard();
    const selected = members(level.pieces, 1);
    const resized = transform(level, selected, { x: 29, y: 1 }, false, 'se');
    const moved = transform(resized, selected, { x: -1, y: 0 }, false);
    for (const i of selected) assert.equal(moved.pieces[i].y, resized.pieces[i].y);
});

test('the first black sheep divides the existing pen in one edit, keeping one set of handles', () => {
    const store = browser();
    const draft = new Workspace(() => store);
    draft.add(blankLevel());
    const original = draft.level;
    assert.ok(palette('herd').includes('blackSheep'));
    assert.ok(!palette('reunion').includes('blackSheep'));
    assert.ok(!palette('herd').includes('blackPen'));
    draft.edit(place(original, placement(original, 'blackSheep', {x:450, y:195})).level);
    assert.deepEqual(draft.level.pieces[2], { ...original.pieces[2], split:'horizontal', gateSide:'left', blackGateSide:'left' });
    draft.history(false);
    assert.deepEqual(draft.level, original);
    draft.history(true);
    assert.deepEqual(issues(draft.level), []);
    draft.edit(setMeasurement(draft.level, 2, 'width', 240));
    draft.edit(replacePiece(draft.level, 2, {gateSide:'top', blackGateSide:'right'}));
    draft.edit(place(draft.level, placement(draft.level, 'pen', {x:880, y:155})).level);
    const {level} = new Workspace(() => store);
    assert.deepEqual(level.pieces.filter(p => p.kind === 'pen'), [
        {kind:'pen', x:880, y:155, width:240, height:300, split:'horizontal', gateSide:'top', blackGateSide:'right'}
    ]);
    assert.match(issues(level).join(), /white gate/);
    draft.history(false);
    assert.deepEqual(issues(draft.level), []);
    assert.ok(!changeGoal(level, 'reunion').pieces.some(p => p.kind.startsWith('black')));
});

test('changing fleece or placing the pen last also adds the divider without clobbering custom gates', () => {
    const base = blankLevel();
    const sheep = place(base, placement(base, 'sheep', {x: 430, y: 180})).level;
    const mixed = replacePiece(sheep, 3, {kind:'blackSheep'});
    assert.deepEqual(issues(mixed), []);
    const without = removeFeature(mixed, 2);
    const pen = placement(without, 'pen', {x:155, y:225});
    assert.deepEqual([pen.split,pen.gateSide,pen.blackGateSide], ['horizontal','right','right']);
    const rotated = penLayout(pen, 'vertical');
    assert.deepEqual([rotated.gateSide,rotated.blackGateSide], ['bottom','right']);
    const single = penLayout(rotated);
    assert.deepEqual(single, { kind:'pen', x:155, y:225, width:290, height:300, gateSide:'bottom' });
    const more = place(mixed, placement(mixed, 'blackSheep', {x:310, y:380})).level;
    assert.deepEqual(more.pieces[2], mixed.pieces[2]);
});

test('loading an old two-pen draft preserves the raw original before the next save', () => {
    const store = browser();
    const old = blankLevel();
    old.pieces.push({kind:'blackSheep', x:560, y:145}, {...old.pieces[2],kind:'blackPen',x:155});
    const raw = JSON.stringify({drafts:[old,starterLevel()], current:0});
    store.setItem(draftKey, raw);
    const draft = new Workspace(() => store);
    assert.equal(draft.converted, true);
    assert.equal(store.getItem(draftKey), raw);
    assert.equal(store.getItem(legacyDraftKey), raw);
    assert.deepEqual(issues(draft.level), []);
    draft.edit({ ...draft.level, name:'Shared pasture' });
    assert.equal(store.getItem(legacyDraftKey), raw);
    const loaded = new Workspace(() => store);
    assert.equal(loaded.converted, false);
    assert.deepEqual(loaded.level, draft.level);
    assert.equal(loaded.level.pieces.find(p=>p.kind==='pen').split,'horizontal');
    const full = browser();
    full.setItem(draftKey, raw);
    const limited = new Workspace(() => ({ ...full, setItem(key, value) {
        if (key === legacyDraftKey) throw Error('No space for backup');
        full.setItem(key, value);
    }}));
    limited.edit({ ...limited.level, name:'Export this copy' });
    assert.equal(limited.level.name,'Export this copy');
    assert.match(limited.warning, /Export/);
    assert.equal(full.getItem(draftKey),raw);
});
