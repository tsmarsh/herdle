import {
    blankLevel, createLevelSession, gateSides, hasLegacyPen, isPen, isSheep, issues, levelFromChapter, penLayout, starterLevel,
    type Kind, type Level, type Piece, type Point, type Weather
} from './level.js';
import { LevelView, drawFeatureIcon, drawIcon } from './level-view.js';
import { bounds, groups, members, resizeFeature, type Corner } from './boundaries.js';
import {
    changeGoal, labels, palette, place, placement, position, replacePiece, removeFeature,
    setMeasurement, transform, Workspace, type Measurement
} from './designer-workspace.js';
import { dogsNeeded, isPredator, predatorKinds, type PredatorKind } from './predators.js';
import { chapters } from './story.js';
import { DEFAULT_CONFIG } from './config.js';
import SoundEngine from './sound.js';
import { Joystick } from './joystick.js';
import { PackStick } from './pack-stick.js';
import { BrowserController, type PadAction } from './browser-controller.js';
import { bindDogButton } from './dog-button.js';
import { groundSteering } from './renderer.js';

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
const footer = document.querySelector('footer')!;
const joystick = new Joystick(footer, (x, y, retarget) => {
    const direction = groundSteering(x, y);
    if (!session.steer(direction.x, direction.y, retarget)) return;
    cursor = undefined;
    sound.voice(session.takeVoice());
}, () => session.stopSteering());
const packStick = new PackStick(footer, indices => {
    team().forEach((dog, i) => dog.selected = indices.includes(i));
    joystick.retarget();
    updatePack();
});

const controller = new BrowserController(joystick, packStick, () => {
    if (playing) view.resize();
});

function resetControls() {
    controller.reset();
    joystick.reset();
    packStick.reset();
}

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
    resetControls();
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

function remove(index = selected, trim = false) {
    const piece = level().pieces[index];
    if (!piece) return;
    const count = members(level().pieces, index).length;
    edit(removeFeature(level(), index, trim), -1);
    announce(trim && count > 1 ? 'One section erased.' : describe(piece, count) + ' removed.');
}

const joinedNames: Partial<Record<Kind, string>> = { rock: 'Rock wall', hedge: 'Hedge', water: 'Pond' };
const joiningHints: Partial<Record<Kind, string>> = {
    rock: 'Touching rocks join into a wall', hedge: 'Touching hedges join automatically',
    water: 'Touching water tiles form one pond'
};

function describe(p: Piece, count: number) {
    if (count > 1) return joinedNames[p.kind] + ' (' + count + ')';
    const dog = DEFAULT_CONFIG.dogs.find(d => d.id === p.dog);
    return labels[p.kind] + (dog ? ' · ' + dog.name : '');
}

function guardHint(kind: PredatorKind) {
    const n = dogsNeeded(kind);
    return 'Keep ' + n + (n === 1 ? ' dog' : ' dogs') + ' near the ' + kind + ' to hold it back.';
}

function instruction() {
    if (playing) return;
    const { pieces } = level();
    const piece = pieces[selected];
    let hint;
    const target = piece?.kind ?? brush;
    if (target && isPredator(target)) {
        hint = guardHint(target);
    } else if (piece?.kind === 'pen') {
        hint = mobile.matches ? 'Drag a corner to resize · Tap the sliders for gates' : 'Drag a corner to resize · Set gates in the pen panel';
    } else if (piece?.kind === 'blackSheep') {
        hint = pieces.some(p => p.split) ? 'Pen divided · Select the pen to change gates' : 'Select the pen and add a divider';
    } else if (piece) {
        const name = describe(piece, members(pieces, selected).length);
        hint = name + (piece.radius || piece.width ? ' · Drag a corner to resize' :
            mobile.matches ? ' selected · Tap the sliders to edit' : ' selected · Drag or use arrow keys to move');
    } else if (brush) {
        hint = isPen(brush) && pieces.some(p => p.kind === brush) ? 'Choose a new spot for the ' + labels[brush].toLowerCase() :
            joiningHints[brush] ?? 'Place ' + labels[brush].toLowerCase() + ' on the pasture';
    } else if (tool === 'erase') hint = 'Erase one item or trim a joined section';
    else if (tool === 'pan') hint = 'Drag to pan the pasture';
    else hint = mobile.matches ? 'Tap an item to place it, or drag to move it' :
        'Drag items onto the pasture or select one to edit';
    setText('hint', hint);
}

function choose(next: string, kind?: Kind, index = -1) {
    selected = index;
    tool = next;
    brush = kind;
    ghost = cursor = undefined;
    field.dataset.tool = tool;
    delete field.dataset.corner;
    for (const b of buttons('button[data-tool]')) press(b, b.dataset.tool === tool);
    for (const b of buttons('[data-piece]')) press(b, b.dataset.piece === brush);
    inspect();
    instruction();
}

function selectionIcon(pieces: Piece[], indices: number[]) {
    const preview = canvas('preview');
    if (!preview.clientWidth) return;
    const p = pieces[indices[0]];
    if (indices.length > 1) drawFeatureIcon(preview, indices.map(i => pieces[i]));
    else drawIcon(preview, p.kind, p);
}

function thumbnail() {
    for (const b of buttons('[data-piece]')) {
        drawIcon(b.querySelector('canvas')!, b.dataset.piece as Kind);
    }
    const { pieces } = level();
    if (pieces[selected]) selectionIcon(pieces, members(pieces, selected));
}

function catalog() {
    const tiles = element('tiles');
    if (tiles.dataset.goal === level().goal) return;
    tiles.dataset.goal = level().goal;
    const predators = element('predator-tiles');
    element('predators').hidden = level().goal !== 'herd';
    tiles.replaceChildren();
    predators.replaceChildren();
    for (const kind of palette(level().goal)) {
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
        if (isPredator(kind)) {
            const count = document.createElement('span');
            count.className = 'requirement';
            count.setAttribute('aria-hidden', 'true');
            count.append(icon('i-paw'), String(dogsNeeded(kind)));
            b.append(count);
            b.title = guardHint(kind);
            b.setAttribute('aria-description', b.title);
            predators.append(b);
        } else tiles.append(b);
    }
    thumbnail();
}

function arm(kind: Kind) {
    protect(() => {
        placement(level(), kind, { x: 600, y: 450 });
        choose('place', kind);
        field.focus({ preventScroll: true });
    });
}

const rounded = (n: number) => String(Math.round(n * 100) / 100);

function syncMeasurements(pieces: Piece[], indices: number[]) {
    const box = bounds(pieces, indices);
    const values = { ...box, radius: pieces[indices[0]].radius };
    for (const key of ['x', 'y', 'radius', 'width', 'height'] as const) {
        const node = input('piece-' + key);
        const value = values[key];
        if (node && value !== undefined) node.value = rounded(value);
    }
}

function inspect() {
    const p = level().pieces[selected];
    const indices = p ? members(level().pieces, selected) : [];
    const count = indices.length;
    const joined = count > 1;
    document.body.classList.toggle('selected', !!p);
    element('settings').hidden = !!p;
    element('inspector').hidden = !p;
    const heading = p ? describe(p, count) : 'Level settings';
    setText('heading', heading);
    if (dialog('sheet').open) title();
    button('mobile-panel').setAttribute('aria-label', p ? 'Edit ' + heading : heading);
    if (!p) return;
    selectionIcon(level().pieces, indices);
    const fields = element('fields');
    const focus = fields.contains(document.activeElement) ? document.activeElement?.id : '';
    fields.replaceChildren();
    function update(patch: Partial<Piece>) { edit(replacePiece(level(), selected, patch)); }
    function value(key: Measurement, min: number, max?: number) {
        const label = document.createElement('label');
        label.className = 'value';
        label.textContent = key[0].toUpperCase() + key.slice(1);
        const field = document.createElement('input');
        field.type = 'number';
        field.inputMode = 'decimal';
        field.id = 'piece-' + key;
        field.min = String(min);
        if (max !== undefined) field.max = String(max);
        field.step = 'any';
        field.onchange = () => {
            if (!field.value || !Number.isFinite(field.valueAsNumber)) {
                syncMeasurements(level().pieces, members(level().pieces, selected));
                return;
            }
            const next = setMeasurement(level(), selected, key, field.valueAsNumber);
            // Preserve the next input when tabbing between dimensions, unless
            // joining another section has changed the inspector's controls.
            edit(next, selected, members(next.pieces, selected).length === count);
        };
        label.append(field);
        fields.append(label);
    }
    function choice(name: string, options: [string, string][], current: string, run: (v: string) => void, id = 'piece-choice') {
        const label = document.createElement('label');
        label.textContent = name;
        const wrapper = document.createElement('span');
        wrapper.className = 'select';
        const select = document.createElement('select');
        select.id = id;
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
    if (isPredator(p.kind)) {
        choice('Predator', predatorKinds.map(kind => [kind, labels[kind]]), p.kind, kind => update({ kind: kind as PredatorKind }));
    }
    if (isSheep(p.kind)) {
        choice('Fleece', [['sheep', 'White'], ['blackSheep', 'Black']], p.kind, kind => update({ kind: kind as Kind }));
    }
    if (isPen(p.kind)) {
        // Number fields keep their DOM nodes while tabbing. Apply each
        // dropdown to the latest position and size, not the initial preview.
        const changePen = (change: (pen: Piece) => Piece) => {
            const pieces = level().pieces.slice();
            pieces[selected] = change(pieces[selected]);
            edit({ pieces });
        };
        choice('Divider', [['single', 'Single pen'], ['horizontal', 'Horizontal'], ['vertical', 'Vertical']],
            p.split ?? 'single', v => {
                changePen(current => penLayout(current, v === 'single' ? undefined : v as Piece['split']));
                announce(v === 'single' ? 'One gate for the flock.' : 'Two gates. Choose a side for each fleece.');
            }, 'pen-layout');
        const gate = (black: boolean) => {
            const key = black ? 'blackGateSide' : 'gateSide';
            const options: [string, string][] = gateSides(p.split, black).map(side => [side, side[0].toUpperCase() + side.slice(1)]);
            if (!p.split) options.unshift(['auto', 'Auto']);
            choice(!p.split ? 'Gate side' : black ? 'Black gate' : 'White gate', options, p[key] ?? 'auto', v => changePen(current => {
                const next = { ...current };
                if (v === 'auto') delete next.gateSide;
                else next[key] = v as Piece['gateSide'];
                return next;
            }), black ? 'black-gate' : 'white-gate');
        };
        gate(false);
        if (p.split) gate(true);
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
    if (p.radius && !joined) value('radius', 30, 110);
    if (p.width || joined) {
        const pen = isPen(p.kind);
        value('width', pen ? 160 : 60, pen ? 450 : p.radius ? undefined : 1200);
        value('height', pen ? 160 : 60, pen ? 450 : p.radius ? undefined : 900);
    }
    syncMeasurements(level().pieces, indices);
    setText('remove-label', joined ? 'Remove ' + (p.kind === 'rock' ? 'wall' : joinedNames[p.kind]!.toLowerCase()) : 'Remove');
    const notes: Partial<Record<Kind, string>> = {
        pen: p.split === 'horizontal' ? 'White sheep go above the divider and black sheep below.' :
            p.split ? 'White sheep go left of the divider and black sheep right.' :
                'Auto faces the gate toward the field. Add a divider to sort two fleeces.',
        blackSheep: 'Select the pen to change its divider and the gate for each fleece.',
        sheep: 'Adding the first black sheep divides the pen for sorting.',
        watch: 'Leave a dog at each shield while another herds.',
        nextWatch: 'A second shift replaces the first once the flock clears the obstacles.',
        trail: 'Gold paw marks guide the lead dog. They are optional in play.',
        chase: 'The lost dog runs here when found. Add more points for a longer chase.'
    };
    setText('note', joined ? (p.radius ? 'Width and height scale together. ' : '') +
        'Use the eraser to trim one section.' : isPredator(p.kind) ?
        guardHint(p.kind) + ' It follows the flock again if a guard leaves.' : notes[p.kind] || '');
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
        const indices = members(draft.pieces, selected);
        syncMeasurements(draft.pieces, indices);
        if (indices.length > 1 || draft.pieces[selected]?.kind === 'pen') selectionIcon(draft.pieces, indices);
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
    if (brush && !palette(goal).includes(brush)) choose('select');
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

function openDraft(run: () => void, converted = false) {
    protect(() => {
        run();
        dialog('library').close();
        choose('select');
        refresh();
        fit();
        field.focus();
        announce('Opened ' + level().name);
        if (converted) notice('One divided pen', 'The old pens now share the white pen’s footprint. Select the pen to change its divider and gates. Your original file is unchanged.');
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
        openDraft(() => workspace.add(data), hasLegacyPen(data));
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
    const { pieces } = level();
    element('items').replaceChildren(...groups(pieces).map(indices => {
        const index = indices[0];
        const { x, y } = bounds(pieces, indices);
        const name = describe(pieces[index], indices.length) + ' · ' + rounded(x) + ', ' + rounded(y);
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
        const count = members(level().pieces, placed.index).length;
        announce(count > 1 ? describe(placed.level.pieces[placed.index], count) + ' joined.' : labels[kind] + ' placed.');
    });
}

interface Gesture {
    id: number;
    start: Point;
    last: Point;
    index: number;
    indices: number[];
    corner?: Corner;
    fromTile?: Kind;
    moved: boolean;
    pan: boolean;
    preview?: Level;
}
let drag: Gesture | undefined;
function begin(e: PointerEvent, fromTile?: Kind) {
    if (!e.isPrimary || drag || (e.button !== 0 && e.button !== 1)) return;
    if (playing) resetControls();
    if (playing && finishedAt !== undefined) return;
    const node = e.currentTarget as HTMLElement;
    if (node === field) field.focus({ preventScroll: true });
    node.setPointerCapture(e.pointerId);
    const p = relative(e);
    cursor = ghost = undefined;
    const pan = !playing && !fromTile && (tool === 'pan' || e.button === 1);
    const corner = !fromTile && !pan ? grip(p) : undefined;
    const index = fromTile || playing || pan ? -1 : corner ? selected : view.hit(p.x, p.y);
    const indices = index >= 0 ? members(level().pieces, index) : [];
    drag = { id: e.pointerId, start: p, last: p, moved: false, fromTile, index, indices, pan, corner };
    if (corner) field.dataset.corner = corner;
}

function hover(kind: Kind, p: Point) {
    ghost = undefined;
    if (inside(p)) {
        try { ghost = placement(level(), kind, position(p, snap)); }
        catch { /* The drop or click explains why this item cannot be placed. */ }
    }
}

function grip(p: Point) {
    if (!playing && tool === 'select' && selected >= 0) return view.handleAt(selected, p.x, p.y);
}

field.onpointerdown = e => begin(e);
field.onpointerleave = () => {
    if (!drag) {
        ghost = undefined;
        delete field.dataset.corner;
    }
};
window.addEventListener('pointermove', e => {
    const p = relative(e);
    const world = view.world(p.x, p.y);
    if (!drag) {
        if (e.target === field && brush) hover(brush, world);
        const corner = e.target === field ? grip(p) : undefined;
        if (corner) field.dataset.corner = corner;
        else delete field.dataset.corner;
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
        if (selected !== drag.index) choose('select', undefined, drag.index);
        const origin = view.world(drag.start.x, drag.start.y);
        const delta = { x: world.x - origin.x, y: world.y - origin.y };
        drag.preview = transform(level(), drag.indices, delta, snap, drag.corner);
        field.classList.add('dragging');
        display(drag.preview);
        syncMeasurements(drag.preview.pieces, drag.indices);
        if (drag.corner) {
            const { width, height } = bounds(drag.preview.pieces, drag.indices);
            setText('hint', 'Size · ' + rounded(width) + ' × ' + rounded(height));
        }
    }
    drag.last = p;
});

function cancelDrag() {
    field.classList.remove('dragging');
    delete field.dataset.corner;
    drag = undefined;
    ghost = undefined;
    if (!playing) refresh();
}
for (const event of ['pointercancel', 'lostpointercapture'] as const) {
    window.addEventListener(event, e => { if (e.pointerId === drag?.id) cancelDrag(); });
}
window.addEventListener('pointerup', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { index, pan, fromTile, moved, preview } = drag;
    delete field.dataset.corner;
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
    else if (tool === 'erase') remove(index, true);
    else if (preview) edit(preview, index);
    else choose('select', undefined, index);
});

function aim(key: string, fine: boolean) {
    const piece = level().pieces[selected];
    const indices = piece ? members(level().pieces, selected) : [];
    const base = cursor ?? (playing ? team().find(d => d.selected)?.pos : undefined) ?? { x: 600, y: 450 };
    const step = !playing && snap ? 50 : fine ? 1 : piece ? 10 : 25;
    const dx = Number(key === 'ArrowRight') - Number(key === 'ArrowLeft');
    const dy = Number(key === 'ArrowDown') - Number(key === 'ArrowUp');
    if (tool === 'pan') {
        view.pan(-dx * 30, -dy * 30);
        return;
    }
    if (piece) {
        edit(transform(level(), indices, { x: dx * step, y: dy * step }, snap));
        const { x, y } = bounds(level().pieces, members(level().pieces, selected));
        announce(rounded(x) + ', ' + rounded(y));
        return;
    }
    cursor = position({
        x: Math.max(0, Math.min(1200, base.x + step * dx)),
        y: Math.max(0, Math.min(900, base.y + step * dy))
    }, !playing && snap);
    if (brush) hover(brush, cursor);
    announce(cursor.x + ', ' + cursor.y);
}

field.onkeydown = e => {
    if (finishedAt !== undefined || drag || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        aim(e.key, e.shiftKey);
    } else if (!playing && selected >= 0 && (e.key === '[' || e.key === ']')) {
        const indices = members(level().pieces, selected);
        const { width, height } = bounds(level().pieces, indices);
        if (!width) return;
        e.preventDefault();
        const step = (e.key === ']' ? 1 : -1) * (snap ? 50 : 10);
        edit(resizeFeature(level(), indices, 'center', { x: width + step, y: height + step }, false));
        const size = bounds(level().pieces, members(level().pieces, selected));
        announce('Size ' + rounded(size.width) + ' by ' + rounded(size.height));
    } else if (e.key === 'Enter' && !e.repeat) {
        const target = cursor ?? { x: 600, y: 450 };
        if (playing) move(target);
        else if (brush) drop(brush, target);
        else if (tool !== 'pan') {
            const p = view.screen(target);
            const index = view.hit(p.x, p.y);
            if (tool === 'erase') remove(index, true);
            else choose('select', undefined, index);
        }
    }
};

// Playtests always get a fresh session and never use the campaign save key.
const team = () => session.dogs.filter(d => !session.journey.lostDogs.includes(d));
const held = new Set<string>();
function pack() {
    const dogs = team();
    packStick.setTeam(dogs);
    packStick.setEnabled(true);
    element('pack').replaceChildren(...dogs.map(d => {
        const b = document.createElement('button');
        b.textContent = d.name;
        bindDogButton(b, () => { d.selected = !d.selected; syncDogs(); });
        b.id = 'dog-' + d.id;
        b.title = d.name + ' (' + d.key.toUpperCase() + ')';
        const face = icon('dog');
        face.style.color = d.color;
        b.prepend(face);
        return b;
    }));
    updatePack();
}
function syncDogs() {
    resetControls();
    updatePack();
}
function updatePack() {
    packStick.sync();
    for (const d of team()) press(button('dog-' + d.id), d.selected);
}
function move(target: Point) {
    resetControls();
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
    resetControls();
    if (drag) cancelDrag();
    choose('select');
    playing = true;
    held.clear();
    previous = finishedAt = undefined;
    document.body.classList.add('playing');
    joystick.setEnabled(true);
    setText('run-name', level().name);
    display(level());
    pack();
    view.resize();
    fit();
    sound.stopCues();
    sound.prime();
    title();
    audio();
    field.focus();
    advance(0);
}
function exit() {
    controller.reset();
    joystick.setEnabled(false);
    packStick.setEnabled(false);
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
    const help = controller.active ? '\nLeft stick to steer. Press Menu to resume or B / ○ to edit.' : '';
    notice('Paused', level().name + help + (packStick.visible ? '\n' + packStick.help : ''), 'Resume', () => field.focus());
    setText('cancel', 'Back to editor');
    const cancel = button('cancel');
    cancel.onclick = () => { dialog('notice').close(); exit(); };
    dialog('notice').addEventListener('close', () => {
        cancel.onclick = () => dialog('notice').close();
    }, { once: true });
}
function advance(seconds: number) {
    const { penned, clicks, elapsedTicks, dogsUsed, silver = false, scorecard } = session.step(seconds);
    sound.voice(session.takeVoice());
    const { journey } = session;
    const friends = journey.lostDogs.length;
    const progress = friends ? journey.arrived + ' / ' + friends : penned + ' / ' + session.sheep.length;
    setText('progress', progress + (friends ? ' found' : ' penned'));
    if (element('click-count').hidden !== silver) {
        element('click-count').hidden = silver;
        element('silver-run').hidden = !silver;
        announce(silver ? 'Silver sheep. Finish and meet the time and dog targets.' : 'Gold targets restored.');
    }
    setText('count', String(clicks));
    setText('time', (elapsedTicks / 60).toFixed(1) + 's');
    const dogs = team().filter(d => d.selected);
    const hint = journey.feedback.startsWith('Deep water') ? 'Deep water! Go around the bank.' :
        (journey.predators.length || journey.blackPen) && journey.feedback ? journey.feedback :
        !dogs.length ? 'Choose a dog to move' :
        journey.blackPen ? 'Separate the flock. Guide each sheep to the gate with the matching fleece.' :
        controller.active && !dogsUsed ? (packStick.visible ? 'Choose dogs with the right stick. ' : '') + 'Steer with the left stick.' :
        packStick.visible && !dogsUsed ? 'Choose dogs on the right. Steer on the left or tap the field.' :
        joystick.visible && !dogsUsed ? 'Drag the stick to steer or tap the field to send a dog' :
        !friends && penned === session.sheep.length && journey.feedback ? journey.feedback :
        journey.guards.some(g => !g) ? 'Leave a dog at each blue shield and guide the flock home' :
        friends ? (journey.guidePoint ? 'Follow the gold paw to find the lost dog' : 'Bring a dog to each heart') :
        'Move ' + dogs.map(d => d.name).join(' and ') + ' behind the sheep to guide them into the pen';
    setText('hint', hint);
    if (!scorecard) return;
    controller.reset();
    joystick.setEnabled(false);
    packStick.setEnabled(false);
    finishedAt = sceneTime;
    const { sheep, parClicks, parDogs, parSeconds } = scorecard;
    const medal = silver ? 'silver' : 'golden';
    setText('result-title', friends ? 'Together again!' : 'All safely home!');
    element('rating').replaceChildren(...[1, 2, 3].map(n => {
        const earned = n <= sheep;
        const sheepIcon = icon(earned ? medal + '-sheep' : 'sheep-slot');
        if (earned) sheepIcon.classList.add('earned');
        return sheepIcon;
    }));
    element('rating').setAttribute('role', 'img');
    element('rating').setAttribute('aria-label', sheep + ' out of 3 ' + medal + ' sheep');
    const clickReport = silver ? '' : 'Clicks ' + clicks + ' / ' + parClicks + '   ·   ';
    setText('report', 'Time ' + (elapsedTicks / 60).toFixed(2) + 's / ' + parSeconds + 's\n' +
        clickReport + 'Dogs ' + dogsUsed + ' / ' + parDogs);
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
        if (drag && !playing) { cancelDrag(); return; }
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

function gamepadAction(action: PadAction) {
    const modal = document.querySelector('dialog[open]');
    if (!playing) {
        if (!modal && !drag && action === 'confirm' && !document.activeElement?.matches('input, select, textarea, [contenteditable]')) start();
    } else if (modal?.id === 'result') {
        if (action === 'confirm') button('again').click();
        if (action === 'back') button('done').click();
    } else if (modal?.id === 'notice') {
        if (action === 'confirm' || action === 'pause') button('confirm').click();
        if (action === 'back') button('cancel').click();
    } else if (!modal) {
        if (action === 'pause') pause();
        if (action === 'back') exit();
    }
}

function frame(now: number) {
    const delta = previous === undefined ? 0 : Math.min(now - previous, 80);
    previous = now;
    const inField = playing && finishedAt === undefined && !document.querySelector('dialog[open]');
    const action = controller.poll(delta / 1000, inField);
    if (action) gamepadAction(action);
    if (!document.querySelector('dialog[open]')) {
        sceneTime += delta;
        if (playing && finishedAt === undefined) advance(delta / 1000);
        if (playing && finishedAt !== undefined && sceneTime - finishedAt > 950) show('result');
        const selection = drag?.preview ? drag.indices : undefined;
        const plop = view.draw(sceneTime, { play: playing, grid: snap, selected, selection, cursor, ghost, finishedAt });
        if (plop && playing) sound.plop();
    }
    requestAnimationFrame(frame);
}

new ResizeObserver(() => { view.resize(); renameSize(); }).observe(field);
new ResizeObserver(thumbnail).observe(element('palette'));
document.fonts.ready.then(renameSize);
refresh();
choose('select');
if (workspace.converted) {
    notice('One divided pen', 'Drafts with two pens now use the white pen’s footprint. Select the pen to change its divider and gates. ' +
        (workspace.warning ? 'Your old drafts are untouched. Export to keep your edits.' : 'A backup of the original drafts is saved in this browser.'));
}
requestAnimationFrame(frame);
