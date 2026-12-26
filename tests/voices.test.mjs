import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../dist/config.js';
import { createSession } from '../dist/session.js';
import Vector from '../dist/vector.js';

const config = structuredClone(DEFAULT_CONFIG);
for (const dog of config.dogs) dog.personality.distractibility = 0;

function listen(game, seconds) {
    const calls = [];
    for (let frame = 0; frame < seconds * 20; frame++) {
        game.step(.05);
        const call = game.takeVoice();
        if (call) calls.push(call);
    }
    return calls;
}

test('only a real order gets a reply, and the same dog changes tone on a redirect', () => {
    const game = createSession(0, config);
    const [ace, lost] = game.dogs;
    ace.selected = false;
    lost.selected = true;
    game.move(900, 400);
    assert.deepEqual(listen(game, 1), []);
    ace.selected = true;
    game.move(-1, 400);
    assert.equal(game.takeVoice(), null);
    game.move(900, 400);
    assert.equal(game.takeVoice(), 'ace-ack');
    game.move(800, 400);
    assert.deepEqual(listen(game, .5), [], 'rapid corrections stay quiet');
    game.move(700, 400);
    assert.equal(game.takeVoice(), 'ace-redirect');
    assert.deepEqual(listen(game, .5), []);
    assert.deepEqual(game.move(700, 400), [], 'repeat to cancel');
    assert.equal(game.takeVoice(), null);
    game.move(900, 400);
    assert.equal(game.takeVoice(), 'ace-ack');
    assert.equal(game.takeVoice(), null);
});

test('an immediate reunion still gets a reply during the order cooldown', () => {
    const game = createSession(0, config);
    const [ace, shep] = game.dogs;
    ace.pos = shep.pos.sub(new Vector(91, 0));
    game.move(shep.pos.x, shep.pos.y);
    assert.equal(game.takeVoice(), 'ace-ack');
    assert.deepEqual(listen(game, .5), ['shep-reunion']);
    assert.ok(game.step(0).complete);
});

test('a pack answers once and each new friend greets the rescuers just once', () => {
    const game = createSession(8, config);
    const [ace, shep, duke, fido] = game.dogs;
    shep.selected = true;
    assert.equal(game.move(360, 415).length, 2);
    assert.deepEqual(listen(game, 2), ['ace-ack']);
    shep.selected = false;
    function visit(friend) {
        game.move(friend.pos.x, friend.pos.y);
        return listen(game, 6);
    }
    assert.deepEqual(visit(duke), ['ace-ack', 'duke-reunion']);
    game.move(400, 220);
    assert.deepEqual(listen(game, 4), ['ace-ack']);
    assert.deepEqual(visit(duke), ['ace-ack']);
    ace.selected = false;
    shep.selected = true;
    assert.deepEqual(visit(fido), ['shep-ack', 'fido-reunion']);
    assert.ok(game.step(0).complete);
    assert.deepEqual(game.move(400, 500), []);
    assert.equal(game.takeVoice(), null);
});

test('a dog calls out when stopped by water, then stays quiet on the bank', () => {
    const game = createSession(16, config);
    game.move(990, 270);
    assert.deepEqual(listen(game, 4), ['ace-ack', 'ace-water']);
    assert.equal(game.dogs[0].destination, null);
    assert.equal(game.step(0).complete, false);
});

test('the little lamb reacts to Ace and bleats again at safety, even on the winning frame', () => {
    const game = createSession(4, config);
    assert.deepEqual(listen(game, 2), []);
    game.move(935, 450);
    assert.deepEqual(listen(game, 5), ['ace-ack', 'lamb-alert', 'lamb-safe']);
    assert.ok(game.step(0).complete);
});

test('a sheep can escalate to alarm then safety at once, without chatter near a threshold', () => {
    const game = createSession(12, config);
    const [ewe, lamb] = game.sheep;
    const [ace] = game.dogs;
    game.move(700, 450);
    assert.equal(game.takeVoice(), 'ace-ack');
    function approach(animal, distance) {
        animal.pos = new Vector(ace.pos.x + distance, ace.pos.y);
        game.step(1 / 60);
        return game.takeVoice();
    }
    assert.equal(approach(ewe, 90), 'ewe-alert');
    assert.equal(approach(ewe, 50), 'ewe-alarm');
    assert.equal(approach(ewe, 90), null);
    assert.equal(approach(ewe, 50), null);
    ewe.pos = game.field.pen.center;
    game.step(1 / 60);
    assert.equal(game.takeVoice(), 'ewe-safe');
    assert.deepEqual(listen(game, 2.5), []);
    assert.equal(approach(lamb, 90), 'lamb-alert');
    assert.equal(approach(lamb, 50), 'lamb-alarm');
    lamb.pos = game.field.pen.center;
    game.step(1 / 60);
    assert.equal(game.takeVoice(), 'lamb-safe');
});

test('safety takes precedence over a simultaneous alarm, with no delayed replay', () => {
    const game = createSession(12, config);
    const [ewe, lamb] = game.sheep;
    game.move(700, 450);
    game.takeVoice();
    ewe.pos = game.dogs[0].pos.add(new Vector(45, 0));
    lamb.pos = game.field.pen.center;
    game.step(.05);
    assert.equal(game.takeVoice(), 'lamb-safe');
    assert.equal(game.takeVoice(), null);
    assert.deepEqual(listen(game, .2), []);
});

test('two sheep entering together share the first settling bleat, in either order', () => {
    for (const [index, firstCall] of [[0, 'ewe-safe'], [1, 'lamb-safe']]) {
        const game = createSession(12, config);
        game.move(700, 450);
        game.takeVoice();
        game.sheep[index].pos = game.field.pen.center;
        game.step(1 / 60);
        assert.equal(game.takeVoice(), firstCall);
        // On the second run, Ace also startles the trailing sheep.
        if (index === 1) game.sheep[0].pos = game.dogs[0].pos.add(new Vector(45, 0));
        // The trailing sheep arrives seven ticks later, across several frames.
        assert.deepEqual(listen(game, .1), []);
        game.sheep[1 - index].pos = game.field.pen.center;
        assert.ok(game.step(1 / 60).complete);
        assert.equal(game.takeVoice(), null);
        assert.deepEqual(listen(game, 2), []);
    }
});
