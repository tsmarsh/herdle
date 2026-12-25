import test from 'node:test';
import assert from 'node:assert/strict';
import {makePlayer} from '../playtest/player.mjs';

const field = {pen:{x:850,y:300,width:290,height:300}};
function frame(x=475,y=450,complete=false) {
    return {dogs:[{x:230,y:450}],sheep:[{x,y}],complete,penned:Number(complete)};
}

function novice(memory={}, random=()=>.6, terrain=field) {
    return makePlayer({memory,random,field:terrain});
}

test('what happened to the sheep changes the next opening, including across fields', () => {
    const nextField = {pen:{x:60,y:325,width:290,height:300}};
    function after(result) {
        const memory = {}, learner = novice(memory);
        learner.act(frame(),0,{forceTactic:'chase'});
        learner.finish(result,5);
        return novice(structuredClone(memory),()=>.5,nextField).act(frame(),0);
    }
    const win = after(frame(900,450,true));
    const miss = after(frame());
    assert.equal(win.tactic,'chase');
    assert.equal(win.reason,'recall');
    assert.equal(miss.tactic,'behind');
    assert.equal(miss.reason,'try');
    assert.ok(miss.target.x>475, 'in a mirrored field the dog must move to the right');
    const fresh = novice({},()=>.5,nextField).act(frame(),0);
    assert.deepEqual(miss,fresh);
});

test('stalled and retreating sheep prompt new experiments, even if the dog is still moving', () => {
    const memory = {}, player = novice(memory);
    const start = player.act(frame(),0);
    assert.equal(player.act(frame(477),4.9).tactic,start.tactic);
    const retry = player.act(frame(480),5);
    assert.equal(retry.reason,'stall');
    assert.ok(retry.switched && retry.tactic!==start.tactic);
    assert.ok(memory.recent[0].value<0);
    player.act(frame(440),8);
    player.act(frame(400),11);
    assert.equal(player.act(frame(370),14).reason,'setback');
    assert.equal(memory.recent.length,2);
    player.finish(frame(300),60);
    assert.equal(memory.recent.length,3,'the timeout also teaches the next player');
});

test('the novice can experiment while making progress or stay with the same tactic under intervention', () => {
    const curious = novice({},()=>0);
    const opening = curious.act(frame(),0);
    const change = curious.act(frame(600),5);
    assert.equal(change.reason,'explore');
    assert.notEqual(change.tactic,opening.tactic);
    const fixed = novice({},()=>0);
    assert.deepEqual(fixed.act(frame(),0),opening);
    const hold = fixed.act(frame(600),5,{forceTactic:opening.tactic});
    assert.equal(hold.tactic,opening.tactic);
    assert.equal(hold.switched,false);
    assert.notDeepEqual(hold.target,opening.target,'the old tactic must still aim at the moving sheep');
    assert.equal(fixed.act(frame(600),16,{forceTactic:opening.tactic}).tactic,opening.tactic);
});

test('limited memory retains only the latest twelve attempts, without field coordinates', () => {
    const memory = {};
    for (let i=0; i<13; i++) {
        const bot=novice(memory);
        bot.act(frame(),0,{forceTactic:i ? 'behind' : 'chase'});
        bot.finish(frame(890,450,true),5);
    }
    assert.equal(memory.recent.length,12);
    for (const entry of memory.recent) assert.deepEqual(entry,{tactic:'behind',barriers:false,value:1});
});

test('an unassisted detour reads visible terrain without hints, scripts or a chapter number', () => {
    const reject = () => assert.fail('private guidance leaked into the player');
    const view = frame();
    Object.defineProperties(view,{guidePoint:{get:reject},feedback:{get:reject}});
    const rocks = {...field,obstacles:[{x:650,y:450,radius:70}]};
    Object.defineProperties(rocks,{chapter:{get:reject},route:{get:reject}});
    const observer=novice({},()=>.99,rocks);
    const direct=observer.act(view,0,{forceTactic:'behind'});
    const turn=observer.act(view,1,{forceTactic:'detour'});
    assert.equal(direct.target.y,450);
    assert.notEqual(turn.target.y,450);
    assert.ok([turn.target.x,turn.target.y].every(Number.isFinite));
});
