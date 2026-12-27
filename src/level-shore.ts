import { type Bounds, bounds, groups } from './boundaries.js';
import type { Piece, Point } from './level.js';
import { onGround } from './meadow.js';
import { project } from './renderer.js';

type Brush = CanvasRenderingContext2D;
type Edge = { a: Point; b: Point; near: boolean; index: number };
export interface Joined {
    indices: number[];
    box: Bounds;
    edges: Edge[];
    height: number;
}

// For each rectangle side, keep only the intervals exposed to the outside.
// The same perimeter describes the bank, any islands, and the visible side
// faces of a voxel wall. Coplanar duplicates belong to the first rectangle.
export function perimeter(pieces: Piece[], indices: number[]): Edge[] {
    const rects = indices.map(index => {
        const p = pieces[index];
        const x = p.radius ?? p.width!/2, y = p.radius ?? p.height!/2;
        return { index, left: p.x-x, right: p.x+x, top: p.y-y, bottom: p.y+y };
    });
    const edges: Edge[] = [];
    const epsilon = 1e-8;
    for (const rect of rects) {
        for (const horizontal of [true, false]) {
            const low = horizontal ? 'top' : 'left', high = horizontal ? 'bottom' : 'right';
            const start = horizontal ? 'left' : 'top', end = horizontal ? 'right' : 'bottom';
            for (const near of [true, false]) {
                const side = near ? high : low;
                const line = rect[side];
                let spans = [[rect[start], rect[end]]];
                for (const other of rects) {
                    if (rect === other || line < other[low]-epsilon || line > other[high]+epsilon) continue;
                    if (Math.abs(line-other[side]) < epsilon && rect.index < other.index) continue;
                    if (other[start] >= rect[end] || other[end] <= rect[start]) continue;
                    const next = [];
                    for (const [a,b] of spans) {
                        if (other[start] > a+epsilon) next.push([a, Math.min(b, other[start])]);
                        if (other[end] < b-epsilon) next.push([Math.max(a, other[end]), b]);
                    }
                    spans = next;
                    if (!spans.length) break;
                }
                const point = (u: number) => horizontal ? { x: u, y: line } : { x: line, y: u };
                for (const [a,b] of spans) edges.push({a: point(a), b: point(b), near, index: rect.index});
            }
        }
    }
    return edges;
}

// Rebuild outlines only when the layout changes, never on each animation tick.
export function joinedFeatures(pieces: Piece[]) {
    const map = new Map<number, Joined>();
    for (const indices of groups(pieces)) {
        if (indices.length < 2) continue;
        const height = pieces[indices[0]].kind === 'hedge' ? 64 : .42 * Math.min(...indices.map(i => pieces[i].radius ?? 0));
        const feature = { indices, box: bounds(pieces, indices), edges: perimeter(pieces, indices), height };
        for (const i of indices) map.set(i, feature);
    }
    return map;
}

function surface(c: Brush, pieces: Piece[], indices: number[]) {
    c.beginPath();
    for (const index of indices) {
        const p = pieces[index];
        const w = p.width ?? 2*p.radius!, h = p.height ?? 2*p.radius!;
        c.rect(p.x-w/2,p.y-h/2,w,h);
    }
}

function rim(c: Brush, edges: Edge[]) {
    c.beginPath();
    for (const {a,b} of edges) {
        c.moveTo(a.x,a.y);
        c.lineTo(b.x,b.y);
    }
    c.lineCap = 'square';
}

export function outlineFeature(c: Brush, pieces: Piece[], feature: Joined, unit: number) {
    onGround(c, () => {
        surface(c, pieces, feature.indices);
        c.fillStyle = '#fff9be32';
        c.fill();
        rim(c,feature.edges);
        c.lineWidth = 5/unit;
        c.strokeStyle = '#16563dbf';
        c.stroke();
        c.lineWidth = 2.6/unit;
        c.strokeStyle = '#fffde7';
        c.stroke();
    });
}

export function pond(c: Brush, pieces: Piece[], feature: Joined) {
    const {x,y,width,height} = feature.box;
    onGround(c, () => {
        rim(c,feature.edges);
        c.strokeStyle = '#78895a';
        c.lineWidth = 14;
        c.stroke();
        // One nonzero fill and clip for the whole pond keeps shallows off the joins.
        surface(c,pieces,feature.indices);
        c.fillStyle = '#27769f';
        c.fill();
        c.clip();
        for (let j=0; j<height; j+=24) {
            const start = (j*29 + 37) % 127;
            for (let i=start; i<width; i+=132) {
                const u = x-width/2+i, v = y-height/2+j;
                c.fillStyle = j%5 < 2 ? '#c3f8ed' : '#64c7db';
                c.fillRect(u,v+6,23,4);
                c.fillRect(u+12,v+10,16,3);
            }
        }
        rim(c, feature.edges);
        c.strokeStyle = '#318eb7';
        c.lineWidth = 41;
        c.stroke();
        c.strokeStyle = '#5fd0cd';
        c.lineWidth = 16;
        c.stroke();
    });
}

// Draw wall sections in the same depth order as actors. Their exterior faces
// meet along the perimeter, with no interior side faces between neighbours.
export function wall(c: Brush, piece: Piece, index: number, feature: Joined) {
    const hedge = piece.kind === 'hedge';
    const rise = feature.height*.694;
    const r = piece.radius!;
    const edges = feature.edges.filter(edge => edge.index === index);
    for (const {a,b,near} of edges) {
        if (!near) continue;
        const start = project(a), end = project(b);
        c.beginPath();
        c.moveTo(start.x, start.y);
        c.lineTo(end.x, end.y);
        c.lineTo(end.x, end.y-rise-.35);
        c.lineTo(start.x, start.y-rise-.35);
        c.closePath();
        const front = a.y === b.y;
        c.fillStyle = hedge ? (front ? '#488e37' : '#286e3a') : (front ? '#8b946f' : '#646850');
        c.fill();
    }
    c.save();
    c.translate(0,-rise);
    onGround(c, () => {
        c.fillStyle = hedge ? '#9dda49' : '#a9afa0';
        c.fillRect(piece.x-r-.5,piece.y-r-.5,2*r+1,2*r+1);
        if (!hedge) return;
        c.beginPath();
        c.rect(piece.x-r,piece.y-r,2*r,2*r);
        c.clip();
        rim(c,edges);
        c.lineWidth = 14;
        c.strokeStyle = '#77bc3b';
        c.stroke();
        c.fillStyle = '#b7e74e';
        c.fillRect(piece.x-r*.52, piece.y-r*.34, 16, 8);
        c.fillRect(piece.x-r*.52+8, piece.y-r*.34+8, 8, 8);
    });
    c.restore();
}
