import test from 'node:test';
import assert from 'node:assert/strict';
import {race,route,summarize,train} from '../playtest/speedrun.mjs';

test('Ace and Shep can take separate assignments while both are still on the move',()=>{
    const {reference,refined}=train(9);
    const first=race(9,8700,reference), faster=race(9,8700,refined);
    assert.ok(first.complete && faster.complete);
    assert.equal(faster.orders,2);
    assert.equal(faster.toggles,2,'release Ace and select Shep');
    assert.deepEqual(faster.sent.map(o=>o.at),[0,.5]);
    assert.ok(faster.seconds<first.seconds);
    assert.deepEqual(race(9,8700,reference),first,'the other plan cannot change a replay');
});

test('skipping the first tap by the brook keeps the same aim error at the second target',()=>{
    const {reference,refined,omitted}=train(5);
    assert.deepEqual(omitted.map(o=>o.id),[1]);
    const original=race(5,19700,reference,6), shorter=race(5,19700,refined,6);
    assert.ok(original.complete && shorter.complete);
    assert.equal(shorter.orders,1);
    assert.deepEqual(shorter.sent[0],{...original.sent[1],at:0});
    assert.notEqual(shorter.sent[0].x,refined.orders[0].x);
    assert.ok(Math.abs(shorter.sent[0].x-refined.orders[0].x)<=6);
});

test('an unreachable corner ends the attempt before the next scheduled rescue order',()=>{
    const plan={orders:[{dog:'ace',id:0,x:0,y:0},...route(1)],settle:0,overlap:false,turn:0};
    const result=race(1,1,plan);
    assert.equal(result.orders,1);
    assert.equal(result.complete,false);
    assert.equal(result.seconds,8);
});

test('a team missing its guard cannot claim victory by penning the sheep',()=>{
    const plan={orders:route(11).slice(1),turn:0,overlap:false,settle:0};
    assert.equal(race(11,3,plan).complete,false);
});

test('fast failures cannot beat a finish or distort the paired savings',()=>{
    const finish=seconds=>({complete:true,seconds,orders:3,toggles:2});
    const failure={...finish(8),complete:false};
    const results=summarize([
        {reference:finish(14),refined:failure},
        {reference:failure,refined:finish(13)},
        {reference:failure,refined:failure},
        {reference:finish(10),refined:finish(11)}
    ]);
    assert.equal(results.lost,1);
    assert.equal(results.gained,1);
    assert.equal(results.faster,0);
    assert.equal(results.slower,1);
    assert.equal(results.medianSaving,-1);
    assert.equal(results.refined.medianSeconds,12);
    const none=summarize([{reference:finish(15),refined:failure}]);
    assert.equal(none.medianSaving,null);
    assert.equal(none.refined.medianSeconds,null);
});
