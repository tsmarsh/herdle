import assert from 'node:assert/strict';
import test from 'node:test';
import { createLevelSession, levelFromChapter, starterLevel } from '../dist/level.js';
import { LevelView, pickPiece } from '../dist/level-view.js';

test('a sheep in the pen stays selectable without losing the gate or the water', () => {
    const pieces = [
        {kind: 'sheep', x: 340, y: 440},
        {kind: 'pen', x: 320, y: 450, width: 200, height: 300},
        {kind: 'water', x: 800, y: 160, width: 140, height: 320}
    ];
    const pick = (x, y) => pickPiece(pieces, {x,y}, .55);
    assert.equal(pick(340, 420), 0);
    assert.equal(pick(418, 565), 1);
    assert.equal(pick(863, 318), 2);
    assert.equal(pick(877, 318), -1);
});

// The camera needs only the canvas's CSS size. No game header, footer or
// raster surfaces should be consulted for editor framing and picking.
function board(t, level, mobile = false) {
    globalThis.window = {matchMedia: () => ({matches: false}), devicePixelRatio: mobile ? 2 : 1};
    t.after(() => { delete globalThis.window; });
    const canvas = {clientWidth: mobile ? 345 : 980, clientHeight: mobile ? 270 : 620, getContext: () => ({})};
    const view = new LevelView(canvas);
    view.display(level, createLevelSession(level));
    return view;
}

for (const mobile of [true, false]) {
    test(`editing preserves framing and picking at ${mobile ? 'phone' : 'desktop'} size`, t => {
        const level = starterLevel();
        const view = board(t, level, mobile);
        const tree = level.pieces.findIndex(p => p.kind === 'tree');
        const original = view.screen(level.pieces[tree]);
        assert.equal(view.zoom(20), 2.5);
        view.pan(22, -15);
        const after = view.screen(level.pieces[tree]);
        assert.notDeepEqual(after, original);
        view.display(level, createLevelSession(level));
        assert.deepEqual(view.screen(level.pieces[tree]), after);
        const ground = view.world(after.x, after.y);
        assert.ok(Math.abs(ground.x - level.pieces[tree].x) < 1e-6);
        assert.ok(Math.abs(ground.y - level.pieces[tree].y) < 1e-6);
        const unit = (view.screen({x: 1, y: 0}).x - view.screen({x: 0, y: 0}).x) / .94;
        assert.equal(view.hit(after.x, after.y - 98*unit), tree, 'grab the apple tree by its crown');
        assert.equal(view.zoom(.001), .65);
        view.fit();
        assert.deepEqual(view.screen(level.pieces[tree]), original);
        assert.ok(view.world(0,0).x < 0, 'off-field drops remain distinguishable from valid coordinates');
    });
}

test('fit makes room for a large tree in the back corner without shifting a drag in progress', t => {
    const level = starterLevel();
    const view = board(t, level);
    const tree = {kind: 'tree', radius: 110, x: 55, y: 55};
    const before = view.screen(tree);
    level.pieces.push(tree);
    view.display(level, createLevelSession(level));
    assert.deepEqual(view.screen(tree), before);
    view.fit();
    const unit = (view.screen({x: 100, y: 0}).x-view.screen({x: 0, y: 0}).x)/94;
    assert.ok(view.screen(tree).y > 2.1*tree.radius*unit);
});

test('a shared watch post has two individually tappable badges', t => {
    const level = levelFromChapter(19);
    const view = board(t, level, true);
    const a = level.pieces.findIndex(p => p.kind === 'watch');
    const b = level.pieces.findIndex(p => p.kind === 'nextWatch');
    const point = view.screen(level.pieces[a]);
    assert.equal(view.hit(point.x, point.y), a);
    assert.equal(view.hit(point.x+18, point.y-10), b);
});

test('playtests target reunion trails and friends while leaving automatic herding hints hidden', t => {
    const level = levelFromChapter(2);
    const view = board(t, level);
    for (const kind of ['friend', 'trail']) {
        const target = level.pieces.find(p => p.kind === kind);
        const point = view.screen(target);
        const marker = view.markerAt(point.x, point.y);
        assert.equal(marker.x, target.x);
        assert.equal(marker.y, target.y);
        if (kind === 'friend') assert.equal(view.dogAt(point.x, point.y), undefined);
    }
    const herd = starterLevel();
    const session = createLevelSession(herd);
    view.display(herd, session);
    const hint = view.screen(session.journey.guidePoint);
    assert.equal(view.markerAt(hint.x, hint.y), undefined);
    const ace = view.screen(herd.pieces[0]);
    assert.equal(view.dogAt(ace.x, ace.y).id, 'ace');
});
