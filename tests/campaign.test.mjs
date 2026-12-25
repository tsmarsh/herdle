import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../dist/config.js';
import { createSession } from '../dist/session.js';
import { chapters } from '../dist/story.js';

// These are player orders, kept entirely outside the game. Walk wide around
// a sheep to change sides, then come in behind it and follow through the turn.
const ace = (...points) => ['ace', points];
const shep = (...points) => ['shep', points];
const duke = (...points) => ['duke', points];
const fido = (...points) => ['fido', points];
const postGuards = [ace([330,110]), shep([160,85],[820,140]), duke([165,825],[795,785])];
const changeWatch = shep([850,805],[365,805]);

const plays = [
    [ace([920,300])],
    [ace([488,264],[710,624],[988,347])],
    [ace([445,735],[755,735],[980,370])],
    [ace([400,155],[635,710],[990,460])],
    [ace([375,450],[760,450])],
    [ace([840,685],[840,490],[430,490])],
    [ace([230,95],[410,95],[410,450],[215,460],[215,610],[760,610])],
    [ace([185,740],[365,740],[365,355],[150,360],[150,185],[595,185],
         [595,30],[730,30],[730,400],[660,410],[665,540],[825,540])],
    [ace([960,215]), shep([960,685])],
    [ace([460,85],[740,120]), shep([415,815],[755,814]), ace([960,215]), shep([960,685])],
    [ace([650,235]), shep([265,490],[750,490])],
    [shep([130,95],[705,175]), ace([180,115],[395,115],[395,440],[180,440],[180,600],[810,600])],
    [ace([225,830],[400,830],[400,540],[210,535],[175,395],[850,385])],
    [ace([210,95],[450,95],[450,450],[180,455],[175,612],[850,597])],
    [fido([290,465],[760,465])],
    [fido([210,830],[425,830],[425,360],[225,355],[215,205],[820,215])],
    [ace([370,730],[785,730],[990,270])],
    [ace([155,100],[365,100],[365,550],[160,540],[160,710],[820,710])],
    [ace([640,190]), shep([650,725]), duke([270,455],[760,455])],
    [...postGuards, fido([180,115],[440,115],[440,420],[205,435],[205,565],[820,565]), changeWatch],
    [fido([160,870],[325,830],[455,540],[205,530],[175,377],[850,387])],
    [ace([140,855],[785,855],[840,280]), shep([120,715],[285,695],[810,695])],
    [...postGuards, fido([175,125],[535,125],[535,420],[160,440],[160,590],[850,590]), changeWatch]
];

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
