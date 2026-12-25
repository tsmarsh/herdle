import { Dog, Obstacle, Pen, Sheep, SheepState } from './entities.js';
import { passages } from './passages.js';
import Vector from './vector.js';

export type Weather = 'storm' | 'rain' | 'clearing' | 'clear';
export interface Water { x: number; y: number; width: number; height: number }

interface Lesson {
    team: number;
    dogStart?: Vector;
    reactOnApproach?: boolean;
    weather?: Weather;
    friends?: Vector[];
    // Shep runs on each time Ace catches up.
    chase?: Vector[];
    obstacles?: Obstacle[];
    water?: Water[];
    trail?: Vector[];
    // Start, turns, then a point inside the pen. The pen opens towards the last turn.
    drive?: Vector[];
    // Which breaks in the fence can the flock reach from each stretch of the lane?
    watches?: Vector[][];
    stray?: Vector;
    timid?: boolean;
}

function at(x: number, y: number) { return new Vector(x, y); }
function row(x: number, ys: number[], radius: number) {
    return ys.map(y => new Obstacle(x, y, radius));
}

const pair = [at(960, 215), at(960, 685)];
const switchWatch = [
    [at(330, 110), at(820, 140), at(795, 785)],
    [at(330, 110), at(365, 805), at(795, 785)]
];

export const lessons: Lesson[] = [
    // Ace follows Shep, first across open ground and then around trees.
    { team: 1, weather: 'storm', friends: [at(920, 300)] },
    { team: 1, weather: 'rain', friends: [at(488, 264)], chase: [at(714, 630), at(992, 341)] },
    {
        team: 1, weather: 'clearing', friends: [at(980, 370)],
        obstacles: row(565, [100, 220, 340, 460, 580], 65),
        trail: [at(445, 735), at(755, 735)]
    },
    {
        team: 1, friends: [at(990, 460)],
        obstacles: [...row(360, [365, 485, 605, 725, 845], 65), ...row(760, [120, 240, 360, 480], 65)],
        trail: [at(400, 155), at(635, 710)]
    },
    // One sheep, an opposite-facing pen, a corner and a switchback.
    { team: 1, reactOnApproach: true, dogStart: at(235, 450), drive: [at(475, 450), at(955, 450)] },
    { team: 1, reactOnApproach: true, dogStart: at(520, 700), drive: [at(620, 490), at(245, 490)] },
    {
        team: 1, reactOnApproach: true, dogStart: at(185, 315), obstacles: row(594, [138, 268, 398], 72),
        drive: [at(410, 275), at(410, 610), at(955, 610)]
    },
    {
        team: 1, reactOnApproach: true, obstacles: row(555, [405, 535, 665], 76),
        drive: [at(365, 530), at(365, 228), at(770, 228), at(770, 540), at(955, 540)]
    },
    // Learn to split up, then leave one dog on watch.
    { team: 2, friends: pair },
    { team: 2, friends: pair, obstacles: row(555, [218, 334, 450, 566, 682], 68) },
    { team: 2, watches: [[at(650, 235)]], drive: [at(470, 490), at(955, 490)] },
    {
        team: 2, watches: [[at(705, 175)]], obstacles: row(610, [380], 75),
        drive: [at(395, 345), at(395, 610), at(955, 610)]
    },
    // Collect the straggler first. The pair will then travel as a flock.
    { team: 1, stray: at(425, 650), drive: [at(490, 400), at(955, 400)] },
    {
        team: 1, stray: at(390, 460), obstacles: row(655, [245, 375], 71),
        drive: [at(450, 280), at(450, 578), at(955, 578)]
    },
    // Fido's quiet approach settles nervous sheep.
    { team: 2, timid: true, drive: [at(485, 465), at(955, 465)] },
    {
        team: 2, timid: true, obstacles: row(630, [430, 565], 75),
        drive: [at(425, 645), at(425, 240), at(955, 240)]
    },
    // Floodwater blocks dogs as well as sheep. The dry bank is below it.
    {
        team: 1, weather: 'rain', friends: [at(990, 270)],
        water: [{x:470, y:0, width:170, height:615}], trail: [at(370, 730), at(785, 730)]
    },
    {
        team: 1, weather: 'clearing', water: [{x:570, y:0, width:180, height:520}],
        drive: [at(365, 305), at(365, 683), at(955, 683)]
    },
    // More than one guard. One of the vulnerable gaps changes at a bend.
    {
        team: 3, watches: [[at(640, 190), at(650, 725)]],
        drive: [at(470, 455), at(955, 455)]
    },
    {
        team: 4, watches: switchWatch, obstacles: row(715, [300, 410], 63), drive: [at(440, 330), at(440, 568), at(955, 568)]
    },
    // The last hill combines previously separate rules, with no special win conditions.
    { team: 2, timid: true, stray: at(394, 673), drive: [at(540, 365), at(955, 365)] },
    {
        team: 2, water: [{x:420, y:0, width:180, height:530}], watches: [[at(840, 280)]],
        drive: [at(435, 695), at(955, 695)]
    },
    {
        team: 4, stray: at(375, 565), watches: switchWatch, obstacles: row(715, [300, 410], 63),
        drive: [at(535, 320), at(535, 550), at(955, 550)]
    }
];

export const chapters = passages.map(p => p.name);

export function weatherForChapter(chapter: number): Weather {
    return lessons[chapter]?.weather ?? 'clear';
}

export function storyField(chapter: number) {
    const { friends, drive, obstacles = [], water = [], stray } = lessons[chapter];
    const target = friends?.[0] ?? drive?.[drive.length - 1];
    if (!target) throw new Error('A lesson needs a reunion or a pen');
    const pen = friends ? new Pen(target.x - 90, target.y - 90, 180, 180)
        : new Pen(target.x < 600 ? 60 : 850, target.y - 150, 290, 300);
    const sheepSpawns = drive ? [drive[0]] : [];
    if (stray) sheepSpawns.push(stray);
    return { pen, obstacles, water, sheepSpawns };
}

const shoulder = at(0, 64);

export class Journey {
    readonly lostDogs: Dog[];
    feedback = '';
    regrouping: boolean;
    private waypoint = 0;
    private chase = 0;
    private escape?: Vector[];
    private approach: Vector | null = null;

    constructor(private lesson: Lesson, private dogs: Dog[], private sheep: Sheep[]) {
        this.lostDogs = dogs.slice(lesson.team);
        this.regrouping = !!lesson.stray;
        lesson.friends?.forEach(({x, y}, i) => {
            const dog = this.lostDogs[i];
            dog.pos = at(x, y);
            dog.angle = 2.6;
        });
    }

    get gaps(): Vector[] {
        const watches = this.lesson.watches;
        return watches?.[Math.min(this.waypoint, watches.length - 1)] ?? [];
    }

    get guards(): (Dog | undefined)[] {
        return this.gaps.map(gap => this.dogs.find(d => !d.destination && d.pos.dist(gap) < 74));
    }

    private get target() {
        return this.regrouping ? this.sheep[0].pos.add(shoulder) : this.lesson.drive?.[this.waypoint + 1];
    }

    get guidePoint(): Vector | undefined {
        if (this.lesson.friends) return this.lesson.trail?.[this.waypoint];
        const sheep = this.sheep[this.regrouping ? 1 : 0];
        if (sheep.state !== SheepState.GRAZING) return;
        const direction = this.target!.sub(sheep.pos).normalize();
        return sheep.pos.sub(direction.mul(Math.min(100, sheep.warnRadius * .75)));
    }

    rescuer(friend: Dog): Dog | undefined {
        if (friend.destination) return;
        return this.dogs.find(d => !this.lostDogs.includes(d) &&
            (this.lostDogs.length === 1 || !d.destination) && d.pos.dist(friend.pos) < 90);
    }

    get arrived(): number {
        return this.lostDogs.filter(friend => this.rescuer(friend)).length;
    }

    order(dog: Dog, point: Vector) {
        this.feedback = '';
        if (this.lostDogs.length > 1) {
            const friend = this.lostDogs.find(d => d.pos.dist(point) < 70);
            if (friend) point = at(friend.pos.x - 68, friend.pos.y);
        }
        if (dog.destination && dog.destination.dist(point) > 22) dog.destination = null;
        dog.setDestination(point.x, point.y);
        // Remember Ace's intended position through braking, but drop it on cancellation.
        if (this.lesson.reactOnApproach) this.approach = dog.destination;
    }

    // At a fixed 60 Hz even the fastest dog travels less than its radius per tick.
    // Roll back the last stride rather than letting a blocked order slide along the bank.
    checkBank(dog: Dog, previous: Vector) {
        const r = dog.radius;
        if (!this.lesson.water?.some(({x,y,width,height}) =>
            dog.pos.x > x-r && dog.pos.x < x+width+r && dog.pos.y > y-r && dog.pos.y < y+height+r)) return;
        // Turn back so a fresh order can take the dog off the bank immediately.
        dog.heading = Math.atan2(previous.y - dog.pos.y, previous.x - dog.pos.x);
        dog.pos = previous;
        dog.destination = null;
        dog.vel = new Vector();
        this.feedback = 'Deep water! Take the dry path below the bank.';
    }

    update(dt: number): boolean {
        if (!this.lesson.friends) return this.guide(dt);
        const next = this.lesson.trail?.[this.waypoint];
        if (next && this.dogs[0].pos.dist(next) < 80) this.waypoint++;
        if (this.arrived !== this.lostDogs.length) return false;
        const onward = this.lesson.chase?.[this.chase];
        if (onward) {
            this.lostDogs[0].setDestination(onward.x, onward.y);
            this.chase++;
            return false;
        }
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

    private guide(dt: number): boolean {
        const sheep = this.sheep[this.regrouping ? 1 : 0];
        const target = this.target!;
        const guards = this.guards;
        const empty = guards.indexOf(undefined);
        if (this.escape?.length) {
            if (this.walk(sheep, this.escape[0], dt)) this.escape.shift();
            if (!this.escape.length) this.stop(sheep);
            return false;
        }
        if (sheep.state === SheepState.FLOCKING && empty >= 0) {
            // If the leader has already arrived, just wait for the rear sheep.
            // There is no new direction to cue until it catches up.
            if (sheep.pos.dist(target) > 0) this.sheep.forEach(s => this.stop(s));
            this.feedback = 'The flock stopped. Someone needs to cover the open gap.';
            return false;
        }
        if (sheep.state === SheepState.GRAZING) {
            const toward = target.sub(sheep.pos).normalize();
            const behind = (point: Vector) => {
                const away = sheep.pos.sub(point);
                const distance = away.mag();
                return distance > 0 && distance <= Math.min(sheep.warnRadius, 170) &&
                    away.x * toward.x + away.y * toward.y >= distance * .5;
            };
            const nudges = this.dogs.filter(dog => {
                if (guards.includes(dog)) return false;
                if (!this.lesson.reactOnApproach) return !dog.destination && behind(dog.pos);
                // On the first solo drives, respond as Ace closes in. Running
                // through the right spot on the way to the wrong side won't do.
                return this.approach && behind(this.approach) && (behind(dog.pos) || !dog.destination);
            });
            if (!nudges.length) {
                this.escape = undefined;
                if (this.regrouping && this.dogs.some(d => !d.destination && d.pos.dist(this.sheep[0].pos) < 145)) {
                    this.feedback = 'The flock is split. Bring the stray back to the other sheep.';
                }
                return false;
            }
            // The timid flock only trusts Fido when Shep is keeping his distance.
            // Count an incoming group order too, regardless of the dogs' configured speeds.
            const shy = this.lesson.timid && this.dogs.some(d => d.id === 'shep' &&
                (d.pos.dist(sheep.pos) <= 170 || (d.destination && d.destination.dist(sheep.pos) <= 170)));
            if (empty >= 0 || shy) {
                this.feedback = shy ? 'Shep is too bouncy. Move him away and try Fido alone.' : 'A gap is open. Leave a dog at each shield.';
                if (this.escape) return false;
                // A short feint and recovery lets the player try again without a restart.
                const direction = shy ? sheep.pos.sub(nudges[0].pos) : this.gaps[empty].sub(sheep.pos);
                this.escape = [sheep.pos.add(direction.normalize().mul(60)), sheep.pos];
                sheep.state = SheepState.SPOOKED;
                this.walk(sheep, this.escape[0], dt);
                return false;
            }
            this.feedback = '';
            this.approach = null;
            sheep.state = SheepState.FLOCKING;
        }
        const reached = this.walk(sheep, target, dt, this.lesson.reactOnApproach ? 180 : 132);
        // The straggler follows the leader's current position, not its future goal.
        // They must catch up before the next turn and both must be inside to finish.
        if (this.sheep.length === 2 && !this.regrouping) {
            const follower = this.sheep[1];
            follower.state = SheepState.FLOCKING;
            const together = this.walk(follower, sheep.pos.add(shoulder), dt, 116);
            if (!together) return false;
        }
        if (!reached) return false;
        this.sheep.forEach(s => this.stop(s));
        if (this.regrouping) {
            this.regrouping = false;
            this.feedback = 'Together! Now guide the pair towards the pen.';
            return false;
        }
        const gaps = this.gaps;
        this.waypoint++;
        if (this.waypoint < this.lesson.drive!.length - 1) {
            if (this.gaps !== gaps && gaps.length) this.feedback = 'A new gap is open. Move the guard who is free.';
            return false;
        }
        this.sheep.forEach(s => s.state = SheepState.PENNED);
        return true;
    }

    private stop(sheep: Sheep) {
        sheep.vel = new Vector();
        sheep.state = SheepState.GRAZING;
    }

    private walk(sheep: Sheep, target: Vector, dt: number, speed = 132): boolean {
        const delta = target.sub(sheep.pos);
        sheep.vel = delta.normalize().mul(speed);
        sheep.angle = Math.atan2(delta.y, delta.x);
        if (delta.mag() <= dt * speed) {
            sheep.pos = target;
            return true;
        }
        sheep.pos = sheep.pos.add(sheep.vel.mul(dt));
        return false;
    }
}
