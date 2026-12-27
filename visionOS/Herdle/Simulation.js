"use strict";
var Herdle = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // dist/simulation.js
  var simulation_exports = {};
  __export(simulation_exports, {
    gamepad: () => gamepad,
    levels: () => levels,
    load: () => load,
    move: () => move2,
    passages: () => passages2,
    resetGamepad: () => resetGamepad,
    step: () => step,
    toggle: () => toggle
  });

  // dist/vector.js
  var Vector = class _Vector {
    constructor(x = 0, y = 0) {
      __publicField(this, "x");
      __publicField(this, "y");
      this.x = x;
      this.y = y;
    }
    add(v) {
      return new _Vector(this.x + v.x, this.y + v.y);
    }
    sub(v) {
      return new _Vector(this.x - v.x, this.y - v.y);
    }
    mul(s) {
      return new _Vector(this.x * s, this.y * s);
    }
    div(s) {
      if (s === 0)
        return new _Vector();
      return new _Vector(this.x / s, this.y / s);
    }
    mag() {
      return Math.sqrt(this.x * this.x + this.y * this.y);
    }
    normalize() {
      const m = this.mag();
      if (m === 0)
        return new _Vector();
      return this.div(m);
    }
    limit(max) {
      if (this.mag() > max) {
        return this.normalize().mul(max);
      }
      return new _Vector(this.x, this.y);
    }
    dist(v) {
      return this.sub(v).mag();
    }
    static random(minX, minY, maxX, maxY) {
      return new _Vector(Math.random() * (maxX - minX) + minX, Math.random() * (maxY - minY) + minY);
    }
    static randomUnit() {
      const angle = Math.random() * Math.PI * 2;
      return new _Vector(Math.cos(angle), Math.sin(angle));
    }
  };

  // dist/entities.js
  var Entity = class {
    constructor(x, y, radius, color) {
      __publicField(this, "pos");
      __publicField(this, "vel");
      __publicField(this, "radius");
      __publicField(this, "color");
      __publicField(this, "angle", 0);
      __publicField(this, "animTime", 0);
      this.pos = new Vector(x, y);
      this.vel = new Vector(0, 0);
      this.radius = radius;
      this.color = color;
    }
  };
  var Obstacle = class {
    constructor(x, y, radius) {
      __publicField(this, "pos");
      __publicField(this, "radius");
      this.pos = new Vector(x, y);
      this.radius = radius;
    }
  };
  var Pen = class {
    constructor(x, y, width3, height3, gateSide) {
      __publicField(this, "x");
      __publicField(this, "y");
      __publicField(this, "width");
      __publicField(this, "height");
      __publicField(this, "center");
      __publicField(this, "gateSide");
      this.x = x;
      this.y = y;
      this.width = width3;
      this.height = height3;
      this.center = new Vector(x + width3 / 2, y + height3 / 2);
      this.gateSide = gateSide ?? (this.center.x < 600 ? "right" : "left");
    }
    get verticalGate() {
      return this.gateSide === "left" || this.gateSide === "right";
    }
    get gate() {
      switch (this.gateSide) {
        case "left":
          return new Vector(this.x, this.center.y);
        case "right":
          return new Vector(this.x + this.width, this.center.y);
        case "top":
          return new Vector(this.center.x, this.y);
        case "bottom":
          return new Vector(this.center.x, this.y + this.height);
      }
    }
    contains(entity) {
      return entity.pos.x > this.x && entity.pos.x < this.x + this.width && entity.pos.y > this.y && entity.pos.y < this.y + this.height;
    }
  };
  function splitPen(x, y, width3, height3, split, whiteGate, blackGate) {
    const across = split === "horizontal";
    if (whiteGate === (across ? "bottom" : "right") || blackGate === (across ? "top" : "left")) {
      throw new RangeError("Put both gates on the outside of the pen.");
    }
    const w = across ? width3 : width3 / 2;
    const h = across ? height3 / 2 : height3;
    return {
      pen: new Pen(x, y, w, h, whiteGate),
      blackPen: new Pen(across ? x : x + w, across ? y + h : y, w, h, blackGate)
    };
  }
  var Dog = class extends Entity {
    constructor(id, name, key, color, x, y, personality) {
      super(x, y, 12, color);
      __publicField(this, "id");
      __publicField(this, "name");
      __publicField(this, "key");
      __publicField(this, "destination", null);
      __publicField(this, "stick");
      __publicField(this, "selected", false);
      __publicField(this, "personality");
      __publicField(this, "heading", 0);
      __publicField(this, "maxSpeed");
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
      if (!this.stick || !direction?.mag()) {
        this.vel = new Vector();
        this.animTime = 0;
      }
      this.stick = direction;
    }
    setDestination(x, y) {
      if (this.destination) {
        this.destination = null;
      } else {
        this.destination = new Vector(x, y);
      }
    }
    updateDog(dt, obstacles, canvasWidth, canvasHeight) {
      const previous = this.pos;
      if (this.stick) {
        const desired = this.stick.mul(this.maxSpeed);
        this.vel = this.vel.add(desired.sub(this.vel).mul(0.6));
        this.pos = this.pos.add(this.vel.mul(dt));
      } else if (this.destination) {
        const toTarget = this.destination.sub(this.pos);
        const dist = toTarget.mag();
        if (dist < 8) {
          this.destination = null;
          this.vel = new Vector();
        } else {
          const targetAngle = Math.atan2(toTarget.y, toTarget.x);
          let diff = targetAngle - this.heading;
          while (diff > Math.PI)
            diff -= Math.PI * 2;
          while (diff < -Math.PI)
            diff += Math.PI * 2;
          const turnRate = (3 + this.personality.obedience * 5) * dt;
          const wobble = (Math.random() - 0.5) * this.personality.distractibility * 1.5 * dt;
          if (Math.abs(diff) < turnRate) {
            this.heading = targetAngle;
          } else {
            this.heading += Math.sign(diff) * turnRate;
          }
          this.heading += wobble;
          const speed = dist < 30 ? this.maxSpeed * (dist / 30) : this.maxSpeed;
          this.vel = new Vector(Math.cos(this.heading), Math.sin(this.heading)).mul(speed);
          this.pos = this.pos.add(this.vel.mul(dt));
        }
      } else {
        this.vel = this.vel.mul(0.85);
        this.pos = this.pos.add(this.vel.mul(dt));
      }
      for (const obs of obstacles) {
        const dist = this.pos.dist(obs.pos);
        const combinedRadius = this.radius + obs.radius;
        if (dist < combinedRadius) {
          const push = this.pos.sub(obs.pos).normalize().mul(combinedRadius);
          this.pos = obs.pos.add(push);
        }
      }
      this.pos.x = Math.max(this.radius, Math.min(canvasWidth - this.radius, this.pos.x));
      this.pos.y = Math.max(this.radius, Math.min(canvasHeight - this.radius, this.pos.y));
      if (this.stick)
        this.vel = this.pos.sub(previous).div(dt);
      if (this.vel.mag() > 5) {
        this.angle = Math.atan2(this.vel.y, this.vel.x);
        if (this.stick)
          this.heading = this.angle;
        this.animTime += dt * (this.vel.mag() / 20);
      } else {
        this.animTime = 0;
      }
    }
  };
  var SheepState;
  (function(SheepState2) {
    SheepState2["GRAZING"] = "grazing";
    SheepState2["FLOCKING"] = "flocking";
    SheepState2["SPOOKED"] = "spooked";
    SheepState2["PENNED"] = "penned";
  })(SheepState || (SheepState = {}));
  var Sheep = class extends Entity {
    constructor(x, y, warnRadius, black = false) {
      super(x, y, 8, black ? "black" : "white");
      __publicField(this, "warnRadius");
      __publicField(this, "black");
      __publicField(this, "state", SheepState.GRAZING);
      this.warnRadius = warnRadius;
      this.black = black;
    }
  };

  // dist/predators.js
  var guardRadius = 160;
  var startleRadius = 205;
  var sprint = { coyote: 165, wolf: 255, bear: 220 };
  function dogsNeeded(kind) {
    return { coyote: 1, wolf: 2, bear: 3 }[kind];
  }
  function spawnPredator({ kind, x, y }) {
    const pos = new Vector(x, y);
    return { kind, pos, intercept: pos, angle: 1.9, moving: false, guardedBy: 0, held: false };
  }
  function clear(a, b, field, radius = 0) {
    const v = b.sub(a);
    const length2 = v.x * v.x + v.y * v.y;
    for (const rock of field.obstacles) {
      const offset = rock.pos.sub(a);
      const t = length2 ? Math.max(0, Math.min(1, (v.x * offset.x + v.y * offset.y) / length2)) : 0;
      if (offset.sub(v.mul(t)).mag() < rock.radius + radius)
        return false;
    }
    function crosses({ x, y, width: width3, height: height3 }) {
      const w = width3 / 2 + radius, h = height3 / 2 + radius;
      const dx = (a.x + b.x) / 2 - (x + width3 / 2), dy = (a.y + b.y) / 2 - (y + height3 / 2);
      return Math.abs(dx) < w + Math.abs(v.x) / 2 && Math.abs(dy) < h + Math.abs(v.y) / 2 && (!length2 || Math.abs(dx * v.y - dy * v.x) < w * Math.abs(v.y) + h * Math.abs(v.x));
    }
    return !crosses(field.pen) && !(field.blackPen && crosses(field.blackPen)) && !field.water.some(crosses);
  }
  function guardSpot(predator, dog, dogs, field) {
    const center = predator.intercept;
    for (const radius of [96, 72]) {
      for (const i of [5, 3, 1, 7, 11, 9, 0, 2, 4, 6, 8, 10]) {
        const angle = i * Math.PI / 6;
        const spot = center.add(new Vector(Math.cos(angle), Math.sin(angle)).mul(radius));
        if (spot.x < 24 || spot.x > 1176 || spot.y < 24 || spot.y > 876)
          continue;
        if (dogs.some((d) => dog !== d && spot.dist(d.destination ?? d.pos) < 73))
          continue;
        if (clear(center, spot, field, dog.radius))
          return spot;
      }
    }
    return center;
  }
  function assignGuards(predators, dogs, field) {
    const assignments = /* @__PURE__ */ new Map();
    const nearby = new Map(predators.map((p) => [p, dogs.filter((d) => p.pos.dist(d.pos) <= guardRadius && clear(p.pos, d.pos, field)).sort((a, b) => p.pos.dist(a.pos) - p.pos.dist(b.pos))]));
    function assign(p, tried) {
      for (const dog of nearby.get(p)) {
        if (tried.has(dog))
          continue;
        tried.add(dog);
        const previous = assignments.get(dog);
        if (!previous || assign(previous, tried)) {
          assignments.set(dog, p);
          return true;
        }
      }
      return false;
    }
    for (const p of predators) {
      p.guardedBy = 0;
      while (p.guardedBy < dogsNeeded(p.kind) && assign(p, /* @__PURE__ */ new Set()))
        p.guardedBy++;
      p.held = p.guardedBy === dogsNeeded(p.kind);
    }
    return assignments;
  }
  function stepPredators(predators, dogs, sheep, field, dt) {
    const guards = assignGuards(predators, dogs, field);
    const loose = sheep.filter((s) => s.state !== SheepState.PENNED);
    for (const p of predators) {
      p.moving = false;
      p.intercept = p.pos;
      const target = loose.reduce((best, s) => !best || p.pos.dist(s.pos) < p.pos.dist(best.pos) ? s : best, void 0);
      if (!target)
        continue;
      const towards = target.pos.sub(p.pos);
      p.angle = Math.atan2(towards.y, towards.x);
      if (p.held)
        continue;
      const speed = p.guardedBy ? 24 / p.guardedBy : sprint[p.kind];
      const distance = towards.mag();
      const { x, y } = target.pos;
      const room = Math.min(x, y, 1200 - x, 900 - y) - guardRadius;
      const chase = distance - Math.max(74, startleRadius - room);
      if (chase <= 0)
        continue;
      const direction = towards.div(distance);
      const ahead = p.pos.add(direction.mul(Math.min(speed * 0.72, chase)));
      if (clear(p.pos, ahead, field, 12))
        p.intercept = ahead;
      const stride = Math.min(speed * dt, chase);
      if (stride <= 0)
        continue;
      const next = p.pos.add(direction.mul(stride));
      if (!clear(p.pos, next, field, 12))
        continue;
      p.pos = next;
      p.moving = true;
    }
    return dogs.filter((d) => !d.waiting || !guards.get(d)?.held);
  }
  function startles(p, sheep, field) {
    return !p.held && p.pos.dist(sheep.pos) < startleRadius && clear(p.pos, sheep.pos, field);
  }

  // dist/flock.js
  var width = 1200;
  var height = 900;
  var clamp = (n, low, high) => Math.max(low, Math.min(n, high));
  var dot = (a, b) => a.x * b.x + a.y * b.y;
  function steering(sheep, flock, dogs, field) {
    if (sheep.state === SheepState.PENNED)
      return { desired: new Vector(), spooked: false };
    let pressure = new Vector();
    let spooked = false;
    for (const dog of dogs) {
      const away = sheep.pos.sub(dog.pos);
      const distance = away.mag();
      const bouncy = field.timid && dog.id === "shep";
      const range = sheep.warnRadius * (bouncy ? 1.2 : 1);
      if (distance >= range)
        continue;
      const direction = distance ? away.div(distance) : dog.vel.normalize();
      const approach = clamp(dot(dog.vel, direction) / 200, 0, 1);
      const strength = Math.sqrt(1 - distance / range);
      const pace = bouncy ? 360 : dog.id === "fido" ? 185 : 255;
      const forward = dog.vel.normalize();
      const offset = Math.abs(forward.x * away.y - forward.y * away.x);
      const pursuit = 0.86 * clamp((32 - offset) / 14, 0, 1) * clamp(dot(dog.vel, direction) / 100, 0, 1);
      const heading = direction.mul(1 - pursuit).add(forward.mul(pursuit));
      pressure = pressure.add(heading.mul(strength * (pace + 24 * approach)));
      if (bouncy || distance < range * 0.4)
        spooked = true;
    }
    for (const predator of field.predators ?? []) {
      if (!startles(predator, sheep, field))
        continue;
      const away = sheep.pos.sub(predator.pos);
      pressure = pressure.add(away.normalize().mul(startleRadius - away.mag()));
      spooked = true;
    }
    let cohesion = new Vector(), alignment = new Vector(), separation = new Vector();
    let count = 0;
    for (const other of flock) {
      if (sheep === other || other.state === SheepState.PENNED)
        continue;
      const offset = other.pos.sub(sheep.pos);
      const distance = offset.mag();
      if (distance >= 160)
        continue;
      if (dogs.some((d) => dot(sheep.pos.sub(d.pos), other.pos.sub(d.pos)) <= 0))
        continue;
      count++;
      if (distance < 48) {
        separation = separation.sub(offset.normalize().mul(5 * (48 - distance)));
      } else {
        cohesion = cohesion.add(offset.normalize().mul(1.5 * (distance - 48)));
      }
      alignment = alignment.add(other.vel);
    }
    const company = cohesion.add(alignment.mul(0.42)).div(count);
    const desired = pressure.add(separation).add(company.mul(spooked ? 0.35 : 1));
    return { desired: desired.limit(spooked ? 290 : 215), spooked };
  }
  function move(sheep, velocity, field, dt) {
    let pos = sheep.pos.add(velocity.mul(dt));
    function avoid(normal, clearance, margin) {
      if (clearance >= margin)
        return;
      const inward = dot(velocity, normal);
      if (clearance < 0) {
        pos = pos.sub(normal.mul(clearance));
        if (inward < 0)
          velocity = velocity.sub(normal.mul(inward));
      }
      velocity = velocity.add(normal.mul((margin - clearance) * dt * 20));
    }
    function surface(x, y, w, h) {
      const away = pos.sub(new Vector(clamp(pos.x, x, x + w), clamp(pos.y, y, y + h)));
      avoid(away.normalize(), away.mag() - sheep.radius, 28);
    }
    for (const rock of field.obstacles) {
      const away = pos.sub(rock.pos);
      avoid(away.normalize(), away.mag() - rock.radius - sheep.radius, 32);
    }
    for (const bank of field.water)
      surface(bank.x, bank.y, bank.width, bank.height);
    function rails(pen, closed) {
      const opening = closed ? void 0 : pen.gateSide;
      const white = field.pen;
      const sharedTop = pen.x === white.x && pen.y === white.y + white.height;
      const sharedLeft = pen.y === white.y && pen.x === white.x + white.width;
      if (opening !== "top" && !sharedTop)
        surface(pen.x, pen.y, pen.width, 0);
      if (opening !== "bottom")
        surface(pen.x, pen.y + pen.height, pen.width, 0);
      if (opening !== "left" && !sharedLeft)
        surface(pen.x, pen.y, 0, pen.height);
      if (opening !== "right")
        surface(pen.x + pen.width, pen.y, 0, pen.height);
    }
    rails(field.pen, sheep.black);
    if (field.blackPen)
      rails(field.blackPen, !sheep.black);
    avoid(new Vector(1, 0), pos.x - 32, 52);
    avoid(new Vector(-1, 0), width - 32 - pos.x, 52);
    avoid(new Vector(0, 1), pos.y - 32, 52);
    avoid(new Vector(0, -1), height - 32 - pos.y, 52);
    sheep.pos = pos;
    sheep.vel = velocity;
  }
  function stepFlock(flock, dogs, field, dt) {
    const moves = flock.map((s) => steering(s, flock, dogs, field));
    for (const [i, sheep] of flock.entries()) {
      const safe = sheep.state === SheepState.PENNED;
      if (safe && sheep.vel.mag() === 0)
        continue;
      const { desired, spooked } = moves[i];
      const response = 1 - Math.exp(-dt * (safe ? 2.5 : spooked ? 10 : 6));
      move(sheep, sheep.vel.add(desired.sub(sheep.vel).mul(response)), field, dt);
      const speed = sheep.vel.mag();
      if (speed > 5) {
        sheep.angle = Math.atan2(sheep.vel.y, sheep.vel.x);
        sheep.animTime += dt * speed / 20;
      } else
        sheep.animTime = 0;
      const pen = sheep.black ? field.blackPen : field.pen;
      if (safe) {
        if (speed < 1)
          sheep.vel = new Vector();
      } else if (pen?.contains(sheep) && (pen.verticalGate ? Math.abs(pen.center.x - sheep.pos.x) <= pen.width / 2 - 24 : Math.abs(pen.center.y - sheep.pos.y) <= pen.height / 2 - 24)) {
        sheep.state = SheepState.PENNED;
      } else if (spooked)
        sheep.state = SheepState.SPOOKED;
      else if (speed > 1 || desired.mag() > 1)
        sheep.state = SheepState.FLOCKING;
      else {
        sheep.state = SheepState.GRAZING;
        sheep.vel = new Vector();
      }
    }
    if (flock.every((s) => s.state === SheepState.PENNED)) {
      for (const sheep of flock)
        sheep.vel = new Vector();
    }
  }

  // dist/passages.js
  var passages = [
    {
      name: "Caught in the Storm",
      lesson: "One dog",
      hint: "Send Ace to the heart over Shep by the haystack.",
      title: "There\u2019s Shep!",
      action: "Follow Shep",
      passage: "A wet nose pokes out of the hay. One sneeze, a flash of ginger fur and Shep is off again!"
    },
    {
      name: "A Flash of Ginger",
      lesson: "One dog",
      hint: "If Shep moves, give Ace a new destination. He can turn mid-stride.",
      title: "A break in the clouds",
      action: "Find a way round",
      passage: "The rain eases. Shep slips round the end of the hedge and gives a little yip. Your turn, Ace."
    },
    {
      name: "The Long Hedge",
      lesson: "Finding a route",
      hint: "Find the open end of the hedge. Send Ace there before aiming for Shep.",
      title: "A nose for apples",
      action: "Into the orchard",
      passage: "Shep has picked up a scent. It leads through two rows of apple trees, all the way to the brook."
    },
    {
      name: "The Old Orchard",
      lesson: "Finding a route",
      hint: "Look for the opening at the end of each row. Turn again between the trees.",
      title: "A tiny bleat",
      action: "Help the lamb",
      passage: "Shep trots ahead to find the others. Ace stays by the brook. A small, soggy lamb is looking for her pen."
    },
    {
      name: "By the Brook",
      lesson: "One sheep",
      hint: "Sheep move away from Ace. Keep sending him to the moving paw behind the lamb.",
      title: "A long, cool drink",
      action: "Cross the lane",
      passage: "The lamb dips her nose in the trough. Across the lane, a second lamb calls back. His gate faces the other way."
    },
    {
      name: "Across the Lane",
      lesson: "One sheep",
      hint: "Give the lamb a wide berth. Bring Ace round to the far side, then follow behind.",
      title: "Two damp noses",
      action: "Follow the wall",
      passage: "The lambs touch noses through the fence. Up the lane, another sheep has taken a wrong turn at the stone wall."
    },
    {
      name: "The Stone Wall",
      lesson: "Turning a sheep",
      hint: "Guide her along the wall. Once she clears the corner, bring Ace round to the side away from the pen.",
      title: "Round the corner",
      action: "Head uphill",
      passage: "A tail flicks as the ewe settles in the grass. A little higher up the hill, the storm has rolled stones across the path."
    },
    {
      name: "The Switchback",
      lesson: "Turning a sheep",
      hint: "Swing wide around the rocks. Once she\u2019s past them, circle again to turn her back towards the gate.",
      title: "Two answering barks",
      action: "Split up",
      passage: "Shep comes racing back. From opposite ends of the field come two familiar barks. One deep. One very squeaky."
    },
    {
      name: "Two Distant Barks",
      lesson: "Two dogs",
      hint: "Leave one dog at each heart. Switch dogs before sending the second one.",
      title: "A race to the ridge",
      action: "Catch up",
      passage: "Duke and Fido are safe! They race off to scout the two paths through Clover Field. Can Ace and Shep keep up?"
    },
    {
      name: "Clover Field",
      lesson: "Two dogs",
      hint: "Each dog needs his own route round the rocks. Leave one at each heart.",
      title: "Four tails wagging",
      action: "Mind the gap",
      passage: "Duke and Fido go ahead to check the pens. A ewe spots a hole in the fence just as Ace and Shep do."
    },
    {
      name: "The Open Gate",
      lesson: "Guard and drive",
      hint: "Leave one dog at the blue shield. Guide the ewe to the pen with the other.",
      title: "A woolly escape artist",
      action: "Round the bend",
      passage: "The ewe gives the gap one last look, then gets stuck into the clover. Her neighbour is already eyeing up a shortcut."
    },
    {
      name: "The Shortcut",
      lesson: "Guard and drive",
      hint: "Keep the gap covered while the other dog changes sides at the bend.",
      title: "Two sets of hoofprints",
      action: "Gather the strays",
      passage: "Two little trails cross the soft mud. One lamb has stopped for a snack and the other has wandered on without her."
    },
    {
      name: "Wait for Me",
      lesson: "Flock behaviour",
      hint: "Bring the stray close to the rest of the flock. Then guide them together.",
      title: "Shoulder to shoulder",
      action: "Take the lane",
      passage: "The lambs press their damp fleeces together. Further down the lane, another little flock needs help round a bend."
    },
    {
      name: "Woolly Parade",
      lesson: "Flock behaviour",
      hint: "Gather the flock first. Walk round the outside of the group to turn it.",
      title: "A pair of twitching ears",
      action: "Go gently",
      passage: "Shep bounds over to help Fido. A timid lamb takes one look at all that bouncing and backs away."
    },
    {
      name: "Soft Paws",
      lesson: "Dog personalities",
      hint: "Shep is quick and bouncy. Fido takes his time. Watch how the lamb reacts.",
      title: "Slowly does it",
      action: "Try the bend",
      passage: "Fido gets a soft nuzzle for his trouble. Another shy lamb is hiding by the rocks."
    },
    {
      name: "The Shy Lamb",
      lesson: "Dog personalities",
      hint: "A nervous sheep needs a quiet approach, even when it\u2019s time to turn.",
      title: "Rain on the roof",
      action: "Find dry ground",
      passage: "It starts to rain again. Shep runs to warn Ace, but the brook has spilled right across the path between them."
    },
    {
      name: "The Rising Brook",
      lesson: "Floodwater",
      hint: "The water is too deep to cross. Look for a dry way round the bank.",
      title: "High and dry",
      action: "Along the bank",
      passage: "The shower passes. Ace shakes himself dry just in time to hear a bleat from the far side of the flooded meadow."
    },
    {
      name: "The Flood Meadow",
      lesson: "Floodwater",
      hint: "Guide the sheep along the dry bank. Leave room for the dog to turn, too.",
      title: "Two rails down",
      action: "Call in Duke",
      passage: "The water has carried off two fence rails. Duke comes to help Ace and Shep keep the next ewe out of trouble."
    },
    {
      name: "Two Gaps",
      lesson: "The whole pack",
      hint: "Count the gaps. Leave a dog at each one and keep one free to herd.",
      title: "One more pair of paws",
      action: "Bring in Fido",
      passage: "Fido arrives with half a fence post in his mouth. Beyond the bend, a different stretch of fence needs watching."
    },
    {
      name: "Changing Watch",
      lesson: "The whole pack",
      hint: "As the sheep turns, look for a new escape route. Move the guard who is free.",
      title: "The last hill",
      action: "Listen closely",
      passage: "The farmhouse chimney is in sight. Three fields to go. In the first, a nervous little flock has drifted apart."
    },
    {
      name: "The Quiet Fold",
      lesson: "The last hill",
      hint: "The strays want to be together, but a bouncing dog frightens them.",
      title: "A little courage",
      action: "Check the ford",
      passage: "Once they\u2019re together, the lambs walk home cheek to cheek. At the ford, the water has washed a hole in the fence."
    },
    {
      name: "The Broken Ford",
      lesson: "The last hill",
      hint: "The gap is on the far bank. Who can reach it without crossing the water?",
      title: "One field from home",
      action: "Bring them in",
      passage: "A warm light comes on in the kitchen. In the last field the flock is scattered, and the fence is down in several places."
    },
    {
      name: "The Last Pasture",
      lesson: "The last hill",
      hint: "Watch the strays and the fence. Which gap will matter after the turn?",
      title: "One ear open",
      action: "Take the night watch",
      passage: "The dogs settle by the fire. Then Ace hears a rustle outside. A coyote has followed a lamb down from the hill."
    },
    {
      name: "A Rustle in the Grass",
      lesson: "Night Watch",
      hint: "Send Ace near the coyote to hold it back. Use Shep to guide the lamb home.",
      title: "A nose in the dark",
      action: "Follow the howl",
      passage: "The coyote sits down to watch the stars. Across the brook a long howl sends Duke bounding out to join the others."
    },
    {
      name: "Moonlit Brook",
      lesson: "Night Watch",
      hint: "Keep two dogs near the wolf. Guide the ewe along the dry bank with the third.",
      title: "A sticky paw print",
      action: "Fetch Fido",
      passage: "The wolf turns its ears towards the woods. Fido has found a trail of honey leading from the old hive towards two little lambs."
    },
    {
      name: "The Honey Tree",
      lesson: "Night Watch",
      hint: "Keep three dogs near the bear. Leave the fourth free to guide both lambs into the pen.",
      title: "Two little voices",
      action: "Meet the lambs",
      passage: "The bear ambles off in search of honey. At first light, a black lamb and a white one peek through the same hole in the hedge. Their mums are calling from either side of a fence."
    },
    {
      name: "Chalk and Coal",
      lesson: "Two flocks",
      hint: "Two gates, one pen. Guide the white lamb to the white sign, then the black lamb to the black sign.",
      title: "A kiss through the rails",
      action: "Follow the bleats",
      passage: "Each little nose finds its mum. Across the lane, two more friends are sticking together like burrs on a tail."
    },
    {
      name: "Between Friends",
      lesson: "Two flocks",
      hint: "Run between the pair. Circle back to guide one sheep at a time around the rock.",
      title: "A breakfast bell",
      action: "Wake Shep",
      passage: "The old bell rings. Two flocks hurry to breakfast, jostling for a place beside the water. Ace needs a paw keeping them apart."
    },
    {
      name: "The Breakfast Bell",
      lesson: "Two flocks",
      hint: "Send Ace between the pair to the shield. Guide the white pair through the top gate and the black pair through the side.",
      title: "Home at last",
      action: "Play again",
      passage: "Four woolly noses dip into the troughs. Ace, Shep, Duke and Fido curl up by the fire. When the rain starts again, nobody stirs."
    }
  ];

  // dist/story.js
  var bankWarning = "Deep water! Take the dry path below the bank.";
  function at(x, y) {
    return new Vector(x, y);
  }
  function row(x, ys, radius) {
    return ys.map((y) => new Obstacle(x, y, radius));
  }
  var pair = [at(960, 215), at(960, 685)];
  function pasture(y, left = false) {
    return new Pen(left ? 60 : 850, y - 150, 290, 300);
  }
  var switchWatch = {
    watches: [at(330, 110), at(820, 140), at(795, 785)],
    nextWatch: [at(330, 110), at(365, 805), at(795, 785)]
  };
  var lessons = [
    // Ace follows Shep, first across open ground and then around trees.
    { team: 1, weather: "storm", friends: [at(920, 300)] },
    { team: 1, weather: "rain", friends: [at(488, 264)], chase: [at(714, 630), at(992, 341)] },
    {
      team: 1,
      weather: "clearing",
      friends: [at(980, 370)],
      obstacles: row(565, [100, 220, 340, 460, 580], 65),
      trail: [at(445, 735), at(755, 735)]
    },
    {
      team: 1,
      friends: [at(990, 460)],
      obstacles: [...row(360, [365, 485, 605, 725, 845], 65), ...row(760, [120, 240, 360, 480], 65)],
      trail: [at(400, 155), at(635, 710)]
    },
    // One sheep, an opposite-facing pen, a corner and a switchback.
    { team: 1, sheepVoice: "lamb", dogStart: at(235, 450), flock: [at(475, 450)], pen: pasture(450) },
    { team: 1, sheepVoice: "lamb", dogStart: at(520, 700), flock: [at(620, 490)], pen: pasture(490, true) },
    {
      // A single open end. Give Ace room to circle as the ewe clears the corner.
      team: 1,
      dogStart: at(175, 225),
      obstacles: row(585, [70, 185, 300, 415], 65),
      flock: [at(380, 270)],
      pen: pasture(595)
    },
    {
      // Reverse the bend and offset the gate so Ace must turn her back again.
      team: 1,
      dogStart: at(175, 580),
      obstacles: [new Obstacle(565, 445, 65), new Obstacle(583, 560, 65), new Obstacle(601, 675, 65)],
      flock: [at(365, 465)],
      pen: pasture(565)
    },
    // Learn to split up, then leave one dog on watch.
    { team: 2, friends: pair },
    { team: 2, friends: pair, obstacles: row(555, [218, 334, 450, 566, 682], 68) },
    { team: 2, watches: [at(650, 235)], flock: [at(470, 490)], pen: pasture(490) },
    {
      team: 2,
      watches: [at(705, 175)],
      obstacles: row(610, [380], 75),
      flock: [at(395, 345)],
      pen: pasture(610)
    },
    // Two sheep start apart, within reach of one another.
    { team: 1, flock: [at(490, 400), at(425, 650)], pen: pasture(400) },
    {
      team: 1,
      obstacles: row(655, [245, 375], 71),
      flock: [at(450, 280), at(390, 460)],
      pen: pasture(578)
    },
    // Fido's quiet approach settles nervous sheep.
    { team: 2, sheepVoice: "lamb", timid: true, flock: [at(485, 465)], pen: pasture(465) },
    {
      team: 2,
      sheepVoice: "lamb",
      timid: true,
      obstacles: row(630, [430, 565], 75),
      flock: [at(425, 645)],
      pen: pasture(240)
    },
    // Floodwater blocks dogs as well as sheep. The dry bank is below it.
    {
      team: 1,
      weather: "rain",
      friends: [at(990, 270)],
      water: [{ x: 470, y: 0, width: 170, height: 615 }],
      trail: [at(370, 730), at(785, 730)]
    },
    {
      team: 1,
      weather: "clearing",
      water: [{ x: 570, y: 0, width: 180, height: 520 }],
      flock: [at(365, 305)],
      pen: pasture(683)
    },
    // More than one guard. One of the vulnerable gaps changes at a bend.
    {
      team: 3,
      watches: [at(640, 190), at(650, 725)],
      flock: [at(470, 455)],
      pen: pasture(455)
    },
    {
      team: 4,
      ...switchWatch,
      obstacles: row(715, [300, 410], 63),
      flock: [at(440, 330)],
      pen: pasture(568)
    },
    // The last hill combines previously separate rules, with no special win conditions.
    { team: 2, timid: true, flock: [at(540, 365), at(394, 673)], pen: pasture(365) },
    {
      team: 2,
      water: [{ x: 420, y: 0, width: 180, height: 530 }],
      watches: [at(840, 280)],
      flock: [at(435, 695)],
      pen: pasture(695)
    },
    {
      team: 4,
      ...switchWatch,
      obstacles: row(715, [300, 410], 63),
      flock: [at(535, 320), at(375, 565)],
      pen: pasture(550)
    },
    // Night Watch. Hold the visitor at the edge of the field, then drive the flock.
    {
      team: 2,
      sheepVoice: "lamb",
      predators: [{ kind: "coyote", x: 480, y: 125 }],
      flock: [at(490, 515)],
      pen: pasture(515)
    },
    {
      team: 3,
      predators: [{ kind: "wolf", x: 475, y: 115 }],
      water: [{ x: 630, y: 0, width: 160, height: 445 }],
      flock: [at(495, 585)],
      pen: pasture(585)
    },
    {
      team: 4,
      sheepVoice: "lamb",
      predators: [{ kind: "bear", x: 455, y: 110 }],
      obstacles: row(705, [285, 405], 65),
      flock: [at(450, 640), at(615, 600)],
      pen: pasture(640)
    },
    // Learn the two gates, cut between close neighbours, then post a guard.
    {
      team: 1,
      dogStart: at(220, 365),
      sheepVoice: "lamb",
      flock: [at(495, 365)],
      blackFlock: [at(580, 535)],
      ...splitPen(850, 300, 290, 300, "horizontal", "left", "left")
    },
    {
      team: 1,
      dogStart: at(445, 450),
      obstacles: row(690, [450], 60),
      flock: [at(525, 390)],
      blackFlock: [at(525, 510)],
      ...splitPen(850, 300, 290, 300, "horizontal", "left", "left")
    },
    {
      team: 2,
      watches: [at(445, 390)],
      water: [{ x: 545, y: 350, width: 180, height: 80 }],
      flock: [at(315, 320), at(720, 266)],
      blackFlock: [at(315, 460), at(710, 515)],
      ...splitPen(770, 300, 290, 300, "horizontal", "top", "left")
    }
  ];
  var chapters = passages.map((p) => p.name);
  function weatherForChapter(chapter) {
    return lessons[chapter]?.weather ?? "clear";
  }
  function storyField(chapter) {
    const { friends, pen, blackPen, obstacles = [], water = [], flock = [] } = lessons[chapter];
    const meeting = friends?.[0];
    const goal = meeting ? new Pen(meeting.x - 90, meeting.y - 90, 180, 180) : pen;
    if (!goal)
      throw new Error("A lesson needs a reunion or a pen");
    return { pen: goal, ...blackPen && { blackPen }, obstacles, water, sheepSpawns: flock };
  }
  function aimFrom(pos, field, pen = field.pen) {
    const sign = pen.gateSide === "left" || pen.gateSide === "top" ? 1 : -1;
    const local = ({ x, y }) => pen.verticalGate ? at(sign * x, y) : at(sign * y, x);
    const world = ({ x, y }) => pen.verticalGate ? at(sign * x, y) : at(y, sign * x);
    const span = pen.verticalGate ? pen.height : pen.width;
    const start = local(pos), opening = local(pen.gate);
    if (opening.x - start.x < 40 && Math.abs(start.y - opening.y) > span / 2 - 18) {
      return world(at(opening.x - 110, start.y));
    }
    const bounds = [
      ...field.obstacles.map(({ pos: pos2, radius }) => {
        const { x, y } = local(pos2);
        return { x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius };
      }),
      ...field.water.map(({ x, y, width: width3, height: height3 }) => {
        const a = local(at(x, y)), b = local(at(x + width3, y + height3));
        return { x: Math.min(a.x, b.x), y: a.y, width: Math.abs(a.x - b.x), height: b.y - a.y };
      })
    ];
    return world(aroundBend(start, opening, bounds, pen.verticalGate ? 900 : 1200));
  }
  function aroundBend(pos, opening, bounds, depth) {
    const inside = at(opening.x + 65, opening.y);
    if (!bounds.length)
      return inside;
    const left = Math.min(...bounds.map((r) => r.x)), right = Math.max(...bounds.map((r) => r.x + r.width));
    if (pos.x >= right)
      return inside;
    const top = Math.min(...bounds.map((r) => r.y)), bottom = Math.max(...bounds.map((r) => r.y + r.height));
    const crossing = Math.max(pos.x, left);
    const y = pos.y + (opening.y - pos.y) * (crossing - pos.x) / (opening.x - pos.x);
    const exit = pos.y + (opening.y - pos.y) * (right - pos.x) / (opening.x - pos.x);
    if (Math.max(y, exit) < top - 32 || Math.min(y, exit) > bottom + 32)
      return inside;
    const turns = [top - 84, bottom + 84].filter((y2) => y2 > 30 && y2 < depth - 30);
    const cost = (y2) => Math.abs(pos.y - y2) + Math.abs(opening.y - y2) - Math.min(y2, depth - y2, 200);
    const turn = turns.sort((a, b) => cost(a) - cost(b))[0];
    if (!turn)
      return inside;
    return at(Math.abs(pos.y - turn) > 45 && pos.x < left ? pos.x : right + 50, turn);
  }
  var Journey = class {
    constructor(lesson, dogs, sheep, field) {
      __publicField(this, "lesson");
      __publicField(this, "dogs");
      __publicField(this, "sheep");
      __publicField(this, "field");
      __publicField(this, "lostDogs");
      __publicField(this, "predators");
      __publicField(this, "notice", "");
      __publicField(this, "slidingAtBank");
      __publicField(this, "trailIndex", 0);
      __publicField(this, "chase", 0);
      __publicField(this, "started", false);
      __publicField(this, "firstWatchCovered", false);
      __publicField(this, "changedWatch", false);
      this.lesson = lesson;
      this.dogs = dogs;
      this.sheep = sheep;
      this.field = field;
      this.lostDogs = dogs.slice(lesson.team);
      this.predators = lesson.predators?.map(spawnPredator) ?? [];
      if (this.predators.length)
        stepPredators(this.predators, dogs, sheep, field, 0);
      lesson.friends?.forEach(({ x, y }, i) => {
        const dog = this.lostDogs[i];
        dog.pos = at(x, y);
        dog.angle = 2.6;
      });
    }
    get blackPen() {
      return this.field.blackPen;
    }
    get gaps() {
      return (this.changedWatch ? this.lesson.nextWatch : this.lesson.watches) ?? [];
    }
    get guards() {
      return this.gaps.map((gap) => this.dogs.find((d) => d.waiting && d.pos.dist(gap) < 74));
    }
    get feedback() {
      if (this.slidingAtBank)
        return bankWarning;
      if (this.notice)
        return this.notice;
      const loose = this.predators.find((p) => !p.held);
      if (loose) {
        const need = dogsNeeded(loose.kind) - loose.guardedBy;
        const more = loose.guardedBy ? " more" : "";
        return `Send ${need}${more} dog${need === 1 ? "" : "s"} near the ${loose.kind} to hold it back.`;
      }
      if (this.blackPen) {
        const outside = this.sheep.filter((s) => s.state !== SheepState.PENNED);
        for (const s of outside) {
          const other = s.black ? this.field.pen : this.blackPen;
          const delta = s.pos.sub(other.gate);
          if (other.verticalGate ? Math.abs(delta.x) < 48 && Math.abs(delta.y) < other.height / 2 : Math.abs(delta.y) < 48 && Math.abs(delta.x) < other.width / 2) {
            return s.black ? "Wrong gate! Turn the black sheep towards the black sign." : "Wrong gate! Turn the white sheep towards the white sign.";
          }
        }
        if (outside.length && outside.length < this.sheep.length) {
          if (outside.every((s) => s.black))
            return "The white sheep are safe. Guide the black sheep to the black sign.";
          if (outside.every((s) => !s.black))
            return "The black sheep are safe. Guide the white sheep to the white sign.";
        }
      }
      if (this.predators.length) {
        const kind = this.predators[0].kind;
        const held = this.predators.length > 1 ? "Predators" : kind[0].toUpperCase() + kind.slice(1);
        return held + (this.blackPen ? " held. Guide each sheep to its matching sign." : " held. Keep the guards close and guide the flock home.");
      }
      if (this.lesson.timid && this.sheep.some((s) => s.state === SheepState.SPOOKED)) {
        return "The lamb is startled. Keep Shep back and give Fido room to work.";
      }
      if (!this.blackPen && this.sheep.length > 1 && this.sheep.filter((s) => s.state === SheepState.PENNED).length === 1) {
        return "One lamb is safe. Guide the other through the open side of the pen.";
      }
      return "";
    }
    get regrouping() {
      if (this.blackPen)
        return false;
      const [a, b] = this.sheep;
      return !!b && a.state !== SheepState.PENNED && b.state !== SheepState.PENNED && a.pos.dist(b.pos) > 145;
    }
    get guidePoint() {
      if (this.lesson.friends)
        return this.lesson.trail?.[this.trailIndex];
      const loose = this.sheep.filter((s) => s.state !== SheepState.PENNED);
      if (!loose.length)
        return;
      if (this.blackPen) {
        for (const ewe of loose) {
          const friend = loose.find((s) => s.black !== ewe.black && ewe.pos.dist(s.pos) < 180);
          if (friend)
            return ewe.pos.add(friend.pos).mul(0.5);
        }
      }
      const first = loose[0];
      const stray = this.blackPen ? void 0 : loose[1];
      const apart = this.regrouping;
      const center = !stray ? first.pos : apart ? stray.pos : first.pos.add(stray.pos).mul(0.5);
      const aim = apart ? first.pos : aimFrom(center, this.field, first.black ? this.blackPen : this.field.pen);
      const behind2 = center.sub(aim).normalize();
      const dog = this.dogs.find((d) => d.selected);
      const offset = dog?.pos.sub(center);
      const radius = first.warnRadius;
      let mark = center.add(behind2.mul(Math.min(85, radius * 0.7)));
      if (offset && offset.mag() > radius + 15) {
        const projection = offset.x * behind2.x + offset.y * behind2.y;
        if (projection < offset.mag() * 0.55) {
          const flank = at(-behind2.y, behind2.x);
          const side = offset.x * flank.x + offset.y * flank.y < 0 ? -1 : 1;
          mark = center.add(flank.mul(side * (radius + 55))).add(behind2.mul(radius + 55));
        }
      }
      return at(Math.max(12, Math.min(1188, mark.x)), Math.max(12, Math.min(888, mark.y)));
    }
    rescuer(friend) {
      if (friend.destination)
        return;
      return this.dogs.find((d) => !this.lostDogs.includes(d) && (this.lostDogs.length === 1 || d.waiting) && d.pos.dist(friend.pos) < 90);
    }
    get arrived() {
      return this.lostDogs.filter((friend) => this.rescuer(friend)).length;
    }
    steer(dog, direction) {
      this.notice = "";
      this.started = true;
      dog.steer(direction);
    }
    order(dog, point) {
      this.notice = "";
      const predator = this.predators.find((p) => p.pos.dist(point) < 28);
      if (predator)
        point = guardSpot(predator, dog, this.dogs, this.field);
      if (this.lostDogs.length > 1) {
        const friend = this.lostDogs.find((d) => d.pos.dist(point) < 70);
        if (friend) {
          const offset = friend.pos.x - 68 < dog.radius ? 68 : -68;
          point = at(friend.pos.x + offset, friend.pos.y);
        }
      }
      if (dog.destination && dog.destination.dist(point) > 22)
        dog.destination = null;
      dog.setDestination(point.x, point.y);
      if (dog.destination)
        this.started = true;
    }
    // At a fixed 60 Hz even the fastest dog travels less than its radius per tick.
    checkBank(dog, previous, steering2 = false) {
      const r = dog.radius;
      const wet = (p) => this.field.water.some(({ x, y, width: width3, height: height3 }) => p.x > x - r && p.x < x + width3 + r && p.y > y - r && p.y < y + height3 + r);
      if (!wet(dog.pos)) {
        if (this.slidingAtBank === dog)
          this.slidingAtBank = void 0;
        return false;
      }
      if (steering2) {
        this.slidingAtBank = dog;
        const dry = (p) => !wet(p) && this.field.obstacles.every((o) => p.dist(o.pos) >= r + o.radius);
        const alongX = at(dog.pos.x, previous.y);
        const alongY = at(previous.x, dog.pos.y);
        dog.pos = dry(alongX) ? alongX : dry(alongY) ? alongY : previous;
        if (dog.pos.x === previous.x)
          dog.vel.x = 0;
        if (dog.pos.y === previous.y)
          dog.vel.y = 0;
        return true;
      }
      this.notice = bankWarning;
      dog.heading = Math.atan2(previous.y - dog.pos.y, previous.x - dog.pos.x);
      dog.pos = previous;
      dog.destination = null;
      dog.vel = new Vector();
      return true;
    }
    update(dt) {
      if (!this.lesson.friends)
        return this.herd(dt);
      const next = this.lesson.trail?.[this.trailIndex];
      if (next && this.dogs[0].pos.dist(next) < 80)
        this.trailIndex++;
      if (this.arrived !== this.lostDogs.length)
        return false;
      const onward = this.lesson.chase?.[this.chase];
      if (onward) {
        this.lostDogs[0].setDestination(onward.x, onward.y);
        this.chase++;
        return false;
      }
      for (const friend of this.lostDogs) {
        const rescuer = this.rescuer(friend);
        friend.angle = Math.atan2(rescuer.pos.y - friend.pos.y, rescuer.pos.x - friend.pos.x);
      }
      for (const dog of this.dogs) {
        dog.destination = null;
        dog.vel = new Vector();
      }
      return true;
    }
    herd(dt) {
      if (!this.started)
        return false;
      const { pen, blackPen, obstacles, water } = this.field;
      const predators = this.predators;
      const drivers = predators.length ? stepPredators(predators, this.dogs, this.sheep, this.field, dt) : this.dogs;
      stepFlock(this.sheep, drivers, { pen, blackPen, obstacles, water, predators, timid: this.lesson.timid }, dt);
      const home = this.sheep.every((s) => s.state === SheepState.PENNED);
      const safe = predators.every((p) => p.held);
      if (!this.gaps.length)
        return home && safe;
      if (this.lesson.nextWatch && !this.changedWatch) {
        if (this.guards.every(Boolean))
          this.firstWatchCovered = true;
        const pastRocks = this.sheep.every((s) => obstacles.every((rock) => s.pos.y > rock.pos.y + rock.radius || s.pos.x > rock.pos.x + rock.radius));
        if (this.firstWatchCovered && (pastRocks || home))
          this.changedWatch = true;
      }
      if (!home || !safe)
        return false;
      const guards = this.guards;
      if (!guards.every(Boolean)) {
        this.notice = "The sheep are safe. Leave a dog at each blue shield.";
        return false;
      }
      if (!this.dogs.some((d) => !guards.includes(d) && (d.pos.dist(pen.gate) < 220 || blackPen && d.pos.dist(blackPen.gate) < 220))) {
        this.notice = blackPen ? "Leave a dog on watch. Bring the free dog to either gate." : "Leave the guards on watch. Bring the free dog to the pen gate.";
        return false;
      }
      return true;
    }
  };

  // dist/config.js
  var DEFAULT_CONFIG = {
    dogs: [
      { id: "ace", name: "Ace", key: "a", color: "#FF8A8A", personality: { speed: 1, obedience: 0.8, distractibility: 0.2 } },
      { id: "shep", name: "Shep", key: "s", color: "#8AA4FF", personality: { speed: 1.3, obedience: 0.65, distractibility: 0.5 } },
      { id: "duke", name: "Duke", key: "d", color: "#FFD88A", personality: { speed: 0.9, obedience: 0.85, distractibility: 0.15 } },
      { id: "fido", name: "Fido", key: "f", color: "#C98AFF", personality: { speed: 0.65, obedience: 0.95, distractibility: 0.05 } }
    ],
    settings: {
      sheepFlockRadius: 150
    }
  };

  // dist/droppings.js
  var visit = 0;
  function startleRoll() {
    let seed = (Math.imul(Date.now() + visit++, 2654435761) >>> 0) % 2147483646 + 1;
    return () => (seed = seed * 16807 % 2147483647) / 2147483647;
  }
  function behind(animal, field) {
    for (const offset of [26, 13]) {
      const x = animal.pos.x - offset * Math.cos(animal.angle);
      const y = animal.pos.y - offset * Math.sin(animal.angle);
      if (x < 10 || x > 1190 || y < 10 || y > 890)
        continue;
      if (field.water.some((w) => x > w.x - 8 && x < w.x + w.width + 8 && y > w.y - 8 && y < w.y + w.height + 8))
        continue;
      if (field.obstacles.some((o) => Math.hypot(x - o.pos.x, y - o.pos.y) < o.radius + 8))
        continue;
      return { x, y };
    }
    return { x: animal.pos.x, y: animal.pos.y };
  }
  function trackDroppings(flock, field, roll) {
    const startled = /* @__PURE__ */ new Set();
    let pending = [];
    function update() {
      for (const animal of flock) {
        if (animal.state !== SheepState.SPOOKED) {
          startled.delete(animal);
        } else if (!startled.has(animal)) {
          startled.add(animal);
          if (roll() < 0.2)
            pending.push(behind(animal, field));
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

  // dist/score.js
  var targets = [
    [8, 2, 1],
    // Caught in the Storm
    [14, 4, 1],
    // A Flash of Ginger
    [14, 4, 1],
    // The Long Hedge
    [17, 5, 1],
    // The Old Orchard
    [10, 3, 1],
    // By the Brook
    [14, 5, 1],
    // Across the Lane
    [24, 8, 1],
    // The Stone Wall
    [35, 14, 1],
    // The Switchback
    [15, 3, 2],
    // Two Distant Barks
    [22, 8, 2],
    // Clover Field
    [15, 5, 2],
    // The Open Gate
    [30, 10, 2],
    // The Shortcut
    [24, 8, 1],
    // Wait for Me
    [30, 9, 1],
    // Woolly Parade
    [14, 4, 1],
    // Soft Paws
    [35, 9, 1],
    // The Shy Lamb
    [16, 5, 1],
    // The Rising Brook
    [28, 8, 1],
    // The Flood Meadow
    [22, 6, 3],
    // Two Gaps
    [65, 17, 4],
    // Changing Watch
    [35, 9, 1],
    // The Quiet Fold
    [30, 9, 2],
    // The Broken Ford
    [75, 18, 4],
    // The Last Pasture
    [20, 5, 2],
    // A Rustle in the Grass
    [32, 8, 3],
    // Moonlit Brook
    [45, 12, 4],
    // The Honey Tree
    [22, 6, 1],
    // Chalk and Coal
    [42, 12, 1],
    // Between Friends
    [60, 16, 2]
    // The Breakfast Bell
  ];
  function chapterPar(chapter) {
    const [seconds, clicks, dogs] = targets[chapter];
    return { seconds, clicks, dogs };
  }
  function scoreRun(par, { elapsedTicks, clicks, dogsUsed, silver }) {
    const { seconds: parSeconds, clicks: parClicks, dogs: parDogs } = par;
    const quick = elapsedTicks <= parSeconds * 60;
    const efficient = dogsUsed <= parDogs && (silver || clicks <= parClicks);
    const sheep = 1 + Number(quick) + Number(efficient);
    const card = { sheep, elapsedTicks, clicks, dogsUsed, parSeconds, parClicks, parDogs };
    return silver ? { ...card, silver, clicks: 0 } : card;
  }

  // dist/voices.js
  var voiceClips = [
    ...DEFAULT_CONFIG.dogs.flatMap(({ id }) => ["ack", "redirect", "water", "reunion"].map((call) => id + "-" + call)),
    ...["lamb", "ewe"].flatMap((id) => ["alert", "alarm", "safe"].map((call) => id + "-" + call))
  ];
  var priority = { order: 1, alert: 2, alarm: 3, water: 4, safe: 5, reunion: 6 };
  var Voices = class {
    constructor(sheep, firstVoice = "ewe") {
      __publicField(this, "pending", null);
      __publicField(this, "nextBark", 0);
      __publicField(this, "nextWater", 0);
      __publicField(this, "nextAlert", 0);
      __publicField(this, "nextAlarm", 0);
      __publicField(this, "settlingUntil", 0);
      __publicField(this, "greeted", /* @__PURE__ */ new Set());
      __publicField(this, "flock");
      this.flock = sheep.map((animal, index) => ({
        animal,
        voice: index === 0 ? firstVoice : "lamb",
        state: animal.state
      }));
    }
    say(clip, rank, tick2) {
      if (!this.pending || tick2 - this.pending.tick > 3 || rank > this.pending.rank) {
        this.pending = { clip, rank, tick: tick2 };
      }
    }
    take() {
      const clip = this.pending?.clip ?? null;
      this.pending = null;
      return clip;
    }
    order(dog, redirect, tick2) {
      if (tick2 < this.nextBark)
        return;
      this.nextBark = tick2 + 24;
      this.say(dog.id + (redirect ? "-redirect" : "-ack"), priority.order, tick2);
    }
    water(dog, tick2) {
      if (tick2 < this.nextWater)
        return;
      this.nextWater = tick2 + 60;
      this.say(dog.id + "-water", priority.water, tick2);
    }
    update(journey, tick2) {
      for (const friend of journey.lostDogs) {
        if (this.greeted.has(friend) || !journey.rescuer(friend))
          continue;
        this.greeted.add(friend);
        this.say(friend.id + "-reunion", priority.reunion, tick2);
      }
      for (const member of this.flock) {
        const { state } = member.animal;
        const previous = member.state;
        if (state === previous)
          continue;
        member.state = state;
        if (tick2 < this.settlingUntil)
          continue;
        if (state === SheepState.PENNED) {
          this.settlingUntil = tick2 + 69;
          this.say(member.voice + "-safe", priority.safe, tick2);
        } else if (state === SheepState.SPOOKED && tick2 >= this.nextAlarm) {
          this.nextAlarm = tick2 + 120;
          this.say(member.voice + "-alarm", priority.alarm, tick2);
        } else if (previous === SheepState.GRAZING && state === SheepState.FLOCKING && tick2 >= this.nextAlert) {
          this.say(member.voice + "-alert", priority.alert, tick2);
        } else {
          continue;
        }
        this.nextAlert = tick2 + 120;
      }
    }
  };

  // dist/session.js
  var width2 = 1200;
  var height2 = 900;
  var tick = 1 / 60;
  function createSession(chapter, config = DEFAULT_CONFIG, roll = startleRoll()) {
    if (!Number.isInteger(chapter) || chapter < 0 || chapter >= chapters.length)
      throw new RangeError("Unknown chapter");
    const lesson = lessons[chapter];
    const active = lesson.timid ? config.dogs.filter((d) => d.id === "shep" || d.id === "fido") : config.dogs.slice(0, lesson.team + (lesson.friends?.length ?? 0));
    const teamSize = lesson.team;
    const starts = active.map((config2, i) => {
      const x = lesson.dogStart?.x ?? (teamSize === 1 ? width2 * 0.15 : i % 2 === 0 ? 210 : 125);
      const y = lesson.dogStart?.y ?? height2 / 2 + (i - (teamSize - 1) / 2) * 120;
      return { config: config2, x, y };
    });
    return createLessonSession({
      chapter,
      lesson,
      starts,
      field: storyField(chapter),
      par: chapterPar(chapter),
      flockRadius: config.settings.sheepFlockRadius,
      roll
    });
  }
  function createLessonSession({ chapter = -1, lesson, starts, field, par, flockRadius = DEFAULT_CONFIG.settings.sheepFlockRadius, roll = startleRoll() }) {
    const spawns = field.sheepSpawns.concat(lesson.blackFlock ?? []);
    const sheep = spawns.map(({ x, y }, i) => {
      const animal = new Sheep(x, y, flockRadius, i >= field.sheepSpawns.length);
      animal.angle = [0.48, 1.9, 1.25, 0.14, 2.03][i % 5];
      return animal;
    });
    const dogs = starts.map(({ config, x, y }, i) => {
      const { id, name, key, color, personality } = config;
      const dog = new Dog(id, name, key, color, x, y, { ...personality });
      dog.selected = i === 0 && lesson.team > 0;
      return dog;
    });
    const journey = new Journey(lesson, dogs, sheep, field);
    const voices = new Voices(sheep, lesson.sheepVoice);
    const droppings = trackDroppings(sheep, field, roll);
    let remainder = 0, complete = false;
    let clicks = 0, elapsedTicks = 0;
    let silver;
    const commanded = /* @__PURE__ */ new Set();
    let steering2 = [];
    let warnedAtBank = false;
    function steer(x, y, retarget = false) {
      const length = Math.hypot(x, y);
      if (complete || !Number.isFinite(length))
        return false;
      if (!steering2.length || retarget) {
        const starting = !steering2.length;
        const next = length ? dogs.filter((dog) => dog.selected && !journey.lostDogs.includes(dog)) : [];
        for (const dog of steering2)
          if (!next.includes(dog))
            dog.steer();
        steering2 = next;
        if (!steering2.length)
          return false;
        if (starting) {
          silver = true;
          clicks = 0;
          warnedAtBank = false;
          voices.order(steering2[0], !!steering2[0].destination, elapsedTicks);
        }
        for (const dog of steering2)
          commanded.add(dog);
      }
      const direction = new Vector(x, y).div(Math.max(1, length));
      for (const dog of steering2)
        journey.steer(dog, direction);
      return true;
    }
    function stopSteering() {
      for (const dog of steering2)
        dog.steer();
      steering2.length = 0;
    }
    function move3(x, y) {
      if (complete || !(x >= 0 && x <= width2 && y >= 0 && y <= height2))
        return [];
      stopSteering();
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
      if (ordered && !silver)
        clicks++;
      return sent;
    }
    function step2(seconds) {
      if (!Number.isFinite(seconds) || seconds < 0)
        throw new RangeError("Invalid time step");
      remainder += Math.min(seconds, 0.05);
      while (!complete && remainder >= tick) {
        remainder -= tick;
        if (commanded.size)
          elapsedTicks++;
        for (const dog of dogs) {
          const previous = dog.pos;
          dog.updateDog(tick, field.obstacles, width2, height2);
          if (field.water.length) {
            const manual = steering2.includes(dog);
            if (journey.checkBank(dog, previous, manual) && !(manual && warnedAtBank)) {
              voices.water(dog, elapsedTicks);
              if (manual)
                warnedAtBank = true;
            }
          }
        }
        complete = journey.update(tick);
        if (complete)
          stopSteering();
        if (commanded.size) {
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
      const scorecard = complete ? scoreRun(par, { elapsedTicks, clicks, dogsUsed, silver }) : null;
      return { penned, complete, clicks, elapsedTicks, dogsUsed, scorecard, silver };
    }
    return { field, chapter, journey, dogs, sheep, move: move3, steer, stopSteering, step: step2, takeVoice: () => voices.take(), takeDroppings: droppings.take };
  }

  // dist/joystick.js
  function stickVector(x, y, travel) {
    const distance = Math.hypot(x, y);
    const deadZone = travel * 0.16;
    if (distance <= deadZone || travel <= 0)
      return new Vector();
    const speed = Math.min(1, (distance - deadZone) / (travel - deadZone));
    return new Vector(x, y).mul(speed / distance);
  }

  // dist/pack-stick.js
  function packAt(count, x, y) {
    const roster = Array.from({ length: count }, (_, i) => i);
    if (count < 2)
      return roster;
    if (count === 2)
      return Math.abs(x) < 0.33 ? roster : [x < 0 ? 0 : 1];
    const distance = Math.hypot(x, y);
    if (distance < (count === 4 ? 0.19 : 0.23))
      return roster;
    const sector = count + Math.atan2(x, -y) * count / (2 * Math.PI);
    const nearest = Math.round(sector);
    if (Math.abs(sector - nearest) > 0.28) {
      const first = Math.floor(sector);
      return roster.filter((i) => i === first % count || i === (first + 1) % count);
    }
    if (count === 4 && distance < 0.46) {
      return roster.filter((i) => i !== (nearest + 2) % count);
    }
    return [nearest % count];
  }

  // dist/gamepad.js
  var same = (a, b) => a?.length === b.length && a.every((index, i) => index === b[i]);
  var GamepadSticks = class {
    constructor() {
      __publicField(this, "waitForRest", false);
      __publicField(this, "allHeld", false);
      __publicField(this, "latched");
      __publicField(this, "candidate");
      __publicField(this, "heldSeconds", 0);
    }
    reset() {
      this.waitForRest = true;
      this.allHeld = false;
      this.latched = this.candidate = void 0;
    }
    // Both axes use positive Y down. Leave the final camera projection to the
    // caller: the visionOS tabletop and the angled web pasture differ.
    sample(lx, ly, rx, ry, all, count, seconds) {
      if (![lx, ly, rx, ry].every(Number.isFinite)) {
        this.reset();
        return { x: 0, y: 0 };
      }
      const { x, y } = stickVector(lx, ly, 1);
      const centered = Math.hypot(rx, ry) < 0.23;
      if (this.waitForRest) {
        this.waitForRest = !!(x || y || all || !centered);
        return { x: 0, y: 0 };
      }
      const result = { x, y };
      if (all || this.allHeld || centered || count < 1) {
        if (all && !this.allHeld && count > 0)
          result.selection = packAt(count, 0, 0);
        this.allHeld = all || this.allHeld && !centered;
        this.latched = this.candidate = void 0;
        return result;
      }
      const group = packAt(count, rx, ry);
      if (count > 1 && group.length === count || same(this.latched, group)) {
        this.candidate = void 0;
        return result;
      }
      if (!same(this.candidate, group)) {
        this.candidate = group;
        this.heldSeconds = 0;
      } else if (Number.isFinite(seconds)) {
        this.heldSeconds += Math.max(0, Math.min(seconds, 0.05));
      }
      const distance = count === 2 ? Math.abs(rx) : Math.hypot(rx, ry);
      const delay = group.length === 3 ? 0.1 : !this.latched && distance >= 0.55 ? 0 : 0.035;
      if (this.heldSeconds >= delay) {
        this.latched = result.selection = group;
        this.candidate = void 0;
      }
      return result;
    }
  };

  // dist/simulation.js
  var session;
  var sticks = new GamepadSticks();
  function passages2() {
    return JSON.stringify(passages);
  }
  function levels() {
    return JSON.stringify(chapters);
  }
  function load(index) {
    if (session)
      sticks.reset();
    session = createSession(index);
    const { chapter, field } = session;
    const { pen, blackPen, obstacles, water } = field;
    const rect = ({ x, y, width: width3, height: height3, gateSide }) => ({ x, y, width: width3, height: height3, gateSide });
    return JSON.stringify({
      chapter,
      weather: weatherForChapter(chapter),
      water,
      pen: rect(pen),
      blackPen: blackPen && rect(blackPen),
      obstacles: obstacles.map(({ pos, radius }) => ({ ...pos, radius }))
    });
  }
  function toggle(id) {
    const { dogs, journey } = session;
    const dog = dogs.find((d) => d.id === id);
    if (dog && !journey.lostDogs.includes(dog)) {
      resetGamepad();
      dog.selected = !dog.selected;
    }
  }
  function move2(x, y) {
    resetGamepad();
    session.move(x, y);
  }
  function gamepad(lx, ly, rx, ry, all, seconds) {
    const team = session.dogs.filter((dog) => !session.journey.lostDogs.includes(dog));
    const { x, y, selection } = sticks.sample(lx, ly, rx, ry, all, team.length, seconds);
    if (selection)
      team.forEach((dog, index) => dog.selected = selection.includes(index));
    if (x || y)
      session.steer(x, y, !!selection);
    else
      session.stopSteering();
  }
  function resetGamepad() {
    sticks.reset();
    session.stopSteering();
  }
  function pose(animal, index, complete) {
    const dog = animal instanceof Dog;
    const lost = dog && !complete && session.journey.lostDogs.includes(animal);
    return {
      id: dog ? animal.id : "sheep-" + index,
      x: animal.pos.x,
      y: animal.pos.y,
      angle: animal.angle,
      moving: animal.vel.mag() > 5,
      selected: dog && animal.selected,
      black: dog ? void 0 : animal.black,
      destination: dog ? animal.destination : null,
      matchedBy: lost ? session.journey.rescuer(animal)?.id : void 0,
      state: dog ? lost ? "lost" : "dog" : animal.state
    };
  }
  function step(seconds) {
    const score = session.step(seconds);
    const toPose = (animal, i) => pose(animal, i, score.complete);
    const { dogs, sheep, journey } = session;
    const guards = journey.guards;
    return JSON.stringify({
      dogs: dogs.map(toPose),
      sheep: sheep.map(toPose),
      ...score,
      predators: journey.predators.map(({ kind, pos, angle, moving, guardedBy, held }) => ({
        kind,
        ...pos,
        angle,
        moving,
        guardedBy,
        held,
        guardRadius,
        required: dogsNeeded(kind)
      })),
      voice: session.takeVoice(),
      droppings: session.takeDroppings(),
      guidePoint: journey.guidePoint,
      feedback: journey.feedback,
      regrouping: journey.regrouping,
      gaps: journey.gaps.map((gap, i) => ({ ...gap, guard: guards[i]?.id }))
    });
  }
  return __toCommonJS(simulation_exports);
})();
