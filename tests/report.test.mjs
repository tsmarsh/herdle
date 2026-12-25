import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, report } from '../playtest/report.mjs';

function run(arm, seed, complete, orders, initialTactic = 'chase') {
    return { chapter:8, pass:1, cadence:.7, arm, seed, complete, orders, initialTactic };
}

test('matched orders exclude timeouts on either side and align by seed, not row position', () => {
    const rows = [
        run('memory',1,true,11,'circle'), run('memory',2,true,14), run('memory',3,false,90),
        run('fresh',2,false,80), run('fresh',3,true,16), run('fresh',1,true,21)
    ];
    assert.deepEqual(compare(rows), {count:3,both:1,gained:1,lost:1,different:1,orderChange:-10});
    assert.throws(() => compare(rows.slice(1)), /matching/);
    assert.throws(() => compare([...rows.slice(0,5),rows[3]]), /matching/);
});

test('report keeps discovery and recovery denominators separate and safely embeds replay data', () => {
    const level = 'Test </script> field';
    const rows = ['memory','fresh'].flatMap(arm => [
        {...run(arm,1,true,7),level,switchAt:2,discovery:true,agency:0,challenge:true,recovered:true,repeats:1},
        {...run(arm,2,false,50),level,switchAt:null,discovery:false,agency:null,challenge:true,recovered:false,repeats:2}
    ]);
    const memory = { row:rows[0],frames:[{t:0}] }, fresh = { row:rows[2],frames:[{t:0}] };
    const result = report({rows,examples:[{chapter:8,level,memory,fresh}]});
    assert.ok(!result.includes(level));
    const data = JSON.parse(result.match(/<script type="application\/json" id="study">(.*?)<\/script>/s)[1]);
    assert.equal(data.examples[0].level,level);
    assert.deepEqual(data.groups[0].signals[0], ['0 units (1)','1 / 1','2 / 2','1 / 2','1.5','1 / 2']);
    assert.throws(() => report({rows,examples:[{chapter:8,memory,fresh:memory}]}), /mismatched/);
});
