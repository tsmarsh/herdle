import { Dog, Obstacle, Pen, Sheep, SheepState } from './entities.js';
import type { Water } from './story.js';
import Vector from './vector.js';

export const predatorKinds = ['coyote', 'wolf', 'bear'] as const;
export type PredatorKind = typeof predatorKinds[number];
export const guardRadius = 160;
export function isPredator(kind: string): kind is PredatorKind {
    return predatorKinds.some(name => name === kind);
}
export function dogsNeeded(kind: PredatorKind) {
    return { coyote: 1, wolf: 2, bear: 3 }[kind];
}

export interface PredatorStart { kind: PredatorKind; x: number; y: number }
export interface Predator {
    kind: PredatorKind;
    pos: Vector;
    angle: number;
    moving: boolean;
    guardedBy: number;
    held: boolean;
}

export function spawnPredator({kind, x, y}: PredatorStart): Predator {
    return { kind, pos: new Vector(x, y), angle: 1.9, moving: false, guardedBy: 0, held: false };
}

interface Field { pen: Pen; obstacles: Obstacle[]; water: Water[] }

// Test the whole sight line, including the extra room needed for a stride.
// Rectangle and segment are separate if their projections miss on either
// bank axis, or on the perpendicular to the segment.
function clear(a: Vector, b: Vector, field: Field, radius = 0) {
    const v = b.sub(a);
    const length2 = v.x * v.x + v.y * v.y;
    for (const rock of field.obstacles) {
        const offset = rock.pos.sub(a);
        const t = length2 ? Math.max(0, Math.min(1, (v.x * offset.x + v.y * offset.y) / length2)) : 0;
        if (offset.sub(v.mul(t)).mag() < rock.radius + radius) return false;
    }
    function crosses({ x, y, width, height }: Water) {
        const w = width / 2 + radius, h = height / 2 + radius;
        const dx = (a.x + b.x) / 2 - (x + width / 2), dy = (a.y + b.y) / 2 - (y + height / 2);
        return Math.abs(dx) < w + Math.abs(v.x) / 2 && Math.abs(dy) < h + Math.abs(v.y) / 2 &&
            (!length2 || Math.abs(dx * v.y - dy * v.x) < w * Math.abs(v.y) + h * Math.abs(v.x));
    }
    return !crosses(field.pen) && !field.water.some(crosses);
}

// A tap on the animal itself gives each selected dog a place to stand.
// Reserve the other dogs' destinations, including orders from this same tap.
export function guardSpot(predator: Predator, dog: Dog, dogs: Dog[], field: Field) {
    const center = predator.pos;
    for (const radius of [110, 72]) {
        for (const i of [5, 3, 1, 7, 11, 9, 0, 2, 4, 6, 8, 10]) {
            const angle = i * Math.PI / 6;
            const spot = center.add(new Vector(Math.cos(angle), Math.sin(angle)).mul(radius));
            if (spot.x < 24 || spot.x > 1176 || spot.y < 24 || spot.y > 876) continue;
            if (dogs.some(d => dog !== d && spot.dist(d.destination ?? d.pos) < 73)) continue;
            if (clear(center, spot, field, dog.radius)) return spot;
        }
    }
    return center;
}

// Give each guard a single job. When watch circles overlap, try moving a
// flexible guard to another opening before declaring a second team short.
function assignGuards(predators: Predator[], dogs: Dog[], field: Field) {
    const assignments = new Map<Dog, Predator>();
    const nearby = new Map(predators.map(p => [p, dogs.filter(d =>
        p.pos.dist(d.pos) <= guardRadius && clear(p.pos, d.pos, field)
    ).sort((a, b) => p.pos.dist(a.pos) - p.pos.dist(b.pos))]));
    function assign(p: Predator, tried: Set<Dog>): boolean {
        for (const dog of nearby.get(p)!) {
            if (tried.has(dog)) continue;
            tried.add(dog);
            const previous = assignments.get(dog);
            if (!previous || assign(previous, tried)) {
                assignments.set(dog, p);
                return true;
            }
        }
        return false;
    }
    for (const p of predators) {
        p.guardedBy = 0;
        while (p.guardedBy < dogsNeeded(p.kind) && assign(p, new Set())) p.guardedBy++;
        p.held = p.guardedBy === dogsNeeded(p.kind);
    }
    return assignments;
}

export function stepPredators(predators: Predator[], dogs: Dog[], sheep: Sheep[], field: Field, dt: number) {
    const guards = assignGuards(predators, dogs, field);
    const loose = sheep.filter(s => s.state !== SheepState.PENNED);
    for (const p of predators) {
        p.moving = false;
        const target = loose.reduce<Sheep | undefined>((best, s) =>
            !best || p.pos.dist(s.pos) < p.pos.dist(best.pos) ? s : best, undefined);
        if (!target) continue;
        const towards = target.pos.sub(p.pos);
        p.angle = Math.atan2(towards.y, towards.x);
        if (p.held || !dt) continue;
        // Close in slowly once the flock has noticed. The first guard buys
        // time for backup, but the animal still advances until fully held.
        const distance = towards.mag();
        const speed = p.guardedBy ? 6 : Math.min(34, Math.max(5, (distance - 110) / 2));
        // Leave a dog room to get behind a stray, even if nobody answers
        // the first alarm. Stop short of startling it against the rails.
        const {x, y} = target.pos;
        const nearFence = Math.min(x, y, 1200 - x, 900 - y) < 155;
        const stride = Math.min(speed * dt, distance - (nearFence ? 130 : 74));
        if (stride <= 0) continue;
        const next = p.pos.add(towards.normalize().mul(stride));
        if (!clear(p.pos, next, field, 12)) continue;
        p.pos = next;
        p.moving = true;
    }
    // A dog settled on watch lets the flock pass without scattering it.
    return dogs.filter(d => d.destination || !guards.get(d)?.held);
}

export function startles(p: Predator, sheep: Sheep, field: Field) {
    return !p.held && p.pos.dist(sheep.pos) < 120 && clear(p.pos, sheep.pos, field);
}
