import test from 'node:test';
import assert from 'node:assert/strict';
import { blankLevel, createLevelSession, issues, levelFromChapter, parseLevel } from '../dist/level.js';
import { guardRadius } from '../dist/predators.js';
import { createSession } from '../dist/session.js';

function advance(game, seconds) {
    for (let tick = 0; tick < seconds * 20; tick++) game.step(.05);
    return game.step(0);
}

function order(game, ids, { x, y }) {
    for (const dog of game.dogs) dog.selected = ids.includes(dog.id);
    return game.move(x, y);
}

for (const [chapter, kind, team] of [
    [23, 'coyote', ['ace']], [24, 'wolf', ['ace', 'shep']], [25, 'bear', ['ace', 'shep', 'duke']]
]) {
    test(kind + ' scatters an unattended flock, but a late team can still catch up', () => {
        const game = createSession(chapter);
        const [visitor] = game.journey.predators;
        const opening = game.sheep.map(sheep => sheep.pos);
        order(game, ['ace'], {x: 68, y: 360});
        advance(game, 1.6);
        assert.ok(game.sheep.some(s => s.state === 'spooked'));
        advance(game, 2.4);
        assert.ok(game.sheep.some((s, i) => s.pos.dist(opening[i]) > 100));
        order(game, team, visitor.pos);
        advance(game, 5);
        assert.equal(visitor.held, true);
    });

    test(kind + ' advances until the last guard arrives, then resumes if one leaves', () => {
        const game = createSession(chapter);
        const [visitor] = game.journey.predators;
        const opening = structuredClone(visitor.pos);
        assert.equal(visitor.kind, kind);
        assert.equal(advance(game, 10).elapsedTicks, 0);
        assert.equal(visitor.moving, false);
        assert.deepEqual({ ...visitor.pos }, opening);
        assert.match(game.journey.feedback, new RegExp('Send ' + team.length + ' dogs? near the ' + kind));
        for (const [i, dog] of team.entries()) {
            order(game, [dog], visitor.pos);
            advance(game, 3);
            const enough = i === team.length - 1;
            assert.equal(visitor.guardedBy, i + 1);
            assert.equal(visitor.held, enough);
            assert.equal(visitor.moving, !enough);
            assert.match(game.journey.feedback, enough ? /held/ : new RegExp((team.length - 1 - i) + ' more '));
        }
        const stand = visitor.pos;
        assert.ok(stand.y > opening.y);
        assert.equal(advance(game, 5).complete, false, 'the loose flock still needs a driver');
        assert.equal(visitor.pos.dist(stand), 0);
        assert.equal(game.sheep[0].state, 'grazing');
        order(game, ['ace'], { x: 85, y: 150 });
        advance(game, 3);
        assert.equal(visitor.guardedBy, team.length - 1);
        assert.equal(visitor.held, false);
        assert.ok(visitor.pos.dist(stand) > 0);
    });
}

test('a lone guard buys time for backup but cannot stall a wolf indefinitely', () => {
    const game = createSession(24);
    const [wolf] = game.journey.predators;
    order(game, ['ace'], wolf.pos);
    advance(game, 3);
    assert.equal(wolf.guardedBy, 1);
    assert.equal(game.sheep[0].state, 'grazing');
    advance(game, 4);
    assert.equal(game.sheep[0].state, 'spooked');
});

test('a straight run at the pen leaves the wolf and bear free to break up the drive', () => {
    for (const [chapter, driver, x, y] of [[24, 'duke', 920, 590], [25, 'fido', 915, 640]]) {
        const rush = createSession(chapter);
        order(rush, [driver], {x, y});
        assert.ok(advance(rush, 8).penned < rush.sheep.length);

        const guardFirst = createSession(chapter);
        const [visitor] = guardFirst.journey.predators;
        const guards = guardFirst.dogs.slice(0, -1).map(dog => dog.id);
        order(guardFirst, guards, visitor.pos);
        advance(guardFirst, 3);
        assert.ok(visitor.held);
        order(guardFirst, [driver], {x, y});
        assert.equal(advance(guardFirst, 8).scorecard?.sheep, 3);
    }
});

test('a group tap spreads the guards out, leaving other ground orders precise', () => {
    const game = createSession(25);
    const [bear] = game.journey.predators;
    const sent = order(game, ['ace', 'shep', 'duke'], bear.pos);
    assert.equal(sent.length, 3);
    assert.equal(advance(game, 4).clicks, 1);
    assert.equal(bear.held, true);
    for (const dog of sent) {
        assert.ok(dog.pos.dist(bear.pos) > 60 && dog.pos.dist(bear.pos) <= guardRadius);
        assert.ok(sent.every(other => dog === other || dog.pos.dist(other.pos) > 60));
    }
    const ground = { x: bear.pos.x - 40, y: bear.pos.y };
    const [free] = order(game, ['fido'], ground);
    assert.deepEqual({ ...free.destination }, ground);
});

test('a late guard can still win after the sheep are safe', () => {
    const game = createSession(23);
    const [coyote] = game.journey.predators;
    order(game, ['shep'], { x: 920, y: 522 });
    const home = advance(game, 5);
    assert.equal(home.penned, 1);
    assert.equal(home.complete, false);
    assert.equal(home.scorecard, null);
    const safe = game.sheep[0].pos;
    assert.equal(advance(game, 30).complete, false);
    assert.equal(coyote.moving, false);
    assert.equal(game.sheep[0].pos.dist(safe), 0);
    assert.match(game.journey.feedback, /1 dog near the coyote/);
    order(game, ['ace'], coyote.pos);
    assert.equal(advance(game, 3).complete, true);
    assert.equal(coyote.held, true);
});

test('an unguarded visitor startles the nearest stray, leaving room to recover at the fence', () => {
    const game = createSession(25);
    const [bear] = game.journey.predators;
    const [far, near] = game.sheep;
    assert.ok(bear.pos.dist(near.pos) < bear.pos.dist(far.pos));
    const start = near.pos;
    order(game, ['ace'], { x: 105, y: 385 });
    advance(game, 1.6);
    assert.equal(near.state, 'spooked');
    assert.equal(far.state, 'grazing');
    advance(game, 1);
    assert.ok(near.pos.dist(start) > 10);
    assert.equal(advance(game, 100).complete, false);
    assert.ok(near.pos.y < 770, 'leave more than a dog’s width behind the lamb');
    assert.equal(game.sheep.length, 2);
    order(game, ['ace', 'shep', 'duke'], bear.pos);
    advance(game, 5);
    assert.equal(bear.held, true);
    assert.ok(game.sheep.every(s => s.state !== 'spooked'));
});

test('an overlapping patrol cannot count one dog twice and can share the available ground', () => {
    const level = blankLevel();
    level.pieces.push(
        { kind: 'coyote', x: 300, y: 265 }, { kind: 'coyote', x: 495, y: 265 },
        { kind: 'dog', dog: 'shep', x: 85, y: 95 }
    );
    Object.assign(level.pieces[0], { x: 355, y: 265 });
    const counts = () => createLevelSession(level).journey.predators.map(p => p.guardedBy);
    assert.deepEqual(counts(), [1, 0]);
    // Only Ace can cover the second visitor. Assign Shep to the first.
    Object.assign(level.pieces.at(-1), { x: 160, y: 265 });
    assert.deepEqual(counts(), [1, 1]);
});

test('neither guards nor stalking predators can reach through terrain', () => {
    for (const barrier of [
        { kind: 'rock', x: 325, y: 450, radius: 30 },
        { kind: 'water', x: 325, y: 450, width: 60, height: 400 }
    ]) {
        const level = blankLevel();
        level.pieces[0].x = 390;
        level.pieces[1].x = 670;
        level.pieces.push({ kind: 'coyote', x: 260, y: 450 }, barrier);
        assert.deepEqual(issues(level), []);
        const game = createLevelSession(level);
        const [visitor] = game.journey.predators;
        assert.equal(visitor.guardedBy, 0);
        order(game, ['ace'], game.dogs[0].pos);
        advance(game, 8);
        assert.ok(visitor.pos.x > 260 && visitor.pos.x <= 283, barrier.kind);
        assert.equal(visitor.moving, false);
        assert.equal(visitor.held, false);
    }
});

test('the pen is a refuge, even when it lies between the visitor and a stray', () => {
    const level = blankLevel();
    level.pieces[0].x = 125;
    level.pieces[1].x = 915;
    level.pieces[2].x = 645;
    level.pieces.push({ kind: 'wolf', x: 320, y: 450 }, { kind: 'dog', dog: 'shep', x: 75, y: 220 });
    assert.deepEqual(issues(level), []);
    const game = createLevelSession(level);
    order(game, ['ace'], game.dogs[0].pos);
    advance(game, 8);
    const [wolf] = game.journey.predators;
    assert.ok(wolf.pos.x > 320 && wolf.pos.x <= 488);
    assert.equal(wolf.moving, false);
});

test('the designer checks positions, species and total guard demand before a playtest', () => {
    const level = blankLevel();
    const visitor = { kind: 'coyote', x: 410, y: 105 };
    level.pieces.push(visitor);
    assert.deepEqual(issues(level), []);
    visitor.kind = 'wolf';
    assert.match(issues(level).join(), /at least 2 dogs/);
    level.pieces.push({ kind: 'dog', dog: 'shep', x: 130, y: 200 });
    assert.deepEqual(issues(level), []);
    level.pieces.push({ kind: 'bear', x: 500, y: 215 });
    assert.match(issues(level).join(), /at least 5 dogs/);
    Object.assign(visitor, { x: 995, y: 450 });
    assert.match(issues(level).join(), /outside the pen/);
    visitor.kind = 'dragon';
    assert.throws(() => parseLevel(level), /Unknown piece/);
    const reunion = levelFromChapter(0);
    reunion.pieces.push({ kind: 'coyote', x: 100, y: 170 });
    assert.match(issues(reunion).join(), /predators from the reunion/);
});
