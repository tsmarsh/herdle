import { DEFAULT_CONFIG, GameConfig } from './config.js';
import { Dog, Sheep, SheepState } from './entities.js';
import { LEVELS, LevelConfig } from './levels.js';
import { chapters, Journey, lessons, storyField, type Water } from './story.js';
import Vector from './vector.js';

const width = 1200, height = 900;
const tick = 1 / 60; // State timers and braking in entities.ts are frame based.

// One mutable session per pasture. Both the browser and JavaScriptCore use
// these same entities, movement rules and fixed simulation clock.
export function createSession(index: number, config: GameConfig = DEFAULT_CONFIG) {
    const level = LEVELS[index];
    const chapter = index < LEVELS.length ? -1 : index - LEVELS.length;
    if (!Number.isInteger(index) || index < 0 || chapter >= chapters.length) throw new RangeError('Unknown level');
    const field: ReturnType<LevelConfig['setupEnvironment']> & {water?: Water[]} = level ? level.setupEnvironment(width, height) : storyField(chapter);
    const { sheepPanicRadius, sheepFlockRadius } = config.settings;
    const sheep = field.sheepSpawns.map(({x, y}, i) => {
        const animal = new Sheep(x, y, sheepPanicRadius, sheepFlockRadius);
        animal.angle = [.48, 1.9, 1.25, .14, 2.03][i % 5];
        return animal;
    });
    const lesson = lessons[chapter];
    const active = level ? config.dogs.filter(d => level.availableDogs.includes(d.key))
        : lesson.timid ? config.dogs.filter(d => d.id === 'shep' || d.id === 'fido')
        : config.dogs.slice(0, lesson.team + (lesson.friends?.length ?? 0));
    const teamSize = lesson?.team ?? active.length;
    const dogs = active.map(({id, name, key, color, personality}, i) => {
        // Stagger the pack so the front dogs leave the back row visible at tabletop height.
        const x = level || teamSize === 1 ? width * .15 : (i % 2 === 0 ? 210 : 125);
        const y = lesson && field.pen.x < 100 ? 745 : height / 2 + (i - (teamSize - 1) / 2) * (level ? 80 : 120);
        const dog = new Dog(id, name, key, color, x, y, personality);
        dog.selected = i === 0;
        return dog;
    });
    const journey = level ? undefined : new Journey(lesson, dogs, sheep);
    let remainder = 0, complete = false;

    function move(x: number, y: number): Dog[] {
        if (complete || !(x >= 0 && x <= width && y >= 0 && y <= height)) return [];
        const point = new Vector(x, y);
        const sent: Dog[] = [];
        for (const dog of dogs) {
            if (!dog.selected || journey?.lostDogs.includes(dog)) continue;
            const target = journey?.destination(dog, point) ?? point;
            if (dog.destination && dog.destination.dist(target) > 22) dog.destination = null;
            dog.setDestination(target.x, target.y);
            if (dog.destination) sent.push(dog);
        }
        return sent;
    }

    function step(seconds: number) {
        if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid time step');
        const { obstacles, cliffs, pen } = field;
        // Bound catch-up after suspension. A zero step only reads the current frame.
        remainder += Math.min(seconds, .05);
        while (!complete && remainder >= tick) {
            remainder -= tick;
            for (const dog of dogs) {
                const previous = dog.pos;
                dog.updateDog(tick, obstacles, width, height, cliffs);
                if (field.water?.length) journey?.checkBank(dog, previous);
            }
            if (journey) {
                complete = journey.update(tick);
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
        return { penned, fallen, complete };
    }

    return { field, chapter, journey, dogs, sheep, move, step };
}
