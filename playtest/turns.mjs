// Compare the two turning lessons on the same seeds. The skip arm asks a
// separate question within one build: does practising the wall help on 8?
import {readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';

const key = r => [r.chapter, r.seed, r.cadence, r.pass, r.arm].join('/');
const firstVisit = r => r.pass === 1 && r.arm === 'memory';
const count = (rows, fn) => rows.filter(fn).length;
const repeated = r => r.repeats >= 3;
const mean = (rows, fn) => Number((rows.reduce((s,r) => s + fn(r), 0) / rows.length).toFixed(2));

function outcomes(rows) {
    const finished = rows.filter(r => r.complete);
    return {
        finished:finished.length, repeatedWins:count(finished, repeated),
        stalled:count(rows, r => r.stalls > 0), meanSeconds:mean(rows, r => r.seconds),
        triedSwitch:count(rows, r => r.switchAt !== null), helped:count(rows, r => r.discovery)
    };
}

// Losing difficult pairs can make the remaining successes look easier.
// Report repetitions on exactly the same successful pairs as well.
export function paired(before, after) {
    const index = new Map(after.map(r => [key(r), r]));
    const pairs = before.map(r => [r, index.get(key(r))]);
    if (!pairs.length || index.size !== after.length || before.length !== after.length ||
        new Set(before.map(key)).size !== before.length || pairs.some(([,b]) => !b)) {
        throw Error('Each attempt needs one match by chapter, seed, cadence, visit and memory.');
    }
    const shared = pairs.filter(([a,b]) => a.complete && b.complete);
    return {
        attempts:pairs.length, before:outcomes(before), after:outcomes(after),
        gained:count(pairs, ([a,b]) => !a.complete && b.complete),
        lost:count(pairs, ([a,b]) => a.complete && !b.complete),
        bothFinished:shared.length,
        repeatedBefore:count(shared, ([a]) => repeated(a)),
        repeatedAfter:count(shared, ([,b]) => repeated(b)),
        changedOpening:count(pairs, ([a,b]) => a.initialTactic !== b.initialTactic)
    };
}

export function replayControls(study, runEpisode, previous) {
    const {rows, config} = study;
    const attempts = rows.filter(firstVisit);
    const index = new Map(attempts.map(r => [key(r), r]));
    const runs = attempts.filter(r => r.chapter === 8);
    if (runs.length !== config.count * config.cadences.length || index.size !== 4 * runs.length)
        throw Error('Incomplete first visit to chapters 5–8.');
    const controls = {skipped:[]};
    if (previous) controls.oldWall = [];
    for (const {seed, cadence} of runs) {
        const memory = {};
        function visit(chapter, past = memory, play = runEpisode) {
            return play({chapter, seed, cadence, pass:1, arm:'memory', memory:past}).row;
        }
        function check(chapter) {
            const replay = visit(chapter);
            if (!isDeepStrictEqual(replay, index.get(key(replay))))
                throw Error('Replay diverged from the recorded study at ' + key(replay));
        }
        check(5);
        check(6);
        controls.skipped.push(visit(8, structuredClone(memory)));
        // Swap just the lesson. Both branches still play the new Switchback.
        if (previous) {
            const prior = structuredClone(memory);
            visit(7, prior, previous);
            controls.oldWall.push(visit(8, prior));
        }
        check(7);
        check(8);
    }
    return controls;
}

function read(dir, name) {
    return JSON.parse(readFileSync(join(dir, name), 'utf8'));
}

export function compareLessons(before, after) {
    if (!isDeepStrictEqual(before.config, after.config)) throw Error('Different study settings.');
    const {config} = before;
    for (const study of [before, after]) {
        const expected = config.count * config.cadences.length * config.passes * 2;
        for (const chapter of [7,8]) {
            if (count(study.rows, r => r.chapter === chapter) !== expected)
                throw Error('Incomplete study of chapter ' + chapter);
        }
    }
    const groups = ['both', ...config.cadences].map(cadence => {
        const inGroup = r => cadence === 'both' || r.cadence === cadence;
        function field(study, chapter, firstOnly = false) {
            return study.rows.filter(r => inGroup(r) && r.chapter === chapter && (!firstOnly || firstVisit(r)));
        }
        const compare = (chapter, first) => paired(field(before,chapter,first), field(after,chapter,first));
        const transfer = study => paired(study.skipped.filter(inGroup), field(study,8,true));
        return {cadence, wall:compare(7), switchback:compare(8),
            firstWall:compare(7,true), firstSwitchback:compare(8,true),
            transferBefore:transfer(before), transferAfter:transfer(after),
            sameSwitchback:after.oldWall && paired(after.oldWall.filter(inGroup), field(after,8,true))};
    });
    return {config, groups};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [mode, dir, other, previous] = process.argv.slice(2);
    if (mode === 'skip' && dir) {
        const player = async root => (await import(pathToFileURL(resolve(root, 'playtest/run.mjs')))).runEpisode;
        const controls = replayControls(read(dir,'results.json'), await player(other || '.'),
            previous && await player(previous));
        writeFileSync(join(dir,'controls.json'), JSON.stringify(controls) + '\n');
    } else if (mode === 'compare' && dir && other) {
        const study = d => ({...read(d,'results.json'), ...read(d,'controls.json')});
        console.log(JSON.stringify(compareLessons(study(dir), study(other)), null, 2));
    } else throw Error('Expected skip RESULTS [CHECKOUT [OLDER_CHECKOUT]] or compare BEFORE AFTER.');
}
