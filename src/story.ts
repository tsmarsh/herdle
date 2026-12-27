import { Dog, Obstacle, Pen, Sheep, SheepState } from './entities.js';
import { dogsNeeded, guardSpot, type Predator, type PredatorStart, spawnPredator, stepPredators } from './predators.js';
import { stepFlock } from './flock.js';
import { passages } from './passages.js';
import Vector from './vector.js';

const bankWarning = 'Deep water! Take the dry path below the bank.';

export type Weather = 'storm' | 'rain' | 'clearing' | 'clear';
export interface Water { x: number; y: number; width: number; height: number }

export interface Lesson {
    team: number;
    predators?: PredatorStart[];
    dogStart?: Vector;
    weather?: Weather;
    friends?: Vector[];
    // Shep runs on each time Ace catches up.
    chase?: Vector[];
    obstacles?: Obstacle[];
    water?: Water[];
    trail?: Vector[];
    flock?: Vector[];
    blackFlock?: Vector[];
    blackPen?: Pen;
    sheepVoice?: 'lamb' | 'ewe';
    pen?: Pen;
    watches?: Vector[];
    nextWatch?: Vector[];
    timid?: boolean;
}

function at(x: number, y: number) { return new Vector(x, y); }
function row(x: number, ys: number[], radius: number) {
    return ys.map(y => new Obstacle(x, y, radius));
}

const pair = [at(960, 215), at(960, 685)];
function pasture(y: number, left = false) {
    return new Pen(left ? 60 : 850, y - 150, 290, 300);
}
const switchWatch = {
    watches: [at(330, 110), at(820, 140), at(795, 785)],
    nextWatch: [at(330, 110), at(365, 805), at(795, 785)]
};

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
    { team: 1, sheepVoice: 'lamb', dogStart: at(235, 450), flock: [at(475, 450)], pen: pasture(450) },
    { team: 1, sheepVoice: 'lamb', dogStart: at(520, 700), flock: [at(620, 490)], pen: pasture(490, true) },
    {
        // A single open end. Give Ace room to circle as the ewe clears the corner.
        team: 1, dogStart: at(175, 225), obstacles: row(585, [70, 185, 300, 415], 65),
        flock: [at(380, 270)], pen: pasture(595)
    },
    {
        // Reverse the bend and offset the gate so Ace must turn her back again.
        team: 1, dogStart: at(175, 580),
        obstacles: [new Obstacle(565, 445, 65), new Obstacle(583, 560, 65), new Obstacle(601, 675, 65)],
        flock: [at(365, 465)], pen: pasture(565)
    },
    // Learn to split up, then leave one dog on watch.
    { team: 2, friends: pair },
    { team: 2, friends: pair, obstacles: row(555, [218, 334, 450, 566, 682], 68) },
    { team: 2, watches: [at(650, 235)], flock: [at(470, 490)], pen: pasture(490) },
    {
        team: 2, watches: [at(705, 175)], obstacles: row(610, [380], 75),
        flock: [at(395, 345)], pen: pasture(610)
    },
    // Two sheep start apart, within reach of one another.
    { team: 1, flock: [at(490, 400), at(425, 650)], pen: pasture(400) },
    {
        team: 1, obstacles: row(655, [245, 375], 71),
        flock: [at(450, 280), at(390, 460)], pen: pasture(578)
    },
    // Fido's quiet approach settles nervous sheep.
    { team: 2, sheepVoice: 'lamb', timid: true, flock: [at(485, 465)], pen: pasture(465) },
    {
        team: 2, sheepVoice: 'lamb', timid: true, obstacles: row(630, [430, 565], 75),
        flock: [at(425, 645)], pen: pasture(240)
    },
    // Floodwater blocks dogs as well as sheep. The dry bank is below it.
    {
        team: 1, weather: 'rain', friends: [at(990, 270)],
        water: [{x:470, y:0, width:170, height:615}], trail: [at(370, 730), at(785, 730)]
    },
    {
        team: 1, weather: 'clearing', water: [{x:570, y:0, width:180, height:520}],
        flock: [at(365, 305)], pen: pasture(683)
    },
    // More than one guard. One of the vulnerable gaps changes at a bend.
    {
        team: 3, watches: [at(640, 190), at(650, 725)],
        flock: [at(470, 455)], pen: pasture(455)
    },
    {
        team: 4, ...switchWatch, obstacles: row(715, [300, 410], 63), flock: [at(440, 330)], pen: pasture(568)
    },
    // The last hill combines previously separate rules, with no special win conditions.
    { team: 2, timid: true, flock: [at(540, 365), at(394, 673)], pen: pasture(365) },
    {
        team: 2, water: [{x:420, y:0, width:180, height:530}], watches: [at(840, 280)],
        flock: [at(435, 695)], pen: pasture(695)
    },
    {
        team: 4, ...switchWatch, obstacles: row(715, [300, 410], 63),
        flock: [at(535, 320), at(375, 565)], pen: pasture(550)
    },
    // Night Watch. Hold the visitor at the edge of the field, then drive the flock.
    {
        team: 2, sheepVoice: 'lamb', predators: [{ kind: 'coyote', x: 480, y: 125 }],
        flock: [at(490, 515)], pen: pasture(515)
    },
    {
        team: 3, predators: [{ kind: 'wolf', x: 475, y: 115 }],
        water: [{x:630, y:0, width:160, height:445}],
        flock: [at(495, 585)], pen: pasture(585)
    },
    {
        team: 4, sheepVoice: 'lamb', predators: [{ kind: 'bear', x: 455, y: 110 }],
        obstacles: row(705, [285,405], 65),
        flock: [at(450, 640), at(615, 600)], pen: pasture(640)
    },
    // Two flocks came down together. First cut between them in open
    // grass, then drive along separate paths and finally leave a guard.
    {
        team: 1, dogStart: at(600, 630), sheepVoice: 'lamb',
        flock: [at(685, 450)], blackFlock: [at(515, 450)],
        pen: pasture(400), blackPen: pasture(400, true)
    },
    {
        team: 1, dogStart: at(445, 450), obstacles: row(690, [450], 60),
        flock: [at(525, 390)], blackFlock: [at(525, 510)],
        pen: pasture(250), blackPen: pasture(650)
    },
    {
        team: 2, watches: [at(445, 390)], water: [{x:545, y:342, width:225, height:100}],
        flock: [at(315, 320), at(700, 218)], blackFlock: [at(315, 460), at(755, 533)],
        pen: pasture(210), blackPen: pasture(595)
    }
];

export const chapters = passages.map(p => p.name);

export function weatherForChapter(chapter: number): Weather {
    return lessons[chapter]?.weather ?? 'clear';
}

export function storyField(chapter: number) {
    const { friends, pen, blackPen, obstacles = [], water = [], flock = [] } = lessons[chapter];
    const meeting = friends?.[0];
    const goal = meeting ? new Pen(meeting.x - 90, meeting.y - 90, 180, 180) : pen;
    if (!goal) throw new Error('A lesson needs a reunion or a pen');
    return { pen: goal, ...(blackPen && { blackPen }), obstacles, water, sheepSpawns: flock };
}

type Field = ReturnType<typeof storyField>;

// The paw is a suggestion to the player. It is never an input to the flock.
// Where a hedge or the brook cuts across the view, suggest the nearer open end.
function aimFrom(pos: Vector, field: Field, pen = field.pen): Vector {
    // Solve with the gate facing left, then restore pasture coordinates.
    const sign = pen.gateSide === 'left' || pen.gateSide === 'top' ? 1 : -1;
    const local = ({x,y}: Vector) => pen.verticalGate ? at(sign * x, y) : at(sign * y, x);
    const world = ({x,y}: Vector) => pen.verticalGate ? at(sign * x, y) : at(y, sign * x);
    const span = pen.verticalGate ? pen.height : pen.width;
    const start = local(pos), opening = local(pen.gate);
    if (opening.x - start.x < 40 && Math.abs(start.y - opening.y) > span / 2 - 18) {
        return world(at(opening.x - 110, start.y));
    }
    const bounds = [
        ...field.obstacles.map(({pos, radius}) => {
            const {x, y} = local(pos);
            return { x:x-radius, y:y-radius, width:2*radius, height:2*radius };
        }),
        ...field.water.map(({x, y, width, height}) => {
            const a = local(at(x, y)), b = local(at(x + width, y + height));
            return { x:Math.min(a.x, b.x), y:a.y, width:Math.abs(a.x - b.x), height:b.y - a.y };
        })
    ];
    return world(aroundBend(start, opening, bounds, pen.verticalGate ? 900 : 1200));
}

function aroundBend(pos: Vector, opening: Vector, bounds: Water[], depth: number) {
    const inside = at(opening.x + 65, opening.y);
    if (!bounds.length) return inside;
    const left = Math.min(...bounds.map(r => r.x)), right = Math.max(...bounds.map(r => r.x + r.width));
    if (pos.x >= right) return inside;
    const top = Math.min(...bounds.map(r => r.y)), bottom = Math.max(...bounds.map(r => r.y + r.height));
    const crossing = Math.max(pos.x, left);
    const y = pos.y + (opening.y - pos.y) * (crossing - pos.x) / (opening.x - pos.x);
    const exit = pos.y + (opening.y - pos.y) * (right - pos.x) / (opening.x - pos.x);
    if (Math.max(y, exit) < top - 32 || Math.min(y, exit) > bottom + 32) return inside;
    const turns = [top - 84, bottom + 84].filter(y => y > 30 && y < depth - 30);
    // Prefer room to turn over a marginally shorter squeeze against a fence.
    const cost = (y: number) => Math.abs(pos.y - y) + Math.abs(opening.y - y) - Math.min(y, depth - y, 200);
    const turn = turns.sort((a, b) => cost(a) - cost(b))[0];
    if (!turn) return inside;
    return at(Math.abs(pos.y - turn) > 45 && pos.x < left ? pos.x : right + 50, turn);
}

export class Journey {
    readonly lostDogs: Dog[];
    readonly predators: Predator[];
    private notice = '';
    private slidingAtBank?: Dog;
    private trailIndex = 0;
    private chase = 0;
    private started = false;
    private firstWatchCovered = false;
    private changedWatch = false;

    constructor(private lesson: Lesson, private dogs: Dog[], private sheep: Sheep[], private field: Field) {
        this.lostDogs = dogs.slice(lesson.team);
        this.predators = lesson.predators?.map(spawnPredator) ?? [];
        if (this.predators.length) stepPredators(this.predators, dogs, sheep, field, 0);
        lesson.friends?.forEach(({x, y}, i) => {
            const dog = this.lostDogs[i];
            dog.pos = at(x, y);
            dog.angle = 2.6;
        });
    }

    get blackPen() { return this.field.blackPen; }

    get gaps(): Vector[] {
        return (this.changedWatch ? this.lesson.nextWatch : this.lesson.watches) ?? [];
    }

    get guards(): (Dog | undefined)[] {
        return this.gaps.map(gap => this.dogs.find(d => d.waiting && d.pos.dist(gap) < 74));
    }

    get feedback(): string {
        if (this.slidingAtBank) return bankWarning;
        if (this.notice) return this.notice;
        const loose = this.predators.find(p => !p.held);
        if (loose) {
            const need = dogsNeeded(loose.kind) - loose.guardedBy;
            const more = loose.guardedBy ? ' more' : '';
            return `Send ${need}${more} dog${need === 1 ? '' : 's'} near the ${loose.kind} to hold it back.`;
        }
        if (this.blackPen) {
            const outside = this.sheep.filter(s => s.state !== SheepState.PENNED);
            for (const s of outside) {
                const other = s.black ? this.field.pen : this.blackPen;
                const delta = s.pos.sub(other.gate);
                if (other.verticalGate
                    ? Math.abs(delta.x) < 48 && Math.abs(delta.y) < other.height / 2
                    : Math.abs(delta.y) < 48 && Math.abs(delta.x) < other.width / 2) {
                    return s.black ? 'Wrong gate! Turn the black sheep towards the black sign.'
                        : 'Wrong gate! Turn the white sheep towards the white sign.';
                }
            }
            if (outside.length && outside.length < this.sheep.length) {
                if (outside.every(s => s.black)) return 'The white sheep are safe. Guide the black sheep to the black sign.';
                if (outside.every(s => !s.black)) return 'The black sheep are safe. Guide the white sheep to the white sign.';
            }
        }
        if (this.predators.length) {
            const kind = this.predators[0].kind;
            const held = this.predators.length > 1 ? 'Predators' : kind[0].toUpperCase() + kind.slice(1);
            return held + (this.blackPen ? ' held. Guide each sheep to its matching sign.' :
                ' held. Keep the guards close and guide the flock home.');
        }
        if (this.lesson.timid && this.sheep.some(s => s.state === SheepState.SPOOKED)) {
            return 'The lamb is startled. Keep Shep back and give Fido room to work.';
        }
        if (!this.blackPen && this.sheep.length > 1 && this.sheep.filter(s => s.state === SheepState.PENNED).length === 1) {
            return 'One lamb is safe. Guide the other through the open side of the pen.';
        }
        return '';
    }

    get regrouping(): boolean {
        if (this.blackPen) return false;
        const [a, b] = this.sheep;
        return !!b && a.state !== SheepState.PENNED && b.state !== SheepState.PENNED && a.pos.dist(b.pos) > 145;
    }

    get guidePoint(): Vector | undefined {
        if (this.lesson.friends) return this.lesson.trail?.[this.trailIndex];
        const loose = this.sheep.filter(s => s.state !== SheepState.PENNED);
        if (!loose.length) return;
        // Work on one fleece at a time. A mixed pair should never get the
        // old regrouping cue to bring the strays back together.
        if (this.blackPen) {
            for (const ewe of loose) {
                const friend = loose.find(s => s.black !== ewe.black && ewe.pos.dist(s.pos) < 180);
                if (friend) return ewe.pos.add(friend.pos).mul(.5);
            }
        }
        const first = loose[0];
        const stray = this.blackPen ? undefined : loose[1];
        const apart = this.regrouping;
        const center = !stray ? first.pos : apart ? stray.pos : first.pos.add(stray.pos).mul(.5);
        const aim = apart ? first.pos : aimFrom(center, this.field, first.black ? this.blackPen : this.field.pen);
        const behind = center.sub(aim).normalize();
        const dog = this.dogs.find(d => d.selected);
        const offset = dog?.pos.sub(center);
        const radius = first.warnRadius;
        let mark = center.add(behind.mul(Math.min(85, radius * .7)));
        // From the wrong side, suggest a wide approach before closing in.
        // Cutting straight across would drive the sheep away from the gate.
        if (offset && offset.mag() > radius + 15) {
            const projection = offset.x * behind.x + offset.y * behind.y;
            if (projection < offset.mag() * .55) {
                const flank = at(-behind.y, behind.x);
                const side = offset.x * flank.x + offset.y * flank.y < 0 ? -1 : 1;
                mark = center.add(flank.mul(side * (radius + 55))).add(behind.mul(radius + 55));
            }
        }
        return at(Math.max(12, Math.min(1188, mark.x)), Math.max(12, Math.min(888, mark.y)));
    }

    rescuer(friend: Dog): Dog | undefined {
        if (friend.destination) return;
        return this.dogs.find(d => !this.lostDogs.includes(d) &&
            (this.lostDogs.length === 1 || d.waiting) && d.pos.dist(friend.pos) < 90);
    }

    get arrived(): number {
        return this.lostDogs.filter(friend => this.rescuer(friend)).length;
    }

    steer(dog: Dog, direction: Vector) {
        this.notice = '';
        this.started = true;
        dog.steer(direction);
    }

    order(dog: Dog, point: Vector) {
        this.notice = '';
        const predator = this.predators.find(p => p.pos.dist(point) < 28);
        if (predator) point = guardSpot(predator, dog, this.dogs, this.field);
        if (this.lostDogs.length > 1) {
            const friend = this.lostDogs.find(d => d.pos.dist(point) < 70);
            if (friend) {
                // A rescuer must come to a full stop beside each waiting dog.
                // Along the left fence only the right-hand spot is reachable.
                const offset = friend.pos.x - 68 < dog.radius ? 68 : -68;
                point = at(friend.pos.x + offset, friend.pos.y);
            }
        }
        if (dog.destination && dog.destination.dist(point) > 22) dog.destination = null;
        dog.setDestination(point.x, point.y);
        if (dog.destination) this.started = true;
    }

    // At a fixed 60 Hz even the fastest dog travels less than its radius per tick.
    checkBank(dog: Dog, previous: Vector, steering = false) {
        const r = dog.radius;
        const wet = (p: Vector) => this.field.water.some(({x,y,width,height}) =>
            p.x > x-r && p.x < x+width+r && p.y > y-r && p.y < y+height+r);
        if (!wet(dog.pos)) {
            if (this.slidingAtBank === dog) this.slidingAtBank = undefined;
            return false;
        }
        if (steering) {
            this.slidingAtBank = dog;
            // Slide along the dry edge, checking the entire shoreline so
            // an adjoining pool or rock still blocks a turn at a corner.
            const dry = (p: Vector) => !wet(p) &&
                this.field.obstacles.every(o => p.dist(o.pos) >= r + o.radius);
            const alongX = at(dog.pos.x, previous.y);
            const alongY = at(previous.x, dog.pos.y);
            dog.pos = dry(alongX) ? alongX : dry(alongY) ? alongY : previous;
            if (dog.pos.x === previous.x) dog.vel.x = 0;
            if (dog.pos.y === previous.y) dog.vel.y = 0;
            return true;
        }
        this.notice = bankWarning;
        // Cancel a blocked tap and face the way back for the next order.
        dog.heading = Math.atan2(previous.y - dog.pos.y, previous.x - dog.pos.x);
        dog.pos = previous;
        dog.destination = null;
        dog.vel = new Vector();
        return true;
    }

    update(dt: number): boolean {
        if (!this.lesson.friends) return this.herd(dt);
        const next = this.lesson.trail?.[this.trailIndex];
        if (next && this.dogs[0].pos.dist(next) < 80) this.trailIndex++;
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

    private herd(dt: number): boolean {
        // Wait for the first order so a custom large pressure radius can't
        // start the lesson while the player is reading the instructions.
        if (!this.started) return false;
        const { pen, blackPen, obstacles, water } = this.field;
        const predators = this.predators;
        const drivers = predators.length ? stepPredators(predators, this.dogs, this.sheep, this.field, dt) : this.dogs;
        stepFlock(this.sheep, drivers, { pen, blackPen, obstacles, water, predators, timid: this.lesson.timid }, dt);
        const home = this.sheep.every(s => s.state === SheepState.PENNED);
        const safe = predators.every(p => p.held);
        if (!this.gaps.length) return home && safe;

        // A watch is a separate team objective. Sheep keep reacting to every
        // dog even when a gap is unattended. A missed watch can be made up.
        if (this.lesson.nextWatch && !this.changedWatch) {
            if (this.guards.every(Boolean)) this.firstWatchCovered = true;
            const pastRocks = this.sheep.every(s => obstacles.every(rock =>
                s.pos.y > rock.pos.y + rock.radius || s.pos.x > rock.pos.x + rock.radius));
            // Scenery beyond the pen must never let a team finish early on
            // the first watch. Every flock that is home has cleared the bend.
            if (this.firstWatchCovered && (pastRocks || home)) this.changedWatch = true;
        }
        if (!home || !safe) return false;
        const guards = this.guards;
        if (!guards.every(Boolean)) {
            this.notice = 'The sheep are safe. Leave a dog at each blue shield.';
            return false;
        }
        if (!this.dogs.some(d => !guards.includes(d) &&
            (d.pos.dist(pen.gate) < 220 || (blackPen && d.pos.dist(blackPen.gate) < 220)))) {
            this.notice = blackPen ? 'Leave a dog on watch. Bring the free dog to either gate.'
                : 'Leave the guards on watch. Bring the free dog to the pen gate.';
            return false;
        }
        return true;
    }
}
