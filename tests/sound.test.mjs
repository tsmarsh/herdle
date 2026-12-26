import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setImmediate } from 'node:timers/promises';
import SoundEngine from '../dist/sound.js';
import { voiceClips } from '../dist/voices.js';

const calls = [...voiceClips, 'plop'];

test('the offline game carries the same voices and plop as the pasture on the web', t => {
    const dir = mkdtempSync(join(tmpdir(), 'herdle-offline-'));
    t.after(() => rmSync(dir, {recursive: true, force: true}));
    const bundle = fileURLToPath(new URL('../macOS/bundle.mjs', import.meta.url));
    const path = join(dir, 'Herdle.html');
    execFileSync(process.execPath, [bundle, path]);
    const page = readFileSync(path, 'utf8');
    const samples = calls.map(name => {
        const sound = readFileSync(new URL('../sounds/' + name + '.wav', import.meta.url), 'base64');
        assert.ok(page.includes(sound), name);
        return sound;
    });
    assert.equal(new Set(samples).size, calls.length);
});

// Record which clips actually reach the output, with a controllable audio clock.
function pasture(t, { missing, delayed } = {}) {
    const played = [], stopped = [], requests = [];
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const audio = {
        state: 'running', currentTime: 0,
        createGain: () => ({gain: {setTargetAtTime() {}}, connect() {}}),
        createBufferSource: () => ({
            connect: gain => gain,
            start() { played.push(this.buffer); },
            stop() { stopped.push(this.buffer); }
        }),
        decodeAudioData: async name => {
            if (name === delayed) await pending;
            return name;
        }
    };
    globalThis.AudioContext = class { constructor() { return audio; } };
    globalThis.document = { querySelector: () => null, hasFocus: () => true, hidden: false };
    t.after(() => {
        delete globalThis.AudioContext;
        delete globalThis.document;
    });
    t.mock.method(globalThis, 'fetch', async url => {
        const name = url.pathname.split('/').pop().replace('.wav', '');
        requests.push(name);
        return {ok: name !== missing, arrayBuffer: async () => name};
    });
    return {engine: new SoundEngine(), audio, played, stopped, requests, release};
}

test('only first replies preload before input and every expression downloads once', async t => {
    const {engine, requests, played} = pasture(t);
    assert.deepEqual(requests, calls.filter(name => name.endsWith('-ack')));
    engine.voice('ace-ack');
    await setImmediate();
    engine.prime();
    engine.voice('ace-ack');
    await setImmediate();
    assert.deepEqual(played, ['ace-ack', 'ace-ack']);
    assert.deepEqual(requests.sort(), [...calls].sort());
});

test('a new expression interrupts its own family, leaving the other voice alone', async t => {
    const {engine, played, stopped} = pasture(t);
    engine.voice('ace-redirect');
    engine.voice('lamb-alarm');
    await setImmediate();
    engine.voice('lamb-safe');
    await setImmediate();
    assert.deepEqual(played, ['ace-redirect', 'lamb-alarm', 'lamb-safe']);
    assert.deepEqual(stopped, ['lamb-alarm']);
    engine.stopCues();
    assert.deepEqual(stopped, ['lamb-alarm', 'ace-redirect', 'lamb-safe']);
});

test('an out-of-order download cannot replace a more recent reply', async t => {
    const {engine, played, release} = pasture(t, {delayed: 'ace-ack'});
    engine.voice('ace-ack');
    await setImmediate();
    engine.voice('ace-redirect');
    await setImmediate();
    release();
    await setImmediate();
    assert.deepEqual(played, ['ace-redirect']);
});

test('pausing or changing chapter discards pending calls and allows fresh ones', async t => {
    const {engine, played, release} = pasture(t, {delayed: 'ewe-alert'});
    engine.voice('ewe-alert');
    await setImmediate();
    engine.stopCues();
    release();
    await setImmediate();
    engine.voice('shep-reunion');
    await setImmediate();
    assert.deepEqual(played, ['shep-reunion']);
});

test('unavailable, hidden and stale voices stay silent without blocking playback', async t => {
    const {engine, audio, played} = pasture(t, {missing: 'duke-ack'});
    engine.voice('duke-ack');
    await setImmediate();
    document.hidden = true;
    engine.voice('fido-ack');
    await setImmediate();
    document.hidden = false;
    engine.voice('ewe-alarm');
    audio.currentTime += 2;
    await setImmediate();
    engine.voice('ewe-safe');
    await setImmediate();
    assert.deepEqual(played, ['ewe-safe']);
});

test('a landing can be heard over a bark and a startled bleat without cutting either short', async t => {
    const {engine, played, stopped} = pasture(t);
    engine.voice('shep-ack');
    await setImmediate();
    engine.voice('lamb-alarm');
    await setImmediate();
    engine.plop();
    await setImmediate();
    assert.deepEqual(played, ['shep-ack', 'lamb-alarm', 'plop']);
    assert.deepEqual(stopped, []);
    engine.stopCues();
    assert.deepEqual(stopped, played);
});

test('a slow landing sample stays silent on the rebound, then plays on the next landing', async t => {
    const {engine, audio, played, release} = pasture(t, {delayed: 'plop'});
    engine.plop();
    await setImmediate();
    audio.currentTime += .24;
    release();
    await setImmediate();
    assert.deepEqual(played, []);
    engine.plop();
    await setImmediate();
    assert.deepEqual(played, ['plop']);
});
