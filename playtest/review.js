// All playback comes from sampled simulation frames. The two clocks stay in sync
// even when one animal has already reached the pen.
const el = id => document.getElementById(id);
const study = JSON.parse(el('study').textContent);
const names = {chase:'Chase', behind:'Follow behind', circle:'Circle wide', detour:'Go around'};
const reasons = {stall:'After a stall', setback:'No further progress', explore:'Exploring', try:'First choice', recall:'Memory changed the choice'};
const titles = ['With memory', 'Fresh start'];
const sec = t => +t.toFixed(2) + ' s';
const txt = (tag, text) => Object.assign(document.createElement(tag), {textContent:text});
const {count, different} = study.total;
const format = n => n.toLocaleString('en-US');
el('headline').textContent = study.trials ?
    'Switching helped in ' + format(study.helped) + ' of ' + format(study.trials) + ' runs where bots changed tactics after difficulty.' :
    'No bot changed tactics in response to difficulty in these ' + 2*count + ' runs.';
el('transfer').textContent = 'Memory changed the opening move in ' + format(different) + ' of ' + format(count) +
    ' matched pairs. Each pair shared starting conditions, timing and aim errors. Both bots began with no experience.';

function row(table, title, values, detail) {
    const tr = table.tBodies[0].insertRow();
    const header = txt('th',title);
    header.scope = 'row';
    if (detail) header.append(txt('small',detail));
    tr.append(header);
    values.forEach((v,i) => {
        const cell = tr.insertCell();
        cell.textContent = v;
        cell.dataset.label = table.tHead.rows[0].cells[i+1].textContent;
    });
    return tr;
}

const measures = [
    ['Agency', 'Median shift in sheep position when the first order during motion was omitted for a replay of up to 1.5 s. Sample size in parentheses.'],
    ['Discovery', 'After difficulty, how often did changing tactics save at least 5 s or avoid a timeout compared with sticking to the old tactic?'],
    ['Tension', 'A possible setback after gaining 80 units toward the gate. The sheep stalled or lost 80 units within 2 s of a scare.'],
    ['Recovery', 'Attempts that still finished after a setback, out of those with a setback.'],
    ['Repetition', 'Median number of similar orders while the sheep barely moved. Same tactic, orders within 40 units and sheep displacement under 15.'],
    ['Completion', 'Attempts finished within 60 seconds.']
];
const buttons = [];
for (const group of study.groups) {
    const button = txt('button', group.level);
    button.prepend(txt('span',String(group.chapter).padStart(2,'0')));
    button.onclick = () => select(group.chapter);
    buttons.push(button);
    el('chapters').append(button);
    for (const v of group.visits) {
        const change = v.orderChange;
        row(el('pairs'),group.level+' · Visit '+v.pass,[
            v.gained,v.lost,v.both,v.count-v.gained-v.lost-v.both,
            change === null ? '—' : (change > 0 ? '+' : '') + change
        ]).dataset.chapter = group.chapter;
    }
}

function plot(replay,index) {
    const figure = document.createElement('figure'), canvas = document.createElement('canvas');
    const caption = txt('figcaption',titles[index]), status = document.createElement('div');
    const {row:r} = replay;
    caption.append(txt('span',(r.complete ? 'Penned in ' : 'Time limit · ') + sec(r.seconds) + ' · ' + r.orders + ' orders'));
    status.className = 'caption';
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label', titles[index] + '. Ace starts with ' + names[r.initialTactic].toLowerCase() +
        '. ' + r.switches + ' tactic changes. ' + (r.complete ? 'Sheep penned.' : 'Time expired.'));
    figure.append(caption, canvas, status);
    el('plots').append(figure);
    return {canvas,status,replay};
}

function draw({canvas, status, replay}) {
    const {frames, commands, changes, row:r} = replay;
    const frame = frames.findLast(f => f.t <= time) ?? frames[0];
    const command = commands.findLast(c => c.t <= time);
    const change = changes.findLast(c => c.t <= time);
    const tactic = change?.to ?? r.initialTactic;
    const state = time >= r.seconds ? (r.complete ? 'Sheep penned' : 'Time expired') :
        (reasons[change?.reason ?? commands[0]?.reason] ?? 'First choice');
    const label = names[tactic] + ' since ' + sec(change?.t ?? 0);
    if (status.dataset.state !== label+state) {
        status.replaceChildren(txt('strong',label),txt('span',state));
        status.dataset.state = label+state;
    }

    const ctx = canvas.getContext('2d'), w = Math.round(canvas.clientWidth * Math.min(2,devicePixelRatio));
    if (canvas.width !== w) {canvas.width = w; canvas.height = Math.round(.75*w)}
    ctx.setTransform(w/1200,0,0,canvas.height/900,0,0);
    const box = (x,y,width,height,color) => {ctx.fillStyle=color;ctx.fillRect(x,y,width,height)};
    const spot = (x,y,radius,color) => {
        ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
    };
    box(0,0,1200,900,'#e1ebcf');
    for (let i=0;i<1200;i+=200) box(i,0,100,900,'#e5eed4');
    for (let i=0;i<130;i++) box((i*127)%1200,(i*i*79)%900,7,4,'#c5d9ae');
    const {pen, obstacles, water} = example.field;
    for (const bank of water) box(bank.x,bank.y,bank.width,bank.height,'#92cbd0');
    for (const rock of obstacles) {
        spot(rock.x+4,rock.y+7,rock.radius,'#afbe9e');
        spot(rock.x,rock.y,rock.radius,'#77857c');
        spot(rock.x-9,rock.y-10,rock.radius*.78,'#94a095');
    }
    const {x,y,width,height} = pen, back=x+width/2<600?x:x+width;
    box(x,y,width,height,'#c2dda8');
    box(back-5,y,10,height,'#816444');
    for (const yy of [y,y+height]) {
        box(x,yy-5,width,10,'#816444');
        for(let i=0;i<=4;i++)box(x+width*i/4-9,yy-9,18,18,'#644a2f');
    }
    ctx.fillStyle='#486640';ctx.font='500 39px system-ui';ctx.textAlign='center';
    ctx.fillText('Pen',x+width/2,y+height/2+12);
    ctx.beginPath();ctx.lineJoin=ctx.lineCap='round';
    for (const f of frames) {
        if (f.t>time) break;
        ctx.lineTo(f.sheep.x,f.sheep.y);
    }
    ctx.lineWidth=9;ctx.strokeStyle='#b45926';ctx.stroke();
    if (command && time<r.seconds && Math.hypot(command.x-frame.dog.x,command.y-frame.dog.y)>10) {
        ctx.beginPath();ctx.arc(command.x,command.y,30,0,2*Math.PI);
        ctx.strokeStyle='#225f44';ctx.lineWidth=6;ctx.setLineDash([10,10]);ctx.stroke();ctx.setLineDash([]);
    }
    function animal(a,isDog) {
        ctx.save();ctx.translate(a.x,a.y);ctx.rotate(a.angle);
        spot(1,5,32,'#23352d25');
        if (isDog) {
            box(-43,-6,25,12,'#193d32');box(-25,-19,43,38,'#193d32');
            box(7,-19,12,38,'#fffef6');box(15,-24,17,48,'#193d32');
        } else {
            spot(0,0,31,'#b45926');spot(0,0,24,'#fffef6');
            box(15,-18,13,36,'#574636');
        }
        box(16,-13,22,26,'#193d32');box(26,-8,6,6,'#fffef6');box(26,3,6,6,'#fffef6');
        ctx.restore();
    }
    animal(frame.dog,true);animal(frame.sheep,false);
}

let time, end, plots, example, events, animation, preview;
function paint() {
    plots.forEach(draw);
    el('play').textContent=animation?'Pause':(preview || time>=end)?'Replay':'Play';
    el('time').textContent=time.toFixed(2)+' / '+end.toFixed(2)+' s';
    el('seek').value=time;
    el('seek').setAttribute('aria-valuetext',sec(time));
    el('next').disabled=!events.length;
    el('next').textContent=time>=events.at(-1)?.t?'First change':'Next change';
}
function stop() {cancelAnimationFrame(animation);animation=0}
function select(chapter) {
    stop();
    const group=study.groups.find(g=>g.chapter===chapter);
    example=study.examples.find(e=>e.chapter===chapter);
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(study.groups[i]===group)));
    document.title=example.level+' · Herdle playtest';
    el('level').textContent=example.level;
    const r=example.memory.row;
    el('match').textContent='One pair · Visit '+r.pass+' · Seed '+r.seed+' · Nominal pace '+r.cadence+' s';
    el('selection').textContent=example.selection+'. Replay starts at the first finish or time limit.';
    el('plots').replaceChildren();
    plots=[example.memory,example.fresh].map(plot);
    end=Math.max(r.seconds,example.fresh.row.seconds);
    // Open on the first finish so the other bot’s position is visible.
    time=Math.min(r.seconds,example.fresh.row.seconds);
    preview=true;
    el('seek').max=end;
    events=plots.flatMap(p=>p.replay.changes).sort((a,b)=>a.t-b.t);
    const marks=plots.flatMap(p=>p.replay.stallTimes).map(t=>{
        const mark=document.createElement('b');
        mark.style.left=t/end*100+'%';return mark;
    });
    for (const event of events) {
        const mark=document.createElement('i');
        mark.style.left=event.t/end*100+'%';marks.push(mark);
    }
    el('marks').replaceChildren(...marks);
    el('branch').textContent=r.switchAt == null ? '' :
        'At '+sec(r.switchAt)+', the bot with memory switched from “'+names[r.priorTactic]+'” to “'+names[r.newTactic]+'”. Replaying from there with the original tactic, it '+
        (r.keepComplete?'finished in '+sec(r.keepSeconds)+' overall.':'ran out of time.');
    el('evidence').textContent=group.level+' across both visits';
    el('sample').textContent=group.count+' attempts per bot. The opening tactic differed in '+group.different+' of '+group.count+' pairs. Distances use the 1,200 × 900 field. A stall means five seconds within 15 units of the same spot. A dash means no qualifying attempts.';
    el('signals').tBodies[0].replaceChildren();
    measures.forEach(([name,definition],i)=>row(el('signals'),name,group.signals.map(s=>s[i]),definition));
    for (const tr of el('pairs').tBodies[0].rows) tr.classList.toggle('selected',+tr.dataset.chapter===chapter);
    paint();
    el('announcement').textContent=example.level+' loaded. '+titles.map((name,i)=>name+' '+plots[i].replay.row.orders+' orders.').join(' ');
}
el('play').onclick=()=>{
    if (animation) {stop();paint();return}
    if (preview || time>=end) time=0;
    preview=false;
    const start=performance.now()-time*1000;
    function tick(now) {
        time=Math.min(end,Math.max(0,(now-start)/1000));
        animation=time<end?requestAnimationFrame(tick):0;
        paint();
    }
    animation=requestAnimationFrame(tick);paint();
};
el('seek').oninput=e=>{stop();preview=false;time=e.target.valueAsNumber;paint()};
el('next').onclick=()=>{
    stop();
    const change=events.find(e=>e.t>time)??events[0];
    preview=false;time=change.t;paint();
    el('announcement').textContent=sec(time)+' · '+titles[plots.findIndex(p=>p.replay.changes.includes(change))]+' switched from '+names[change.from]+' to '+names[change.to];
};
select(study.initial);
new ResizeObserver(()=>plots.forEach(draw)).observe(el('plots'));
