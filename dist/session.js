import { DEFAULT_CONFIG } from './config.js';
import { startleRoll, trackDroppings } from './droppings.js';
import { Dog, Sheep, SheepState } from './entities.js';
import { scoreChapter } from './score.js';
import { chapters, Journey, lessons, storyField } from './story.js';
import Vector from './vector.js';
import { Voices } from './voices.js';
const width = 1200, height = 900;
const tick = 1 / 60; // Dog braking in entities.ts is frame based.
// One mutable session per pasture. Both the browser and JavaScriptCore use
// these same entities, movement rules and fixed simulation clock.
export function createSession(chapter, config = DEFAULT_CONFIG, roll = startleRoll()) {
    if (!Number.isInteger(chapter) || chapter < 0 || chapter >= chapters.length)
        throw new RangeError('Unknown chapter');
    const field = storyField(chapter);
    const sheep = field.sheepSpawns.map(({ x, y }, i) => {
        const animal = new Sheep(x, y, config.settings.sheepFlockRadius);
        animal.angle = [.48, 1.9, 1.25, .14, 2.03][i % 5];
        return animal;
    });
    const lesson = lessons[chapter];
    const active = lesson.timid ? config.dogs.filter(d => d.id === 'shep' || d.id === 'fido')
        : config.dogs.slice(0, lesson.team + (lesson.friends?.length ?? 0));
    const teamSize = lesson.team;
    const dogs = active.map(({ id, name, key, color, personality }, i) => {
        // Stagger the pack so the front dogs leave the back row visible at tabletop height.
        const x = lesson.dogStart?.x ?? (teamSize === 1 ? width * .15 : (i % 2 === 0 ? 210 : 125));
        const y = lesson.dogStart?.y ?? height / 2 + (i - (teamSize - 1) / 2) * 120;
        const dog = new Dog(id, name, key, color, x, y, personality);
        dog.selected = i === 0;
        return dog;
    });
    const journey = new Journey(lesson, dogs, sheep, field);
    const voices = new Voices(sheep, lesson.sheepVoice);
    const droppings = trackDroppings(sheep, field, roll);
    let remainder = 0, complete = false;
    let clicks = 0, elapsedTicks = 0;
    const commanded = new Set();
    function move(x, y) {
        if (complete || !(x >= 0 && x <= width && y >= 0 && y <= height))
            return [];
        const point = new Vector(x, y);
        const sent = [];
        let ordered = false;
        for (const dog of dogs) {
            if (!dog.selected || journey.lostDogs.includes(dog))
                continue;
            const redirect = !!dog.destination;
            journey.order(dog, point);
            commanded.add(dog);
            ordered = true;
            if (dog.destination) {
                if (!sent.length)
                    voices.order(dog, redirect, elapsedTicks);
                sent.push(dog);
            }
        }
        // One field command can direct the whole pack or cancel a previous order.
        if (ordered)
            clicks++;
        return sent;
    }
    function step(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0)
            throw new RangeError('Invalid time step');
        // Bound catch-up after suspension. A zero step only reads the current frame.
        remainder += Math.min(seconds, .05);
        while (!complete && remainder >= tick) {
            remainder -= tick;
            if (clicks > 0)
                elapsedTicks++;
            for (const dog of dogs) {
                const previous = dog.pos;
                dog.updateDog(tick, field.obstacles, width, height);
                if (field.water.length && journey.checkBank(dog, previous))
                    voices.water(dog, elapsedTicks);
            }
            complete = journey.update(tick);
            if (clicks) {
                voices.update(journey, elapsedTicks);
                droppings.update();
            }
        }
        let penned = journey.arrived;
        for (const s of sheep) {
            if (s.state === SheepState.PENNED)
                penned++;
        }
        const dogsUsed = commanded.size;
        const scorecard = complete ? scoreChapter(chapter, { elapsedTicks, clicks, dogsUsed }) : null;
        return { penned, complete, clicks, elapsedTicks, dogsUsed, scorecard };
    }
    return { field, chapter, journey, dogs, sheep, move, step, takeVoice: () => voices.take(), takeDroppings: droppings.take };
}
