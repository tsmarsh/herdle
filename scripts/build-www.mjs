import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';

// A cached renderer and a fresh game can disagree about how to draw the board.
// Give the whole module graph a shared path so relative imports, the stylesheet
// and its font always come from the same build as the entry point.
const assets = ['dist', 'fonts', 'sounds', 'style.css'];
const hash = createHash('sha256');
function include(path) {
    if (statSync(path).isDirectory()) {
        for (const child of readdirSync(path).sort()) include(path + '/' + child);
        return;
    }
    const bytes = readFileSync(path);
    hash.update(path + '\0' + bytes.length + '\0').update(bytes);
}
for (const asset of assets) include(asset);
const prefix = 'assets/' + hash.digest('hex').slice(0, 16);
const page = readFileSync('index.html', 'utf8').replace(
    /\b(src|href)="(dist\/[^"]+|fonts\/[^"]+|style\.css)"/g, `$1="${prefix}/$2"`
);

rmSync('www', { recursive: true, force: true });
mkdirSync('www/' + prefix, { recursive: true });
for (const asset of assets) cpSync(asset, 'www/' + prefix + '/' + asset, { recursive: true });
writeFileSync('www/index.html', page);
