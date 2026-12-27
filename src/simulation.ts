// JSContext evaluates a script, without a browser module loader. build:visionos
// uses esbuild to package just this API and the shared game rules into one IIFE.
import { Dog, Sheep } from './entities.js';
import { dogsNeeded, guardRadius } from './predators.js';
import { chapters, weatherForChapter } from './story.js';
import { passages as story } from './passages.js';
import { createSession } from './session.js';
import { GamepadSticks } from './gamepad.js';

let session: ReturnType<typeof createSession>;
const sticks = new GamepadSticks();

export function passages(): string { return JSON.stringify(story); }

export function levels(): string {
    return JSON.stringify(chapters);
}

export function load(index: number): string {
    if (session) sticks.reset();
    session = createSession(index);
    const { chapter, field } = session;
    const { pen, blackPen, obstacles, water } = field;
    const rect = ({x, y, width, height, gateSide}: typeof pen) => ({x, y, width, height, gateSide});
    return JSON.stringify({
        chapter, weather: weatherForChapter(chapter), water,
        pen: rect(pen), blackPen: blackPen && rect(blackPen),
        obstacles: obstacles.map(({pos, radius}) => ({ ...pos, radius }))
    });
}

export function toggle(id: string): void {
    const { dogs, journey } = session;
    const dog = dogs.find(d => d.id === id);
    if (dog && !journey.lostDogs.includes(dog)) {
        resetGamepad();
        dog.selected = !dog.selected;
    }
}

export function move(x: number, y: number): void {
    resetGamepad();
    session.move(x, y);
}

// The native tabletop axes already line up with the ground. Ignore missing
// dogs when mapping portrait positions, just as the touch controls do.
export function gamepad(lx: number, ly: number, rx: number, ry: number, all: boolean, seconds: number) {
    const team = session.dogs.filter(dog => !session.journey.lostDogs.includes(dog));
    const { x, y, selection } = sticks.sample(lx, ly, rx, ry, all, team.length, seconds);
    if (selection) team.forEach((dog, index) => dog.selected = selection.includes(index));
    if (x || y) session.steer(x, y, !!selection);
    else session.stopSteering();
}

export function resetGamepad() {
    sticks.reset();
    session.stopSteering();
}

function pose(animal: Dog | Sheep, index: number, complete: boolean) {
    const dog = animal instanceof Dog;
    const lost = dog && !complete && session.journey.lostDogs.includes(animal);
    return {
        id: dog ? animal.id : 'sheep-' + index,
        x: animal.pos.x, y: animal.pos.y, angle: animal.angle,
        moving: animal.vel.mag() > 5, selected: dog && animal.selected,
        black: dog ? undefined : animal.black,
        destination: dog ? animal.destination : null,
        matchedBy: lost ? session.journey.rescuer(animal)?.id : undefined,
        state: dog ? (lost ? 'lost' : 'dog') : animal.state
    };
}

export function step(seconds: number): string {
    const score = session.step(seconds);
    const toPose = (animal: Dog | Sheep, i: number) => pose(animal, i, score.complete);
    const { dogs, sheep, journey } = session;
    const guards = journey.guards;
    return JSON.stringify({
        dogs: dogs.map(toPose), sheep: sheep.map(toPose), ...score,
        predators: journey.predators.map(({kind, pos, angle, moving, guardedBy, held}) => ({
            kind, ...pos, angle, moving, guardedBy, held, guardRadius, required: dogsNeeded(kind)
        })),
        voice: session.takeVoice(), droppings: session.takeDroppings(),
        guidePoint: journey.guidePoint, feedback: journey.feedback,
        regrouping: journey.regrouping,
        gaps: journey.gaps.map((gap, i) => ({...gap, guard: guards[i]?.id}))
    });
}
