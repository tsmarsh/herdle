import { clampPiece, type Level, type Piece, type Point } from './level.js';

export type Corner = 'nw' | 'ne' | 'sw' | 'se';
export interface Bounds extends Point { width: number; height: number }

// Keep joins stable through fractional resizing and JSON round trips.
const epsilon = 1e-8;

function touches(a: Piece, b: Piece) {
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

// Pieces stay in their original order in saves and the simulation. The editor
// derives connected components so erasing a middle segment can split a wall.
export function groups(pieces: Piece[]): number[][] {
    const seen = new Set<number>();
    const result: number[][] = [];
    for (let start = 0; start < pieces.length; start++) {
        if (seen.has(start)) continue;
        const connected = [start];
        seen.add(start);
        for (const index of connected) {
            for (let i = start + 1; i < pieces.length; i++) {
                if (!seen.has(i) && touches(pieces[index], pieces[i])) {
                    seen.add(i);
                    connected.push(i);
                }
            }
        }
        result.push(connected.sort((a, b) => a - b));
    }
    return result;
}

export function members(pieces: Piece[], index: number) {
    return groups(pieces).find(group => group.includes(index)) ?? [];
}

export function bounds(pieces: Piece[], indices: number[]): Bounds {
    if (!indices.length) return { x: 0, y: 0, width: 0, height: 0 };
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const index of indices) {
        const p = pieces[index];
        const w = p.radius ?? (p.width ?? 0) / 2;
        const h = p.radius ?? (p.height ?? 0) / 2;
        left = Math.min(left, p.x - w);
        right = Math.max(right, p.x + w);
        top = Math.min(top, p.y - h);
        bottom = Math.max(bottom, p.y + h);
    }
    return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top };
}

export function corners({ x, y, width, height }: Bounds): Record<Corner, Point> {
    const left = x - width / 2, right = x + width / 2;
    const top = y - height / 2, bottom = y + height / 2;
    return {
        nw: {x: left, y: top}, ne: {x: right, y: top},
        sw: {x: left, y: bottom}, se: {x: right, y: bottom}
    };
}

// Solve the edge constraints once for the entire selection. Clamping each part
// on its own would squash an L-shaped pond when a bank hits the fence.
function fit(level: Level, indices: number[], transform: (p: Piece) => Piece): Level {
    const pieces = level.pieces.slice();
    let dx = 0, dy = 0;
    for (const index of indices) {
        const p = pieces[index] = transform(pieces[index]);
        const bounded = clampPiece({ ...p, x: p.x + dx, y: p.y + dy });
        dx = bounded.x - p.x;
        dy = bounded.y - p.y;
    }
    for (const index of indices) {
        const p = pieces[index];
        pieces[index] = clampPiece({ ...p, x: p.x + dx, y: p.y + dy });
    }
    return { ...level, pieces };
}

export function moveFeature(level: Level, indices: number[], target: Point): Level {
    if (!indices.length) return level;
    const center = bounds(level.pieces, indices);
    const dx = target.x - center.x, dy = target.y - center.y;
    if (!dx && !dy) return level;
    return fit(level, indices, p => ({ ...p, x: p.x + dx, y: p.y + dy }));
}

interface Range { min: number; max: number }

// Intersect the scale limits of all parts, then account for the full span
// that must remain inside the pasture. clampPiece allows some tree and rock
// overhang, so that span uses half a radius at each end for round obstacles.
function scaleRange(parts: Piece[], axis: 'x' | 'y', anchor?: Point): Range {
    let min = 0, max = Infinity, start = Infinity, end = -Infinity;
    const span = axis === 'x' ? 1200 : 900;
    for (const part of parts) {
        const key = part.radius ? 'radius' : axis === 'x' ? 'width' : 'height';
        const size = part[key]!;
        const limit = (n: number) => clampPiece({ ...part, [key]: n })[key]!;
        min = Math.max(min, limit(0) / size);
        max = Math.min(max, limit(Infinity) / size);
        start = Math.min(start, part[axis] - size / 2);
        end = Math.max(end, part[axis] + size / 2);
    }
    if (!anchor) max = Math.min(max, span / (end - start));
    else {
        // A corner drag fixes the opposite corner. If it overhangs the field,
        // shrinking the obstacle can also move its centre too far outside.
        const fixed = anchor[axis];
        if (start < fixed) max = Math.min(max, fixed / (fixed - start));
        if (end > fixed) max = Math.min(max, (span - fixed) / (end - fixed));
        if (fixed < 0) min = Math.max(min, -fixed / (start - fixed));
        if (fixed > span) min = Math.max(min, (fixed - span) / (fixed - end));
    }
    return { min: Math.min(min, 1), max: Math.max(max, 1) };
}

function constrain(scale: number, {min, max}: Range) {
    return Math.min(max, Math.max(min, scale));
}

const opposite: Record<Corner, Corner> = { nw: 'se', ne: 'sw', sw: 'ne', se: 'nw' };

// Corner targets are field points. The inspector passes desired dimensions
// instead, keeping the current centre unless a fence requires a small shift.
export function resizeFeature(level: Level, indices: number[], corner: Corner | 'center', target: Point, snap: boolean): Level {
    const box = bounds(level.pieces, indices);
    if (!box.width || !box.height) return level;
    const parts = indices.map(i => level.pieces[i]);
    const fixed = corner === 'center' ? undefined : corners(box)[opposite[corner]];
    const origin = fixed ?? box;
    const align = (n: number) => snap ? Math.round(n / 50) * 50 : n;
    const width = fixed ? (align(target.x) - fixed.x) * Math.sign(box.x - fixed.x) : target.x;
    const height = fixed ? (align(target.y) - fixed.y) * Math.sign(box.y - fixed.y) : target.y;
    const horizontal = scaleRange(parts, 'x', fixed);
    const vertical = scaleRange(parts, 'y', fixed);
    let sx = width / box.width, sy = height / box.height;
    if (parts[0].radius) {
        // Keep circular collision shapes and their spacing proportional.
        const scale = Math.abs(width - box.width) >= Math.abs(height - box.height) ? sx : sy;
        sx = sy = constrain(constrain(scale, horizontal), vertical);
    } else {
        sx = constrain(sx, horizontal);
        sy = constrain(sy, vertical);
    }
    if (Math.abs(sx - 1) < Number.EPSILON && Math.abs(sy - 1) < Number.EPSILON) return level;
    return fit(level, indices, p => {
        const x = origin.x + (p.x - origin.x) * sx;
        const y = origin.y + (p.y - origin.y) * sy;
        return p.radius ? { ...p, x, y, radius: p.radius * sx }
            : { ...p, x, y, width: p.width! * sx, height: p.height! * sy };
    });
}
