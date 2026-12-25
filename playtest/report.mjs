// Offline review of matched playtests. No route or player state is needed by the viewer.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const median = numbers => {
    if (!numbers.length) return null;
    const a = [...numbers].sort((x, y) => x - y);
    return (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2;
};
const number = n => n === null ? '—' : String(Math.round(n * 10) / 10);
const rate = (rows, key) => rows.length ? rows.filter(r => r[key]).length + ' / ' + rows.length : '—';
const matchedKey = r => [r.chapter, r.pass, r.seed, r.cadence].join('/');

export function compare(rows) {
    const memory = rows.filter(r => r.arm === 'memory');
    const fresh = new Map(rows.filter(r => r.arm === 'fresh').map(r => [matchedKey(r), r]));
    const pairs = memory.map(m => [m, fresh.get(matchedKey(m))]);
    if (!pairs.length || pairs.length * 2 !== rows.length || fresh.size !== memory.length ||
        new Set(memory.map(matchedKey)).size !== memory.length || pairs.some(([, f]) => !f)) {
        throw Error('Each attempt needs exactly one matching fresh start and one with memory.');
    }
    const both = pairs.filter(([m, f]) => m.complete && f.complete);
    const gained = pairs.filter(([m, f]) => m.complete && !f.complete).length;
    const lost = pairs.filter(([m, f]) => !m.complete && f.complete).length;
    return {
        count: pairs.length, gained, lost, both: both.length,
        different: pairs.filter(([m, f]) => m.initialTactic !== f.initialTactic).length,
        orderChange: median(both.map(([m, f]) => m.orders - f.orders))
    };
}

function signals(rows) {
    const trials = rows.filter(r => r.switchAt != null);
    const setbacks = rows.filter(r => r.challenge);
    const positions = rows.map(r => r.agency).filter(Number.isFinite);
    return [
        positions.length ? number(median(positions)) + ' units (' + positions.length + ')' : '—',
        rate(trials, 'discovery'), rate(rows, 'challenge'), rate(setbacks, 'recovered'),
        number(median(rows.map(r => r.repeats))), rate(rows, 'complete')
    ];
}

function summary(rows) {
    const groups = [...new Set(rows.map(r => r.chapter))].map(chapter => {
        const field = rows.filter(r => r.chapter === chapter);
        return {
            chapter, level: field[0].level, ...compare(field),
            trials: field.filter(r => r.switchAt != null).length,
            visits: [...new Set(field.map(r => r.pass))].sort().map(pass => ({
                pass, ...compare(field.filter(r => r.pass === pass))
            })),
            signals: ['memory', 'fresh'].map(arm => signals(field.filter(r => r.arm === arm)))
        };
    });
    const spotlight = groups.slice().sort((a, b) => b.trials - a.trials)[0];
    return {
        total: compare(rows), groups, initial: spotlight.chapter,
        trials: rows.filter(r => r.switchAt != null).length,
        helped: rows.filter(r => r.discovery).length
    };
}

export function report({ rows, examples }) {
    const study = summary(rows);
    for (const group of study.groups) {
        const ex = examples.find(e => e.chapter === group.chapter);
        if (!ex || !ex.memory.frames.length || !ex.fresh.frames.length ||
            matchedKey(ex.memory.row) !== matchedKey(ex.fresh.row) ||
            ex.memory.row.chapter !== group.chapter || ex.memory.row.arm !== 'memory' || ex.fresh.row.arm !== 'fresh') {
            throw Error('Missing or mismatched replay for chapter ' + group.chapter);
        }
    }
    const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');
    // Treat all chapter names and recorded decisions as data, even when sharing the file.
    const data = JSON.stringify({ ...study, examples }).replaceAll('<', '\\u003c');
    return source('review.html').replace('/* style */', () => source('review.css'))
        .replace('/* study */', () => data).replace('/* player */', () => source('review.js'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const directory = resolve(process.argv[2] ?? 'playtest-results');
    const result = report(JSON.parse(readFileSync(join(directory, 'results.json'), 'utf8')));
    writeFileSync(join(directory, 'index.html'), result);
    console.log('Playtest report written to', join(directory, 'index.html'));
}
