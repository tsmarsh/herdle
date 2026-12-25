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
    levels: () => levels,
    load: () => load,
    move: () => move,
    passages: () => passages2,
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
    constructor(x, y, width2, height2) {
      __publicField(this, "x");
      __publicField(this, "y");
      __publicField(this, "width");
      __publicField(this, "height");
      __publicField(this, "center");
      this.x = x;
      this.y = y;
      this.width = width2;
      this.height = height2;
      this.center = new Vector(x + width2 / 2, y + height2 / 2);
    }
    contains(entity) {
      return entity.pos.x > this.x && entity.pos.x < this.x + this.width && entity.pos.y > this.y && entity.pos.y < this.y + this.height;
    }
  };
  var Dog = class extends Entity {
    constructor(id, name, key, color, x, y, personality) {
      super(x, y, 12, color);
      __publicField(this, "id");
      __publicField(this, "name");
      __publicField(this, "key");
      __publicField(this, "destination", null);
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
    setDestination(x, y) {
      if (this.destination) {
        this.destination = null;
      } else {
        this.destination = new Vector(x, y);
      }
    }
    updateDog(dt, obstacles, canvasWidth, canvasHeight) {
      if (this.destination) {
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
      if (this.vel.mag() > 5) {
        this.angle = Math.atan2(this.vel.y, this.vel.x);
        this.animTime += dt * (this.vel.mag() / 20);
      } else {
        this.animTime = 0;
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
    constructor(x, y, warnRadius) {
      super(x, y, 8, "white");
      __publicField(this, "warnRadius");
      __publicField(this, "state", SheepState.GRAZING);
      this.warnRadius = warnRadius;
    }
  };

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
      hint: "Sheep move away from dogs. Put Ace behind the lamb, facing the pen.",
      title: "A long, cool drink",
      action: "Cross the lane",
      passage: "The lamb dips her nose in the trough. Across the lane, a second lamb calls back. His gate faces the other way."
    },
    {
      name: "Across the Lane",
      lesson: "One sheep",
      hint: "Which way should the lamb go? Bring Ace round to the opposite side.",
      title: "Two damp noses",
      action: "Follow the wall",
      passage: "The lambs touch noses through the fence. Up the lane, another sheep has taken a wrong turn at the stone wall."
    },
    {
      name: "The Stone Wall",
      lesson: "Turning a sheep",
      hint: "At the bend, move Ace to a new side of the sheep to change her direction.",
      title: "Round the corner",
      action: "Head uphill",
      passage: "A tail flicks as the ewe settles in the grass. A little higher up the hill, the storm has rolled stones across the path."
    },
    {
      name: "The Switchback",
      lesson: "Turning a sheep",
      hint: "Watch where the sheep stops. Line up the next stretch before moving Ace.",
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
      hint: "One dog can close the escape route while the other guides the ewe.",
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
      lesson: "The last three",
      hint: "The strays want to be together, but a bouncing dog frightens them.",
      title: "A little courage",
      action: "Check the ford",
      passage: "Once they\u2019re together, the lambs walk home cheek to cheek. At the ford, the water has washed a hole in the fence."
    },
    {
      name: "The Broken Ford",
      lesson: "The last three",
      hint: "The gap is on the far bank. Who can reach it without crossing the water?",
      title: "One field from home",
      action: "Bring them in",
      passage: "A warm light comes on in the kitchen. In the last field the flock is scattered, and the fence is down in several places."
    },
    {
      name: "The Last Pasture",
      lesson: "The last three",
      hint: "Watch the strays and the fence. Which gap will matter after the turn?",
      title: "Home at last",
      action: "Play again",
      passage: "Every sheep has grass and water. Ace, Shep, Duke and Fido curl up by the fire. When the rain starts again, nobody stirs."
    }
  ];

  // dist/story.js
  function at(x, y) {
    return new Vector(x, y);
  }
  function row(x, ys, radius) {
    return ys.map((y) => new Obstacle(x, y, radius));
  }
  var pair = [at(960, 215), at(960, 685)];
  var switchWatch = [
    [at(330, 110), at(820, 140), at(795, 785)],
    [at(330, 110), at(365, 805), at(795, 785)]
  ];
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
    { team: 1, reactOnApproach: true, dogStart: at(235, 450), drive: [at(475, 450), at(955, 450)] },
    { team: 1, reactOnApproach: true, dogStart: at(520, 700), drive: [at(620, 490), at(245, 490)] },
    {
      team: 1,
      reactOnApproach: true,
      dogStart: at(185, 315),
      obstacles: row(594, [138, 268, 398], 72),
      drive: [at(410, 275), at(410, 610), at(955, 610)]
    },
    {
      team: 1,
      reactOnApproach: true,
      obstacles: row(555, [405, 535, 665], 76),
      drive: [at(365, 530), at(365, 228), at(770, 228), at(770, 540), at(955, 540)]
    },
    // Learn to split up, then leave one dog on watch.
    { team: 2, friends: pair },
    { team: 2, friends: pair, obstacles: row(555, [218, 334, 450, 566, 682], 68) },
    { team: 2, watches: [[at(650, 235)]], drive: [at(470, 490), at(955, 490)] },
    {
      team: 2,
      watches: [[at(705, 175)]],
      obstacles: row(610, [380], 75),
      drive: [at(395, 345), at(395, 610), at(955, 610)]
    },
    // Collect the straggler first. The pair will then travel as a flock.
    { team: 1, stray: at(425, 650), drive: [at(490, 400), at(955, 400)] },
    {
      team: 1,
      stray: at(390, 460),
      obstacles: row(655, [245, 375], 71),
      drive: [at(450, 280), at(450, 578), at(955, 578)]
    },
    // Fido's quiet approach settles nervous sheep.
    { team: 2, timid: true, drive: [at(485, 465), at(955, 465)] },
    {
      team: 2,
      timid: true,
      obstacles: row(630, [430, 565], 75),
      drive: [at(425, 645), at(425, 240), at(955, 240)]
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
      drive: [at(365, 305), at(365, 683), at(955, 683)]
    },
    // More than one guard. One of the vulnerable gaps changes at a bend.
    {
      team: 3,
      watches: [[at(640, 190), at(650, 725)]],
      drive: [at(470, 455), at(955, 455)]
    },
    {
      team: 4,
      watches: switchWatch,
      obstacles: row(715, [300, 410], 63),
      drive: [at(440, 330), at(440, 568), at(955, 568)]
    },
    // The last hill combines previously separate rules, with no special win conditions.
    { team: 2, timid: true, stray: at(394, 673), drive: [at(540, 365), at(955, 365)] },
    {
      team: 2,
      water: [{ x: 420, y: 0, width: 180, height: 530 }],
      watches: [[at(840, 280)]],
      drive: [at(435, 695), at(955, 695)]
    },
    {
      team: 4,
      stray: at(375, 565),
      watches: switchWatch,
      obstacles: row(715, [300, 410], 63),
      drive: [at(535, 320), at(535, 550), at(955, 550)]
    }
  ];
  var chapters = passages.map((p) => p.name);
  function weatherForChapter(chapter) {
    return lessons[chapter]?.weather ?? "clear";
  }
  function storyField(chapter) {
    const { friends, drive, obstacles = [], water = [], stray } = lessons[chapter];
    const target = friends?.[0] ?? drive?.[drive.length - 1];
    if (!target)
      throw new Error("A lesson needs a reunion or a pen");
    const pen = friends ? new Pen(target.x - 90, target.y - 90, 180, 180) : new Pen(target.x < 600 ? 60 : 850, target.y - 150, 290, 300);
    const sheepSpawns = drive ? [drive[0]] : [];
    if (stray)
      sheepSpawns.push(stray);
    return { pen, obstacles, water, sheepSpawns };
  }
  var shoulder = at(0, 64);
  var Journey = class {
    constructor(lesson, dogs, sheep) {
      __publicField(this, "lesson");
      __publicField(this, "dogs");
      __publicField(this, "sheep");
      __publicField(this, "lostDogs");
      __publicField(this, "feedback", "");
      __publicField(this, "regrouping");
      __publicField(this, "waypoint", 0);
      __publicField(this, "chase", 0);
      __publicField(this, "escape");
      __publicField(this, "approach", null);
      this.lesson = lesson;
      this.dogs = dogs;
      this.sheep = sheep;
      this.lostDogs = dogs.slice(lesson.team);
      this.regrouping = !!lesson.stray;
      lesson.friends?.forEach(({ x, y }, i) => {
        const dog = this.lostDogs[i];
        dog.pos = at(x, y);
        dog.angle = 2.6;
      });
    }
    get gaps() {
      const watches = this.lesson.watches;
      return watches?.[Math.min(this.waypoint, watches.length - 1)] ?? [];
    }
    get guards() {
      return this.gaps.map((gap) => this.dogs.find((d) => !d.destination && d.pos.dist(gap) < 74));
    }
    get target() {
      return this.regrouping ? this.sheep[0].pos.add(shoulder) : this.lesson.drive?.[this.waypoint + 1];
    }
    get guidePoint() {
      if (this.lesson.friends)
        return this.lesson.trail?.[this.waypoint];
      const sheep = this.sheep[this.regrouping ? 1 : 0];
      if (sheep.state !== SheepState.GRAZING)
        return;
      const direction = this.target.sub(sheep.pos).normalize();
      return sheep.pos.sub(direction.mul(Math.min(100, sheep.warnRadius * 0.75)));
    }
    rescuer(friend) {
      if (friend.destination)
        return;
      return this.dogs.find((d) => !this.lostDogs.includes(d) && (this.lostDogs.length === 1 || !d.destination) && d.pos.dist(friend.pos) < 90);
    }
    get arrived() {
      return this.lostDogs.filter((friend) => this.rescuer(friend)).length;
    }
    order(dog, point) {
      this.feedback = "";
      if (this.lostDogs.length > 1) {
        const friend = this.lostDogs.find((d) => d.pos.dist(point) < 70);
        if (friend)
          point = at(friend.pos.x - 68, friend.pos.y);
      }
      if (dog.destination && dog.destination.dist(point) > 22)
        dog.destination = null;
      dog.setDestination(point.x, point.y);
      if (this.lesson.reactOnApproach)
        this.approach = dog.destination;
    }
    // At a fixed 60 Hz even the fastest dog travels less than its radius per tick.
    // Roll back the last stride rather than letting a blocked order slide along the bank.
    checkBank(dog, previous) {
      const r = dog.radius;
      if (!this.lesson.water?.some(({ x, y, width: width2, height: height2 }) => dog.pos.x > x - r && dog.pos.x < x + width2 + r && dog.pos.y > y - r && dog.pos.y < y + height2 + r))
        return;
      dog.heading = Math.atan2(previous.y - dog.pos.y, previous.x - dog.pos.x);
      dog.pos = previous;
      dog.destination = null;
      dog.vel = new Vector();
      this.feedback = "Deep water! Take the dry path below the bank.";
    }
    update(dt) {
      if (!this.lesson.friends)
        return this.guide(dt);
      const next = this.lesson.trail?.[this.waypoint];
      if (next && this.dogs[0].pos.dist(next) < 80)
        this.waypoint++;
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
    guide(dt) {
      const sheep = this.sheep[this.regrouping ? 1 : 0];
      const target = this.target;
      const guards = this.guards;
      const empty = guards.indexOf(void 0);
      if (this.escape?.length) {
        if (this.walk(sheep, this.escape[0], dt))
          this.escape.shift();
        if (!this.escape.length)
          this.stop(sheep);
        return false;
      }
      if (sheep.state === SheepState.FLOCKING && empty >= 0) {
        if (sheep.pos.dist(target) > 0)
          this.sheep.forEach((s) => this.stop(s));
        this.feedback = "The flock stopped. Someone needs to cover the open gap.";
        return false;
      }
      if (sheep.state === SheepState.GRAZING) {
        const toward = target.sub(sheep.pos).normalize();
        const behind = (point) => {
          const away = sheep.pos.sub(point);
          const distance = away.mag();
          return distance > 0 && distance <= Math.min(sheep.warnRadius, 170) && away.x * toward.x + away.y * toward.y >= distance * 0.5;
        };
        const nudges = this.dogs.filter((dog) => {
          if (guards.includes(dog))
            return false;
          if (!this.lesson.reactOnApproach)
            return !dog.destination && behind(dog.pos);
          return this.approach && behind(this.approach) && (behind(dog.pos) || !dog.destination);
        });
        if (!nudges.length) {
          this.escape = void 0;
          if (this.regrouping && this.dogs.some((d) => !d.destination && d.pos.dist(this.sheep[0].pos) < 145)) {
            this.feedback = "The flock is split. Bring the stray back to the other sheep.";
          }
          return false;
        }
        const shy = this.lesson.timid && this.dogs.some((d) => d.id === "shep" && (d.pos.dist(sheep.pos) <= 170 || d.destination && d.destination.dist(sheep.pos) <= 170));
        if (empty >= 0 || shy) {
          this.feedback = shy ? "Shep is too bouncy. Move him away and try Fido alone." : "A gap is open. Leave a dog at each shield.";
          if (this.escape)
            return false;
          const direction = shy ? sheep.pos.sub(nudges[0].pos) : this.gaps[empty].sub(sheep.pos);
          this.escape = [sheep.pos.add(direction.normalize().mul(60)), sheep.pos];
          sheep.state = SheepState.SPOOKED;
          this.walk(sheep, this.escape[0], dt);
          return false;
        }
        this.feedback = "";
        this.approach = null;
        sheep.state = SheepState.FLOCKING;
      }
      const reached = this.walk(sheep, target, dt, this.lesson.reactOnApproach ? 180 : 132);
      if (this.sheep.length === 2 && !this.regrouping) {
        const follower = this.sheep[1];
        follower.state = SheepState.FLOCKING;
        const together = this.walk(follower, sheep.pos.add(shoulder), dt, 116);
        if (!together)
          return false;
      }
      if (!reached)
        return false;
      this.sheep.forEach((s) => this.stop(s));
      if (this.regrouping) {
        this.regrouping = false;
        this.feedback = "Together! Now guide the pair towards the pen.";
        return false;
      }
      const gaps = this.gaps;
      this.waypoint++;
      if (this.waypoint < this.lesson.drive.length - 1) {
        if (this.gaps !== gaps && gaps.length)
          this.feedback = "A new gap is open. Move the guard who is free.";
        return false;
      }
      this.sheep.forEach((s) => s.state = SheepState.PENNED);
      return true;
    }
    stop(sheep) {
      sheep.vel = new Vector();
      sheep.state = SheepState.GRAZING;
    }
    walk(sheep, target, dt, speed = 132) {
      const delta = target.sub(sheep.pos);
      sheep.vel = delta.normalize().mul(speed);
      sheep.angle = Math.atan2(delta.y, delta.x);
      if (delta.mag() <= dt * speed) {
        sheep.pos = target;
        return true;
      }
      sheep.pos = sheep.pos.add(sheep.vel.mul(dt));
      return false;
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

  // dist/session.js
  var width = 1200;
  var height = 900;
  var tick = 1 / 60;
  function createSession(chapter, config = DEFAULT_CONFIG) {
    if (!Number.isInteger(chapter) || chapter < 0 || chapter >= chapters.length)
      throw new RangeError("Unknown chapter");
    const field = storyField(chapter);
    const sheep = field.sheepSpawns.map(({ x, y }, i) => {
      const animal = new Sheep(x, y, config.settings.sheepFlockRadius);
      animal.angle = [0.48, 1.9, 1.25, 0.14, 2.03][i % 5];
      return animal;
    });
    const lesson = lessons[chapter];
    const active = lesson.timid ? config.dogs.filter((d) => d.id === "shep" || d.id === "fido") : config.dogs.slice(0, lesson.team + (lesson.friends?.length ?? 0));
    const teamSize = lesson.team;
    const dogs = active.map(({ id, name, key, color, personality }, i) => {
      const x = lesson.dogStart?.x ?? (teamSize === 1 ? width * 0.15 : i % 2 === 0 ? 210 : 125);
      const y = lesson.dogStart?.y ?? height / 2 + (i - (teamSize - 1) / 2) * 120;
      const dog = new Dog(id, name, key, color, x, y, personality);
      dog.selected = i === 0;
      return dog;
    });
    const journey = new Journey(lesson, dogs, sheep);
    let remainder = 0, complete = false;
    function move2(x, y) {
      if (complete || !(x >= 0 && x <= width && y >= 0 && y <= height))
        return [];
      const point = new Vector(x, y);
      const sent = [];
      for (const dog of dogs) {
        if (!dog.selected || journey.lostDogs.includes(dog))
          continue;
        journey.order(dog, point);
        if (dog.destination)
          sent.push(dog);
      }
      return sent;
    }
    function step2(seconds) {
      if (!Number.isFinite(seconds) || seconds < 0)
        throw new RangeError("Invalid time step");
      remainder += Math.min(seconds, 0.05);
      while (!complete && remainder >= tick) {
        remainder -= tick;
        for (const dog of dogs) {
          const previous = dog.pos;
          dog.updateDog(tick, field.obstacles, width, height);
          if (field.water.length)
            journey.checkBank(dog, previous);
        }
        complete = journey.update(tick);
      }
      let penned = journey.arrived;
      for (const s of sheep) {
        if (s.state === SheepState.PENNED)
          penned++;
      }
      return { penned, complete };
    }
    return { field, chapter, journey, dogs, sheep, move: move2, step: step2 };
  }

  // dist/simulation.js
  var session;
  function passages2() {
    return JSON.stringify(passages);
  }
  function levels() {
    return JSON.stringify(chapters);
  }
  function load(index) {
    session = createSession(index);
    const { chapter, field } = session;
    const { pen, obstacles, water } = field;
    return JSON.stringify({
      chapter,
      weather: weatherForChapter(chapter),
      water,
      pen: { x: pen.x, y: pen.y, width: pen.width, height: pen.height },
      obstacles: obstacles.map(({ pos, radius }) => ({ ...pos, radius }))
    });
  }
  function toggle(id) {
    const { dogs, journey } = session;
    const dog = dogs.find((d) => d.id === id);
    if (dog && !journey.lostDogs.includes(dog))
      dog.selected = !dog.selected;
  }
  function move(x, y) {
    session.move(x, y);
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
      guidePoint: journey.guidePoint,
      feedback: journey.feedback,
      regrouping: journey.regrouping,
      gaps: journey.gaps.map((gap, i) => ({ ...gap, guard: guards[i]?.id }))
    });
  }
  return __toCommonJS(simulation_exports);
})();
