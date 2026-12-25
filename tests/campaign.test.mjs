import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../dist/config.js';
import { createSession } from '../dist/session.js';
import { chapters } from '../dist/story.js';
import { plays } from '../playtest/routes.mjs';

const settings = structuredClone(DEFAULT_CONFIG);
for (const dog of settings.dogs) dog.personality.distractibility = 0;

for (const [chapter, name] of chapters.entries()) {
    test(name + ' can be completed using only dog orders', () => {
        const game = createSession(chapter, settings);
        const {field, journey, sheep} = game;
        const opening = journey.gaps;
        let gathered = false;
        let reacted = false;

        for (const [id, points] of plays[chapter]) {
            for (const dog of game.dogs) dog.selected = dog.id === id;
            for (const [x, y] of points) {
                assert.equal(game.step(0).complete, false, 'unexpected shortcut');
                const [sent] = game.move(x, y);
                assert.equal(sent.id, id);
                for (let tick = 0; tick < 160; tick++) {
                    const score = game.step(.05);
                    if (!reacted && sheep[0]?.state === 'flocking') {
                        if (chapter >= 4 && chapter <= 7) assert.ok(sent.destination, 'Ace is still approaching');
                        reacted = true;
                    }
                    if (sheep.length === 2 && score.penned === 0 && !journey.regrouping) gathered = true;
                    for (const ewe of sheep) {
                        for (const rock of field.obstacles) {
                            assert.ok(ewe.pos.dist(rock.pos) >= rock.radius + ewe.radius - 1e-6);
                        }
                        for (const bank of field.water) {
                            assert.ok(ewe.pos.x <= bank.x || ewe.pos.x >= bank.x + bank.width ||
                                      ewe.pos.y <= bank.y || ewe.pos.y >= bank.y + bank.height, 'stay on dry ground');
                        }
                    }
                    if (score.complete) break;
                }
            }
        }
        assert.equal(game.step(0).complete, true);
        assert.ok(sheep.every(s => s.state === 'penned' && field.pen.contains(s)));
        if (chapter >= 4 && chapter <= 7) assert.ok(reacted, 'Ace starts the sheep moving');
        if (sheep.length === 2) assert.ok(gathered, 'the pair came together outside the pen');
        if (opening.length === 3) {
            assert.notDeepEqual(journey.gaps[1], opening[1]);
            assert.deepEqual(journey.guards.map(d => d?.id), ['ace', 'shep', 'duke']);
        }
    });
}
