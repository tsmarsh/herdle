// Each tactic turns visible positions into an order, with no access to the
// simulation, hints, previous solutions or the player's outcome history.
export const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
const bearing = (a,b) => Math.atan2(b.y-a.y, b.x-a.x);
const clamp = (n,lo,hi) => Math.max(lo, Math.min(hi,n));
const point = (p,a,r) => ({x:p.x+r*Math.cos(a), y:p.y+r*Math.sin(a)});
const inField = p => ({x:clamp(p.x,16,1184), y:clamp(p.y,16,884)});

export function steering({pen, obstacles=[], water=[]}) {
    // The side facing the middle of the pasture is open.
    const direction = pen.x+pen.width/2 < 600 ? -1 : 1;
    const gate = {x:pen.x+(direction < 0 ? pen.width : 0), y:pen.y+pen.height/2};
    const home = {x:gate.x+direction*75, y:gate.y};
    function clearance(p) {
        let gap = Infinity;
        for (const o of obstacles) gap = Math.min(gap,distance(p,o)-o.radius);
        for (const r of water) gap = Math.min(gap,Math.hypot(
            p.x-clamp(p.x,r.x,r.x+r.width), p.y-clamp(p.y,r.y,r.y+r.height)));
        return gap;
    }

    // Approximate a clear line around rocks or water. A short visibility
    // graph gives the detour tactic a choice of openings without simulating
    // future sheep movements.
    const apron = {x:gate.x-direction*115, y:gate.y};
    const nodes = [home,apron];
    function add(p) {
        if (distance(p,inField(p)) < 1 && clearance(p)>66) nodes.push(p);
    }
    for (const o of obstacles) {
        for (let i=0; i<12; i++) add(point(o,i*Math.PI/6,o.radius+90));
    }
    for (const r of water) {
        for (const x of [r.x-85,r.x+r.width+85]) {
            for (const y of [r.y-85,r.y+r.height+85]) add({x,y});
        }
    }
    function clear(a,b,margin) {
        const steps = Math.ceil(distance(a,b)/20);
        for (let i=1; i<steps; i++) {
            if (clearance({x:a.x+(b.x-a.x)*i/steps,y:a.y+(b.y-a.y)*i/steps}) < margin) return false;
        }
        return true;
    }
    function visible(a,b) {
        if (b===home) {
            const ahead = (gate.x-a.x)*direction;
            if (ahead<=0 && Math.abs(a.y-gate.y)>pen.height/2-20) return false;
            if (ahead>0 && Math.abs(a.y-gate.y)*75/(75+ahead)>pen.height/2-38) return false;
        }
        return clear(a,b,clamp(clearance(a)-2,12,60));
    }
    const cost = nodes.map(()=>Infinity), visited = new Set();
    cost[0] = 0;
    while (visited.size < nodes.length) {
        let best = -1;
        for (let i=0; i<nodes.length; i++) {
            if (!visited.has(i) && (best<0 || cost[i]<cost[best])) best=i;
        }
        if (!Number.isFinite(cost[best])) break;
        visited.add(best);
        nodes.forEach((p,i)=>{
            const d = cost[best]+distance(p,nodes[best]);
            if (d<cost[i] && visible(p,nodes[best])) cost[i]=d;
        });
    }
    function detour(sheep) {
        if (visible(sheep,home)) return home;
        let best = Infinity, chosen = apron;
        nodes.forEach((p,i)=>{
            const d = distance(sheep,p);
            if (d>28 && cost[i]+d<best && visible(sheep,p)) {
                best=cost[i]+d;
                chosen=p;
            }
        });
        return chosen;
    }

    function aim(tactic,dog,sheep) {
        if (tactic==='chase') return {x:sheep.x,y:sheep.y};
        const behind = bearing(tactic==='detour' ? detour(sheep) : home, sheep);
        const current = bearing(sheep,dog);
        const turn = Math.atan2(Math.sin(behind-current),Math.cos(behind-current));
        if (tactic==='behind' || Math.abs(turn)<=.78) return inField(point(sheep,behind,77));

        // Walk a wide arc to get behind the sheep without cutting across it.
        const stride = Math.sign(turn)*Math.min(.99,Math.abs(turn));
        const preferred = inField(point(sheep,current+stride,211));
        if (tactic==='detour' && Math.abs(turn)>1.6 && !clear(dog,preferred,19)) {
            const other = inField(point(sheep,current-stride,211));
            if (clear(dog,other,19)) return other;
        }
        return preferred;
    }
    return {home,aim,barriers:!!(obstacles.length || water.length)};
}
