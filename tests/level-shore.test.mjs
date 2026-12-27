import assert from 'node:assert/strict';
import test from 'node:test';
import { joinedFeatures, perimeter } from '../dist/level-shore.js';

function water(x,y,width=100,height=100) {
    return {kind:'water',x,y,width,height};
}

function length(edges) {
    return edges.reduce((sum,{a,b}) => sum + Math.hypot(b.x-a.x,b.y-a.y),0);
}

test('only exposed banks surround a pond, including the inside of a bend', () => {
    const pieces = [water(100,100),water(200,100),water(100,200)];
    const edges = joinedFeatures(pieces).get(0).edges;
    assert.equal(length(edges),800);
    const middle = edges.filter(({a,b}) => a.x===150 && b.x===150);
    assert.deepEqual(middle.map(({a,b})=>[a.y,b.y]),[[150,250]]);
    assert.equal(length(edges.filter(e=>e.near)),400);
});

test('a closed loop still has an island with its own banks', () => {
    const pieces = [water(200,100,300),water(300,200),water(200,300,300),water(100,200)];
    const edges = joinedFeatures(pieces).get(0).edges;
    assert.equal(length(edges),1600);
    const island = edges.filter(({a,b}) => [a.x,a.y,b.x,b.y].every(n=>n>=150&&n<=250));
    assert.equal(length(island),400);
});

test('overlapping pieces, enclosed pieces and fractional joins produce no internal edges', () => {
    const pieces = [water(100,100), water(130,100), water(100,100), water(115,100,60,60)];
    assert.equal(length(perimeter(pieces,[0,1,2,3])),460);
    const close = [water(100,100),water(200+1e-10,100)];
    assert.ok(Math.abs(length(joinedFeatures(close).get(0).edges)-600)<1e-8);
});

test('stone and hedge walls have no interior faces or joints across materials', () => {
    const pieces = ['hedge','hedge','rock','rock'].map((kind,i) => ({kind,x:i*100+100,y:300,radius:50}));
    const walls = joinedFeatures(pieces);
    assert.equal(length(walls.get(0).edges),600);
    assert.equal(length(walls.get(2).edges),600);
    assert.equal(walls.get(0),walls.get(1));
    assert.notEqual(walls.get(1),walls.get(2));
});
