import test from 'node:test';
import assert from 'node:assert/strict';
import { Pen, splitPen } from '../dist/entities.js';
import { Meadow, paintPen } from '../dist/meadow.js';
import { storyField } from '../dist/story.js';
import Renderer from '../dist/renderer.js';
import Vector from '../dist/vector.js';

// Record paint operations reaching the screen when a browser limits how
// many backing stores it can create. The visible canvas is already open.
function pasture(t, limit = Infinity) {
    const surfaces = [];
    const brush = {
        save() {}, restore() {}, scale() {}, translate() {}, transform() {},
        beginPath() {}, rect() {}, clip() {}, fill() {}, fillRect() {}
    };
    const previous = globalThis.document;
    globalThis.document = {
        createElement() {
            const image = { getContext: () => surfaces.length <= limit ? { ...brush } : null };
            surfaces.push(image);
            return image;
        }
    };
    t.after(() => {
        if (previous === undefined) delete globalThis.document;
        else globalThis.document = previous;
    });
    const meadow = new Meadow();
    const fields = [storyField(5), storyField(6)];
    let scale = 1, grass, details, cached;
    const screen = {
        ...brush,
        getTransform: () => ({ a: scale }),
        drawImage(image) { assert.ok(image.width && image.height); cached++; },
        fillRect(x, y, width, height) {
            if (width >= 1200 && height >= 900) grass++;
            else details++;
        }
    };
    function draw(zoom = .5, chapter = 5) {
        scale = zoom;
        grass = details = cached = 0;
        const { pen, obstacles } = fields[chapter - 5];
        meadow.draw(screen, 1200, 900, pen, obstacles, [], chapter);
        return { grass, details, cached };
    }
    return { draw, surfaces, screen };
}

test('the pasture still paints each frame when even the first sprite is refused', t => {
    const { draw, surfaces } = pasture(t, 0);
    const first = draw();
    assert.ok(first.grass > 0 && first.details > 0);
    assert.deepEqual(draw(), first, 'scenery must not accumulate between uncached frames');
    assert.equal(surfaces.length, 1, 'avoid retrying allocation in the animation loop');
});

test('when only the ground fits, tall scenery still paints on the visible canvas', t => {
    const { draw } = pasture(t, 1);
    const first = draw();
    assert.equal(first.cached, 1);
    assert.ok(first.details > 0);
    assert.deepEqual(draw(), first);
});

test('a phone reuses its smaller ground until zoom or a chapter change releases it', t => {
    const { draw, surfaces } = pasture(t);
    draw();
    const phone = surfaces.slice();
    const width = phone[0].width;
    assert.ok(width < 1660, 'a half-size board should not allocate a desktop raster');
    draw();
    assert.equal(surfaces.length, phone.length);
    draw(1.25);
    assert.ok(phone.every(image => image.width * image.height === 0));
    const zoomed = surfaces.slice(phone.length);
    assert.ok(zoomed[0].width > width);
    draw(1.25, 6);
    assert.ok(zoomed.every(image => image.width * image.height === 0));
});

test('only the first impact frame signals a plop, even with overlapping falls', t => {
    const motion = {matches: false};
    globalThis.window = {matchMedia: () => motion};
    t.after(() => { delete globalThis.window; });
    const {screen} = pasture(t);
    const canvas = {width: 1200, height: 900, getContext: () => screen};
    Object.assign(screen, {canvas, resetTransform() {}, clearRect() {}, ellipse() {}});
    const renderer = new Renderer(canvas, 1200, 900);
    const {pen} = storyField(5);
    const frame = time => renderer.draw([], [], [], pen, time, 5, {gaps: [], lostDogs: [], predators: []});
    const drop = at => renderer.droppings.push({pos: new Vector(300, 400), at});

    assert.equal(frame(0), false);
    drop(100);
    drop(100);
    drop(150);
    assert.equal(frame(339), false);
    assert.equal(frame(340), true, 'simultaneous landings share a cue');
    assert.equal(frame(340), false, 'a repeated frame is silent');
    assert.equal(frame(400), true, 'another landing between frames is still heard');
    assert.equal(frame(580), false, 'the second touchdown is silent');
    motion.matches = true;
    drop(600);
    assert.equal(frame(600), true, 'a still pile lands immediately');
    motion.matches = false;
    assert.equal(frame(840), false, 'changing motion preference never replays the cue');
    drop(900);
    assert.equal(frame(5000), false, 'an expired pile cannot plop');
});

// Use the same ground pass as both the designer and the story. Each stretch
// of rail casts one rectangular shadow directly beneath its posts.
function fenceLines(pen, second) {
    const edges = [];
    const ground = {
        fillRect(x,y,w,h) {
            if (w > 30 && h === 9) edges.push({x,y,endX:x+w,endY:y});
            if (h > 30 && w === 13) edges.push({x,y,endX:x,endY:y+h});
        }
    };
    paintPen(ground, pen, () => .5, () => {}, () => {}, second);
    return (x,y) => edges.filter(e => e.x <= x && e.endX >= x && e.y <= y && e.endY >= y).length;
}

test('switching the opening leaves three exterior rails and a clear entrance', () => {
    for (const side of ['left','right','top','bottom']) {
        const count = fenceLines(new Pen(100,100,240,240,side));
        assert.equal(count(100,135), Number(side !== 'left'));
        assert.equal(count(340,135), Number(side !== 'right'));
        assert.equal(count(135,100), Number(side !== 'top'));
        assert.equal(count(135,340), Number(side !== 'bottom'));
    }
});

test('the two halves share one divider when their gates face different ways', () => {
    const stacked = splitPen(0,0,290,300,'horizontal','left','bottom');
    const across = fenceLines(stacked.pen,stacked.blackPen);
    assert.equal(across(35,150),1);
    assert.equal(across(0,35),0);
    assert.equal(across(0,235),1);
    assert.equal(across(35,300),0);
    const adjacent = splitPen(0,0,290,300,'vertical','top','right');
    const down = fenceLines(adjacent.pen,adjacent.blackPen);
    assert.equal(down(145,35),1);
    assert.equal(down(35,0),0);
    assert.equal(down(200,0),1);
    assert.equal(down(290,35),0);
});
