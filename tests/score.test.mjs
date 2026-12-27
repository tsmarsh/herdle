import test from 'node:test';
import assert from 'node:assert/strict';
import { betterScore, scoreChapter } from '../dist/score.js';
import { createSession } from '../dist/session.js';
import { chapters } from '../dist/story.js';
import { DEFAULT_CONFIG } from '../dist/config.js';
import { plays } from '../playtest/routes.mjs';

test('Soft Paws rewards the finish, time and handling separately, including exact targets', () => {
    const run = (ticks, clicks, dogs) => scoreChapter(14, {elapsedTicks:ticks, clicks, dogsUsed:dogs});
    assert.equal(run(840, 4, 1).sheep, 3);
    assert.equal(run(841, 4, 1).sheep, 2, 'a careful but slower drive');
    assert.equal(run(840, 5, 1).sheep, 2, 'one extra order');
    assert.equal(run(840, 4, 2).sheep, 2, 'both dogs were sent');
    assert.equal(run(841, 5, 2).sheep, 1, 'every rescue counts');
});

test('silver sheep reward time and dogs independently, regardless of orders', () => {
    const run = (elapsedTicks, dogsUsed) => scoreChapter(14, {elapsedTicks, clicks:99, dogsUsed, silver:true});
    const perfect = run(840, 1);
    assert.equal(perfect.silver, true);
    assert.equal(perfect.sheep, 3);
    assert.equal(perfect.clicks, 0);
    assert.equal(run(841, 1).sheep, 2);
    assert.equal(run(840, 2).sheep, 2);
    assert.equal(run(841, 2).sheep, 1);
});

test('equally quick silver finishes break ties with the smaller team', () => {
    const solo = scoreChapter(10, {elapsedTicks:600, clicks:0, dogsUsed:1, silver:true});
    const pair = {...solo, dogsUsed:2};
    assert.ok(betterScore({...solo, clicks:4}, pair));
    assert.ok(!betterScore(pair, {...solo, clicks:4}));
    assert.ok(!betterScore({...solo, elapsedTicks:601}, pair));
});

test('a best is one whole run ranked by sheep, time, clicks and finally dogs', () => {
    const runs = [[600, 3, 1], [600, 3, 2], [600, 4, 1], [601, 2, 1], [500, 6, 2]]
        .map(([elapsedTicks, clicks, dogsUsed]) => scoreChapter(10, {elapsedTicks, clicks, dogsUsed}));
    assert.ok(betterScore(runs[0]));
    assert.ok(!betterScore(runs[0], {...runs[0]}));
    for (let i = 1; i < runs.length; i++) {
        assert.ok(betterScore(runs[i - 1], runs[i]));
        assert.ok(!betterScore(runs[i], runs[i - 1]));
    }
});

test('the reference route can earn all three sheep in every chapter', () => {
    const settings = structuredClone(DEFAULT_CONFIG);
    for (const dog of settings.dogs) dog.personality.distractibility = 0;
    for (const [chapter, name] of chapters.entries()) {
        const game = createSession(chapter, settings);
        for (const [id, points] of plays[chapter]) {
            for (const dog of game.dogs) dog.selected = dog.id === id;
            for (const [x, y] of points) {
                const [dog] = game.move(x, y);
                // Allow the dog to reach each waypoint and a half second to line up the next.
                for (let tick = 0; tick < 160 && dog.destination; tick++) {
                    if (game.step(.05).complete) break;
                }
                for (let tick = 0; tick < 10; tick++) game.step(.05);
            }
        }
        for (let tick = 0; tick < 160 && !game.step(0).complete; tick++) game.step(.05);
        assert.equal(game.step(0).scorecard?.sheep, 3, name);
    }
});
