// JSContext evaluates a script, without a browser module loader. build:visionos
// uses esbuild to package just this API and the shared game rules into one IIFE.
import { Dog, Sheep } from './entities.js';
import { LEVELS } from './levels.js';
import { chapters } from './story.js';
import { createSession } from './session.js';

let session: ReturnType<typeof createSession>;

export function levels(): string {
    return JSON.stringify(LEVELS.map(level => level.name).concat(chapters));
}

export function load(index: number): string {
    session = createSession(index);
    const { chapter, field } = session;
    const { pen, obstacles, cliffs = [] } = field;
    return JSON.stringify({
        chapter,
        pen: { x: pen.x, y: pen.y, width: pen.width, height: pen.height },
        obstacles: obstacles.map(({pos, radius}) => ({ ...pos, radius })),
        cliffs: cliffs.map(({pos, width, height}) => ({ ...pos, width, height }))
    });
}

export function toggle(id: string): void {
    const { dogs, journey } = session;
    const dog = dogs.find(d => d.id === id);
    if (dog && dog !== journey?.lost) dog.selected = !dog.selected;
}

export function move(x: number, y: number): void {
    session.move(x, y);
}

function pose(animal: Dog | Sheep, index: number, complete: boolean) {
    const dog = animal instanceof Dog;
    return {
        id: dog ? animal.id : 'sheep-' + index,
        x: animal.pos.x, y: animal.pos.y, angle: animal.angle,
        moving: animal.vel.mag() > 5, selected: dog && animal.selected,
        destination: dog ? animal.destination : null,
        state: dog ? (animal === session.journey?.lost && !complete ? 'lost' : 'dog') : animal.state
    };
}

export function step(seconds: number): string {
    const score = session.step(seconds);
    const toPose = (animal: Dog | Sheep, i: number) => pose(animal, i, score.complete);
    return JSON.stringify({ dogs: session.dogs.map(toPose), sheep: session.sheep.map(toPose), ...score });
}
