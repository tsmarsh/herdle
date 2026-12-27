import { Dog, Obstacle, Pen, Sheep, SheepState } from './entities.js';
import type { Water } from './story.js';
import Vector from './vector.js';

export const predatorKinds = ['coyote', 'wolf', 'bear'] as const;
export type PredatorKind = typeof predatorKinds[number];
export const guardRadius = 160;
export const startleRadius = 205;
const sprint = { coyote: 165, wolf: 255, bear: 220 };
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
    intercept: Vector;
    angle: number;
    moving: boolean;
    guardedBy: number;
    held: boolean;
}

export function spawnPredator({kind, x, y}: PredatorStart): Predator {
    const pos = new Vector(x, y);
    return { kind, pos, intercept: pos, angle: 1.9, moving: false, guardedBy: 0, held: false };
}

interface Field { pen: Pen; blackPen?: Pen; obstacles: Obstacle[]; water: Water[] }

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
    return !crosses(field.pen) && !(field.blackPen && crosses(field.blackPen)) && !field.water.some(crosses);
}

// A tap on the animal itself gives each selected dog a place to stand.
// Reserve the other dogs' destinations, including orders from this same tap.
export function guardSpot(predator: Predator, dog: Dog, dogs: Dog[], field: Field) {
    const center = predator.intercept;
    for (const radius of [96, 72]) {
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
        p.intercept = p.pos;
        const target = loose.reduce<Sheep | undefined>((best, s) =>
            !best || p.pos.dist(s.pos) < p.pos.dist(best.pos) ? s : best, undefined);
        if (!target) continue;
        const towards = target.pos.sub(p.pos);
        p.angle = Math.atan2(towards.y, towards.x);
        if (p.held) continue;

        // Race to cut off the flock. Each guard buys time for backup, but a
        // lone dog cannot keep a wolf or bear from slipping past forever.
        const speed = p.guardedBy ? 24 / p.guardedBy : sprint[p.kind];
        const distance = towards.mag();
        const {x, y} = target.pos;
        // Ease off near a rail so a dog can still get behind a startled lamb.
        const room = Math.min(x, y, 1200 - x, 900 - y) - guardRadius;
        const chase = distance - Math.max(74, startleRadius - room);
        if (chase <= 0) continue;
        const direction = towards.div(distance);
        // Lead a tap on the moving animal by a short stride, never into
        // terrain or past the point at which it would stop.
        const ahead = p.pos.add(direction.mul(Math.min(speed * .72, chase)));
        if (clear(p.pos, ahead, field, 12)) p.intercept = ahead;
        const stride = Math.min(speed * dt, chase);
        if (stride <= 0) continue;
        const next = p.pos.add(direction.mul(stride));
        if (!clear(p.pos, next, field, 12)) continue;
        p.pos = next;
        p.moving = true;
    }
    // A dog settled on watch lets the flock pass without scattering it.
    return dogs.filter(d => !d.waiting || !guards.get(d)?.held);
}

export function startles(p: Predator, sheep: Sheep, field: Field) {
    return !p.held && p.pos.dist(sheep.pos) < startleRadius && clear(p.pos, sheep.pos, field);
}
