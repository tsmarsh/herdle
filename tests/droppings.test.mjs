import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../dist/config.js';
import { SheepState } from '../dist/entities.js';
import { createSession } from '../dist/session.js';
import Vector from '../dist/vector.js';

const config = structuredClone(DEFAULT_CONFIG);
for (const dog of config.dogs) dog.personality.distractibility = 0;

test('a startle rolls once, even on a miss, and a new scare can win during the bleat cooldown', () => {
    const rolls = [.2, .199999];
    const game = createSession(4, config, () => {
        assert.ok(rolls.length, 'no extra draws while frightened');
        return rolls.shift();
    });
    const [ace] = game.dogs, [lamb] = game.sheep;
    game.step(.05);
    game.move(930, 450);
    lamb.pos = ace.pos.add(new Vector(90, 0));
    game.step(.05);
    assert.equal(lamb.state, SheepState.FLOCKING);
    assert.equal(rolls.length, 2);

    lamb.pos = ace.pos.add(new Vector(43, 0));
    for (let frame = 0; frame < 5; frame++) game.step(.05);
    assert.equal(lamb.state, SheepState.SPOOKED);
    assert.equal(game.takeVoice(), 'lamb-alarm');
    assert.equal(rolls.length, 1);
    assert.deepEqual(game.takeDroppings(), []);

    lamb.pos = ace.pos.add(new Vector(100, 0));
    game.step(1 / 60);
    assert.equal(lamb.state, SheepState.FLOCKING);
    lamb.pos = ace.pos.add(new Vector(43, 0));
    game.step(1 / 60);
    assert.equal(game.takeVoice(), null);
    const spots = game.takeDroppings();
    assert.deepEqual(spots, [{ x: lamb.pos.x - 26, y: lamb.pos.y }]);
    game.step(.05);
    assert.deepEqual(game.takeDroppings(), []);
    assert.ok(lamb.pos.x > spots[0].x + 26);
});

test('two sheep startled together roll independently even though only one bleats', () => {
    for (const first of [0, .8]) {
        const rolls = [first, 0];
        const game = createSession(12, config, () => rolls.shift());
        const [ace] = game.dogs;
        game.move(930, 450);
        game.sheep[0].pos = ace.pos.add(new Vector(43, 0));
        game.sheep[1].pos = ace.pos.add(new Vector(-43, 0));
        game.step(.05);
        const piles = game.takeDroppings();
        assert.equal(piles.length, first === 0 ? 2 : 1);
        assert.ok(piles.at(-1).x < ace.pos.x, 'the second sheep always wins its roll');
        assert.deepEqual(game.takeDroppings(), []);
    }
});

test('an alarm that ends between frames still leaves the pile in the grass', () => {
    const game = createSession(4, config, () => 0);
    game.sheep[0].pos = game.dogs[0].pos.add(new Vector(-55, 0));
    game.move(930, 450);
    game.step(.05);
    assert.equal(game.sheep[0].state, SheepState.FLOCKING);
    assert.equal(game.takeDroppings().length, 1);
});

test('a sheep running from the brook leaves the pile on dry ground', () => {
    const game = createSession(17, config, () => 0);
    const [bank] = game.field.water;
    const [lamb] = game.sheep;
    lamb.pos = new Vector(bank.x - 19, 320);
    lamb.vel = new Vector(-180, 0);
    game.dogs[0].pos = lamb.pos.add(new Vector(0, 40));
    game.move(300, 360);
    game.step(1 / 60);
    const [pile] = game.takeDroppings();
    assert.ok(pile.x >= lamb.pos.x && pile.x <= bank.x - 8);
});
