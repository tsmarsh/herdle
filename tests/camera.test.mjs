import test from 'node:test';
import assert from 'node:assert/strict';
import { Camera } from '../dist/renderer.js';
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
