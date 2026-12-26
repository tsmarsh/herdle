import {
    blankLevel, createLevelSession, issues, levelFromChapter, starterLevel,
    type Kind, type Level, type Piece, type Point, type Weather
} from './level.js';
import { LevelView, drawIcon } from './level-view.js';
import { changeGoal, labels, palette, place, placement, position, replacePiece, Workspace } from './designer-workspace.js';
import { chapters } from './story.js';
import { DEFAULT_CONFIG } from './config.js';
import SoundEngine from './sound.js';

const element = (id: string) => document.getElementById(id)!;
const canvas = (id: string) => element(id) as HTMLCanvasElement;
const dialog = (id: string) => element(id) as HTMLDialogElement;
const input = (id: string) => element(id) as HTMLInputElement;
const button = (id: string) => element(id) as HTMLButtonElement;
const buttons = (selector: string) => document.querySelectorAll<HTMLButtonElement>(selector);
const setText = (id: string, value: string) => {
    if (element(id).textContent !== value) element(id).textContent = value;
};
const press = (node: HTMLElement, selected: boolean) => node.setAttribute('aria-pressed', String(selected));
const announce = (text: string) => setText('announce', text);
const field = canvas('field');
const view = new LevelView(field);
const workspace = new Workspace();
const sound = new SoundEngine();
const level = () => workspace.level;
const mobile = matchMedia('(max-width: 940px), (max-height: 590px)');
let session = createLevelSession(level());
let playing = false;
let finishedAt: number | undefined;
let selected = -1;
let tool = 'select';
let brush: Kind | undefined;
let cursor: Point | undefined;
let ghost: Piece | undefined;
let snap = false;
let sceneTime = 0;
let previous: number | undefined;

function icon(name: string) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '#' + name);
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
}

function action(text: string, run: () => void) {
    const node = document.createElement('button');
    node.textContent = text;
    node.onclick = run;
    return node;
}

function title() {
    const context = Array.from(document.querySelectorAll('dialog[open] h2')).pop();
    document.title = (context?.textContent || (playing ? 'Playtest' : 'Level designer')) + ' · ' + level().name + ' · Herdle';
}

function audio() {
    const active = playing && !document.hidden && document.hasFocus() && !document.querySelector('dialog[open]');
    if (!active) sound.stopCues();
    sound.setWeather(active ? level().weather : 'clear');
}

function show(id: string) {
    dialog(id).showModal();
    title();
    audio();
}

for (const modal of document.querySelectorAll('dialog')) {
    const close = modal.querySelector<HTMLButtonElement>('[data-close]');
    if (close) close.onclick = () => modal.close();
    modal.onclose = () => { title(); audio(); };
}

function notice(heading: string, message: string, confirm?: string, run?: () => void) {
    setText('notice-title', heading);
    setText('message', message);
    setText('cancel', confirm ? 'Cancel' : 'Close');
    setText('confirm', confirm || '');
    button('confirm').hidden = !confirm;
    button('confirm').onclick = () => {
        dialog('notice').close();
        run?.();
    };
    show('notice');
}

function protect(run: () => void) {
    try { run(); }
    catch (e) {
        notice('Check your level', (e as Error).message);
        refresh();
    }
}

function fit() {
    view.fit();
    setText('zoom', '100%');
}

function zoom(factor: number) {
    setText('zoom', Math.round(view.zoom(factor) * 100) + '%');
}

function renameSize() {
    const target = input('name');
    const context = document.createElement('canvas').getContext('2d')!;
    const style = getComputedStyle(target);
    context.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    target.style.width = Math.ceil(context.measureText(target.value).width + 5) + 'px';
}

function edit(change: Partial<Level>, index = selected, keepFields = false) {
    protect(() => {
        workspace.edit({ ...level(), ...change });
        selected = index;
        refresh(keepFields);
    });
}

function history(redo = false) {
    workspace.history(redo);
    choose('select');
    refresh();
    announce(redo ? 'Redone' : 'Undone');
}

function remove(index = selected) {
    const piece = level().pieces[index];
    if (!piece) return;
    edit({ pieces: level().pieces.filter((_, i) => i !== index) }, -1);
    announce(labels[piece.kind] + ' removed.');
}

function describe(p: Piece) {
    const dog = DEFAULT_CONFIG.dogs.find(d => d.id === p.dog);
    return labels[p.kind] + (dog ? ' · ' + dog.name : '');
}

function instruction() {
    if (playing) return;
    const piece = level().pieces[selected];
    const hint = piece ? describe(piece) + (mobile.matches ? ' selected · Tap the sliders to edit' : ' selected · Drag or use arrow keys to move') :
        brush ? (brush === 'pen' && level().pieces.some(p => p.kind === 'pen') ? 'Choose a new spot for the pen' :
            'Place ' + labels[brush].toLowerCase() + ' on the pasture') :
        tool === 'erase' ? 'Choose an item to erase' :
        tool === 'pan' ? 'Drag to pan the pasture' :
        mobile.matches ? 'Tap an item to place it, or drag to move it' :
            'Drag items onto the pasture or select one to edit';
    setText('hint', hint);
}

function choose(next: string, kind?: Kind, index = -1) {
    selected = index;
    tool = next;
    brush = kind;
    ghost = cursor = undefined;
    field.dataset.tool = tool;
    for (const b of buttons('button[data-tool]')) press(b, b.dataset.tool === tool);
    for (const b of buttons('[data-piece]')) press(b, b.dataset.piece === brush);
    inspect();
    instruction();
}

function thumbnail() {
    for (const b of buttons('[data-piece]')) {
        drawIcon(b.querySelector('canvas')!, b.dataset.piece as Kind);
    }
    const p = level().pieces[selected];
    if (p) drawIcon(canvas('preview'), p.kind, p.dog);
}

function catalog() {
    const tiles = element('tiles');
    if (tiles.dataset.goal === level().goal) return;
    tiles.dataset.goal = level().goal;
    tiles.replaceChildren(...palette(level().goal).map(kind => {
        const b = action(labels[kind], () => {
            if (brush === kind) choose('select');
            else arm(kind);
        });
        b.dataset.piece = kind;
        const image = document.createElement('canvas');
        image.setAttribute('aria-hidden', 'true');
        b.prepend(image);
        b.onpointerdown = e => begin(e, kind);
        press(b, kind === brush);
        return b;
    }));
    thumbnail();
}

function arm(kind: Kind) {
    protect(() => {
        placement(level(), kind, { x: 600, y: 450 });
        choose('place', kind);
        field.focus({ preventScroll: true });
    });
}

function inspect() {
    const p = level().pieces[selected];
    document.body.classList.toggle('selected', !!p);
    element('settings').hidden = !!p;
    element('inspector').hidden = !p;
    const heading = p ? describe(p) : 'Level settings';
    setText('heading', heading);
    if (dialog('sheet').open) title();
    button('mobile-panel').setAttribute('aria-label', p ? 'Edit ' + heading : heading);
    if (!p) return;
    drawIcon(canvas('preview'), p.kind, p.dog);
    const fields = element('fields');
    const focus = fields.contains(document.activeElement) ? document.activeElement?.id : '';
    fields.replaceChildren();
    function update(patch: Partial<Piece>) { edit(replacePiece(level(), selected, patch)); }
    function value(key: 'x' | 'y' | 'width' | 'height' | 'radius', min: number, max: number) {
        const label = document.createElement('label');
        label.className = 'value';
        label.textContent = key[0].toUpperCase() + key.slice(1);
        const field = document.createElement('input');
        field.type = 'number';
        field.inputMode = 'decimal';
        field.id = 'piece-' + key;
        field.min = String(min);
        field.max = String(max);
        field.step = 'any';
        field.value = String(p[key]);
        field.onchange = () => {
            // Preserve the next field's focus when switching between dimensions.
            if (field.value && Number.isFinite(field.valueAsNumber)) {
                edit(replacePiece(level(), selected, { [key]: field.valueAsNumber }), selected, true);
            } else field.value = String(level().pieces[selected][key]);
        };
        label.append(field);
        fields.append(label);
    }
    function choice(name: string, options: [string, string][], current: string, run: (v: string) => void) {
        const label = document.createElement('label');
        label.textContent = name;
        const wrapper = document.createElement('span');
        wrapper.className = 'select';
        const select = document.createElement('select');
        select.id = 'piece-choice';
        for (const [id, text] of options) select.add(new Option(text, id));
        select.value = current;
        select.onchange = () => run(select.value);
        wrapper.append(select, icon('i-arrow'));
        label.append(wrapper);
        fields.append(label);
    }
    if (p.dog) {
        const available = DEFAULT_CONFIG.dogs.filter(d => d.id === p.dog || !level().pieces.some(q => q.dog === d.id));
        choice('Dog', available.map(d => [d.id, d.name]), p.dog, dog => update({ dog: dog as Piece['dog'] }));
    }
    if (p.kind === 'watch' || p.kind === 'nextWatch') {
        choice('Guard shift', [['watch', 'First'], ['nextWatch', 'Second']], p.kind, kind => update({ kind: kind as Kind }));
    }
    if (p.kind === 'trail' || p.kind === 'chase') {
        const route = level().pieces.filter(q => q.kind === p.kind);
        choice('Route order', route.map((_, i) => [String(i), 'Point ' + (i+1)]), String(route.indexOf(p)), index => {
            const pieces = level().pieces.slice();
            const target = pieces.indexOf(route[Number(index)]);
            pieces.splice(selected, 1);
            pieces.splice(target, 0, p);
            edit({ pieces }, target);
        });
    }
    value('x', 0, 1200);
    value('y', 0, 900);
    if (p.radius) value('radius', 30, 110);
    if (p.width) {
        const pen = p.kind === 'pen';
        value('width', pen ? 160 : 60, pen ? 450 : 1200);
        value('height', pen ? 160 : 60, pen ? 450 : 900);
    }
    const notes: Partial<Record<Kind, string>> = {
        pen: 'The gate faces the middle of the field.',
        watch: 'Leave a dog at each shield while another herds.',
        nextWatch: 'A second shift replaces the first once the flock clears the obstacles.',
        trail: 'Gold paw marks guide the lead dog. They are optional in play.',
        chase: 'The lost dog runs here when found. Add more points for a longer chase.'
    };
    setText('note', notes[p.kind] || '');
    if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
}

function display(draft: Level) {
    session = createLevelSession(draft);
    view.display(draft, session);
}

function refresh(keepFields = false) {
    const draft = level();
    display(draft);
    document.body.dataset.weather = draft.weather;
    input('name').value = draft.name;
    renameSize();
    input('goal').value = draft.goal;
    input('timid').checked = draft.timid;
    element('flock').hidden = draft.goal !== 'herd';
    element('reunion-note').hidden = draft.goal === 'herd';
    for (const b of buttons('[data-weather]')) press(b, b.dataset.weather === draft.weather);
    for (const b of buttons('[data-voice]')) press(b, b.dataset.voice === draft.sheepVoice);
    for (const key of ['seconds','clicks','dogs'] as const) input(key).value = String(draft.par[key]);
    button('undo').disabled = !workspace.canUndo;
    button('redo').disabled = !workspace.canRedo;
    const problems = issues(draft);
    button('issues').hidden = !problems.length;
    setText('issues', problems.length === 1 ? problems[0] : problems.length + ' things to fix before playtesting');
    element('saved').hidden = !!workspace.warning;
    element('warning').hidden = !workspace.warning;
    setText('warning', workspace.warning);
    catalog();
    if (keepFields) {
        for (const key of ['x','y','radius','width','height'] as const) {
            const value = draft.pieces[selected][key];
            if (value !== undefined) input('piece-' + key).value = String(value);
        }
    } else inspect();
    instruction();
    title();
}

function showIssues() { notice('Before you playtest', issues(level()).join('\n')); }
button('issues').onclick = showIssues;
input('name').oninput = renameSize;
input('name').onchange = () => edit({ name: input('name').value.trim() || level().name });
input('name').onkeydown = e => {
    if (e.key === 'Escape') { input('name').value = level().name; renameSize(); }
    if (e.key === 'Enter' || e.key === 'Escape') input('name').blur();
};
input('goal').onchange = () => {
    const goal = input('goal').value as Level['goal'];
    edit(changeGoal(level(), goal), -1);
    announce('Objective changed. Undo to restore the previous layout.');
};
input('timid').onchange = () => edit({ timid: input('timid').checked });
for (const b of buttons('[data-weather]')) b.onclick = () => edit({ weather: b.dataset.weather as Weather });
for (const b of buttons('[data-voice]')) b.onclick = () => edit({ sheepVoice: b.dataset.voice as Level['sheepVoice'] });
for (const key of ['seconds', 'clicks', 'dogs'] as const) {
    input(key).onchange = () => edit({ par: { ...level().par, [key]: input(key).valueAsNumber } });
}
for (const b of buttons('button[data-tool]')) b.onclick = () => choose(b.dataset.tool!);
button('undo').onclick = () => history();
button('redo').onclick = () => history(true);
button('zoom').onclick = button('fit').onclick = fit;
button('less').onclick = () => zoom(1/1.2);
button('more').onclick = () => zoom(1.2);
button('grid').onclick = () => { snap = !snap; press(button('grid'), snap); };
button('mobile-panel').onclick = () => {
    dialog('sheet').append(element('properties'));
    show('sheet');
    inspect();
};
dialog('sheet').addEventListener('close', () => element('side').append(element('properties')));
mobile.onchange = () => { if (!mobile.matches) dialog('sheet').close(); };
button('to-settings').onclick = () => { choose('select'); input('goal').focus(); };
button('close-panel').onclick = () => {
    if (dialog('sheet').open) dialog('sheet').close();
    else { choose('select'); field.focus(); }
};
button('remove').onclick = () => { dialog('sheet').close(); remove(); field.focus(); };

function openDraft(run: () => void) {
    protect(() => {
        run();
        dialog('library').close();
        choose('select');
        refresh();
        fit();
        field.focus();
        announce('Opened ' + level().name);
    });
}

function row(text: string, run: () => void) {
    const container = document.createElement('div');
    container.className = 'row';
    container.append(action(text, run));
    return container;
}

function library(templates: boolean) {
    press(button('drafts'), !templates);
    press(button('templates'), templates);
    setText('library-note', templates ? 'Open a copy to edit. Story progress stays separate.' :
        'Drafts save in this browser. Export a file to keep a copy.');
    const list = element('list');
    list.replaceChildren();
    list.scrollTop = 0;
    if (templates) {
        list.append(row('Clover Bend', () => openDraft(() => workspace.add(starterLevel()))));
        chapters.forEach((name, i) => list.append(row((i + 1) + ' · ' + name, () =>
            openDraft(() => workspace.add(levelFromChapter(i))))));
    } else {
        workspace.names.forEach((name, i) => {
            const item = row(name, () => openDraft(() => workspace.open(i)));
            if (i === workspace.active) {
                item.firstElementChild!.className = 'current';
                item.firstElementChild!.append(icon('i-check'));
            }
            const remove = action('', () => notice('Delete draft?', 'Remove “' + name + '” from this browser?', 'Delete', () => {
                workspace.remove(i);
                choose('select');
                refresh();
                library(false);
                button('drafts').focus();
            }));
            remove.className = 'danger';
            remove.setAttribute('aria-label', 'Delete ' + name);
            remove.append(icon('i-bin'));
            item.append(remove);
            list.append(item);
        });
    }
}
button('levels').onclick = () => { library(false); show('library'); };
button('drafts').onclick = () => library(false);
button('templates').onclick = () => library(true);
button('new').onclick = () => openDraft(() => workspace.add(blankLevel()));
button('duplicate').onclick = () => openDraft(() => workspace.add(level()));
button('import').onclick = () => input('file').click();
input('file').onchange = async () => {
    const file = input('file').files?.[0];
    input('file').value = '';
    if (!file) return;
    try {
        if (file.size > 256 * 1024) throw Error('Choose a level file smaller than 256 KB.');
        const data: unknown = JSON.parse(await file.text());
        openDraft(() => workspace.add(data));
    } catch (e) {
        notice('Import failed', e instanceof SyntaxError ? 'Choose a valid Herdle JSON file.' : (e as Error).message);
    }
};
button('export').onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(level(), null, 2)], { type: 'application/json' }));
    link.download = (level().name.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'herdle') + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    announce('Exported ' + level().name);
};
button('objects').onclick = () => {
    element('items').replaceChildren(...level().pieces.map((piece, index) => {
        const name = describe(piece) + ' · ' + piece.x + ', ' + piece.y;
        return row(name, () => {
            dialog('inventory').close();
            choose('select', undefined, index);
            field.focus();
        });
    }));
    if (!level().pieces.length) setText('items', 'No items on the pasture yet.');
    show('inventory');
};

function inside(p: Point) { return p.x >= 0 && p.x <= 1200 && p.y >= 0 && p.y <= 900; }
function relative(e: PointerEvent) {
    const rect = field.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function drop(kind: Kind, p: Point) {
    if (!inside(p)) return;
    protect(() => {
        const placed = place(level(), placement(level(), kind, position(p, snap)));
        workspace.edit(placed.level);
        choose('select', undefined, placed.index);
        refresh();
        field.focus({ preventScroll: true });
        announce(labels[kind] + ' placed.');
    });
}

interface Gesture {
    id: number;
    start: Point;
    last: Point;
    index: number;
    fromTile?: Kind;
    moved: boolean;
    pan: boolean;
    preview?: Level;
}
let drag: Gesture | undefined;
function begin(e: PointerEvent, fromTile?: Kind) {
    if (!e.isPrimary || drag || (e.button !== 0 && e.button !== 1)) return;
    if (playing && finishedAt !== undefined) return;
    const node = e.currentTarget as HTMLElement;
    node.setPointerCapture(e.pointerId);
    const p = relative(e);
    cursor = ghost = undefined;
    drag = {
        id: e.pointerId, start: p, last: p, moved: false, fromTile,
        index: fromTile || playing ? -1 : view.hit(p.x, p.y),
        pan: !playing && !fromTile && (tool === 'pan' || e.button === 1)
    };
}

function hover(kind: Kind, p: Point) {
    ghost = undefined;
    if (inside(p)) {
        try { ghost = placement(level(), kind, position(p, snap)); }
        catch { /* The drop or click explains why this item cannot be placed. */ }
    }
}

field.onpointerdown = e => begin(e);
field.onpointerleave = () => { if (!drag) ghost = undefined; };
window.addEventListener('pointermove', e => {
    const p = relative(e);
    const world = view.world(p.x, p.y);
    if (!drag) {
        if (e.target === field && brush) hover(brush, world);
        return;
    }
    if (e.pointerId !== drag.id || playing) return;
    if (!drag.moved && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) <= 5) return;
    drag.moved = true;
    if (drag.pan) {
        field.classList.add('dragging');
        view.pan(p.x - drag.last.x, p.y - drag.last.y);
    } else if (drag.fromTile || brush) {
        hover((drag.fromTile || brush)!, world);
    } else if (tool === 'select' && drag.index >= 0) {
        const piece = level().pieces[drag.index];
        const origin = view.world(drag.start.x, drag.start.y);
        const change = position({ x: piece.x + world.x - origin.x, y: piece.y + world.y - origin.y }, snap);
        drag.preview = replacePiece(level(), drag.index, change);
        selected = drag.index;
        field.classList.add('dragging');
        display(drag.preview);
    }
    drag.last = p;
});

function cancelDrag() {
    field.classList.remove('dragging');
    drag = undefined;
    ghost = undefined;
    if (!playing) refresh();
}
window.addEventListener('pointercancel', e => { if (e.pointerId === drag?.id) cancelDrag(); });
window.addEventListener('pointerup', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { index, pan, fromTile, moved, preview } = drag;
    drag = undefined;
    ghost = undefined;
    field.classList.remove('dragging');
    const p = relative(e);
    const world = view.world(p.x, p.y);
    if (playing) {
        if (!moved) orderAt(p);
        return;
    }
    if (pan) return;
    if (fromTile) {
        if (moved) {
            // Pointer capture also generates a click on the source tile.
            const tile = document.querySelector<HTMLButtonElement>('[data-piece="' + fromTile + '"]')!;
            const ignore = (event: MouseEvent) => event.stopImmediatePropagation();
            tile.addEventListener('click', ignore, { once: true, capture: true });
            setTimeout(() => tile.removeEventListener('click', ignore, true), 0);
            drop(fromTile, world);
        }
    } else if (brush) drop(brush, world);
    else if (tool === 'erase') remove(index);
    else if (preview) edit(preview, index);
    else choose('select', undefined, index);
});

function aim(key: string, fine: boolean) {
    const piece = level().pieces[selected];
    const base = piece ?? cursor ?? (playing ? team().find(d => d.selected)?.pos : undefined) ?? { x: 600, y: 450 };
    const step = !playing && snap ? 50 : fine ? 1 : piece ? 10 : 25;
    const dx = Number(key === 'ArrowRight') - Number(key === 'ArrowLeft');
    const dy = Number(key === 'ArrowDown') - Number(key === 'ArrowUp');
    const next = position({
        x: Math.max(0, Math.min(1200, base.x + step * dx)),
        y: Math.max(0, Math.min(900, base.y + step * dy))
    }, !playing && snap);
    if (tool === 'pan') view.pan(-dx * 30, -dy * 30);
    else if (piece) edit(replacePiece(level(), selected, next));
    else {
        cursor = next;
        if (brush) hover(brush, next);
    }
    announce(next.x + ', ' + next.y);
}

field.onkeydown = e => {
    if (finishedAt !== undefined || drag || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        aim(e.key, e.shiftKey);
    } else if (e.key === 'Enter' && !e.repeat) {
        const target = cursor ?? { x: 600, y: 450 };
        if (playing) move(target);
        else if (brush) drop(brush, target);
        else if (tool !== 'pan') {
            const p = view.screen(target);
            const index = view.hit(p.x, p.y);
            if (tool === 'erase') remove(index);
            else choose('select', undefined, index);
        }
    }
};

// Playtests always get a fresh session and never use the campaign save key.
const team = () => session.dogs.filter(d => !session.journey.lostDogs.includes(d));
const held = new Set<string>();
function pack() {
    element('pack').replaceChildren(...team().map(d => {
        const b = action(d.name, () => { d.selected = !d.selected; syncDogs(); });
        b.id = 'dog-' + d.id;
        b.title = d.name + ' (' + d.key.toUpperCase() + ')';
        const face = icon('dog');
        face.style.color = d.color;
        b.prepend(face);
        return b;
    }));
    syncDogs();
}
function syncDogs() {
    for (const d of team()) press(button('dog-' + d.id), d.selected);
}
function move(target: Point) {
    session.move(target.x, target.y);
    sound.voice(session.takeVoice());
    cursor = undefined;
}
function orderAt(p: Point) {
    const marker = view.markerAt(p.x, p.y);
    const dog = view.dogAt(p.x, p.y);
    if (marker) move(marker);
    else if (dog) { dog.selected = !dog.selected; syncDogs(); }
    else move(view.world(p.x, p.y));
}
function start() {
    if (issues(level()).length) return showIssues();
    if (drag) cancelDrag();
    choose('select');
    playing = true;
    held.clear();
    previous = finishedAt = undefined;
    document.body.classList.add('playing');
    setText('run-name', level().name);
    display(level());
    view.resize();
    fit();
    sound.stopCues();
    sound.prime();
    pack();
    title();
    audio();
    field.focus();
    advance(0);
}
function exit() {
    playing = false;
    previous = finishedAt = cursor = undefined;
    document.body.classList.remove('playing');
    audio();
    refresh();
    view.resize();
    fit();
    thumbnail();
    field.focus();
}
function pause() {
    if (finishedAt !== undefined) return;
    notice('Paused', level().name, 'Resume', () => field.focus());
    setText('cancel', 'Back to editor');
    const cancel = button('cancel');
    cancel.onclick = () => { dialog('notice').close(); exit(); };
    dialog('notice').addEventListener('close', () => {
        cancel.onclick = () => dialog('notice').close();
    }, { once: true });
}
function advance(seconds: number) {
    const { penned, clicks, elapsedTicks, scorecard } = session.step(seconds);
    sound.voice(session.takeVoice());
    const { journey } = session;
    const friends = journey.lostDogs.length;
    const progress = friends ? journey.arrived + ' / ' + friends : penned + ' / ' + session.sheep.length;
    setText('progress', progress + (friends ? ' found' : ' penned'));
    setText('count', String(clicks));
    setText('time', (elapsedTicks / 60).toFixed(1) + 's');
    const dogs = team().filter(d => d.selected);
    const hint = journey.feedback.startsWith('Deep water') ? 'Deep water! Go around the bank.' :
        !dogs.length ? 'Choose a dog to move' :
        !friends && penned === session.sheep.length && journey.feedback ? journey.feedback :
        journey.guards.some(g => !g) ? 'Leave a dog at each blue shield and guide the flock home' :
        friends ? (journey.guidePoint ? 'Follow the gold paw to find the lost dog' : 'Bring a dog to each heart') :
        'Move ' + dogs.map(d => d.name).join(' and ') + ' behind the sheep to guide them into the pen';
    setText('hint', hint);
    if (!scorecard) return;
    finishedAt = sceneTime;
    const { sheep, dogsUsed, parClicks, parDogs, parSeconds } = scorecard;
    setText('result-title', friends ? 'Together again!' : 'All safely home!');
    element('rating').replaceChildren(...[1, 2, 3].map(n => {
        const earned = n <= sheep;
        const sheepIcon = icon(earned ? 'golden-sheep' : 'sheep-slot');
        if (earned) sheepIcon.classList.add('earned');
        return sheepIcon;
    }));
    element('rating').setAttribute('role', 'img');
    element('rating').setAttribute('aria-label', sheep + ' out of 3 golden sheep');
    setText('report', 'Time ' + (elapsedTicks / 60).toFixed(2) + 's / ' + parSeconds + 's\nClicks ' + clicks + ' / ' +
        parClicks + '   ·   Dogs ' + dogsUsed + ' / ' + parDogs);
    setText('hint', 'Playtest complete');
}
button('play').onclick = button('retry').onclick = start;
button('edit').onclick = exit;
button('pause').onclick = pause;
button('done').onclick = () => { dialog('result').close(); exit(); };
button('again').onclick = () => { dialog('result').close(); start(); };
dialog('result').oncancel = exit;

window.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]') || e.altKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const key = e.key.toLowerCase();
    if (key === 'escape') {
        if (drag) cancelDrag();
        if (playing) exit();
        else { choose('select'); field.focus(); }
        return;
    }
    if (drag) return;
    if (e.metaKey || e.ctrlKey) {
        if (!playing && (key === 'z' || key === 'y')) {
            e.preventDefault();
            history(key === 'y' || e.shiftKey);
        }
        return;
    }
    if (playing) {
        if (key === 'p' && !e.repeat) pause();
        if (team().some(d => d.key === key)) {
            held.add(key);
            for (const d of team()) d.selected = held.has(d.key);
            syncDogs();
        }
        return;
    }
    if (key === 'delete' || key === 'backspace') { e.preventDefault(); remove(); }
    if (key === 'v') choose('select');
    if (key === 'h') choose('pan');
    if (key === 'e') choose('erase');
    if (key === 'g' && !e.repeat) button('grid').click();
    if (key === '=' || key === '+') zoom(1.2);
    if (key === '-') zoom(1/1.2);
    if (key === '0') fit();
});
window.addEventListener('keyup', e => held.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => { held.clear(); audio(); });
window.addEventListener('focus', audio);
document.addEventListener('visibilitychange', () => { previous = undefined; audio(); });

function frame(now: number) {
    const delta = previous === undefined ? 0 : Math.min(now - previous, 80);
    previous = now;
    if (!document.querySelector('dialog[open]')) {
        sceneTime += delta;
        if (playing && finishedAt === undefined) advance(delta / 1000);
        if (playing && finishedAt !== undefined && sceneTime - finishedAt > 950) show('result');
        const plop = view.draw(sceneTime, { play: playing, grid: snap, selected, cursor, ghost, finishedAt });
        if (plop && playing) sound.plop();
    }
    requestAnimationFrame(frame);
}

new ResizeObserver(() => { view.resize(); renameSize(); }).observe(field);
new ResizeObserver(thumbnail).observe(element('tiles'));
document.fonts.ready.then(renameSize);
refresh();
choose('select');
requestAnimationFrame(frame);
