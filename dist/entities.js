import Vector from './vector.js';
export class Entity {
    pos;
    vel;
    radius;
    color;
    angle = 0;
    animTime = 0;
    constructor(x, y, radius, color) {
        this.pos = new Vector(x, y);
        this.vel = new Vector(0, 0);
        this.radius = radius;
        this.color = color;
    }
}
export class Obstacle {
    pos;
    radius;
    constructor(x, y, radius) {
        this.pos = new Vector(x, y);
        this.radius = radius;
    }
}
export class Pen {
    x;
    y;
    width;
    height;
    center;
    gateSide;
    constructor(x, y, width, height, gateSide) {
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
        this.center = new Vector(x + width / 2, y + height / 2);
        this.gateSide = gateSide ?? (this.center.x < 600 ? 'right' : 'left');
    }
    get verticalGate() {
        return this.gateSide === 'left' || this.gateSide === 'right';
    }
    get gate() {
        switch (this.gateSide) {
            case 'left': return new Vector(this.x, this.center.y);
            case 'right': return new Vector(this.x + this.width, this.center.y);
            case 'top': return new Vector(this.center.x, this.y);
            case 'bottom': return new Vector(this.center.x, this.y + this.height);
        }
    }
    contains(entity) {
        return (entity.pos.x > this.x &&
            entity.pos.x < this.x + this.width &&
            entity.pos.y > this.y &&
            entity.pos.y < this.y + this.height);
    }
}
// The shared rail is never a gate. The white half comes first from
// top to bottom for a horizontal divider, left to right for a vertical one.
export function splitPen(x, y, width, height, split, whiteGate, blackGate) {
    const across = split === 'horizontal';
    if (whiteGate === (across ? 'bottom' : 'right') || blackGate === (across ? 'top' : 'left')) {
        throw new RangeError('Put both gates on the outside of the pen.');
    }
    const w = across ? width : width / 2;
    const h = across ? height / 2 : height;
    return {
        pen: new Pen(x, y, w, h, whiteGate),
        blackPen: new Pen(across ? x : x + w, across ? y + h : y, w, h, blackGate)
    };
}
export class Dog extends Entity {
    id;
    name;
    key;
    destination = null;
    stick;
    selected = false;
    personality;
    heading = 0;
    maxSpeed;
    constructor(id, name, key, color, x, y, personality) {
        super(x, y, 12, color);
        this.id = id;
        this.name = name;
        this.key = key;
        this.personality = personality;
        this.maxSpeed = 200 * personality.speed;
    }
    get waiting() {
        return !this.destination && !this.stick?.mag();
    }
    steer(direction) {
        this.destination = null;
        // Releasing or centring the stick plants the dog's feet, even on
        // a narrow crossing. A tap cancelled by another tap still coasts.
        if (!this.stick || !direction?.mag()) {
            this.vel = new Vector();
            this.animTime = 0;
        }
        this.stick = direction;
    }
    setDestination(x, y) {
        if (this.destination) {
            this.destination = null;
        }
        else {
            this.destination = new Vector(x, y);
        }
    }
    updateDog(dt, obstacles, canvasWidth, canvasHeight) {
        const previous = this.pos;
        if (this.stick) {
            // Ease into a turn over a few 60 Hz ticks. Unlike a destination
            // order, reversing the stick never sends the dog in a wide arc.
            const desired = this.stick.mul(this.maxSpeed);
            this.vel = this.vel.add(desired.sub(this.vel).mul(.6));
            this.pos = this.pos.add(this.vel.mul(dt));
        }
        else if (this.destination) {
            const toTarget = this.destination.sub(this.pos);
            const dist = toTarget.mag();
            if (dist < 8) {
                // Arrive
                this.destination = null;
                this.vel = new Vector();
            }
            else {
                // Turn toward destination
                const targetAngle = Math.atan2(toTarget.y, toTarget.x);
                let diff = targetAngle - this.heading;
                // Normalize to [-PI, PI]
                while (diff > Math.PI)
                    diff -= Math.PI * 2;
                while (diff < -Math.PI)
                    diff += Math.PI * 2;
                // Turn rate: obedient dogs turn faster
                const turnRate = (3 + this.personality.obedience * 5) * dt;
                // Distractibility adds wobble to heading
                const wobble = (Math.random() - 0.5) * this.personality.distractibility * 1.5 * dt;
                if (Math.abs(diff) < turnRate) {
                    this.heading = targetAngle;
                }
                else {
                    this.heading += Math.sign(diff) * turnRate;
                }
                this.heading += wobble;
                // Move forward along heading at constant speed, slow near target
                const speed = dist < 30 ? this.maxSpeed * (dist / 30) : this.maxSpeed;
                this.vel = new Vector(Math.cos(this.heading), Math.sin(this.heading)).mul(speed);
                this.pos = this.pos.add(this.vel.mul(dt));
            }
        }
        else {
            this.vel = this.vel.mul(0.85); // Friction when idle
            this.pos = this.pos.add(this.vel.mul(dt));
        }
        // Slide around obstacles
        for (const obs of obstacles) {
            const dist = this.pos.dist(obs.pos);
            const combinedRadius = this.radius + obs.radius;
            if (dist < combinedRadius) {
                const push = this.pos.sub(obs.pos).normalize().mul(combinedRadius);
                this.pos = obs.pos.add(push);
            }
        }
        // Canvas bounds
        this.pos.x = Math.max(this.radius, Math.min(canvasWidth - this.radius, this.pos.x));
        this.pos.y = Math.max(this.radius, Math.min(canvasHeight - this.radius, this.pos.y));
        // A dog pressing against a wall must not drive the flock at a run.
        if (this.stick)
            this.vel = this.pos.sub(previous).div(dt);
        if (this.vel.mag() > 5) {
            this.angle = Math.atan2(this.vel.y, this.vel.x);
            if (this.stick)
                this.heading = this.angle;
            this.animTime += dt * (this.vel.mag() / 20);
        }
        else {
            this.animTime = 0;
        }
    }
}
export var SheepState;
(function (SheepState) {
    SheepState["GRAZING"] = "grazing";
    SheepState["FLOCKING"] = "flocking";
    SheepState["SPOOKED"] = "spooked";
    SheepState["PENNED"] = "penned";
})(SheepState || (SheepState = {}));
export class Sheep extends Entity {
    warnRadius;
    black;
    state = SheepState.GRAZING;
    constructor(x, y, warnRadius, black = false) {
        super(x, y, 8, black ? 'black' : 'white');
        this.warnRadius = warnRadius;
        this.black = black;
    }
}
