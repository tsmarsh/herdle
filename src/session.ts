import { DEFAULT_CONFIG, DogConfig, GameConfig } from './config.js';
import { startleRoll, trackDroppings } from './droppings.js';
import { Dog, Sheep, SheepState } from './entities.js';
import { chapterPar, Par, scoreRun } from './score.js';
import { chapters, Journey, Lesson, lessons, storyField } from './story.js';
import Vector from './vector.js';
import { Voices } from './voices.js';

const width = 1200, height = 900;
const tick = 1 / 60; // Dog braking in entities.ts is frame based.

// One mutable session per pasture. Both the browser and JavaScriptCore use
// these same entities, movement rules and fixed simulation clock.
export function createSession(chapter: number, config: GameConfig = DEFAULT_CONFIG, roll = startleRoll()) {
    if (!Number.isInteger(chapter) || chapter < 0 || chapter >= chapters.length) throw new RangeError('Unknown chapter');
    const lesson = lessons[chapter];
    const active = lesson.timid ? config.dogs.filter(d => d.id === 'shep' || d.id === 'fido')
        : config.dogs.slice(0, lesson.team + (lesson.friends?.length ?? 0));
    const teamSize = lesson.team;
    const starts = active.map((config, i) => {
        // Stagger the pack so the front dogs leave the back row visible at tabletop height.
        const x = lesson.dogStart?.x ?? (teamSize === 1 ? width * .15 : (i % 2 === 0 ? 210 : 125));
        const y = lesson.dogStart?.y ?? height / 2 + (i - (teamSize - 1) / 2) * 120;
        return { config, x, y };
    });
    return createLessonSession({
        chapter, lesson, starts, field: storyField(chapter), par: chapterPar(chapter),
        flockRadius: config.settings.sheepFlockRadius, roll
    });
}

interface Setup {
    chapter?: number;
    lesson: Lesson;
    starts: { config: DogConfig; x: number; y: number }[];
    field: ReturnType<typeof storyField>;
    par: Par;
    flockRadius?: number;
    roll?: () => number;
}

// A playtest shares all the story rules but has no campaign progress slot.
export function createLessonSession({
    chapter = -1, lesson, starts, field, par,
    flockRadius = DEFAULT_CONFIG.settings.sheepFlockRadius, roll = startleRoll()
}: Setup) {
    const spawns = field.sheepSpawns.concat(lesson.blackFlock ?? []);
    const sheep = spawns.map(({x, y}, i) => {
        const animal = new Sheep(x, y, flockRadius, i >= field.sheepSpawns.length);
        animal.angle = [.48, 1.9, 1.25, .14, 2.03][i % 5];
        return animal;
    });
    const dogs = starts.map(({ config, x, y }, i) => {
        const { id, name, key, color, personality } = config;
        const dog = new Dog(id, name, key, color, x, y, { ...personality });
        dog.selected = i === 0 && lesson.team > 0;
        return dog;
    });
    const journey = new Journey(lesson, dogs, sheep, field);
    const voices = new Voices(sheep, lesson.sheepVoice);
    const droppings = trackDroppings(sheep, field, roll);
    let remainder = 0, complete = false;
    let clicks = 0, elapsedTicks = 0;
    let silver: true | undefined;
    const commanded = new Set<Dog>();

    let steering: Dog[] = [];
    let warnedAtBank = false;

    function steer(x: number, y: number, retarget = false): boolean {
        const length = Math.hypot(x, y);
        if (complete || !Number.isFinite(length)) return false;
        if (!steering.length || retarget) {
            // Switching dogs during a drag plants only the dogs left behind.
            // At rest, wait for actual movement before commanding the new pack.
            const starting = !steering.length;
            const next = length ? dogs.filter(dog => dog.selected && !journey.lostDogs.includes(dog)) : [];
            for (const dog of steering) if (!next.includes(dog)) dog.steer();
            steering = next;
            if (!steering.length) return false;
            if (starting) {
                silver = true;
                clicks = 0;
                warnedAtBank = false;
                voices.order(steering[0], !!steering[0].destination, elapsedTicks);
            }
            for (const dog of steering) commanded.add(dog);
        }
        const direction = new Vector(x, y).div(Math.max(1, length));
        for (const dog of steering) journey.steer(dog, direction);
        return true;
    }

    function stopSteering(): void {
        for (const dog of steering) dog.steer();
        steering.length = 0;
    }

    function move(x: number, y: number): Dog[] {
        if (complete || !(x >= 0 && x <= width && y >= 0 && y <= height)) return [];
        stopSteering();
        const point = new Vector(x, y);
        const sent: Dog[] = [];
        let ordered = false;
        for (const dog of dogs) {
            if (!dog.selected || journey.lostDogs.includes(dog)) continue;
            const redirect = !!dog.destination;
            journey.order(dog, point);
            commanded.add(dog);
            ordered = true;
            if (dog.destination) {
                if (!sent.length) voices.order(dog, redirect, elapsedTicks);
                sent.push(dog);
            }
        }
        // One field command can direct the whole pack or cancel a previous order.
        if (ordered && !silver) clicks++;
        return sent;
    }

    function step(seconds: number) {
        if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid time step');
        // Bound catch-up after suspension. A zero step only reads the current frame.
        remainder += Math.min(seconds, .05);
        while (!complete && remainder >= tick) {
            remainder -= tick;
            if (commanded.size) elapsedTicks++;
            for (const dog of dogs) {
                const previous = dog.pos;
                dog.updateDog(tick, field.obstacles, width, height);
                if (field.water.length) {
                    const manual = steering.includes(dog);
                    if (journey.checkBank(dog, previous, manual) && !(manual && warnedAtBank)) {
                        voices.water(dog, elapsedTicks);
                        if (manual) warnedAtBank = true;
                    }
                }
            }
            complete = journey.update(tick);
            if (complete) stopSteering();
            if (commanded.size) {
                voices.update(journey, elapsedTicks);
                droppings.update();
            }
        }
        let penned = journey.arrived;
        for (const s of sheep) {
            if (s.state === SheepState.PENNED) penned++;
        }
        const dogsUsed = commanded.size;
        const scorecard = complete ? scoreRun(par, { elapsedTicks, clicks, dogsUsed, silver }) : null;
        return { penned, complete, clicks, elapsedTicks, dogsUsed, scorecard, silver };
    }

    return { field, chapter, journey, dogs, sheep, move, steer, stopSteering, step, takeVoice: () => voices.take(), takeDroppings: droppings.take };
}
