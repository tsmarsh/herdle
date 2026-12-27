import { DEFAULT_CONFIG } from './config.js';
import { type GateSide, Obstacle, Pen, splitPen } from './entities.js';
import { dogsNeeded, isPredator, predatorKinds } from './predators.js';
import { chapterPar, Par } from './score.js';
import { createLessonSession, createSession } from './session.js';
import { chapters, lessons, Weather, weatherForChapter } from './story.js';
import Vector from './vector.js';

export type { Weather } from './story.js';

const dogs = ['ace', 'shep', 'duke', 'fido'] as const;
const kinds = ['dog', 'sheep', 'pen', 'blackSheep', 'tree', 'rock', 'hedge', 'water', 'watch', 'friend', 'trail', 'chase', 'nextWatch', ...predatorKinds] as const;
const dividers = ['horizontal', 'vertical'] as const;
type Divider = typeof dividers[number];
export type DogId = typeof dogs[number];
export type Kind = typeof kinds[number];
export function isPen(kind: Kind) { return kind === 'pen'; }
export function isSheep(kind: Kind) { return kind === 'sheep' || kind === 'blackSheep'; }
export interface Point { x: number; y: number }
export interface Piece extends Point {
    kind: Kind;
    dog?: DogId;
    radius?: number;
    width?: number;
    height?: number;
    split?: Divider;
    gateSide?: GateSide;
    blackGateSide?: GateSide;
}
export interface Level {
    version: 1;
    name: string;
    goal: 'herd' | 'reunion';
    weather: Weather;
    timid: boolean;
    sheepVoice: 'ewe' | 'lamb';
    par: Par;
    pieces: Piece[];
}

export function blankLevel(): Level {
    return {
        version: 1, name: 'Untitled pasture', goal: 'herd', weather: 'clear', timid: false, sheepVoice: 'lamb',
        par: { seconds: 10, clicks: 3, dogs: 1 },
        pieces: [
            { kind: 'dog', dog: 'ace', x: 235, y: 450 },
            { kind: 'sheep', x: 475, y: 450 },
            { kind: 'pen', x: 995, y: 450, width: 290, height: 300 }
        ]
    };
}

export function starterLevel(): Level {
    return {
        ...blankLevel(), name: 'Clover Bend', sheepVoice: 'ewe',
        par: { seconds: 30, clicks: 8, dogs: 2 },
        pieces: [
            { kind: 'dog', dog: 'ace', x: 240, y: 450 },
            { kind: 'dog', dog: 'shep', x: 145, y: 575 },
            { kind: 'sheep', x: 570, y: 450 },
            { kind: 'sheep', x: 640, y: 400 },
            { kind: 'sheep', x: 650, y: 505 },
            { kind: 'pen', x: 995, y: 450, width: 290, height: 300 },
            { kind: 'water', x: 455, y: 120, width: 165, height: 240 },
            { kind: 'tree', x: 250, y: 170, radius: 66 },
            { kind: 'tree', x: 135, y: 235, radius: 53 },
            { kind: 'rock', x: 325, y: 275, radius: 39 },
            { kind: 'rock', x: 620, y: 190, radius: 51 },
            { kind: 'tree', x: 765, y: 720, radius: 72 },
            { kind: 'tree', x: 900, y: 775, radius: 54 },
            { kind: 'rock', x: 640, y: 780, radius: 43 }
        ]
    };
}

export function levelFromChapter(index: number): Level {
    const { field, dogs, journey } = createSession(index);
    const lesson = lessons[index];
    const pieces: Piece[] = dogs.map(({ id, pos }, i) => ({
        kind: i < lesson.team ? 'dog' : 'friend', dog: id as DogId, ...pos
    }));
    function rectangle(kind: Kind, {x, y, width, height}: Point & {width: number; height: number}) {
        pieces.push({ kind, x: x + width / 2, y: y + height / 2, width, height });
    }
    if (!journey.lostDogs.length) {
        const { pen, blackPen } = field;
        const across = blackPen && pen.x === blackPen.x;
        const width = blackPen && !across ? pen.width * 2 : pen.width;
        const height = across ? pen.height * 2 : pen.height;
        const piece: Piece = { kind: 'pen', x: pen.x + width/2, y: pen.y + height/2, width, height };
        if (blackPen || pen.gateSide !== (piece.x < 600 ? 'right' : 'left')) piece.gateSide = pen.gateSide;
        if (blackPen) {
            piece.split = across ? 'horizontal' : 'vertical';
            piece.blackGateSide = blackPen.gateSide;
        }
        pieces.push(piece);
    }
    for (const bank of field.water) rectangle('water', bank);
    const terrain = index === 2 ? 'hedge' : index === 3 ? 'tree' : 'rock';
    for (const {pos, radius} of field.obstacles) pieces.push({ kind: terrain, ...pos, radius });
    function add(kind: Kind, points: Point[] = []) {
        for (const {x, y} of points) pieces.push({ kind, x, y });
    }
    add('sheep', field.sheepSpawns);
    add('blackSheep', lesson.blackFlock);
    for (const visitor of lesson.predators ?? []) pieces.push({ ...visitor });
    add('trail', lesson.trail);
    add('chase', lesson.chase);
    add('watch', lesson.watches);
    add('nextWatch', lesson.nextWatch);
    return {
        version: 1, name: chapters[index], goal: lesson.friends ? 'reunion' : 'herd',
        weather: weatherForChapter(index), timid: !!lesson.timid, sheepVoice: lesson.sheepVoice ?? 'ewe',
        par: chapterPar(index), pieces
    };
}

function terrain({kind}: Piece) { return kind === 'tree' || kind === 'rock' || kind === 'hedge'; }
function subset(level: Level, kind: Kind) { return level.pieces.filter(p => p.kind === kind); }
function predatorsOf(level: Level) {
    return level.pieces.flatMap(({ kind, x, y }) => isPredator(kind) ? [{ kind, x, y }] : []);
}
function clamp(n: number, low: number, high: number) { return Math.min(high, Math.max(low, n)); }

export function clampPiece(piece: Piece): Piece {
    const p = { ...piece };
    // Sheep keep a wider margin against the perimeter. Trees in the orchard
    // intentionally extend slightly past the fence.
    let dx = isSheep(p.kind) ? 32 : 12, dy = dx;
    const pen = isPen(p.kind);
    if (pen || p.kind === 'water') {
        p.width = clamp(p.width ?? (pen ? 290 : 160), pen ? 160 : 60, pen ? 450 : 1200);
        p.height = clamp(p.height ?? (pen ? 300 : 200), pen ? 160 : 60, pen ? 450 : 900);
        dx = p.width / 2;
        dy = p.height / 2;
    } else if (terrain(p)) {
        p.radius = clamp(p.radius ?? 58, 30, 110);
        dx = dy = p.radius / 2;
    }
    p.x = clamp(p.x, dx, 1200 - dx);
    p.y = clamp(p.y, dy, 900 - dy);
    return p;
}

export function makePiece(kind: Kind, x: number, y: number, level: Level): Piece {
    const piece: Piece = { kind, x, y };
    if (kind === 'dog' || kind === 'friend') {
        piece.dog = dogs.find(id => !level.pieces.some(p => p.dog === id));
        if (!piece.dog) throw new Error('All four dogs are already on the field.');
    }
    const placed = clampPiece(piece);
    return isPen(kind) && subset(level, 'blackSheep').length ? penLayout(placed, 'horizontal') : placed;
}

function rectangle(p: Piece) {
    const width = p.width!, height = p.height!;
    return { x: p.x - width / 2, y: p.y - height / 2, width, height };
}

export function gateSides(split?: Divider, black = false): GateSide[] {
    const sides: GateSide[] = ['left', 'right', 'top', 'bottom'];
    if (!split) return sides;
    const divider = split === 'horizontal' ? (black ? 'top' : 'bottom') : (black ? 'left' : 'right');
    return sides.filter(side => side !== divider);
}

// The pen has a single footprint in a level file. Only the simulation and
// painter work with its two halves. Keep any gate that still fits the layout.
export function penLayout(piece: Piece, split?: Divider): Piece {
    const p = { ...piece };
    if (!split) {
        delete p.split;
        delete p.blackGateSide;
        return p;
    }
    p.split = split;
    const towardField = split === 'horizontal' ? (p.x < 600 ? 'right' : 'left') : (p.y < 450 ? 'bottom' : 'top');
    if (!p.gateSide || !gateSides(split).includes(p.gateSide)) p.gateSide = towardField;
    if (!p.blackGateSide || !gateSides(split, true).includes(p.blackGateSide)) p.blackGateSide = towardField;
    return p;
}

export function enclosures(p: Piece): { pen: Pen; blackPen?: Pen } {
    const { x, y, width, height } = rectangle(p);
    if (p.split) return splitPen(x, y, width, height, p.split, p.gateSide!, p.blackGateSide!);
    return { pen: new Pen(x, y, width, height, p.gateSide) };
}

// Keep joins stable through fractional resizing and JSON round trips.
const epsilon = 1e-8;

export function boundariesTouch(a: Piece, b: Piece) {
    if (a.kind !== b.kind) return false;
    const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
    if (a.kind === 'water') {
        return dx <= (a.width! + b.width!) / 2 + epsilon && dy <= (a.height! + b.height!) / 2 + epsilon;
    }
    if (a.kind !== 'rock' && a.kind !== 'hedge') return false;
    // Hedges have square tops, so staggered blocks can share part of a side.
    const distance = a.kind === 'hedge' ? Math.max(dx, dy) : Math.hypot(dx, dy);
    return distance <= a.radius! + b.radius! + epsilon;
}

// Each hedge block has a square footprint but a circular collider. Where
// corners meet, step towards the shared point along the line of centres.
// An inset circle with a fifth of the previous radius overlaps its parent
// even on a 45° diagonal and stays inside the same square. Two steps at
// most leave less space than the radius of the smallest animal.
function collisionObstacles(level: Level) {
    const obstacles = level.pieces.filter(terrain).map(p => new Obstacle(p.x, p.y, p.radius!));
    const hedges = subset(level, 'hedge');
    for (const [i, a] of hedges.entries()) {
        for (let j = 0; j < i; j++) {
            const b = hedges[j];
            if (!boundariesTouch(a, b)) continue;
            const total = a.radius! + b.radius!;
            const gap = distance(a, b) - total;
            if (gap <= 8) continue;
            const x = a.x + (b.x - a.x) * a.radius! / total;
            const y = a.y + (b.y - a.y) * a.radius! / total;
            let fraction = 1;
            while (gap * fraction > 8) {
                fraction /= 5;
                for (const p of [a, b]) {
                    obstacles.push(new Obstacle(x + (p.x - x) * fraction, y + (p.y - y) * fraction, p.radius! * fraction));
                }
            }
        }
    }
    return obstacles;
}

export function createLevelSession(level: Level) {
    const of = (kind: Kind) => subset(level, kind);
    const points = (kind: Kind) => of(kind).map(p => new Vector(p.x, p.y));
    const team = of('dog');
    const friends = of('friend');
    const starts = [...team, ...friends].map(({dog, x, y}) => ({
        config: DEFAULT_CONFIG.dogs.find(d => d.id === dog)!, x, y
    }));
    const obstacles = collisionObstacles(level);
    const water = of('water').map(rectangle);
    // The flock engine takes a pen even while the author is moving a gate or
    // building a reunion. Keep the unused rails clear of the entire field.
    const piece = of('pen')[0];
    const { pen, blackPen } = piece && level.goal === 'herd' ?
        enclosures(piece) : { pen: new Pen(-3000, -3000, 290, 300), blackPen: undefined };
    const field = { pen, blackPen, obstacles, water, sheepSpawns: points('sheep') };
    return createLessonSession({
        starts, field, par: { ...level.par },
        lesson: {
            predators: predatorsOf(level),
            blackPen, blackFlock: points('blackSheep'),
            team: team.length, weather: level.weather, sheepVoice: level.sheepVoice, timid: level.timid,
            friends: friends.length ? points('friend') : undefined, water,
            trail: points('trail'), chase: points('chase'), watches: points('watch'),
            nextWatch: of('nextWatch').length ? points('nextWatch') : undefined
        }
    });
}

export type LevelSession = ReturnType<typeof createLevelSession>;

// Files are data, never a source of animal settings, URLs or executable rules.
// Read only the versioned keys and return fresh objects, including for drafts.
function record(value: unknown, label: string): Record<string, unknown> {
    if (typeof value !== 'object' || !value || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) {
        throw new Error('Invalid ' + label + '.');
    }
    return value as Record<string, unknown>;
}

function keys(obj: Record<string, unknown>, expected: string[]) {
    if (Object.keys(obj).length !== expected.length || expected.some(k => !Object.hasOwn(obj, k))) {
        throw new Error('Unexpected or missing level fields.');
    }
}

function choice<T extends string>(value: unknown, options: readonly T[], label: string): T {
    if (!options.includes(value as T)) throw new Error('Unknown ' + label + '.');
    return value as T;
}

function number(value: unknown): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Invalid position or size.');
    return value;
}

function parsePiece(raw: unknown): Piece {
    const value = record(raw, 'piece');
    const kind = choice(value.kind, kinds, 'piece');
    const piece: Piece = { kind, x: number(value.x), y: number(value.y) };
    if (kind === 'dog' || kind === 'friend') piece.dog = choice(value.dog, dogs, 'dog');
    if (terrain(piece)) piece.radius = number(value.radius);
    if (isPen(kind) || kind === 'water') {
        piece.width = number(value.width);
        piece.height = number(value.height);
    }
    if (isPen(kind)) {
        if ('split' in value) {
            piece.split = choice(value.split, dividers, 'divider direction');
            piece.blackGateSide = choice(value.blackGateSide, gateSides(), 'black gate side');
        }
        if (piece.split || 'gateSide' in value) {
            piece.gateSide = choice(value.gateSide, gateSides(), 'gate side');
            if (piece.split && (!gateSides(piece.split).includes(piece.gateSide) ||
                !gateSides(piece.split, true).includes(piece.blackGateSide!))) {
                throw new Error('Gates must face outside the pen, away from the divider.');
            }
        }
    }
    keys(value, Object.keys(piece));
    const bounded = clampPiece(piece);
    if (bounded.x !== piece.x || bounded.y !== piece.y || bounded.radius !== piece.radius ||
        bounded.width !== piece.width || bounded.height !== piece.height) {
        throw new Error('A piece is outside the field or size limits.');
    }
    return piece;
}

function target(value: unknown, max: number): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) {
        throw new Error('Check the score targets.');
    }
    return value;
}

export function hasLegacyPen(raw: unknown): boolean {
    return !!raw && typeof raw === 'object' && 'pieces' in raw && Array.isArray(raw.pieces) &&
        raw.pieces.some(piece => piece?.kind === 'blackPen');
}

function parsePieces(raw: unknown[]) {
    let legacy: Piece | undefined;
    const pieces: Piece[] = [];
    for (const input of raw) {
        const value = record(input, 'piece');
        if (value.kind !== 'blackPen') {
            pieces.push(parsePiece(value));
            continue;
        }
        // Validate even the retired footprint before folding the two old
        // rectangles into the original white pen (or the sole pen in a draft).
        if (legacy) throw new Error('Use only one pen.');
        keys(value, ['kind', 'x', 'y', 'width', 'height']);
        legacy = parsePiece({ ...value, kind: 'pen' });
    }
    const pens = pieces.filter(p => isPen(p.kind));
    if (pens.length > 1 || (legacy && pens[0]?.split)) throw new Error('Use only one pen.');
    if (legacy) {
        const pen = pens[0] ?? legacy;
        const divided = penLayout(pen, 'horizontal');
        if (pens.length) pieces[pieces.indexOf(pen)] = divided;
        else pieces.push(divided);
    }
    return pieces;
}

export function parseLevel(raw: unknown): Level {
    const value = record(raw, 'level');
    if (value.version !== 1) throw new Error('Unsupported level version.');
    keys(value, ['version', 'name', 'goal', 'weather', 'timid', 'sheepVoice', 'par', 'pieces']);
    if (typeof value.name !== 'string' || !value.name.trim() || value.name.length > 80 || /[\r\n]/.test(value.name)) {
        throw new Error('Give the pasture a name up to 80 characters.');
    }
    if (typeof value.timid !== 'boolean') throw new Error('Invalid flock setting.');
    const par = record(value.par, 'score targets');
    keys(par, ['seconds', 'clicks', 'dogs']);
    if (!Array.isArray(value.pieces) || value.pieces.length > 80) throw new Error('Use up to 80 pieces.');
    const pieces = parsePieces(value.pieces);
    const roster = pieces.filter(p => p.dog).map(p => p.dog);
    if (new Set(roster).size !== roster.length) throw new Error('Each dog can appear only once.');
    if (pieces.filter(p => isSheep(p.kind)).length > 12) throw new Error('Use up to 12 sheep.');
    return {
        version: 1, name: value.name, pieces,
        goal: choice(value.goal, ['herd', 'reunion'], 'goal'),
        weather: choice(value.weather, ['storm', 'rain', 'clearing', 'clear'], 'weather'),
        timid: value.timid, sheepVoice: choice(value.sheepVoice, ['ewe', 'lamb'], 'voice'),
        par: { seconds: target(par.seconds, 3600), clicks: target(par.clicks, 999), dogs: target(par.dogs, 4) }
    };
}

function distance(a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); }
function crowded(points: Point[], spacing: number) {
    return points.some((p, i) => points.some((q, j) => i < j && distance(p, q) < spacing));
}

function inside(p: Point, rect: Piece, margin: number) {
    return Math.abs(p.x - rect.x) < rect.width! / 2 + margin && Math.abs(p.y - rect.y) < rect.height! / 2 + margin;
}

// Check prerequisites and physical starts, not a claim that a puzzle is solvable.
export function issues(level: Level): string[] {
    try { parseLevel(level); }
    catch (error) { return [(error as Error).message]; }
    const errors: string[] = [];
    const of = (kind: Kind) => subset(level, kind);
    const team = of('dog'), friends = of('friend'), white = of('sheep'), black = of('blackSheep');
    const flock = white.concat(black);
    const [pen] = of('pen');
    const watches = of('watch'), next = of('nextWatch');
    const predators = predatorsOf(level);
    if (!team.length) errors.push('Place a dog to lead the way.');
    if (level.goal === 'herd') {
        const needed = predators.reduce((count, p) => count + dogsNeeded(p.kind), 0);
        if (needed > team.length) errors.push('Use at least ' + needed + ' dogs to hold back the predators.');
        if (pen && predators.some(visitor => inside(visitor, pen, 12))) errors.push('Start the predators outside the pen.');
        const sorting = !!(black.length || pen?.split);
        if (!white.length) errors.push(sorting ? 'Add a white sheep to split the flock.' : 'Add at least one sheep.');
        if (!pen) errors.push('Add a pen for the flock.');
        if (pen && black.length && !pen.split) errors.push('Select the pen and add a divider for the black sheep.');
        if (pen?.split && !black.length) errors.push('Add a black sheep or change the pen to Single.');
        if (pen) {
            const { pen: first, blackPen } = enclosures(pen);
            for (const half of [first, blackPen]) {
                if (!half) continue;
                const space = { left: half.x, right: 1200-half.x-half.width, top: half.y, bottom: 900-half.y-half.height };
                if (space[half.gateSide] <= 32) {
                    const label = !blackPen ? 'gate' : half === first ? 'white gate' : 'black gate';
                    errors.push('Change the ' + label + ' side or move the pen away from the pasture edge.');
                }
            }
        }
        if (friends.length || of('trail').length || of('chase').length) errors.push('Remove the reunion pieces.');
        if (watches.length && watches.length >= team.length) errors.push('Leave one dog free to herd after covering every watch.');
        if (next.length && next.length !== watches.length) errors.push('Match the number of first and second watches.');
        if (crowded(watches, 148) || crowded(next, 148)) errors.push('Space the watches farther apart.');
        if (pen && flock.some(s => inside(s, pen, 8))) errors.push('Start the sheep outside the pen.');
    } else {
        if (predators.length) errors.push('Remove predators from the reunion.');
        if (!friends.length) errors.push('Place a lost dog to find.');
        if (friends.length > team.length) errors.push('Each lost dog needs a rescuer.');
        if (flock.length || pen || watches.length || next.length) errors.push('Remove the herding pieces.');
        if (friends.length > 1 && of('chase').length) errors.push('Use chase points with just one lost dog.');
        if (crowded(friends, 180)) errors.push('Space the lost dogs farther apart.');
        if (team.some(d => friends.some(f => distance(d, f) < 90))) errors.push('Start the dogs farther from their lost friends.');
    }
    if (crowded([...team, ...friends, ...flock, ...predators], 24)) errors.push('Give each animal its own starting space.');
    const water = of('water'), obstacles = collisionObstacles(level);
    for (const p of level.pieces) {
        if (p.kind === 'water' || isPen(p.kind) || terrain(p)) continue;
        const r = isSheep(p.kind) ? 8 : 12;
        if (water.some(w => inside(p, w, r)) || obstacles.some(o => distance(p, o.pos) < o.radius + r)) {
            errors.push('Move animals and markers clear of water and obstacles.');
            break;
        }
    }
    return errors;
}
