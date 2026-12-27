// JSContext evaluates a script, without a browser module loader. build:visionos
// uses esbuild to package just this API and the shared game rules into one IIFE.
import { Dog } from './entities.js';
import { dogsNeeded, guardRadius } from './predators.js';
import { chapters, weatherForChapter } from './story.js';
import { passages as story } from './passages.js';
import { createSession } from './session.js';
let session;
export function passages() { return JSON.stringify(story); }
export function levels() {
    return JSON.stringify(chapters);
}
export function load(index) {
    session = createSession(index);
    const { chapter, field } = session;
    const { pen, obstacles, water } = field;
    return JSON.stringify({
        chapter, weather: weatherForChapter(chapter), water,
        pen: { x: pen.x, y: pen.y, width: pen.width, height: pen.height },
        obstacles: obstacles.map(({ pos, radius }) => ({ ...pos, radius }))
    });
}
export function toggle(id) {
    const { dogs, journey } = session;
    const dog = dogs.find(d => d.id === id);
    if (dog && !journey.lostDogs.includes(dog))
        dog.selected = !dog.selected;
}
export function move(x, y) {
    session.move(x, y);
}
function pose(animal, index, complete) {
    const dog = animal instanceof Dog;
    const lost = dog && !complete && session.journey.lostDogs.includes(animal);
    return {
        id: dog ? animal.id : 'sheep-' + index,
        x: animal.pos.x, y: animal.pos.y, angle: animal.angle,
        moving: animal.vel.mag() > 5, selected: dog && animal.selected,
        destination: dog ? animal.destination : null,
        matchedBy: lost ? session.journey.rescuer(animal)?.id : undefined,
        state: dog ? (lost ? 'lost' : 'dog') : animal.state
    };
}
export function step(seconds) {
    const score = session.step(seconds);
    const toPose = (animal, i) => pose(animal, i, score.complete);
    const { dogs, sheep, journey } = session;
    const guards = journey.guards;
    return JSON.stringify({
        dogs: dogs.map(toPose), sheep: sheep.map(toPose), ...score,
        predators: journey.predators.map(({ kind, pos, angle, moving, guardedBy, held }) => ({
            kind, ...pos, angle, moving, guardedBy, held, guardRadius, required: dogsNeeded(kind)
        })),
        voice: session.takeVoice(), droppings: session.takeDroppings(),
        guidePoint: journey.guidePoint, feedback: journey.feedback,
        regrouping: journey.regrouping,
        gaps: journey.gaps.map((gap, i) => ({ ...gap, guard: guards[i]?.id }))
    });
}
