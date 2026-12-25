import { Dog, Obstacle, Pen, Sheep, SheepState } from './entities.js';
import Vector from './vector.js';

export type Weather = 'storm' | 'rain' | 'clearing' | 'clear';

interface Lesson {
    weather?: Weather;
    name: string;
    team: number;
    friends?: Vector[];
    obstacles?: Obstacle[];
    trail?: Vector[];
    // A sheep pauses at each bend for the dog to take up its next position.
    drive?: Vector[];
    gap?: Vector;
}

function row(x: number, ys: number[], radius: number) {
    return ys.map(y => new Obstacle(x, y, radius));
}

export const lessons: Lesson[] = [
    { name: 'Caught in the Storm', weather: 'storm', team: 1, friends: [new Vector(920, 300)] },
    {
        name: 'The Old Orchard', weather: 'rain', team: 1, friends: [new Vector(990, 460)],
        obstacles: [...row(360, [365, 485, 605, 725, 845], 65), ...row(760, [120, 240, 360, 480], 65)],
        trail: [new Vector(400, 155), new Vector(635, 710)]
    },
    { name: 'By the Brook', weather: 'clearing', team: 1, drive: [new Vector(475, 450), new Vector(955, 450)] },
    {
        name: 'A Hole in the Fence', team: 1,
        obstacles: row(555, [405, 535, 665], 76),
        drive: [new Vector(365, 530), new Vector(365, 228), new Vector(770, 228),
            new Vector(770, 540), new Vector(955, 540)]
    },
    {
        name: 'Clover Field', team: 2, friends: [new Vector(960, 215), new Vector(960, 685)],
        obstacles: row(550, [390, 510], 72)
    },
    {
        name: 'The Open Gate', team: 2, gap: new Vector(650, 235),
        drive: [new Vector(470, 490), new Vector(955, 490)]
    },
    { name: 'Home at Last', team: 4 }
];

export const chapters = lessons.map(lesson => lesson.name);

export function weatherForChapter(chapter: number): Weather {
    return lessons[chapter]?.weather ?? 'clear';
}

export function storyField(chapter: number) {
    const { friends, drive, obstacles = [] } = lessons[chapter];
    const friend = friends?.[0];
    const pen = friend ? new Pen(friend.x - 90, friend.y - 90, 180, 180)
        : drive ? new Pen(850, drive[drive.length - 1].y - 150, 290, 300) : new Pen(780, 380, 280, 210);
    return { pen, obstacles, sheepSpawns: drive ? [drive[0]] : [] };
}

export class Journey {
    readonly lostDogs: Dog[];
    readonly home: boolean;
    readonly gap?: Vector;
    private readonly trail: Vector[];
    private readonly drive: Vector[];
    private waypoint = 0;
    // Undefined until an unguarded approach, empty after the sheep has returned.
    private escape?: Vector[];

    constructor(lesson: Lesson, private pen: Pen, private dogs: Dog[], private sheep?: Sheep) {
        this.home = !lesson.friends && !lesson.drive;
        this.lostDogs = dogs.slice(lesson.team);
        this.gap = lesson.gap;
        this.trail = lesson.trail ?? [];
        this.drive = lesson.drive ?? [];
        lesson.friends?.forEach(({x, y}, i) => {
            const dog = this.lostDogs[i];
            dog.pos = new Vector(x, y);
            dog.angle = 2.6;
        });
        if (this.home) dogs.forEach(dog => dog.selected = true);
    }

    get guidePoint(): Vector | undefined {
        const sheep = this.sheep;
        if (!sheep) return this.trail[this.waypoint];
        if (sheep.state !== SheepState.GRAZING) return;
        const direction = this.drive[this.waypoint + 1].sub(sheep.pos).normalize();
        return sheep.pos.sub(direction.mul(Math.min(100, sheep.warnRadius * .75)));
    }

    get guard(): Dog | undefined {
        const gap = this.gap;
        return gap && this.dogs.find(d => !d.destination && d.pos.dist(gap) < 85);
    }

    get guarded(): boolean {
        return !!this.guard;
    }

    rescuer(friend: Dog): Dog | undefined {
        // When the pack splits up, a passing dog mustn't count at both stops.
        return this.dogs.find(d => !this.lostDogs.includes(d) &&
            (this.lostDogs.length === 1 || !d.destination) && d.pos.dist(friend.pos) < 90);
    }

    get arrived(): number {
        if (this.home) return this.dogs.filter(dog => this.pen.contains(dog)).length;
        return this.lostDogs.filter(friend => this.rescuer(friend)).length;
    }

    destination(dog: Dog, point: Vector): Vector {
        // Let both dogs stand side by side when their player taps a heart.
        if (this.lostDogs.length > 1) {
            const friend = this.lostDogs.find(d => d.pos.dist(point) < 70);
            if (friend) return new Vector(friend.pos.x - 68, friend.pos.y);
        }
        // A pinch on the cottage, step or front yard sends each dog to its own spot.
        if (!this.home || Math.abs(point.x - this.pen.center.x) > 180 ||
            point.y < this.pen.y - 220 || point.y > this.pen.y + this.pen.height + 40) return point;
        const i = this.dogs.indexOf(dog);
        return new Vector(this.pen.x + 44 + 64 * i, this.pen.center.y + (i % 2 ? 24 : -24));
    }

    update(dt: number): boolean {
        if (this.home) return this.arrived === this.dogs.length && this.dogs.every(dog => !dog.destination);
        if (this.sheep) {
            this.guide(this.sheep, dt);
            return this.sheep.state === SheepState.PENNED;
        }
        // The trail offers a route, but any path around the trees is valid.
        const next = this.trail[this.waypoint];
        if (next && this.dogs[0].pos.dist(next) < 80) this.waypoint++;
        if (this.arrived !== this.lostDogs.length) return false;
        for (const friend of this.lostDogs) {
            const rescuer = this.rescuer(friend)!;
            friend.angle = Math.atan2(rescuer.pos.y - friend.pos.y, rescuer.pos.x - friend.pos.x);
        }
        for (const dog of this.dogs) {
            dog.destination = null;
            dog.vel = new Vector();
        }
        return true;
    }

    private guide(sheep: Sheep, dt: number): void {
        const target = this.drive[this.waypoint + 1];
        const guard = this.guard;
        if (sheep.state === SheepState.FLOCKING && this.gap && !guard) {
            this.stop(sheep);
            return;
        }
        if (sheep.state === SheepState.GRAZING) {
            const toward = target.sub(sheep.pos).normalize();
            const nudged = this.dogs.some(dog => {
                if (dog === guard || dog.destination) return false;
                const away = sheep.pos.sub(dog.pos);
                const distance = away.mag();
                return distance > 0 && distance <= Math.min(sheep.warnRadius, 170) &&
                    away.x * toward.x + away.y * toward.y >= distance * .5;
            });
            if (!nudged) {
                this.escape = undefined;
                return;
            }
            if (this.gap && !guard) {
                // Show why the gap matters once per approach, without losing the sheep.
                if (this.escape) return;
                const dart = this.gap.sub(sheep.pos).normalize().mul(70);
                this.escape = [sheep.pos.add(dart), sheep.pos];
                sheep.state = SheepState.SPOOKED;
            } else {
                sheep.state = SheepState.FLOCKING;
            }
        }
        if (this.escape?.length) {
            if (this.walk(sheep, this.escape[0], dt)) this.escape.shift();
            if (!this.escape.length) this.stop(sheep);
            return;
        }
        if (this.walk(sheep, target, dt)) {
            this.stop(sheep);
            if (++this.waypoint === this.drive.length - 1) sheep.state = SheepState.PENNED;
        }
    }

    private stop(sheep: Sheep): void {
        sheep.vel = new Vector();
        sheep.state = SheepState.GRAZING;
    }

    private walk(sheep: Sheep, target: Vector, dt: number): boolean {
        const delta = target.sub(sheep.pos);
        sheep.vel = delta.normalize().mul(132);
        sheep.angle = Math.atan2(delta.y, delta.x);
        if (delta.mag() <= dt * sheep.vel.mag()) {
            sheep.pos = target;
            return true;
        }
        sheep.pos = sheep.pos.add(sheep.vel.mul(dt));
        return false;
    }
}
