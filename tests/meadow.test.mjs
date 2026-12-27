import test from 'node:test';
import assert from 'node:assert/strict';
import { Meadow } from '../dist/meadow.js';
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
