import test from 'node:test';
import assert from 'node:assert/strict';
import { Camera, groundSteering } from '../dist/renderer.js';
import Vector from '../dist/vector.js';

for (const [width, top, bottom] of [[1440, 76, 798], [390, 54, 750], [844, 54, 384]]) {
    test(`Aiming at the pasture before and after zooming at width ${width}`, () => {
        const camera = new Camera(1200, 900);
        const ace = new Vector(180, 450);
        const pen = new Vector(1050, 750);
        const checkAim = point => {
            const screen = camera.worldToScreen(point);
            assert.ok(screen.x > 0 && screen.x < width && screen.y > top && screen.y < bottom);
            assert.ok(camera.screenToWorld(screen.x, screen.y).dist(point) < 1e-8);
        };
        camera.fit(width, top, bottom);
        checkAim(ace);
        checkAim(pen);
        camera.zoomed = true;
        camera.fit(width, top, bottom, ace);
        checkAim(ace);
        camera.pan(-10000, -10000);
        checkAim(pen);
    });
}

test('a stick points along the visible path and preserves analog speed in either zoom', () => {
    const camera = new Camera(1200, 900);
    const start = new Vector(320, 510);
    for (const zoomed of [false, true]) {
        camera.zoomed = zoomed;
        camera.fit(390, 55, 640, start);
        camera.pan(-23, 14);
        for (const [x, y] of [[0, 0], [.25, 0], [0, -1], [-.6, .8], [.15, .35]]) {
            const move = groundSteering(x, y);
            assert.ok(Math.abs(move.mag() - Math.hypot(x, y)) < 1e-9);
            const visible = camera.worldToScreen(start.add(move)).sub(camera.worldToScreen(start));
            assert.ok(visible.normalize().dist(new Vector(x, y).normalize()) < 1e-9);
        }
    }
});

test('zoomed steering leaves the camera steady near the dog and follows it across the field', () => {
    const camera = new Camera(1200, 900);
    const ace = new Vector(180, 450);
    camera.zoomed = true;
    camera.fit(390, 55, 640, ace);
    const initial = camera.worldToScreen(ace);
    camera.track(new Vector(210, 450));
    assert.deepEqual(camera.worldToScreen(ace), initial);
    const farSide = new Vector(1100, 380);
    assert.ok(camera.worldToScreen(farSide).x > 390);
    camera.track(farSide);
    assert.ok(camera.worldToScreen(farSide).x < 390);
});
