import {distance,steering} from './steering.mjs';

// A novice chooses between familiar moves. Chasing is initially more likely
// than planning a detour. No tactic is labelled right or wrong for a field.
const weights = {chase:4, behind:3, circle:2, detour:1};

export function makePlayer({random, memory, field}) {
    const {home,aim,barriers} = steering(field);
    const history = memory.recent ??= [];
    const available = Object.keys(weights).filter(t => barriers || t!=='detour');
    let attempt;

    // Use one memory per attempt, not one per tap. Outcomes from a similar
    // setting have more influence, but experience on open ground can transfer.
    function choose(exclude, curiosity, draw, records=history) {
        const candidates = available.filter(t => t!==exclude);
        const choices = candidates.map(tactic=>{
            let evidence=0, count=0;
            for (const past of records) {
                if (past.tactic!==tactic) continue;
                const relevance = past.barriers===barriers ? 1 : .4;
                evidence += relevance*past.value;
                count += relevance;
            }
            const preference = weights[tactic]*Math.exp(3*evidence/(1+count));
            return {tactic,weight:curiosity ? 1/(1+count) : preference};
        });
        let pick = draw*choices.reduce((sum,c)=>sum+c.weight,0);
        for (const {tactic,weight} of choices) {
            pick -= weight;
            if (pick<0) return tactic;
        }
        return choices.at(-1).tactic;
    }

    function remember(frame,seconds) {
        const elapsed = seconds-attempt.start;
        if (elapsed<=0) return;
        const gain = attempt.distance-distance(home,frame.sheep[0]);
        // A partial advance contributes some credit, even when we give up.
        const value = frame.complete ? 1 : Math.max(-1,Math.min(.5,gain/300-.55));
        history.push({tactic:attempt.tactic,barriers,value});
        if (history.length>12) history.shift();
    }

    function act(frame,seconds,{forceTactic}={}) {
        const dog = frame.dogs[0], sheep = frame.sheep[0];
        const remaining = distance(home,sheep);
        let reason = 'stay', tactic = attempt?.tactic;
        if (forceTactic!==undefined) {
            if (!Object.hasOwn(weights,forceTactic)) throw new RangeError('Unknown tactic');
            tactic=forceTactic;
            reason='forced';
        } else if (!attempt) {
            const explore = random()<.15, draw=random();
            tactic = choose(null,explore,draw);
            // Reuse the same draw with empty memory. A previously seen move
            // can also happen by chance, so only label a changed decision.
            reason = tactic===choose(null,explore,draw,[]) ? 'try' : 'recall';
        } else {
            if (distance(sheep,attempt.anchor)>=15) {
                attempt.anchor={x:sheep.x,y:sheep.y};
                attempt.moved=seconds;
            }
            if (remaining<attempt.best-25) {
                attempt.best=remaining;
                attempt.progressed=seconds;
            }
            if (seconds-attempt.moved>=5) reason='stall';
            else if (seconds-attempt.progressed>=9) reason='setback';
            else if (seconds>=attempt.reconsider) {
                attempt.reconsider=seconds+5;
                if (random()<.1) reason='explore';
            }
            if (reason!=='stay') {
                remember(frame,seconds);
                tactic=choose(tactic,reason==='explore' || random()<.3,random());
            }
        }
        const switched = !!attempt && tactic!==attempt.tactic;
        if (switched && reason==='forced') remember(frame,seconds);
        if (!attempt || switched) {
            attempt={tactic, start:seconds, distance:remaining, best:remaining,
                anchor:{x:sheep.x,y:sheep.y}, moved:seconds, progressed:seconds, reconsider:seconds+5};
        }
        return {tactic,reason,switched,target:aim(tactic,dog,sheep)};
    }

    function finish(frame,seconds) {
        if (attempt) remember(frame,seconds);
        attempt=undefined;
    }
    return {act,finish};
}
