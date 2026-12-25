// JSContext evaluates a script, without a browser module loader. build:visionos
// uses esbuild to package just this API and the shared game rules into one IIFE.
import { DEFAULT_CONFIG } from './config.js';
import { Dog, Sheep, SheepState } from './entities.js';
import { LEVELS, LevelConfig } from './levels.js';
import Vector from './vector.js';

const width = 1200, height = 900;
const tick = 1 / 60; // State timers and braking in entities.ts are frame based.
let field: ReturnType<LevelConfig['setupEnvironment']>;
let dogs: Dog[], sheep: Sheep[];
let remainder = 0, complete = false;

export function levels(): string {
    return JSON.stringify(LEVELS.map(level => level.name));
}

export function load(index: number): string {
    const level = LEVELS[index];
    if (!Number.isInteger(index) || !level) throw new RangeError('Unknown level');
    field = level.setupEnvironment(width, height);
    const { sheepPanicRadius, sheepFlockRadius } = DEFAULT_CONFIG.settings;
    sheep = field.sheepSpawns.map(({x, y}, i) => {
        const animal = new Sheep(x, y, sheepPanicRadius, sheepFlockRadius);
        animal.angle = [.48, 1.9, 1.25, .14, 2.03][i % 5];
        return animal;
    });
    const active = DEFAULT_CONFIG.dogs.filter(d => level.availableDogs.includes(d.key));
    dogs = active.map(({id, name, key, color, personality}, i) => {
        const y = height / 2 + (i - (active.length - 1) / 2) * 80;
        const dog = new Dog(id, name, key, color, width * .15, y, personality);
        dog.selected = i === 0;
        return dog;
    });
    remainder = 0;
    complete = false;
    const { pen, obstacles, cliffs = [] } = field;
    return JSON.stringify({
        pen: { x: pen.x, y: pen.y, width: pen.width, height: pen.height },
        obstacles: obstacles.map(({pos, radius}) => ({ ...pos, radius })),
        cliffs: cliffs.map(({pos, width, height}) => ({ ...pos, width, height }))
    });
}

export function toggle(id: string): void {
    const dog = dogs.find(d => d.id === id);
    if (dog) dog.selected = !dog.selected;
}

export function move(x: number, y: number): void {
    if (complete || !(x >= 0 && x <= width && y >= 0 && y <= height)) return;
    const point = new Vector(x, y);
    for (const dog of dogs) {
        if (!dog.selected) continue;
        if (dog.destination && dog.destination.dist(point) > 22) dog.destination = null;
        dog.setDestination(x, y);
    }
}

function pose(animal: Dog | Sheep, index: number) {
    const dog = animal instanceof Dog;
    return {
        id: dog ? animal.id : 'sheep-' + index,
        x: animal.pos.x, y: animal.pos.y, angle: animal.angle,
        moving: animal.vel.mag() > 5, selected: dog && animal.selected,
        destination: dog ? animal.destination : null,
        state: dog ? 'dog' : animal.state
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
        for (const s of sheep) s.updateSheep(tick, dogs, sheep, obstacles, pen, width, height, cliffs);
        complete = sheep.every(s => s.state === SheepState.FALLEN || pen.contains(s));
    }
    let penned = 0, fallen = 0;
    for (const s of sheep) {
        if (s.state === SheepState.FALLEN) fallen++;
        else if (pen.contains(s)) penned++;
    }
    return JSON.stringify({ dogs: dogs.map(pose), sheep: sheep.map(pose), penned, fallen, complete });
}
