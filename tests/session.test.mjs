import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../dist/session.js';
import { LEVELS } from '../dist/levels.js';
import { DEFAULT_CONFIG } from '../dist/config.js';

test('the web game carries dog preferences into the story and reports only new orders for barking', () => {
    const settings = structuredClone(DEFAULT_CONFIG);
    settings.dogs[0].personality.speed = 0.5;
    const game = createSession(LEVELS.length, settings);
    const companion = game.journey.lost;
    const point = companion.pos;
    const direct = () => game.move(point.x, point.y).map(dog => dog.id);
    assert.deepEqual(direct(), ['ace']);
    for (let i = 0; i < 100; i++) game.step(.05);
    assert.equal(game.step(0).complete, false, 'Ace is still on his way at half speed');
    assert.deepEqual(direct(), [], 'repeating the command cancels it silently');
    assert.equal(game.dogs[0].destination, null);
    assert.deepEqual(direct(), ['ace']);
    for (let i = 0; i < 100; i++) game.step(.05);
    assert.equal(game.step(0).complete, true);
    assert.deepEqual(direct(), [], 'no orders after a reunion');
});
