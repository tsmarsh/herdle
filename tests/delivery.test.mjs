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
    for (const file of ['index.html', 'style.css', 'fonts', 'dist', 'sounds']) {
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
        for (const path of ['dist/game.js', 'dist/renderer.js', 'dist/animals.js', 'style.css', 'fonts/fredoka.woff2', 'sounds/ace-ack.wav', 'sounds/lamb-safe.wav', 'sounds/plop.wav']) {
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
    assert.notEqual(publish(), refreshed);
});
