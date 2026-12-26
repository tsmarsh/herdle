import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setImmediate } from 'node:timers/promises';
import SoundEngine from '../dist/sound.js';
import { DEFAULT_CONFIG } from '../dist/config.js';

const dogs = DEFAULT_CONFIG.dogs.map(d => d.id);
const calls = [...dogs.flatMap(dog => [dog + '-1', dog + '-2']), 'sheep-1', 'sheep-2', 'sheep-3', 'sheep-4'];

test('the offline game carries the same distinct voices as the pasture on the web', t => {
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
function pasture(t, missing) {
    const played = [];
    const audio = {
        state: 'running', currentTime: 0,
        createGain: () => ({gain: {}, connect() {}}),
        createBufferSource: () => ({
            connect: gain => gain,
            start() { played.push(this.buffer); }
        }),
        decodeAudioData: async name => name
    };
    globalThis.AudioContext = class { constructor() { return audio; } };
    globalThis.document = { querySelector: () => null };
    t.after(() => {
        delete globalThis.AudioContext;
        delete globalThis.document;
    });
    t.mock.method(globalThis, 'fetch', async url => {
        const name = url.pathname.split('/').pop().replace('.wav', '');
        return {ok: name !== missing, arrayBuffer: async () => name};
    });
    return {engine: new SoundEngine(), audio, played};
}

test('a group order gets one reply and each dog alternates its own barks', async t => {
    const {engine, audio, played} = pasture(t);
    for (const dog of dogs) engine.dogAck(dog);
    audio.currentTime = .1;
    engine.dogAck('ace');
    await setImmediate();
    assert.deepEqual(played, ['ace-1']);
    for (const dog of ['shep','ace','shep']) {
        audio.currentTime += .5;
        engine.dogAck(dog);
        await setImmediate();
    }
    assert.deepEqual(played, ['ace-1', 'shep-1', 'ace-2', 'shep-2']);
});

test('the flock takes turns calling, even if a dog’s clip is unavailable', async t => {
    const {engine, audio, played} = pasture(t, 'ace-1');
    engine.dogAck('ace');
    for (let i = 0; i < 5; i++) {
        engine.bleat(true);
        engine.bleat();
        await setImmediate();
        audio.currentTime += 3;
    }
    assert.deepEqual(played, ['sheep-1', 'sheep-2', 'sheep-3', 'sheep-4', 'sheep-1']);
});
