import { Sheep, SheepState } from './entities.js';
import type { storyField } from './story.js';

type Field = ReturnType<typeof storyField>;
type Spot = { x: number, y: number };

// Use the meadow's random stream algorithm with a fresh seed per visit.
// Drawing from Math.random here would change the dogs' next strides.
let visit = 0;
export function startleRoll() {
    let seed = (Math.imul(Date.now() + visit++, 0x9e3779b1) >>> 0) % 2147483646 + 1;
    return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

function behind(animal: Sheep, field: Field): Spot {
    // Near a bank or rock, tuck the pile closer to the departing sheep.
    for (const offset of [26, 13]) {
        const x = animal.pos.x - offset * Math.cos(animal.angle);
        const y = animal.pos.y - offset * Math.sin(animal.angle);
        if (x < 10 || x > 1190 || y < 10 || y > 890) continue;
        if (field.water.some(w => x > w.x - 8 && x < w.x + w.width + 8 &&
            y > w.y - 8 && y < w.y + w.height + 8)) continue;
        if (field.obstacles.some(o => Math.hypot(x - o.pos.x, y - o.pos.y) < o.radius + 8)) continue;
        return { x, y };
    }
    return { x: animal.pos.x, y: animal.pos.y };
}

export function trackDroppings(flock: Sheep[], field: Field, roll: () => number) {
    const startled = new Set<Sheep>();
    let pending: Spot[] = [];

    function update() {
        for (const animal of flock) {
            if (animal.state !== SheepState.SPOOKED) {
                startled.delete(animal);
            } else if (!startled.has(animal)) {
                startled.add(animal);
                if (roll() < .2) pending.push(behind(animal, field));
            }
        }
    }

    function take() {
        const spots = pending;
        pending = [];
        return spots;
    }

    return { update, take };
}
