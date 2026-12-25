// JSContext evaluates a script, without a browser module loader. build:visionos
// uses esbuild to package just this API and the shared game rules into one IIFE.
import { DEFAULT_CONFIG } from './config.js';
import { Dog, Sheep, SheepState } from './entities.js';
import { LEVELS, LevelConfig } from './levels.js';
import { chapters, Journey, storyField } from './story.js';
import Vector from './vector.js';

const width = 1200, height = 900;
const tick = 1 / 60; // State timers and braking in entities.ts are frame based.
let field: ReturnType<LevelConfig['setupEnvironment']>;
let dogs: Dog[], sheep: Sheep[];
let journey: Journey | undefined;
let remainder = 0, complete = false;

export function levels(): string {
    return JSON.stringify(LEVELS.map(level => level.name).concat(chapters));
}

export function load(index: number): string {
    const level = LEVELS[index];
    const chapter = index < LEVELS.length ? -1 : index - LEVELS.length;
    if (!Number.isInteger(index) || index < 0 || chapter >= chapters.length) throw new RangeError('Unknown level');
    field = level ? level.setupEnvironment(width, height) : storyField(chapter);
    const { sheepPanicRadius, sheepFlockRadius } = DEFAULT_CONFIG.settings;
    sheep = field.sheepSpawns.map(({x, y}, i) => {
        const animal = new Sheep(x, y, sheepPanicRadius, sheepFlockRadius);
        animal.angle = [.48, 1.9, 1.25, .14, 2.03][i % 5];
        return animal;
    });
    const active = level ? DEFAULT_CONFIG.dogs.filter(d => level.availableDogs.includes(d.key))
        : DEFAULT_CONFIG.dogs.slice(0, chapter + 2);
    const teamSize = chapter >= 0 && chapter < 3 ? active.length - 1 : active.length;
    dogs = active.map(({id, name, key, color, personality}, i) => {
        // Stagger the pack so the front dogs leave the back row visible at tabletop height.
        const x = level || teamSize === 1 ? width * .15 : (i % 2 === 0 ? 210 : 125);
        const y = height / 2 + (i - (teamSize - 1) / 2) * (level ? 80 : 120);
        const dog = new Dog(id, name, key, color, x, y, personality);
        dog.selected = i === 0;
        return dog;
    });
    journey = level ? undefined : new Journey(chapter, field.pen, dogs);
    remainder = 0;
    complete = false;
    const { pen, obstacles, cliffs = [] } = field;
    return JSON.stringify({
        chapter,
        pen: { x: pen.x, y: pen.y, width: pen.width, height: pen.height },
        obstacles: obstacles.map(({pos, radius}) => ({ ...pos, radius })),
        cliffs: cliffs.map(({pos, width, height}) => ({ ...pos, width, height }))
    });
}

export function toggle(id: string): void {
    const dog = dogs.find(d => d.id === id);
    if (dog && dog !== journey?.lost) dog.selected = !dog.selected;
}

export function move(x: number, y: number): void {
    if (complete || !(x >= 0 && x <= width && y >= 0 && y <= height)) return;
    const point = new Vector(x, y);
    for (const dog of dogs) {
        if (!dog.selected) continue;
        const target = journey?.destination(dog, point) ?? point;
        if (dog.destination && dog.destination.dist(target) > 22) dog.destination = null;
        dog.setDestination(target.x, target.y);
    }
}

function pose(animal: Dog | Sheep, index: number) {
    const dog = animal instanceof Dog;
    return {
        id: dog ? animal.id : 'sheep-' + index,
        x: animal.pos.x, y: animal.pos.y, angle: animal.angle,
        moving: animal.vel.mag() > 5, selected: dog && animal.selected,
        destination: dog ? animal.destination : null,
        state: dog ? (animal === journey?.lost && !complete ? 'lost' : 'dog') : animal.state
    };
}

export function step(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid time step');
    const { obstacles, cliffs, pen } = field;
    // Bound catch-up after suspension. A zero step only reads the current frame.
    remainder += Math.min(seconds, .05);
    while (!complete && remainder >= tick) {
        remainder -= tick;
        for (const dog of dogs) dog.updateDog(tick, obstacles, width, height, cliffs);
        if (journey) {
            complete = journey.update(sheep, tick);
            continue;
        }
        for (const s of sheep) s.updateSheep(tick, dogs, sheep, obstacles, pen, width, height, cliffs);
        complete = sheep.every(s => s.state === SheepState.FALLEN || pen.contains(s));
    }
    let penned = journey?.arrived ?? 0, fallen = 0;
    for (const s of sheep) {
        if (s.state === SheepState.FALLEN) fallen++;
        else if (journey ? s.state === SheepState.PENNED : pen.contains(s)) penned++;
    }
    return JSON.stringify({ dogs: dogs.map(pose), sheep: sheep.map(pose), penned, fallen, complete });
}
