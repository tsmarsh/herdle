import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';

// A cached renderer and a fresh game can disagree about how to draw the board.
// Give the whole module graph a shared path so relative imports, the stylesheet
// and its font always come from the same build as the entry point.
const assets = ['dist', 'styles', 'fonts', 'sounds', 'style.css', 'designer/style.css'];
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
// Keep both entry pages at stable, relative URLs. Each stylesheet lives
// at its original depth within the hash so its font URL still resolves.
function publishPage(folder) {
    const page = readFileSync(folder + 'index.html', 'utf8').replace(
        /\b(src|href)="(?:\.\.\/)?(dist\/[^"]+|fonts\/[^"]+|style\.css)"/g,
        (_, attr, file) => {
            const asset = file === 'style.css' ? folder + file : file;
            return attr + '="' + (folder ? '../' : '') + prefix + '/' + asset + '"';
        }
    );
    mkdirSync('www/' + folder, { recursive: true });
    writeFileSync('www/' + folder + 'index.html', page);
}

rmSync('www', { recursive: true, force: true });
mkdirSync('www/' + prefix, { recursive: true });
for (const asset of assets) cpSync(asset, 'www/' + prefix + '/' + asset, { recursive: true });
publishPage('');
publishPage('designer/');
