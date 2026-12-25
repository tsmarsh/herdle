import { Dog, Pen, Sheep, SheepState } from './entities.js';
import Vector from './vector.js';

export const chapters = [
    'After the Storm', 'The Old Orchard', 'By the Brook',
    'A Hole in the Fence', 'Clover Field', 'The Last Flock', 'Home at Last'
];

const waiting = [new Vector(920, 300), new Vector(830, 690), new Vector(1010, 460)];
const pastures = [
    { top: 300, flock: [[435, 395], [540, 490], [650, 440]] },
    { top: 110, flock: [[385, 230], [500, 285], [460, 615], [575, 560], [655, 360]] },
    { top: 490, flock: [[385, 235], [475, 285], [585, 210], [675, 420], [435, 645], [550, 710], [635, 610]] }
];

// Search and home use the same field coordinates as the modelled landmarks.
// Only the middle three chapters render the rectangle as a sheep pen.
export function storyField(chapter: number) {
    const friend = waiting[chapter];
    const pasture = pastures[chapter - waiting.length];
    const pen = friend ? new Pen(friend.x - 90, friend.y - 90, 180, 180)
        : pasture ? new Pen(850, pasture.top, 290, 300) : new Pen(780, 380, 280, 210);
    return {
        pen, obstacles: [],
        sheepSpawns: pasture?.flock.map(([x, y]) => new Vector(x, y)) ?? []
    };
}

export class Journey {
    readonly lost?: Dog;
    readonly home: boolean;

    constructor(chapter: number, private pen: Pen, private dogs: Dog[]) {
        this.home = chapter === chapters.length - 1;
        if (waiting[chapter]) {
            this.lost = dogs[chapter + 1];
            this.lost.pos = new Vector(pen.center.x, pen.center.y);
            this.lost.angle = 2.6;
        }
        if (this.home) dogs.forEach(dog => dog.selected = true);
    }

    get arrived(): number {
        return this.home ? this.dogs.filter(dog => this.pen.contains(dog)).length : 0;
    }

    // A pinch on the cottage, step or front yard sends each dog to its own spot.
    destination(dog: Dog, point: Vector): Vector {
        if (!this.home || Math.abs(point.x - this.pen.center.x) > 180 ||
            point.y < this.pen.y - 220 || point.y > this.pen.y + this.pen.height + 40) return point;
        const i = this.dogs.indexOf(dog);
        return new Vector(this.pen.x + 44 + 64 * i, this.pen.center.y + (i % 2 ? 24 : -24));
    }

    update(sheep: Sheep[], dt: number): boolean {
        const friend = this.lost;
        if (friend) {
            const rescuer = this.dogs.find(dog => dog !== friend && dog.pos.dist(friend.pos) < 90);
            if (!rescuer) return false;
            // Face the friend who answered the call, with no orders left on the field.
            friend.angle = Math.atan2(rescuer.pos.y - friend.pos.y, rescuer.pos.x - friend.pos.x);
            for (const dog of this.dogs) {
                dog.destination = null;
                dog.vel = new Vector();
            }
            return true;
        }
        if (this.home) return this.arrived === this.dogs.length && this.dogs.every(dog => !dog.destination);
        sheep.forEach((s, i) => this.guide(s, i, dt));
        return sheep.every(s => s.state === SheepState.PENNED);
    }

    // On the gentle route home the dogs only have to get each sheep started.
    // Once nudged from behind, it heads for the open side and stays to graze.
    private guide(sheep: Sheep, index: number, dt: number): void {
        if (sheep.state === SheepState.PENNED) return;
        const bed = new Vector(this.pen.x + 50 + (index % 3) * 76, this.pen.y + 75 + Math.floor(index / 3) * 75);
        const gate = new Vector(this.pen.x - 30, bed.y);
        if (sheep.state === SheepState.GRAZING) {
            const toward = gate.sub(sheep.pos);
            const nudged = this.dogs.some(dog => {
                const away = sheep.pos.sub(dog.pos);
                return away.mag() <= sheep.warnRadius && away.x * toward.x + away.y * toward.y >= 0;
            });
            if (!nudged) return;
            sheep.state = SheepState.FLOCKING;
        }
        const target = sheep.pos.x < gate.x ? gate : bed;
        const delta = target.sub(sheep.pos);
        sheep.vel = delta.normalize().mul(132);
        sheep.angle = Math.atan2(delta.y, delta.x);
        if (delta.mag() > dt * sheep.vel.mag()) {
            sheep.pos = sheep.pos.add(sheep.vel.mul(dt));
        } else {
            sheep.pos = target;
            if (target === bed) {
                sheep.vel = new Vector();
                sheep.state = SheepState.PENNED;
            }
        }
    }
}
