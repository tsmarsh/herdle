import test from 'node:test';
import assert from 'node:assert/strict';
import { createLevelSession, levelFromChapter } from '../dist/level.js';
import { createSession } from '../dist/session.js';

function wait(game, seconds) {
    for (let frame = 0; frame < seconds * 20; frame++) game.step(.05);
    return game.step(0);
}

// Use the live position to turn the stick. Checkpoints are test inputs only.
function approach(game, dog, x, y) {
    for (let i = 0; i < 160; i++) {
        const dx = x - dog.pos.x, dy = y - dog.pos.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 8 || game.step(0).complete) return;
        game.steer(dx / distance, dy / distance);
        game.step(.05);
    }
    assert.fail(dog.name + ' did not reach the next turn');
}

test('a resting stick, invalid input and a lost dog alone cannot start the clock', () => {
    const game = createSession(0);
    const [ace, shep] = game.dogs;
    assert.equal(game.steer(0, 0), false);
    assert.equal(game.steer(NaN, 1), false);
    ace.selected = false;
    shep.selected = true;
    assert.equal(game.steer(1, 0), false);
    const score = wait(game, 1);
    assert.equal(score.elapsedTicks, 0);
    assert.equal(score.silver, undefined);
    assert.equal(score.clicks, 0);
    assert.equal(score.dogsUsed, 0);
    assert.equal(game.takeVoice(), null);
});

test('stick travel scales speed, reverses promptly and stops exactly on release', () => {
    const game = createSession(0);
    const [ace] = game.dogs;
    const start = ace.pos;
    assert.ok(game.steer(.5, 0));
    wait(game, 1);
    assert.ok(ace.pos.x - start.x > 98 && ace.pos.x - start.x <= 100);
    assert.equal(ace.pos.y, start.y);
    assert.ok(ace.animTime > 0);
    game.steer(-1, 0);
    game.step(1 / 60);
    assert.ok(ace.vel.x < 0);
    game.steer(1, 1);
    wait(game, .5);
    assert.ok(Math.abs(ace.vel.mag() - 200) < 1);
    const stopped = ace.pos;
    game.stopSteering();
    game.stopSteering();
    wait(game, 1);
    assert.deepEqual(ace.pos, stopped);
    assert.equal(ace.vel.mag(), 0);
    assert.equal(ace.animTime, 0);
    assert.equal(ace.destination, null);
});

test('a drag keeps its team and clock through recentring and never counts clicks', () => {
    const game = createSession(8);
    const [ace, shep, duke] = game.dogs;
    shep.selected = duke.selected = true;
    const lost = duke.pos;
    game.steer(1, 0);
    assert.equal(game.takeVoice(), 'ace-ack');
    wait(game, .5);
    shep.selected = false;
    game.steer(0, 0);
    const point = shep.pos;
    wait(game, .5);
    assert.deepEqual(shep.pos, point);
    for (let i = 0; i < 60; i++) {
        game.steer(.4, i / 100);
        game.step(1 / 60);
    }
    assert.ok(shep.pos.x > point.x);
    assert.deepEqual(duke.pos, lost);
    assert.equal(game.takeVoice(), null);
    const score = game.step(0);
    assert.equal(score.silver, true);
    assert.equal(score.clicks, 0);
    assert.equal(score.dogsUsed, 2);
    assert.equal(score.elapsedTicks, 120);
    game.stopSteering();
    game.steer(0, -1);
    assert.equal(game.step(0).clicks, 0);
    assert.equal(game.step(0).dogsUsed, 2);
    assert.equal(ace.waiting, false);
    assert.equal(shep.waiting, true);
});

test('the pack stick hands off a held turn without braking the dogs that stay', () => {
    const game = createSession(25);
    const [ace, shep, duke, fido] = game.dogs;
    shep.selected = true;
    game.steer(.4, .3);
    assert.equal(game.takeVoice(), 'ace-ack');
    wait(game, .5);
    const parked = ace.pos, speed = shep.vel, stride = shep.animTime;
    assert.ok(speed.mag() > 0 && stride > 0);
    ace.selected = false;
    duke.selected = fido.selected = true;
    assert.ok(game.steer(.4, .3, true));
    assert.deepEqual(shep.vel, speed);
    assert.equal(shep.animTime, stride);
    assert.ok(ace.waiting);
    assert.equal(game.takeVoice(), null);
    const result = wait(game, .1);
    assert.deepEqual(ace.pos, parked);
    for (const dog of [shep, duke, fido]) {
        assert.ok(dog.vel.x > 0 && Math.abs(dog.vel.y / dog.vel.x - .75) < .001);
    }
    assert.equal(result.dogsUsed, 4);
    assert.equal(result.clicks, 0);
    assert.equal(result.elapsedTicks, 36);
    game.stopSteering();
    assert.ok(game.dogs.every(d => d.waiting && !d.vel.mag()));
});

test('selecting at rest never commands new dogs, and a lost friend cannot take over', () => {
    const game = createSession(8);
    const [ace, shep, duke] = game.dogs;
    assert.equal(game.steer(0, 0, true), false);
    assert.equal(game.step(0).silver, undefined);
    game.steer(1, 0);
    wait(game, .25);
    game.steer(0, 0);
    ace.selected = false;
    shep.selected = true;
    assert.equal(game.steer(0, 0, true), false);
    assert.equal(game.step(0).dogsUsed, 1);
    assert.ok(game.steer(1, 0));
    wait(game, .25);
    assert.ok(ace.waiting && !shep.waiting);
    shep.selected = false;
    duke.selected = true;
    assert.equal(game.steer(1, 0, true), false);
    assert.ok(shep.waiting && duke.waiting);
    assert.equal(game.step(0).dogsUsed, 2);
});

test('a drag takes over a tap, and the next tap resumes destination movement', () => {
    const game = createSession(0);
    const [ace] = game.dogs;
    game.move(800, 450);
    assert.equal(game.takeVoice(), 'ace-ack');
    wait(game, .5);
    assert.equal(game.steer(0, 0), false);
    assert.ok(ace.destination);
    assert.equal(game.step(0).silver, undefined);
    assert.equal(game.step(0).clicks, 1);
    game.steer(0, 1);
    assert.equal(game.step(0).silver, true);
    assert.equal(game.step(0).clicks, 0);
    assert.equal(game.takeVoice(), 'ace-redirect');
    wait(game, .5);
    assert.equal(ace.destination, null);
    assert.ok(ace.pos.y > 540);
    game.move(920, 300);
    game.stopSteering(); // A late touch cancellation cannot revoke that tap.
    assert.ok(ace.destination);
    const won = wait(game, 7);
    assert.equal(won.scorecard.silver, true);
    assert.equal(won.scorecard.clicks, 0);
    assert.equal(won.scorecard.dogsUsed, 1);
    assert.ok(won.scorecard.elapsedTicks > 60);

    const replay = createSession(0);
    replay.move(920, 300);
    const gold = wait(replay, 7).scorecard;
    assert.equal(gold.silver, undefined);
    assert.equal(gold.clicks, 1);
    assert.equal(gold.sheep, 3);
});

test('a startled lamb still bleats and leaves a pile when Shep is steered', () => {
    const game = createSession(14, undefined, () => 0);
    game.steer(1, 0);
    wait(game, 1.5);
    assert.equal(game.takeVoice(), 'lamb-alarm');
    assert.equal(game.takeDroppings().length, 1);
});

test('the hedge blocks Ace, then one continuous drag around its end finds Shep', () => {
    const game = createSession(2);
    const [ace, shep] = game.dogs;
    game.steer(1, 0);
    wait(game, 4);
    assert.ok(ace.pos.x < game.field.obstacles[0].pos.x);
    approach(game, ace, 380, 735);
    approach(game, ace, 755, 735);
    approach(game, ace, shep.pos.x, shep.pos.y);
    const won = game.step(0);
    assert.equal(won.scorecard.sheep, 3);
    assert.equal(won.scorecard.silver, true);
    assert.equal(won.clicks, 0);
    assert.equal(game.steer(1, 0), false);
    assert.deepEqual(wait(game, 1), won);
    assert.equal(ace.vel.mag(), 0);
});

test('a dog must stop by a shield or one of two friends to stay on watch', () => {
    for (const chapter of [8, 10]) {
        const game = createSession(chapter);
        const [ace] = game.dogs;
        const [friend] = game.journey.lostDogs;
        const post = friend?.pos ?? game.journey.gaps[0];
        const posted = () => friend ? game.journey.rescuer(friend) : game.journey.guards[0];
        approach(game, ace, post.x, post.y);
        assert.equal(posted(), undefined);
        game.steer(0, 0);
        assert.equal(posted(), ace);
        game.steer(-1, 0);
        assert.equal(posted(), undefined);
        game.stopSteering();
        assert.equal(posted(), ace);
    }
});

test('a designer playtest lets Ace hold the coyote while Shep guides the lamb home', () => {
    const game = createLevelSession(levelFromChapter(23));
    const [ace, shep] = game.dogs;
    const [coyote] = game.journey.predators;
    approach(game, ace, coyote.pos.x - 75, coyote.pos.y + 55);
    game.stopSteering();
    assert.equal(coyote.held, true);
    ace.selected = false;
    shep.selected = true;
    approach(game, shep, 265, 515);
    approach(game, shep, 920, 515);
    const won = game.step(0);
    assert.equal(won.scorecard.sheep, 3);
    assert.equal(won.dogsUsed, 2);
    assert.equal(won.scorecard.silver, true);
    assert.equal(won.clicks, 0);
    assert.equal(shep.vel.mag(), 0);
});

test('sliding down a joined bank respects the inside corner and gives one warning', () => {
    const pond = levelFromChapter(16);
    pond.pieces.push({kind: 'water', x: 525, y: 680, width: 230, height: 130});
    const game = createLevelSession(pond);
    const [ace] = game.dogs;
    const calls = [];
    for (let i = 0; i < 140; i++) {
        game.steer(1, i < 70 ? 0 : .6);
        game.step(.05);
        const voice = game.takeVoice();
        if (voice) calls.push(voice);
    }
    assert.deepEqual(calls, ['ace-ack', 'ace-water']);
    assert.ok(ace.pos.x <= 470 - ace.radius);
    assert.ok(ace.pos.y > 595 && ace.pos.y <= 615 - ace.radius);
    assert.match(game.journey.feedback, /water/);
    game.steer(-1, 0);
    wait(game, 4);
    assert.equal(ace.pos.x, ace.radius);
    assert.equal(ace.vel.mag(), 0);
    assert.equal(game.journey.feedback, '');
});

test('one steady diagonal can clear the end of the bank without a fresh order', () => {
    const game = createSession(16);
    const [ace] = game.dogs;
    game.steer(1, 0);
    wait(game, 2);
    game.steer(.5, .5);
    wait(game, 1);
    assert.match(game.journey.feedback, /water/);
    assert.ok(ace.pos.x < 470 && ace.pos.y > 540);
    wait(game, 3);
    assert.ok(ace.pos.x > 640);
    assert.equal(game.journey.feedback, '');
});
