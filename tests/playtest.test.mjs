import test from 'node:test';
import assert from 'node:assert/strict';
import {runEpisode, runStudy} from '../playtest/run.mjs';
import {behaviour} from '../playtest/observations.mjs';

const field = {pen:{x:850,y:300,width:290,height:300}};
const frame = (t,x,state='flocking') => ({t, sheep:{x,y:450,state}});

test('a long pause counts once, and only a pause after progress is a setback', () => {
    const series = Array.from({length:481}, (_, tick) =>
        frame(tick / 20, tick<240 ? 400 : 520));
    const result = behaviour(field,series,[
        {t:0,x:302,y:450,tactic:'behind'}, {t:1,x:311,y:443,tactic:'behind'},
        {t:2,x:313,y:445,tactic:'circle'}, {t:13,x:320,y:445,tactic:'circle'}
    ]);
    assert.deepEqual(result.stallTimes,[5,17]);
    assert.equal(result.repeats,1,'count only consecutive similar orders with little sheep movement');
    assert.equal(result.challengeAt,17);
    assert.equal(result.stalledAfterProgress,true);
    assert.equal(result.reversal,false);
});

test('a wide turn alone is distinct from losing progress after a fright', () => {
    const approach = [frame(0,400),frame(1,510)];
    const turn = [frame(2,520),frame(3,425)];
    assert.equal(behaviour(field,approach.concat(turn),[]).challengeAt,null);
    const startled = [frame(2,520,'spooked'),frame(3,425)];
    assert.equal(behaviour(field,approach.concat(startled),[]).reversal,true);
    const late = [frame(2,520,'spooked'),frame(4.5,425)];
    assert.equal(behaviour(field,approach.concat(late),[]).reversal,false);
});

test('a fresh attempt cannot read prior experience or the gold paw, and replays exactly', () => {
    const options = {chapter:5,pass:1,seed:3,cadence:.7};
    const memory = {};
    const first = runEpisode({...options,arm:'memory',memory});
    const saved = structuredClone(memory);
    assert.notDeepEqual(saved,{});
    assert.deepEqual(Object.keys(first.field).sort(),['obstacles','pen','water']);
    assert.ok(first.frames.every(f=>!('guidePoint' in f) && !('id' in f.dog)));
    assert.ok(first.row.agency>0, 'withholding an order changes the sheep position');
    const cold = runEpisode({...options,arm:'fresh',memory});
    assert.deepEqual(memory,saved);
    assert.deepEqual({...first,row:{...first.row,arm:'fresh'}},cold);
    const oneOrder = runEpisode({...options,arm:'fresh',cadence:90});
    assert.equal(oneOrder.row.orders,1);
    assert.equal(oneOrder.row.agency,null,'no moving-sheep follow-up to test');
    assert.equal(oneOrder.row.switchAt,null);
    assert.equal(oneOrder.row.keepComplete,null);
});

test('matched visits preserve the cold control, transfer preferences and retain both switch outcomes', () => {
    // Across the Lane alone exercises all three outcomes at this seed.
    // Changing the terrain of the later chapters cannot remove a case.
    const {rows,examples} = runStudy(1,2);
    assert.equal(rows.length,32);
    for (let i=0;i<rows.length;i+=2) {
        const a = rows[i], b = rows[i+1];
        const conditions = r => [r.seed,r.pass,r.chapter,r.cadence];
        assert.deepEqual(conditions(a),conditions(b));
        assert.equal(a.arm,'memory');
        assert.equal(b.arm,'fresh');
        if (a.pass===1 && a.chapter===5) assert.deepEqual({...a,arm:'fresh'},b);
    }
    assert.ok(rows.some((r,i)=>r.arm==='memory' && r.initialTactic!==rows[i+1].initialTactic));
    const lane = rows.filter(r=>r.chapter===6 && r.arm==='fresh');
    assert.ok(lane.some(r=>r.discovery && r.complete && !r.keepComplete));
    assert.ok(lane.some(r=>!r.discovery && r.savedSeconds<0));
    assert.ok(lane.some(r=>r.discovery && r.keepComplete && r.savedSeconds>=5));
    assert.deepEqual(examples.map(e=>e.chapter),[5,6,7,8]);
    for (const {memory,fresh} of examples) {
        for (const attempt of [memory,fresh]) {
            assert.equal(attempt.frames.at(-1).t,attempt.row.seconds);
            assert.equal(attempt.commands.length,attempt.row.orders);
            assert.equal(attempt.stallTimes.length,attempt.row.stalls);
        }
    }
    assert.throws(()=>runStudy(0), /count/);
    assert.throws(()=>runStudy(1,-5), /offset/);
});
