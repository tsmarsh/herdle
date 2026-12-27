import { predatorKinds } from './predators.js';
import { bounds, corners, members, moveFeature, resizeFeature, type Corner } from './boundaries.js';
import { type Level, type Piece, type Point, type Kind, clampPiece, isPen, makePiece, parseLevel, starterLevel } from './level.js';

export const draftKey = 'herdle-designer-v1';
export const labels: Record<Kind, string> = {
    coyote: 'Coyote', wolf: 'Wolf', bear: 'Bear',
    blackSheep: 'Black sheep', blackPen: 'Black pen',
    dog: 'Dog', sheep: 'White sheep', pen: 'White pen', tree: 'Tree', rock: 'Rock', hedge: 'Hedge',
    water: 'Water', watch: 'Guard', nextWatch: 'Next guard', friend: 'Lost dog', trail: 'Trail', chase: 'Chase'
};

export function palette(goal: Level['goal']): Kind[] {
    const terrain: Kind[] = ['tree', 'rock', 'hedge', 'water'];
    return goal === 'herd'
        ? ['sheep', 'pen', 'blackSheep', 'blackPen', 'dog', 'watch', ...terrain, ...predatorKinds]
        : ['dog', 'friend', 'trail', ...terrain, 'chase'];
}

export function changeGoal(level: Level, goal: Level['goal']): Level {
    if (level.goal === goal) return level;
    const pieces = level.pieces.filter(p => ['dog', 'tree', 'rock', 'hedge', 'water'].includes(p.kind));
    const result = { ...level, goal, pieces, timid: false };
    if (goal === 'herd') {
        pieces.push(makePiece('sheep', 550, 450, result), makePiece('pen', 995, 450, result));
    } else if (pieces.filter(p => p.dog).length === 4) {
        const last = pieces.filter(p => p.dog).pop()!;
        pieces[pieces.indexOf(last)] = { ...last, kind: 'friend' };
    } else {
        pieces.push(makePiece('friend', 950, 450, result));
    }
    return result;
}

export function position({x, y}: Point, snap: boolean): Point {
    const step = snap ? 50 : 1;
    return { x: Math.round(x / step) * step, y: Math.round(y / step) * step };
}

export function replacePiece(level: Level, index: number, change: Partial<Piece>): Level {
    const pieces = level.pieces.slice();
    pieces[index] = clampPiece({ ...pieces[index], ...change });
    return { ...level, pieces };
}

// A gesture always starts from the saved geometry. A wall that brushes
// another during a drag only joins it if they still meet on release.
export function transform(level: Level, indices: number[], delta: Point, snap: boolean, corner?: Corner): Level {
    const box = bounds(level.pieces, indices);
    const start = corner ? corners(box)[corner] : box;
    const target = { x: start.x + delta.x, y: start.y + delta.y };
    if (corner) return resizeFeature(level, indices, corner, target, snap);
    // Without the grid, round the displacement. A horizontal nudge must
    // preserve a fractional vertical centre left by an earlier resize.
    return moveFeature(level, indices, snap ? position(target, true) :
        { x: start.x + Math.round(delta.x), y: start.y + Math.round(delta.y) });
}

export type Measurement = 'x' | 'y' | 'width' | 'height' | 'radius';

export function setMeasurement(level: Level, index: number, key: Measurement, value: number): Level {
    const indices = members(level.pieces, index);
    const box = bounds(level.pieces, indices);
    if (key === 'x' || key === 'y') return moveFeature(level, indices, { x: box.x, y: box.y, [key]: value });
    const size = key === 'radius' ? { x: value * 2, y: value * 2 } :
        { x: key === 'width' ? value : box.width, y: key === 'height' ? value : box.height };
    return resizeFeature(level, indices, 'center', size, false);
}

// Erase cuts out a single segment. Delete acts on the whole selection.
export function removeFeature(level: Level, index: number, trim = false): Level {
    const removed = new Set(trim ? [index] : members(level.pieces, index));
    return { ...level, pieces: level.pieces.filter((_, i) => !removed.has(i)) };
}

// A pen is unique per fleece. Moving one keeps its size and the other pen.
export function placement(level: Level, kind: Kind, at: Point): Piece {
    const pen = isPen(kind) && level.pieces.find(p => p.kind === kind);
    return pen ? clampPiece({ ...pen, ...at }) : makePiece(kind, at.x, at.y, level);
}

export function place(level: Level, piece: Piece): { level: Level; index: number } {
    const pieces = level.pieces.slice();
    const pen = isPen(piece.kind) ? pieces.findIndex(p => p.kind === piece.kind) : -1;
    const index = pen < 0 ? pieces.length : pen;
    pieces[index] = piece;
    return { level: { ...level, pieces }, index };
}

function distinct(name: string, others: Level[]): string {
    let candidate = name.trim() || 'Untitled pasture';
    for (let i = 2; others.some(draft => draft.name === candidate); i++) {
        const suffix = ' (' + i + ')';
        candidate = name.slice(0, 80 - suffix.length).trim() + suffix;
    }
    return candidate;
}

type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;
export class Workspace {
    private drafts: Level[] = [parseLevel(starterLevel())];
    private current = 0;
    private past: Level[] = [];
    private future: Level[] = [];
    private lastSave: string | null = null;
    private blocked = false;
    warning = '';

    // Fetching localStorage itself can throw, for example in a sandboxed frame.
    constructor(private storage: () => StorageAccess = () => localStorage) {
        try {
            const raw = this.storage().getItem(draftKey);
            if (raw !== null) {
                const { drafts, current } = JSON.parse(raw);
                if (!Array.isArray(drafts) || !Number.isInteger(current) || !drafts[current]) throw Error();
                this.drafts = drafts.map(parseLevel);
                this.current = current;
                this.lastSave = raw;
            } else this.save();
        } catch {
            this.blocked = true;
            this.warning = 'Local drafts unavailable. Export to keep your edits.';
        }
    }

    get level() { return this.drafts[this.current]; }
    get names() { return this.drafts.map(draft => draft.name); }
    get active() { return this.current; }
    get canUndo() { return this.past.length > 0; }
    get canRedo() { return this.future.length > 0; }

    private save() {
        if (this.blocked) return;
        try {
            const storage = this.storage();
            if (storage.getItem(draftKey) !== this.lastSave) {
                this.blocked = true;
                this.warning = 'Drafts changed in another tab. Export your edits before reloading.';
                return;
            }
            const data = JSON.stringify({ drafts: this.drafts, current: this.current });
            storage.setItem(draftKey, data);
            this.lastSave = data;
            this.warning = '';
        } catch {
            this.warning = 'Unable to save locally. Export to keep your edits.';
        }
    }

    edit(level: Level) {
        const others = this.drafts.filter((_, i) => i !== this.current);
        const next = parseLevel({ ...level, name: distinct(level.name, others) });
        if (JSON.stringify(next) === JSON.stringify(this.level)) return;
        this.past.push(this.level);
        if (this.past.length > 80) this.past.shift();
        this.future = [];
        this.drafts[this.current] = next;
        this.save();
    }

    history(redo: boolean) {
        const next = (redo ? this.future : this.past).pop();
        if (!next) return;
        (redo ? this.past : this.future).push(this.level);
        this.drafts[this.current] = next;
        this.save();
    }

    open(index: number) {
        if (!this.drafts[index]) throw Error('Draft unavailable.');
        if (index !== this.current) {
            this.past = [];
            this.future = [];
        }
        this.current = index;
        this.save();
    }

    add(raw: unknown) {
        const level = parseLevel(raw);
        this.drafts.push({ ...level, name: distinct(level.name, this.drafts) });
        this.open(this.drafts.length - 1);
    }

    remove(index: number) {
        if (!this.drafts[index]) return;
        this.drafts.splice(index, 1);
        if (!this.drafts.length) this.drafts.push(parseLevel(starterLevel()));
        if (index === this.current) {
            this.past = [];
            this.future = [];
        }
        if (index < this.current || !this.drafts[this.current]) this.current--;
        this.save();
    }
}
