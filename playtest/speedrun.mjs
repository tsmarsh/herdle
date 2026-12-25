// Robot time trials are offline. Only the public bridge can control the flock.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';
import {plays} from './routes.mjs';

const source = readFileSync(new URL('../visionOS/Herdle/Simulation.js',import.meta.url),'utf8');
const math = Object.create(Math);
const game = runInNewContext(source+'\nHerdle',{Math:math});
const levels = JSON.parse(game.levels());
const hz = 20, legLimit = 8*hz, limit = 60*hz, minInterval = .5*hz;
const practiceSeeds = [3101,3102,3103,3104], firstTestSeed = 8700;
const firstAimSeed = 19700, aimSpread = 6, directSeeds = [31001,31002,31003,31004];
const round = x => Math.round(x*1000)/1000;
const median = values => {
    if (!values.length) return null;
    const a = [...values].sort((x,y)=>x-y);
    return round((a[(a.length-1)>>1]+a[a.length>>1])/2);
};

// The same time window in both runs gets the same random stream even if
// different numbers of dogs are moving. Within it, active dogs draw in order.
function dogNoise(seed,chapter) {
    let state = (Math.imul(seed,0x9e3779b1) ^ Math.imul(chapter,0x85ebca6b)) >>> 0;
    return () => {
        state = (Math.imul(state,1664525)+1013904223) >>> 0;
        return state / 4294967296;
    };
}

export function route(chapter) {
    return plays[chapter-1].flatMap(([dog,points])=>points.map(([x,y])=>({dog,x,y})))
        .map((order,i)=>({...order,id:i+1}));
}

// Keep the same miss for a given destination even after a waypoint is cut.
export function target(chapter,seed,{id,x,y},spread) {
    const random=dogNoise(seed ^ Math.imul(id,0x27d4eb2d),chapter);
    const aim=(n,max)=>Math.min(max,Math.max(0,n+(random()*2-1)*spread));
    return {x:aim(x,1200),y:aim(y,900)};
}

// Send an order every half second at most. A player can change direction
// while running or give a different dog a job before the first has finished.
export function race(chapter,seed,plan,spread=0) {
    const draw = dogNoise(seed,chapter);
    let used = 0;
    math.random = ()=>{ used++; return draw(); };
    game.load(chapter-1);
    let frame=JSON.parse(game.step(0));
    const drawsPerStep=frame.dogs.length*3;
    let ticks=0, toggles=0;
    const sent=[];
    for (const [i,order] of plan.orders.entries()) {
        const {dog,id}=order;
        const {x,y}=target(chapter,seed,order,spread);
        if (!frame.dogs.some(d=>d.id===dog && d.state!=='lost') ||
            !(x>=0 && x<=1200 && y>=0 && y<=900)) throw Error('Invalid player order');
        for (const d of frame.dogs) {
            if (d.selected !== (d.id===dog)) {
                game.toggle(d.id);
                toggles++;
            }
        }
        game.move(x,y);
        sent.push({id,at:ticks/hz,x,y});
        const next=plan.orders[i+1];
        let arrived, ready=false;
        for (let elapsed=1; elapsed<=legLimit && ticks<limit; elapsed++) {
            used=0;
            frame=JSON.parse(game.step(1/hz));
            if (used>drawsPerStep) throw Error('Unexpected noise budget');
            while (used++ < drawsPerStep) draw();
            ticks++;
            if (frame.complete) break;
            if (!next) continue;
            const active=frame.dogs.find(d=>d.id===dog);
            const target=active.destination;
            if (!target) arrived ??= elapsed;
            if (elapsed < minInterval) continue;
            ready=(plan.overlap && next.dog!==dog) ||
                (target && Math.hypot(active.x-target.x,active.y-target.y)<=plan.turn) ||
                (arrived!==undefined && elapsed-arrived>=plan.settle*hz);
            if (ready) break;
        }
        if (frame.complete || !ready || ticks>=limit) break;
    }
    return {complete:frame.complete, seconds:ticks/hz, orders:sent.length, toggles, sent};
}

function score(chapter,plan) {
    let ticks=0, count=0;
    for (const seed of practiceSeeds) {
        const result=race(chapter,seed,plan);
        if (!result.complete) return null;
        ticks+=Math.round(result.seconds*hz);
        count+=result.orders;
    }
    return {plan,ticks,count};
}

function improves(candidate,current) {
    return candidate && (candidate.ticks<current.ticks ||
        (candidate.ticks===current.ticks && candidate.count<current.count));
}

export function train(chapter) {
    const orders=route(chapter);
    // Try immediate handoff at arrival first. When the animal needs time
    // to settle, use the shortest reliable pause from the same small menu.
    let base;
    for (const settle of [0,.5,1,2,4]) {
        base=score(chapter,{orders,turn:0,overlap:false,settle});
        if (base) break;
    }
    if (!base) throw Error('No reliable reference route in chapter '+chapter);
    let best=base;
    for (const overlap of (new Set(orders.map(o=>o.dog)).size>1 ? [false,true] : [false])) {
        for (const turn of [0,30,60,100]) {
            if (!overlap && !turn && !base.plan.settle) continue;
            const trial=score(chapter,{orders,turn,overlap,settle:0});
            if (improves(trial,best)) best=trial;
        }
    }
    // Test each omission in order. Never grant a saved waypoint unless the
    // shortened route still completes on all practice seeds.
    for (const order of orders) {
        if (best.plan.orders.length===1) break;
        const trial=score(chapter,{...best.plan,orders:best.plan.orders.filter(o=>o.id!==order.id)});
        if (improves(trial,best)) best=trial;
    }
    const omitted=orders.filter(o=>!best.plan.orders.includes(o));
    const destinations=new Map(orders.map(o=>[o.dog,o.id]));
    const direct={...base.plan,overlap:true,settle:0,
        orders:orders.filter(o=>o.id===destinations.get(o.dog))};
    return {chapter,level:levels[chapter-1],reference:base.plan,refined:best.plan,direct,omitted};
}

export function summarize(pairs) {
    const arm=key=>{
        const finishes=pairs.map(p=>p[key]).filter(r=>r.complete);
        return {finishes:finishes.length, medianSeconds:median(finishes.map(r=>r.seconds)),
            medianOrders:median(finishes.map(r=>r.orders)), medianToggles:median(finishes.map(r=>r.toggles))};
    };
    const both=pairs.filter(p=>p.reference.complete && p.refined.complete);
    const savings=both.map(p=>p.reference.seconds-p.refined.seconds);
    return {pairs:pairs.length,reference:arm('reference'),refined:arm('refined'),
        gained:pairs.filter(p=>!p.reference.complete && p.refined.complete).length,
        lost:pairs.filter(p=>p.reference.complete && !p.refined.complete).length,
        faster:savings.filter(d=>d>0).length,tied:savings.filter(d=>d===0).length,
        slower:savings.filter(d=>d<0).length,medianSaving:median(savings)};
}

export function study(directory,count=32) {
    if (plays.length!==levels.length) throw Error('Every field needs a route');
    if (!Number.isSafeInteger(count) || count<1 || count>10000) throw RangeError('Use 1 to 10000 matched seeds');
    mkdirSync(directory,{recursive:true});
    const save=(file,data)=>writeFileSync(join(directory,file),JSON.stringify(data,null,2)+'\n');
    const routes=levels.map((_,i)=>train(i+1));
    save('routes.json',{practiceSeeds,firstTestSeed,firstAimSeed,aimSpread,directSeeds,count,routes});
    const direct=routes.map(({chapter,level,direct})=>({
        chapter,level,orders:direct.orders.length,
        attempts:directSeeds.map(seed=>({seed,...race(chapter,seed,direct)}))
    }));
    save('direct.json',direct);
    function compareRoutes(firstSeed,spread,prefix) {
        const csv=['chapter,seed,referenceComplete,referenceSeconds,referenceOrders,referenceToggles,refinedComplete,refinedSeconds,refinedOrders,refinedToggles'];
        const rows=[];
        for (const {chapter,level,reference,refined,omitted} of routes) {
            const pairs=[];
            for (let seed=firstSeed; seed<firstSeed+count; seed++) {
                const a=race(chapter,seed,reference,spread), b=race(chapter,seed,refined,spread);
                pairs.push({seed,reference:a,refined:b});
                csv.push([chapter,seed,a.complete,a.seconds,a.orders,a.toggles,
                    b.complete,b.seconds,b.orders,b.toggles].join(','));
            }
            const stats=summarize(pairs);
            rows.push({chapter,level,...stats,omitted:omitted.map(o=>o.id)});
            console.log(chapter,level,stats.reference.finishes,stats.refined.finishes,
                stats.reference.medianSeconds,stats.refined.medianSeconds,stats.faster,stats.tied,stats.slower,
                'omitted',...omitted.map(o=>o.id));
        }
        save(prefix+'summary.json',rows);
        writeFileSync(join(directory,prefix+'pairs.csv'),csv.join('\n')+'\n');
    }
    console.log('Exact orders');
    compareRoutes(firstTestSeed,0,'');
    console.log('Aim sensitivity');
    compareRoutes(firstAimSeed,aimSpread,'aim-');
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    study(process.argv[2]??'playtest-results/campaign',Number(process.argv[3]??32));
}
