import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('a change to a nested import refreshes the entire browser game together', t => {
    const root = mkdtempSync(join(tmpdir(), 'herdle-website-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    for (const file of ['index.html', 'style.css', 'styles', 'fonts', 'dist', 'sounds', 'designer']) {
        cpSync(new URL('../' + file, import.meta.url), join(root, file), { recursive: true });
    }
    const build = fileURLToPath(new URL('../scripts/build-www.mjs', import.meta.url));
    function publish() {
        execFileSync(process.execPath, [build], { cwd: root });
        const page = readFileSync(join(root, 'www/index.html'), 'utf8');
        const [, prefix] = page.match(/src="([^"]+)\/dist\/game\.js"/);
        assert.ok(page.includes(`href="${prefix}/style.css"`));
        assert.ok(page.includes(`href="${prefix}/fonts/fredoka.woff2"`));
        assert.ok(page.includes('href="#sheep"'));
        assert.ok(page.includes('href="designer/"'));
        const designer = readFileSync(join(root, 'www/designer/index.html'), 'utf8');
        assert.ok(designer.includes('href="../"'));
        assert.ok(designer.includes(`src="../${prefix}/dist/designer.js"`));
        assert.ok(designer.includes(`href="../${prefix}/designer/style.css"`));
        assert.ok(designer.includes(`href="../${prefix}/fonts/fredoka.woff2"`));
        for (const path of [
            'dist/game.js', 'dist/browser-controller.js', 'dist/gamepad.js',
            'dist/joystick.js', 'dist/pack-stick.js', 'dist/renderer.js',
            'dist/animals.js', 'dist/designer.js', 'dist/level.js',
            'style.css', 'designer/style.css', 'styles/joystick.css', 'fonts/fredoka.woff2',
            'sounds/ace-ack.wav', 'sounds/lamb-safe.wav', 'sounds/plop.wav'
        ]) {
            assert.deepEqual(readFileSync(join(root, 'www', prefix, path)), readFileSync(join(root, path)));
        }
        return prefix;
    }
    const before = publish();
    assert.equal(publish(), before);
    appendFileSync(join(root, 'dist/animals.js'), '\n// New animal art\n');
    const refreshed = publish();
    assert.notEqual(refreshed, before);
    appendFileSync(join(root, 'sounds/ace-ack.wav'), Buffer.from([0]));
    const newBark = publish();
    assert.notEqual(newBark, refreshed);
    appendFileSync(join(root, 'designer/style.css'), '\n/* New palette */\n');
    const newPalette = publish();
    assert.notEqual(newPalette, newBark);
    appendFileSync(join(root, 'styles/joystick.css'), '\n/* Thumb grip */\n');
    assert.notEqual(publish(), newPalette);
});

test('the offline Mac game has no link to a missing designer page', t => {
    const root = mkdtempSync(join(tmpdir(), 'herdle-offline-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const output = join(root, 'Herdle.html');
    execFileSync(process.execPath, [fileURLToPath(new URL('../macOS/bundle.mjs', import.meta.url)), output]);
    const page = readFileSync(output, 'utf8');
    assert.match(page, /id="level-grid"/);
    assert.doesNotMatch(page, /href="designer\/"/);
    assert.doesNotMatch(page, /@import[^;]*joystick/);
    assert.match(page, /#joystick/);
    assert.match(page, /#pack-stick\s*\{/);
});
