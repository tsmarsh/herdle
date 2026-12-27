import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserController } from '../dist/browser-controller.js';

function pad(index) {
    return {
        index, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
        buttons: Array.from({length: 17}, () => ({ pressed: false }))
    };
}

function pasture() {
    const host = Object.assign(new EventTarget(), { document: new EventTarget(), navigator: {} });
    const state = { speed: 0, selected: [0] };
    const movement = {
        setController(active) { state.visible = active; },
        drive(x, y) { state.speed = Math.hypot(x, y); }
    };
    const pack = { count: 4, setController() {}, pick(indices) { state.selected = indices; } };
    const controller = new BrowserController(movement, pack, () => {}, host);
    const poll = (playing = true) => controller.poll(1 / 60, playing);
    return { host, state, poll, controller };
}

test('an absent, blocked, drifting or unsupported gamepad leaves the usual controls alone', () => {
    const { host, controller, poll } = pasture();
    poll();
    host.navigator.getGamepads = () => { throw new Error('Access denied'); };
    poll();
    const idle = pad(1);
    idle.axes = [.08, -.05, .09, .08];
    const unknown = pad(2);
    unknown.mapping = '';
    unknown.buttons[0].pressed = true;
    host.navigator.getGamepads = () => [null, idle, unknown];
    assert.equal(poll(), undefined);
    assert.equal(controller.active, false);
});

test('the first A starts play once and the same controller keeps control until disconnect', () => {
    const { host, state, poll } = pasture();
    const first = pad(0), player = pad(1);
    host.navigator.getGamepads = () => [first, player];
    player.buttons[0].pressed = true;
    assert.equal(poll(false), 'confirm');
    assert.equal(poll(), undefined);
    first.buttons[9].pressed = true;
    player.axes = [1, 0, 1, 0];
    assert.equal(poll(), undefined);
    assert.equal(state.speed, 1);
    assert.deepEqual(state.selected, [1]);
    player.connected = false;
    poll();
    assert.equal(state.speed, 0);
    assert.equal(state.visible, false);
});

test('blur, pause and switching to pointer or keyboard stop the dogs until the sticks return to rest', () => {
    const { host, state, poll } = pasture();
    const player = pad(0);
    host.navigator.getGamepads = () => [player];
    for (const reason of ['blur', 'pause', 'pointerdown', 'keydown']) {
        player.axes[0] = 1;
        poll();
        assert.equal(state.speed, 1, reason);
        if (reason === 'pause') poll(false);
        else host.dispatchEvent(new Event(reason));
        assert.equal(state.speed, 0, reason);
        if (reason === 'blur') host.dispatchEvent(new Event('focus'));
        poll();
        assert.equal(state.speed, 0, reason);
        player.axes[0] = 0;
        poll();
    }
});
