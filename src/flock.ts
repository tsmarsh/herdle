import { Dog, Obstacle, Pen, Sheep, SheepState } from './entities.js';
import { Predator, startleRadius, startles } from './predators.js';
import Vector from './vector.js';

interface Pasture {
    pen: Pen;
    blackPen?: Pen;
    obstacles: Obstacle[];
    water: { x: number; y: number; width: number; height: number }[];
    timid?: boolean;
    predators?: Predator[];
}

const width = 1200, height = 900;
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high));
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y;

function steering(sheep: Sheep, flock: Sheep[], dogs: Dog[], field: Pasture) {
    if (sheep.state === SheepState.PENNED) return { desired: new Vector(), spooked: false };
    let pressure = new Vector();
    let spooked = false;
    for (const dog of dogs) {
        const away = sheep.pos.sub(dog.pos);
        const distance = away.mag();
        const bouncy = field.timid && dog.id === 'shep';
        const range = sheep.warnRadius * (bouncy ? 1.2 : 1);
        if (distance >= range) continue;
        const direction = distance ? away.div(distance) : dog.vel.normalize();
        const approach = clamp(dot(dog.vel, direction) / 200, 0, 1);
        const strength = Math.sqrt(1 - distance / range);
        const pace = bouncy ? 360 : dog.id === 'fido' ? 185 : 255;
        // A pursuing dog carries a sheep forward. Blend in its actual stride
        // so tiny offsets don't grow into a sideways bolt over a long run.
        const forward = dog.vel.normalize();
        const offset = Math.abs(forward.x * away.y - forward.y * away.x);
        const pursuit = .86 * clamp((32 - offset) / 14, 0, 1) * clamp(dot(dog.vel, direction) / 100, 0, 1);
        const heading = direction.mul(1 - pursuit).add(forward.mul(pursuit));
        pressure = pressure.add(heading.mul(strength * (pace + 24 * approach)));
        if (bouncy || distance < range * .4) spooked = true;
    }

    for (const predator of field.predators ?? []) {
        if (!startles(predator, sheep, field)) continue;
        const away = sheep.pos.sub(predator.pos);
        pressure = pressure.add(away.normalize().mul(startleRadius - away.mag()));
        spooked = true;
    }

    // Keep a little room between neighbours, but match the pace of a nearby
    // flock and turn back towards it before it drifts out of sight.
    let cohesion = new Vector(), alignment = new Vector(), separation = new Vector();
    let count = 0;
    for (const other of flock) {
        if (sheep === other || other.state === SheepState.PENNED) continue;
        const offset = other.pos.sub(sheep.pos);
        const distance = offset.mag();
        if (distance >= 160) continue;
        // When a dog slips between neighbours, let them break formation.
        // They can draw together again as soon as the dog steps aside.
        if (dogs.some(d => dot(sheep.pos.sub(d.pos), other.pos.sub(d.pos)) <= 0)) continue;
        count++;
        if (distance < 48) {
            separation = separation.sub(offset.normalize().mul(5 * (48 - distance)));
        } else {
            cohesion = cohesion.add(offset.normalize().mul(1.5 * (distance - 48)));
        }
        alignment = alignment.add(other.vel);
    }
    const company = cohesion.add(alignment.mul(.42)).div(count);
    const desired = pressure.add(separation).add(company.mul(spooked ? .35 : 1));
    return { desired: desired.limit(spooked ? 290 : 215), spooked };
}

// All rails, banks and rocks have the same contact response. Remove inward
// velocity at the surface, preserving the component that slides along it.
function move(sheep: Sheep, velocity: Vector, field: Pasture, dt: number) {
    let pos = sheep.pos.add(velocity.mul(dt));
    function avoid(normal: Vector, clearance: number, margin: number) {
        if (clearance >= margin) return;
        const inward = dot(velocity, normal);
        if (clearance < 0) {
            pos = pos.sub(normal.mul(clearance));
            if (inward < 0) velocity = velocity.sub(normal.mul(inward));
        }
        velocity = velocity.add(normal.mul((margin - clearance) * dt * 20));
    }
    function surface(x: number, y: number, w: number, h: number) {
        const away = pos.sub(new Vector(clamp(pos.x, x, x + w), clamp(pos.y, y, y + h)));
        avoid(away.normalize(), away.mag() - sheep.radius, 28);
    }
    for (const rock of field.obstacles) {
        const away = pos.sub(rock.pos);
        avoid(away.normalize(), away.mag() - rock.radius - sheep.radius, 32);
    }
    for (const bank of field.water) surface(bank.x, bank.y, bank.width, bank.height);
    function rails(pen: Pen, closed: boolean) {
        const opening = closed ? undefined : pen.gateSide;
        // The white half already supplied the shared divider. Skip its
        // twin so a sheep sliding along it feels the usual rail pressure.
        const white = field.pen;
        const sharedTop = pen.x === white.x && pen.y === white.y + white.height;
        const sharedLeft = pen.y === white.y && pen.x === white.x + white.width;
        if (opening !== 'top' && !sharedTop) surface(pen.x, pen.y, pen.width, 0);
        if (opening !== 'bottom') surface(pen.x, pen.y + pen.height, pen.width, 0);
        if (opening !== 'left' && !sharedLeft) surface(pen.x, pen.y, 0, pen.height);
        if (opening !== 'right') surface(pen.x + pen.width, pen.y, 0, pen.height);
    }
    // At the wrong gate a sheep balks, but can still slide along the fence
    // or be turned away. It never gets trapped inside the wrong enclosure.
    rails(field.pen, sheep.black);
    if (field.blackPen) rails(field.blackPen, !sheep.black);
    // Leave enough space for a dog to get behind a sheep along the field edge.
    avoid(new Vector(1, 0), pos.x - 32, 52);
    avoid(new Vector(-1, 0), width - 32 - pos.x, 52);
    avoid(new Vector(0, 1), pos.y - 32, 52);
    avoid(new Vector(0, -1), height - 32 - pos.y, 52);
    sheep.pos = pos;
    sheep.vel = velocity;
}

// Decide from one snapshot, then integrate each animal exactly once. The pen
// is only a physical enclosure. Neither it nor any dog order steers a sheep.
export function stepFlock(flock: Sheep[], dogs: Dog[], field: Pasture, dt: number) {
    const moves = flock.map(s => steering(s, flock, dogs, field));
    for (const [i, sheep] of flock.entries()) {
        // Keep rolling just inside the gate to make room for the next sheep.
        // Penned animals are safe and no longer respond to the dogs.
        const safe = sheep.state === SheepState.PENNED;
        if (safe && sheep.vel.mag() === 0) continue;
        const { desired, spooked } = moves[i];
        const response = 1 - Math.exp(-dt * (safe ? 2.5 : spooked ? 10 : 6));
        move(sheep, sheep.vel.add(desired.sub(sheep.vel).mul(response)), field, dt);
        const speed = sheep.vel.mag();
        if (speed > 5) {
            sheep.angle = Math.atan2(sheep.vel.y, sheep.vel.x);
            sheep.animTime += dt * speed / 20;
        } else sheep.animTime = 0;
        const pen = sheep.black ? field.blackPen : field.pen;
        if (safe) {
            if (speed < 1) sheep.vel = new Vector();
        } else if (pen?.contains(sheep) && (pen.verticalGate
            ? Math.abs(pen.center.x - sheep.pos.x) <= pen.width / 2 - 24
            : Math.abs(pen.center.y - sheep.pos.y) <= pen.height / 2 - 24)) {
            sheep.state = SheepState.PENNED;
        } else if (spooked) sheep.state = SheepState.SPOOKED;
        else if (speed > 1 || desired.mag() > 1) sheep.state = SheepState.FLOCKING;
        else {
            sheep.state = SheepState.GRAZING;
            sheep.vel = new Vector();
        }
    }
    if (flock.every(s => s.state === SheepState.PENNED)) {
        for (const sheep of flock) sheep.vel = new Vector();
    }
}
