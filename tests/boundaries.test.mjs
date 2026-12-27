import assert from 'node:assert/strict';
import test from 'node:test';
import { bounds, corners, groups, members, moveFeature, resizeFeature } from '../dist/boundaries.js';
import { blankLevel, createLevelSession, issues, parseLevel } from '../dist/level.js';

const rock = (x, y, radius = 50) => ({ kind: 'rock', x, y, radius });
const hedge = (x, y, radius = 50) => ({ kind: 'hedge', x, y, radius });
const water = (x, y, width = 100, height = 100) => ({ kind: 'water', x, y, width, height });
const withParts = (...pieces) => ({ ...blankLevel(), pieces });
const pond = () => withParts(water(200, 200), water(300, 200), water(200, 300));
const roundTrip = level => parseLevel(JSON.parse(JSON.stringify(level)));

test('touching like features join transitively, independent of placement order', () => {
    const pieces = [rock(200, 200), rock(400, 200), hedge(200, 200), rock(300, 200), hedge(300, 220),
        rock(500.01, 200), water(200, 200), water(300, 240), water(400.01, 240)];
    assert.deepEqual(groups(pieces), [[0, 1, 3], [2, 4], [5], [6, 7], [8]]);
    assert.deepEqual(members(pieces, 1), [0, 1, 3]);
    assert.deepEqual(members(pieces, -1), []);
    pieces.splice(3, 1);
    assert.deepEqual(members(pieces, 0), [0], 'removing the bridge splits the wall');
});

test('stone contacts use radii, hedges use shared edges and trees stay separate', () => {
    const tree = {kind: 'tree', x: 200, y: 200, radius: 50};
    const pieces = [rock(200, 200), rock(300, 220), hedge(200, 200), hedge(300, 220),
        tree, { ...tree }, ...blankLevel().pieces];
    assert.deepEqual(groups(pieces), [[0], [1], [2, 3], [4], [5], [6], [7], [8]]);
    assert.deepEqual(groups([rock(100, 100, 30), rock(160, 180, 70)]), [[0, 1]]);
});

test('an L-shaped pond keeps its dry inset after a group move and independent axis resizing', () => {
    const level = pond(), all = members(level.pieces, 1);
    const resize = resizeFeature(level, all, 'se', {x: 550, y: 450}, false);
    const moved = roundTrip(moveFeature(resize, all, {x: -500, y: 2000}));
    assert.deepEqual(moved.pieces, [water(100, 675, 200, 150), water(300, 675, 200, 150), water(100, 825, 200, 150)]);
    assert.deepEqual(members(moved.pieces, 2), all);
    const dry = {kind:'dog', dog:'ace', x:300, y:825};
    const sample = {...blankLevel(), pieces: [dry, ...blankLevel().pieces.slice(1), ...moved.pieces]};
    assert.deepEqual(issues(sample), []);
    assert.deepEqual(level, pond());
});

test('dragging each corner pins its opposite even past the min and max size', () => {
    const level = pond();
    const all = [0, 1, 2];
    const original = corners(bounds(level.pieces, all));
    for (const [corner, opposite] of Object.entries({nw:'se', ne:'sw', se:'nw', sw:'ne'})) {
        for (const target of [{x: -10000, y: -10000}, {x: 9999, y: 9999}]) {
            const grown = roundTrip(resizeFeature(level, all, corner, target, false));
            const box = bounds(grown.pieces, all);
            assert.deepEqual(corners(box)[opposite], original[opposite]);
            assert.ok(box.width >= 120 && box.height >= 120);
        }
    }
});

test('dragging a pen can snap the moving corner and cannot flip its gate geometry', () => {
    const level = blankLevel();
    const snapped = resizeFeature(level, [2], 'nw', {x: 754, y: 244}, true);
    assert.deepEqual(snapped.pieces[2], {kind: 'pen', x:945, y:425, width:390, height:350});
    const reversed = resizeFeature(level, [2], 'nw', {x: 1250, y: 800}, false);
    assert.deepEqual(reversed.pieces[2], {kind: 'pen', x:1060, y:520, width:160, height:160});
    assert.equal(resizeFeature(level, [1], 'sw', {x: 130, y: 450}, false), level);
    assert.equal(resizeFeature(level, [], 'sw', {x: 130, y: 450}, false), level);
});

test('stone and hedge groups resize uniformly, kept together by their smallest and largest members', () => {
    for (const part of [rock, hedge]) {
        const level = withParts(part(400, 400, 40), part(520, 400, 80));
        const all = [0, 1];
        const larger = roundTrip(resizeFeature(level, all, 'se', {x: 970, y: 480}, false));
        assert.deepEqual(larger.pieces, [part(415, 430, 55), part(580, 430, 110)]);
        const smaller = resizeFeature(level, all, 'center', {x: 10, y: 160}, false);
        assert.deepEqual(smaller.pieces, [part(420, 400, 30), part(510, 400, 60)]);
        const shifted = moveFeature(larger, all, {x: 20, y: 70});
        assert.deepEqual(shifted.pieces, [part(27.5, 70, 55), part(192.5, 70, 110)]);
    }
});

test('the inspector can expand to the fence and corner drags respect legal tree overhang', () => {
    const grown = roundTrip(resizeFeature(pond(), [0, 1, 2], 'center', {x: 1400, y: 1100}, false));
    assert.deepEqual(bounds(grown.pieces, [0, 1, 2]), {x: 600, y: 450, width: 1200, height: 900});
    const tree = withParts({kind: 'tree', x: 40, y: 300, radius: 80});
    assert.deepEqual(resizeFeature(tree, [0], 'se', {x: 60, y: 280}, false), tree);
    const bigger = roundTrip(resizeFeature(tree, [0], 'se', {x: 170, y: 430}, false));
    assert.deepEqual(bigger.pieces, [{kind: 'tree', x: 65, y: 325, radius: 105}]);
});

test('an oblique stone wall stays joined after successive fractional resizes and file round trips', () => {
    let draft = withParts(rock(450, 350), rock(510, 430));
    for (const width of [195, 136, 171, 234, 92]) {
        const {height} = bounds(draft.pieces, [0, 1]);
        draft = roundTrip(resizeFeature(draft, [0, 1], 'center', {x:width, y:height}, false));
        assert.deepEqual(groups(draft.pieces), [[0, 1]]);
    }
});

function cornerHedges() {
    const [dog, sheep, pen] = blankLevel().pieces;
    return withParts({ ...dog, x: 500, y: 200 }, { ...sheep, x: 700, y: 700 }, pen,
        hedge(300, 200, 100), hedge(500, 400, 100));
}

test('a dog cannot run through the shared corner of two custom hedge blocks', () => {
    const level = cornerHedges();
    assert.deepEqual(issues(level), []);
    const session = createLevelSession(level);
    const [ace] = session.dogs;
    ace.heading = 3 * Math.PI / 4;
    ace.personality.distractibility = 0;
    session.move(300, 400);
    for (let i = 0; i < 25; i++) session.step(.05);
    assert.ok(ace.pos.x - ace.pos.y > 100, 'Ace must remain on the near side of the joint');
    assert.ok(ace.pos.x < 450, 'the hidden divider must stay inside the hedge');
});

test('sheep and guard starts at a hedge seam are blocked, while a broken join is open', () => {
    const level = cornerHedges();
    const sheep = level.pieces[1];
    sheep.x = 400;
    sheep.y = 300;
    assert.deepEqual(issues(level), ['Move animals and markers clear of water and obstacles.']);
    sheep.x = 700;
    sheep.y = 700;
    level.pieces.push({ kind: 'watch', x: 400, y: 300 }, {kind:'dog', dog:'shep', x:200, y:600});
    assert.deepEqual(issues(level), ['Move animals and markers clear of water and obstacles.']);
    level.pieces[4].x += 1;
    assert.deepEqual(issues(level), []);
    assert.equal(createLevelSession(level).field.obstacles.length, 2);
});
