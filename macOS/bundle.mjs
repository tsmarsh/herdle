// WKWebView and browsers opening a file directly cannot reliably import local
// ES modules. Bundle only the offline edition, keeping the website unchanged.
import { build } from 'esbuild';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const output = process.argv[2];
if (!output) throw new Error('Usage: node macOS/bundle.mjs path/to/Herdle.html');

const sounds = {};
for (const file of await readdir(root + 'sounds')) {
    if (file.endsWith('.wav')) sounds[file] = await readFile(root + 'sounds/' + file, 'base64');
}

async function inline(entry) {
    const { outputFiles } = await build({
        absWorkingDir: root, entryPoints: [entry], write: false, bundle: true,
        platform: 'browser', format: 'iife', target: 'safari16',
        loader: { '.woff2': 'dataurl' },
        define: { EMBEDDED_SOUNDS: JSON.stringify(sounds), 'import.meta.url': '""' }
    });
    if (outputFiles.length !== 1) throw new Error('Expected one file for ' + entry);
    return outputFiles[0].text;
}
const [script, style, license, page] = await Promise.all([
    inline('dist/game.js'), inline('style.css'),
    readFile(root + 'fonts/OFL.txt', 'utf8'), readFile(root + 'index.html', 'utf8')
]);
const html = page
    // The level designer is a separate web page outside the offline game.
    .replace(/<a [^>]*href="designer\/"[^>]*>[\s\S]*?<\/a>/, '')
    .replace(/<link [^>]*href="fonts\/fredoka.woff2"[^>]*>/, () =>
        '<script type="text/plain" id="font-license">' + license + '</script>')
    .replace(/<link [^>]*href="style.css"[^>]*>/, () => '<style>' + style + '</style>')
    .replace(/<script [^>]*src="dist\/game.js"[^>]*><\/script>/, () => '<script>' + script + '</script>');
if (!html.includes(script) || !html.includes(style) || !html.includes(license) ||
    /<(?:script|link|img|a)\b[^>]*\b(?:src|href)="(?!data:)/i.test(html)) {
    throw new Error('Offline build would omit game assets. Check index.html references.');
}
await writeFile(output, html);
