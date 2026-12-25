import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';
import {makePlayer} from './player.mjs';
import {behaviour, distance} from './observations.mjs';

// Only the shipping public commands can affect the game. Each replay starts
// with a clean load and its own streams for the game, decisions and motor noise.
const source = readFileSync(new URL('../visionOS/Herdle/Simulation.js', import.meta.url), 'utf8');
const math = Object.create(Math);
const game = runInNewContext(source + '\nHerdle', {Math:math});
const levels = JSON.parse(game.levels());
const limit = 60, hz = 20, chapters = [5, 6, 7, 8], cadences = [.7, 1.4];
const round = x => Math.round(x * 100) / 100;

function stream({seed, pass, chapter}, label) {
    // Same seed and pass face the same noise in both arms and at both paces.
    let state = 2166136261;
    for (const c of [seed, pass, chapter, label].join('/')) {
        state = Math.imul(state ^ c.charCodeAt(0), 16777619);
    }
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

function start(options) {
    const noise = stream(options,'dog');
    // A stopped dog consumes no random numbers. Reserve the same three
    // samples per 50 ms in both arms so idle time can't shift later wobble.
    let used = 0;
    math.random = () => { used++; return noise(); };
    const {pen, obstacles, water} = JSON.parse(game.load(options.chapter-1));
    function step(seconds) {
        used = 0;
        const {dogs, sheep, complete, penned} = JSON.parse(game.step(seconds));
        if (seconds) while (used++ < 3) noise();
        const pose = ({x,y,angle,moving,state,destination}) => ({x,y,angle,moving,state,destination});
        return {dogs:dogs.map(pose), sheep:sheep.map(pose), complete, penned};
    }
    return {field:{pen, obstacles, water}, step};
}

function play(options, memory, lock) {
    const {field, step} = start(options);
    const timing = stream(options,'timing'), aim = stream(options,'aim');
    const player = makePlayer({memory, field, random:stream(options,'player')});
    const frames = [], commands = [], changes = [];
    let frame = step(0), next = 0, initialTactic, tactic;
    if (frame.dogs.length !== 1 || frame.sheep.length !== 1) throw Error('Expected one dog and one sheep.');
    for (let tick = 0; ; tick++) {
        const t = tick / hz, dog = frame.dogs[0], sheep = frame.sheep[0];
        frames.push({t, dog, sheep});
        if (frame.complete || tick === hz * limit) {
            player.finish(frame,t);
            break;
        }
        if (tick === next) {
            const forced = lock && t >= lock.t ? {forceTactic:lock.from} : {};
            const choice = player.act(frame,t,forced);
            if (forced.forceTactic && choice.tactic !== forced.forceTactic) throw Error('Lost the old tactic during replay.');
            initialTactic ??= choice.tactic;
            if (tactic && tactic !== choice.tactic) {
                changes.push({t, from:tactic, to:choice.tactic, reason:choice.reason});
            }
            tactic = choice.tactic;
            const dx = aim()*24-12, dy = aim()*24-12;
            if (choice.target) {
                const x = Math.max(0, Math.min(1200, choice.target.x + dx));
                const y = Math.max(0, Math.min(900, choice.target.y + dy));
                if (!Number.isFinite(x+y)) throw Error('Invalid order from player');
                // Issuing the same destination again would cancel the order.
                if (!dog.destination || distance(dog.destination,{x,y}) > 22) {
                    game.move(x,y);
                    commands.push({t,x,y,tactic,reason:choice.reason});
                }
            }
            next += Math.round((options.cadence + (timing()-.5)*.3)*hz);
        }
        frame = step(1/hz);
    }
    return {field,frames,commands,changes,complete:frame.complete,seconds:frames.at(-1).t,initialTactic,finalTactic:tactic};
}

// Replay identical commands except the first one issued once the sheep is
// moving. Compare positions after at most 1.5 s, before any further adaptation.
function agencyProbe(options, {frames,commands}) {
    const index = commands.findIndex(c=>frames[Math.round(c.t*hz)].sheep.moving);
    if (index < 0) return {agency:null, agencyAt:null, agencySeconds:null};
    const {step} = start(options);
    const agencyAt = commands[index].t;
    const until = Math.min(frames.length-1,Math.round((agencyAt+1.5)*hz));
    let pos, next = 0;
    for (let i=0;i<until;i++) {
        if (commands[next]?.t === i/hz) {
            const {x,y} = commands[next];
            if (next !== index) game.move(x,y);
            next++;
        }
        pos = step(1/hz).sheep[0];
    }
    return {agencyAt, agencySeconds:round(until/hz-agencyAt), agency:round(distance(frames[until].sheep,pos))};
}

// This estimates the benefit of allowing subsequent experimentation,
// including any later switches. The first alternative need not be the winner.
function comparison(run, keep, change) {
    if (!keep) return {keepSeconds:null,keepComplete:null,savedSeconds:null,discovery:false};
    const end = Math.round(change.t*hz)+1;
    const prefix = r => r.commands.filter(c=>c.t<change.t);
    if (!isDeepStrictEqual(prefix(run),prefix(keep)) ||
        !isDeepStrictEqual(run.frames.slice(0,end),keep.frames.slice(0,end))) {
        throw Error('The control diverged before the decision to switch.');
    }
    // Capped time differences are not estimates of the time a timed-out
    // player would have needed. Keep the two completion flags alongside.
    const savedSeconds = round(keep.seconds-run.seconds);
    return {
        keepSeconds:keep.seconds, keepComplete:keep.complete, savedSeconds,
        discovery:run.complete && (!keep.complete || savedSeconds>=5)
    };
}

export function runEpisode({chapter, pass, seed, cadence, arm, memory={}}) {
    if (!chapters.includes(chapter) || !['memory','fresh'].includes(arm) ||
        !Number.isInteger(pass) || pass<1 || !Number.isSafeInteger(seed) ||
        !Number.isFinite(cadence) || cadence<.25) throw Error('Invalid study conditions');
    const options = {chapter, pass, seed, cadence};
    const current = arm === 'memory' ? memory : {};
    const before = structuredClone(current);
    const run = play(options,current);
    const {field,frames,commands,changes,seconds,complete,initialTactic,finalTactic} = run;
    const {stallTimes,...events} = behaviour(field,frames,commands);
    const challenge = events.challengeAt !== null;
    const change = changes.find(c=>['stall','setback','switch'].includes(c.reason));
    // Test the first difficulty-triggered change, including failed experiments.
    // Do not let the alternative history write back into the learner's memory.
    const keep = change ? play(options,before,change) : null;
    const row = {
        ...options, level:levels[chapter-1], arm, complete, seconds, orders:commands.length,
        initialTactic, finalTactic, switches:changes.length, stalls:stallTimes.length, ...events,
        challenge, recovered:challenge && complete, ...agencyProbe(options,run),
        switchAt:change?.t ?? null, priorTactic:change?.from ?? null, newTactic:change?.to ?? null,
        ...comparison(run,keep,change)
    };
    return {row,field,frames,commands,stallTimes,changes};
}

function replay({row,frames,commands,changes,stallTimes}) {
    const pose = ({x,y,angle}) => ({x:round(x),y:round(y),angle:round(angle)});
    return {row,commands,changes,stallTimes,
        frames:frames.map(({t,dog,sheep})=>({t,dog:pose(dog),sheep:pose(sheep)}))};
}

function exampleRank(a,b) {
    if (a.initialTactic === b.initialTactic) return 0;
    return a.discovery ? 2 : 1;
}

export function runStudy(count=25,offset=0) {
    if (!Number.isSafeInteger(count) || count<1 || !Number.isSafeInteger(offset) ||
        offset<0 || !Number.isSafeInteger(offset+count)) throw Error('Expected a positive count and nonnegative seed offset.');
    const rows = [], examples = new Map();
    for (let seed=offset; seed<offset+count; seed++) for (const cadence of cadences) {
        const memory = {};
        for (const pass of [1,2]) for (const chapter of chapters) {
            const conditions = {chapter, pass, seed, cadence};
            const learned = runEpisode({...conditions,arm:'memory',memory});
            const fresh = runEpisode({...conditions,arm:'fresh'});
            rows.push(learned.row, fresh.row);
            // The first field on the first visit deliberately starts with
            // identical minds. Use the second visit to illustrate transfer.
            if (pass !== (chapter===chapters[0] ? 2 : 1)) continue;
            const rank = exampleRank(learned.row, fresh.row);
            const chosen = examples.get(chapter);
            if (chosen && rank <= exampleRank(chosen.memory.row, chosen.fresh.row)) continue;
            const selection = [
                'First matched pair on this visit',
                'First pair on this visit with different opening tactics',
                'First pair on this visit with different openings and a benefit from switching with memory'
            ][rank];
            examples.set(chapter, {chapter,level:learned.row.level,selection,field:learned.field,
                memory:replay(learned),fresh:replay(fresh)});
        }
    }
    const config = {count, offset, chapters, cadences, passes:2, limit, step:1/hz, aimJitter:12, timingJitter:.15};
    return {config, rows, examples:chapters.map(chapter=>examples.get(chapter))};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [dir='playtest-results', count='25', offset='0'] = process.argv.slice(2);
    if (!/^\d+$/.test(count) || !/^\d+$/.test(offset) || !dir.trim())
        throw Error('Usage: node playtest/run.mjs [directory] [count] [offset]');
    const study = runStudy(Number(count),Number(offset));
    mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,'results.json'),JSON.stringify(study));
    const columns = Object.keys(study.rows[0]);
    const csv = [columns.join(','), ...study.rows.map(row=>columns.map(k=>JSON.stringify(row[k]??'')).join(','))];
    writeFileSync(join(dir,'runs.csv'),csv.join('\n')+'\n');
    console.log(study.rows.length,'attempts written to',dir);
}
