import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CONFIG } from '../dist/config.js';
import { blankLevel, clampPiece, createLevelSession, issues, levelFromChapter, makePiece, parseLevel, penLayout, starterLevel } from '../dist/level.js';
import { chapterPar } from '../dist/score.js';
import { createSession } from '../dist/session.js';
import { chapters, lessons, weatherForChapter } from '../dist/story.js';
import { plays } from '../playtest/routes.mjs';

function roundTrip(level) {
    const copy = parseLevel(JSON.parse(JSON.stringify(level)));
    assert.deepEqual(copy, level);
    return copy;
}

function advance(game, ticks = 160) {
    for (let i = 0; i < ticks; i++) {
        if (game.step(.05).complete) break;
    }
    return game.step(0);
}

function drive(game, orders) {
    for (const [id, points] of orders) {
        for (const dog of game.dogs) dog.selected = dog.id === id;
        for (const [x, y] of points) {
            const [sent] = game.move(x, y);
            assert.equal(sent?.id, id);
            for (let i = 0; i < 160 && sent.destination; i++) {
                if (game.step(.05).complete) break;
            }
            advance(game, 10);
        }
    }
    return advance(game);
}

test('all story copies survive a file round trip and still accept the reference dog orders', () => {
    const original = JSON.stringify([chapters, lessons, DEFAULT_CONFIG]);
    for (const [index, name] of chapters.entries()) {
        const level = roundTrip(levelFromChapter(index));
        assert.equal(level.name, name);
        assert.equal(level.weather, weatherForChapter(index));
        assert.deepEqual(level.par, chapterPar(index));
        assert.deepEqual(issues(level), [], name);
        const baseline = createSession(index);
        const game = createLevelSession(level);
        assert.equal(game.chapter, -1);
        assert.deepEqual(game.dogs, baseline.dogs, name);
        assert.deepEqual(game.sheep, baseline.sheep, name);
        assert.deepEqual(game.field.obstacles, baseline.field.obstacles, name);
        assert.deepEqual(game.field.water, baseline.field.water, name);
        assert.deepEqual(game.field.blackPen, baseline.field.blackPen, name);
        if (level.goal === 'herd') assert.deepEqual(game.field.pen, baseline.field.pen, name);
        else assert.ok(game.field.pen.x + game.field.pen.width < 0, name);
        assert.deepEqual(game.journey.gaps, baseline.journey.gaps, name);
        assert.deepEqual(game.journey.predators, baseline.journey.predators, name);
        assert.deepEqual(game.journey.guidePoint, baseline.journey.guidePoint, name);
        for (const dog of game.dogs) dog.personality.distractibility = 0;
        assert.equal(drive(game, plays[index]).scorecard?.sheep, 3, name);
        level.par.clicks = 999;
        level.pieces[0].x = 111;
        assert.notDeepEqual(levelFromChapter(index), level);
    }
    assert.equal(JSON.stringify([chapters, lessons, DEFAULT_CONFIG]), original);
});

test('Clover Bend and the blank pasture both teach a single straight drive', () => {
    for (const level of [starterLevel(), blankLevel()]) {
        const copy = roundTrip(level);
        assert.deepEqual(issues(copy), []);
        const game = createLevelSession(copy);
        assert.equal(advance(game, 20).elapsedTicks, 0);
        game.move(940, 450);
        assert.equal(game.takeVoice(), 'ace-ack');
        const result = advance(game);
        assert.equal(result.scorecard?.sheep, 3);
        assert.equal(result.penned, game.sheep.length);
        assert.deepEqual(copy, level);
        assert.equal(createLevelSession(copy).step(0).clicks, 0);
    }
});

test('custom reunion uses authored identities, order, coordinates and targets', () => {
    const level = blankLevel();
    level.goal = 'reunion';
    level.par = { seconds: 1, clicks: 9, dogs: 2 };
    level.pieces = [
        { kind: 'friend', dog: 'ace', x: 890, y: 350 },
        { kind: 'dog', dog: 'fido', x: 215, y: 350 },
        { kind: 'dog', dog: 'duke', x: 400, y: 730 }
    ];
    const game = createLevelSession(roundTrip(level));
    assert.deepEqual(game.dogs.map(d => d.id), ['fido', 'duke', 'ace']);
    assert.deepEqual(game.journey.lostDogs, [game.dogs[2]]);
    game.move(890, 350);
    assert.equal(game.takeVoice(), 'fido-ack');
    level.par.seconds = 99;
    const { scorecard } = advance(game);
    assert.equal(scorecard.sheep, 2);
    assert.deepEqual([scorecard.parSeconds, scorecard.parClicks, scorecard.parDogs], [1, 9, 2]);
    assert.equal(game.takeVoice(), 'ace-reunion');
});

test('a named draft can be saved and rendered before either objective is ready', () => {
    for (const goal of ['herd', 'reunion']) {
        const level = roundTrip({ ...blankLevel(), goal, pieces: [] });
        const game = createLevelSession(level);
        assert.deepEqual(game.dogs, []);
        assert.deepEqual(game.sheep, []);
        assert.ok(game.field.pen.x < 0);
        assert.match(issues(level).join(' '), /dog/);
        level.pieces.push(makePiece('dog', 50, 100, level));
        assert.match(issues(level).join(' '), goal === 'herd' ? /pen/ : /lost dog/);
    }
});

test('the roster includes lost friends and respects vacancies', () => {
    const level = blankLevel();
    for (const kind of ['friend', 'dog', 'dog']) level.pieces.push(makePiece(kind, 325, 730, level));
    assert.deepEqual(level.pieces.filter(p => p.dog).map(p => p.dog), ['ace', 'shep', 'duke', 'fido']);
    assert.throws(() => makePiece('friend', 100, 300, level), /four dogs/);
    level.pieces = level.pieces.filter(p => p.dog !== 'duke');
    assert.equal(makePiece('dog', 300, 600, level).dog, 'duke');
});

test('placement keeps centered rectangles wholly inside the field and scales terrain safely', () => {
    const level = blankLevel();
    const pool = makePiece('water', -5, 990, level);
    assert.deepEqual(pool, { kind: 'water', x: 80, y: 800, width: 160, height: 200 });
    const pen = clampPiece({ kind: 'pen', x: 1180, y: 50, width: 500, height: 5 });
    assert.deepEqual(pen, { kind: 'pen', x: 975, y: 80, width: 450, height: 160 });
    const tree = clampPiece({ kind: 'tree', x: 250, y: 840, radius: 150 });
    assert.equal(tree.radius, 110);
    level.pieces = [pen, pool, tree];
    const { field } = createLevelSession(roundTrip(level));
    assert.deepEqual(field.water, [{ x: 0, y: 700, width: 160, height: 200 }]);
    assert.equal(field.pen.x, 750);
    assert.equal(field.pen.y, 0);
    assert.equal(field.obstacles[0].radius, 110);
});

test('import rejects unsafe records, unsupported versions, invalid sizes, counts and score targets', () => {
    const base = blankLevel();
    const [ace, sheep, pen] = base.pieces;
    const invalid = [
        null, [], 1, { ...base, version: 2 }, { ...base, name: ' ' }, { ...base, name: 'a'.repeat(81) },
        { ...base, weather: 'snow' }, { ...base, goal: 'home' }, { ...base, sheepVoice: 'file.mp3' },
        { ...base, timid: 'false' }, { ...base, par: { ...base.par, dogs: 5 } },
        { ...base, par: { ...base.par, seconds: 0 } }, { ...base, par: { ...base.par, clicks: 1.5 } },
        { ...base, ...JSON.parse('{"__proto__":{"polluted":true}}') },
        ...[
            [null], [{ ...ace, dog: 'unknown' }], [ace, { ...ace, kind: 'friend' }], [pen, pen],
            [{ ...ace, speed: 500 }], [{ ...sheep, x: NaN }], [{ ...sheep, kind: 'dragon' }],
            [{ ...sheep, y: -4 }], [{ ...pen, width: Infinity }], [{ ...pen, height: 451 }],
            [{ ...pen, kind: 'water', x: 50 }], [{ ...sheep, kind: 'rock', radius: 29 }],
            Array(13).fill(sheep), Array(81).fill({ kind: 'tree', x: 80, y: 120, radius: 50 })
        ].map(pieces => ({ ...base, pieces }))
    ];
    for (const value of invalid) assert.throws(() => parseLevel(value), Error);
    assert.equal({}.polluted, undefined);
    const level = starterLevel();
    const copy = parseLevel(level);
    copy.pieces[0].x = 99;
    copy.par.dogs = 1;
    assert.deepEqual(level, starterLevel());
});

test('playtest checks goals and blocked starts while allowing a continuous hedge', () => {
    const level = blankLevel();
    const add = (kind, x, y) => level.pieces.push(makePiece(kind, x, y, level));
    add('hedge', 450, 140);
    add('hedge', 450, 220);
    assert.deepEqual(issues(level), []);
    for (const kind of ['water', 'tree', 'rock', 'sheep']) {
        add(kind, 235, 450);
        assert.ok(issues(level).length, kind);
        level.pieces.pop();
    }
    add('sheep', 995, 450);
    assert.match(issues(level).join(' '), /outside the pen/);
    level.pieces.pop();
    add('watch', 330, 660);
    assert.match(issues(level).join(' '), /free to herd/);
    add('dog', 145, 600);
    add('nextWatch', 395, 650);
    assert.deepEqual(issues(level), []);
    add('nextWatch', 825, 700);
    assert.match(issues(level).join(' '), /number/);
    const pair = levelFromChapter(8);
    pair.pieces = pair.pieces.filter(p => p.dog !== 'ace');
    assert.match(issues(pair).join(' '), /rescuer/);
    const reunion = levelFromChapter(0);
    reunion.pieces.find(p => p.kind === 'friend').x = 200;
    reunion.pieces.find(p => p.kind === 'friend').y = 450;
    assert.match(issues(reunion).join(' '), /farther/);
});

test('both rescuers can reach lost dogs waiting along the left fence', () => {
    const level = levelFromChapter(8);
    for (const dog of level.pieces) dog.x = dog.kind === 'friend' ? 40 : 800;
    assert.deepEqual(issues(level), []);
    const game = createLevelSession(level);
    const result = drive(game, [['ace', [[40, 215]]], ['shep', [[40, 685]]]]);
    assert.equal(result.complete, true);
    assert.equal(result.penned, 2);
});

test('a tree beyond the pen cannot bypass either watch on a custom field', () => {
    const level = blankLevel();
    level.pieces.push(
        { kind: 'dog', dog: 'shep', x: 190, y: 230 },
        { kind: 'dog', dog: 'duke', x: 170, y: 835 },
        { kind: 'watch', x: 420, y: 210 },
        { kind: 'watch', x: 370, y: 780 },
        { kind: 'nextWatch', x: 170, y: 680 },
        { kind: 'nextWatch', x: 370, y: 780 },
        { kind: 'tree', x: 1130, y: 800, radius: 50 }
    );
    assert.deepEqual(issues(level), []);
    const game = createLevelSession(level);
    const home = drive(game, [['ace', [[940, 450]]]]);
    assert.equal(home.penned, 1);
    assert.equal(home.complete, false);
    assert.equal(game.journey.gaps[0].x, 420);
    assert.equal(drive(game, [['shep', [[420, 210]]]]).complete, false);
    assert.equal(game.journey.gaps[0].x, 420, 'one guard is still missing');
    assert.equal(drive(game, [['duke', [[370, 780]]]]).complete, false);
    assert.equal(game.journey.gaps[0].x, 170);
    assert.equal(drive(game, [['shep', [[170, 680]]]]).complete, true);
});

test('a mixed flock needs a divider and both halves must start clear of sheep and predators', () => {
    const level = blankLevel();
    const lamb = makePiece('blackSheep', 610, 640, level);
    level.pieces.push(lamb);
    const game = createLevelSession(roundTrip(level));
    assert.deepEqual(game.sheep.map(s => s.black), [false, true], 'show the black sheep before a divider is added');
    assert.match(issues(level).join(), /divider/);
    const pen = level.pieces[2] = penLayout(level.pieces[2], 'horizontal');
    assert.deepEqual(issues(level), []);
    assert.throws(() => parseLevel({ ...level, pieces: [...level.pieces, pen] }), /one pen/);
    assert.throws(() => parseLevel({ ...level, pieces: [...level.pieces, ...Array(11).fill(lamb)] }), /12 sheep/);
    for (const piece of [level.pieces[1], lamb, { kind: 'coyote' }]) {
        for (const y of [375, 525]) {
            assert.match(issues({ ...level, pieces: [...level.pieces, { ...piece, x: pen.x, y }] }).join(), /outside the pen/);
        }
    }
    assert.match(issues({ ...level, pieces: level.pieces.filter(p => p !== lamb) }).join(), /black sheep/);
    assert.match(issues({ ...level, pieces: level.pieces.filter(p => p.kind !== 'pen') }).join(), /Add a pen/);
    assert.match(issues({ ...level, pieces: level.pieces.filter(p => p.kind !== 'sheep') }).join(), /white sheep/);
});

test('independent outside gates survive a JSON round trip and meet at one movable divider', () => {
    const level = blankLevel();
    const p = level.pieces[2];
    for (const gateSide of ['left', 'right', 'top', 'bottom']) {
        level.pieces[2] = { ...p, gateSide };
        const { pen, blackPen } = createLevelSession(roundTrip(level)).field;
        assert.equal(pen.gateSide, gateSide);
        assert.equal(blackPen, undefined);
    }
    level.pieces.push(makePiece('blackSheep', 610, 640, level));
    for (const split of ['horizontal', 'vertical']) {
        const across = split === 'horizontal';
        for (const gateSide of across ? ['left', 'right', 'top'] : ['left', 'top', 'bottom']) {
            for (const blackGateSide of across ? ['left', 'right', 'bottom'] : ['right', 'top', 'bottom']) {
                level.pieces[2] = { ...p, split, gateSide, blackGateSide };
                const { pen, blackPen } = createLevelSession(roundTrip(level)).field;
                assert.deepEqual([pen.gateSide, blackPen.gateSide], [gateSide, blackGateSide]);
                assert.deepEqual([pen.x, pen.y, pen.width, pen.height], across ? [850,300,290,150] : [850,300,145,300]);
                assert.deepEqual([blackPen.x, blackPen.y, blackPen.width, blackPen.height], across ? [850,450,290,150] : [995,300,145,300]);
            }
        }
    }
});

test('impossible entrances explain the correction and malformed gate data cannot enter a draft', () => {
    const level = blankLevel();
    const p = level.pieces[2];
    const withPen = change => ({ ...level, pieces: [...level.pieces.slice(0,2), { ...p, ...change }] });
    const divided = { split: 'horizontal', gateSide: 'left', blackGateSide: 'left' };
    for (const change of [
        {gateSide: 'bottom'}, {blackGateSide: 'top'}, {split: 'vertical', gateSide: 'right', blackGateSide: 'right'},
        {split: 'vertical', gateSide: 'left', blackGateSide: 'left'}
    ]) assert.throws(() => parseLevel(withPen({ ...divided, ...change })), /divider/);
    for (const change of [
        {split:'vertical'}, {blackGateSide:'left'}, {gateSide:'diagonal'}, {...divided, split:'both'},
        {...divided, blackGateSide:'middle'}, {...divided, gateSide:null}
    ]) assert.throws(() => parseLevel(withPen(change)));
    for (const change of [{x:145,gateSide:'left'}, {x:1050,gateSide:'right'}, {y:150,gateSide:'top'}, {y:750,gateSide:'bottom'}]) {
        assert.match(issues(withPen(change)).join(), /gate side.*pasture edge/);
    }
    assert.match(issues(withPen({ ...divided, y:750, blackGateSide:'bottom' })).join(), /black gate side.*pasture edge/);
    assert.match(issues(withPen({ ...divided, y:150, gateSide:'top' })).join(), /white gate side.*pasture edge/);
});

test('older two-pen puzzles keep the original white footprint and put both gates towards open ground', () => {
    for (const x of [145, 1055]) {
        const level = blankLevel();
        const pen = level.pieces[2];
        Object.assign(pen, { x, y: 150 });
        const old = { ...pen, kind: 'blackPen', x: 1200-x };
        level.pieces.unshift(old, makePiece('blackSheep', 610, 640, level));
        const converted = parseLevel(level);
        assert.deepEqual(issues(converted), []);
        assert.equal(converted.pieces.some(p => p.kind === 'blackPen'), false);
        const gate = x === 145 ? 'right' : 'left';
        assert.deepEqual(converted.pieces.find(p => p.kind === 'pen'), { ...pen, split:'horizontal', gateSide:gate, blackGateSide:gate });
        roundTrip(converted);
        assert.throws(() => parseLevel({ ...level, pieces: [...level.pieces, old] }), /one pen/);
        assert.throws(() => parseLevel({ ...level, pieces: [...converted.pieces, old] }), /one pen/);
        for (const change of [{height: 20}, {x: -10}, {unexpected: 'ignored'}]) {
            assert.throws(() => parseLevel({ ...level, pieces: [{...old,...change}, pen] }));
        }
        assert.equal(parseLevel({ ...level, pieces: [old] }).pieces[0].x, old.x, 'preserve an incomplete draft with just the black pen');
    }
});
