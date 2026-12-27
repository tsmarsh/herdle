import { Dog, Sheep, Obstacle, Pen } from './entities.js';
import { clouds, rain, isRaining } from './weather.js';
import { type Journey, type Weather, weatherForChapter } from './story.js';
import { drawDropping, droppingPose, type Layer, Meadow, twilight } from './meadow.js';
import { animalPose, type Celebration } from './animal-motion.js';
import { drawAnimal } from './animals.js';
import { drawPredator, guardBadge, guardCircle, predatorPose } from './predator-art.js';
import Vector from './vector.js';

const cos = .94, sin = .342, tilt = .72;
export const depth = (p: {x: number; y: number}) => sin * p.x + cos * p.y;
export const project = (p: {x: number; y: number}) => new Vector(cos * p.x - sin * p.y, depth(p) * tilt);

// Undo the camera's tilt and rotation, using the same rounded matrix as project().
function unproject(x: number, y: number): Vector {
    return new Vector(cos * x + sin * y / tilt, cos * y / tilt - sin * x).div(cos ** 2 + sin ** 2);
}

// A stick describes a screen direction, independent of camera position and zoom.
// Foreshortening changes the bearing on the ground, but must not change the speed.
export function groundSteering(x: number, y: number): Vector {
    return unproject(x, y).normalize().mul(Math.hypot(x, y));
}

export class Camera {
    protected origin = new Vector();
    protected scale = 1;
    protected center = new Vector();
    protected panLimit = new Vector();
    private trackingBox = new Vector();
    public aim: Vector | null = null;
    public zoomed = false;

    constructor(protected width: number, protected height: number) {}

    fit(w: number, top: number, bottom: number, focus?: Vector): void {
        const bounds = new Vector(cos * this.width + sin * this.height, depth(new Vector(this.width, this.height)) * tilt);
        this.scale = Math.min((w - 16) / (bounds.x + 60), (bottom - top) / (bounds.y + 150)) * (this.zoomed ? 2 : 1);
        this.center = new Vector(w / 2, (top + bottom) / 2 + 18 * this.scale)
            .sub(project(new Vector(this.width / 2, this.height / 2)).mul(this.scale));
        this.origin = this.center;
        this.trackingBox = new Vector(w * .3, (bottom - top) * .3);
        this.panLimit = new Vector(Math.max(0, ((bounds.x + 100) * this.scale - w) / 2),
            Math.max(0, ((bounds.y + 170) * this.scale - bottom + top) / 2));
        if (this.zoomed && focus) this.follow(focus);
    }

    worldToScreen(p: Vector): Vector {
        return project(p).mul(this.scale).add(this.origin);
    }

    follow(p: Vector): void {
        if (!this.zoomed) return;
        const worldCenter = new Vector(this.width / 2, this.height / 2);
        const delta = this.center.add(project(worldCenter).mul(this.scale)).sub(this.worldToScreen(p));
        this.pan(delta.x, delta.y);
    }

    // Keep the camera still until a steered dog nears the edge of the zoomed field.
    track(p: Vector): void {
        if (!this.zoomed) return;
        const center = this.center.add(project(new Vector(this.width / 2, this.height / 2)).mul(this.scale));
        const offset = this.worldToScreen(p).sub(center);
        const excess = (v: number, limit: number) => Math.sign(v) * Math.max(0, Math.abs(v) - limit);
        this.pan(-excess(offset.x, this.trackingBox.x), -excess(offset.y, this.trackingBox.y));
    }

    pan(dx: number, dy: number): void {
        const delta = this.origin.sub(this.center).add(new Vector(dx, dy));
        const limit = (v: number, n: number) => Math.max(-n, Math.min(n, v));
        this.origin = this.center.add(new Vector(limit(delta.x, this.panLimit.x), limit(delta.y, this.panLimit.y)));
    }

    screenToWorld(x: number, y: number): Vector {
        const p = new Vector(x, y).sub(this.origin).div(this.scale);
        return unproject(p.x, p.y);
    }
}

type Badge = 'paw' | 'shield' | 'check' | 'stray';

interface CustomField {
    weather: Weather;
    editing: boolean;
    draw(ctx: CanvasRenderingContext2D, actors: Layer[], time: number): void;
}

export function paintHeart(ctx: CanvasRenderingContext2D) {
    const widths = [4,5,5,4,3,2,1];
    for (const [color,padding,offset] of [['#a72d45',.55,.8],['#fffce0',.55,0],['#ff5067',0,0]] as const) {
        ctx.fillStyle = color;
        widths.forEach((half,row) => {
            const y = row-4+offset-padding;
            if (row === 0) {
                for (const x of [-4,1]) ctx.fillRect(x-padding,y,3+2*padding,1.1+2*padding);
            } else ctx.fillRect(-half-padding,y,2*half+2*padding,1.1+2*padding);
        });
    }
    ctx.fillStyle = '#ffc4bd';
    ctx.fillRect(-3,-3,1.5,1.3);
}

export function paintBadge(ctx: CanvasRenderingContext2D, symbol: Badge) {
    const base = { paw: '#ffcf45', shield: '#276ab6', check: '#247551', stray: '#bf5227' }[symbol];
    for (const [color, offset, radius] of [['#26473499', .85, 7.4], ['#fffce0', 0, 7.4], [base, 0, 6.35]] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, offset, radius, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.fillStyle = '#fffce0';
    if (symbol === 'paw') {
        ctx.fillStyle = '#73412c';
        for (const side of [-1, 1]) {
            ctx.fillRect(side*3.6-1, -2.4, 2, 2.4);
            ctx.fillRect(side*1.35-1, -4.3, 2, 2.6);
        }
        ctx.fillRect(-2, -.65, 4, 4);
        ctx.fillRect(-3, .7, 6, 2.9);
    } else if (symbol === 'stray') {
        ctx.fillRect(-1.2, -4.5, 2.4, 5.2);
        ctx.fillRect(-1.2, 2, 2.4, 2.4);
    } else if (symbol === 'shield') {
        ctx.fillRect(-3.6, -3.4, 7.2, 4.9);
        ctx.fillRect(-2.5, 1.5, 5, 1.7);
        ctx.fillRect(-1.2, 3.2, 2.4, 1.2);
        ctx.fillStyle = '#8edbf8';
        ctx.fillRect(0, -2.4, 2.5, 3);
        ctx.fillRect(0, .6, 1.3, 1.8);
    } else {
        ctx.beginPath();
        ctx.moveTo(-3.6, -.2);
        ctx.lineTo(-1, 2.4);
        ctx.lineTo(3.8, -2.8);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fffce0';
        ctx.stroke();
    }
}

export default class Renderer extends Camera {
    showGuide = true;
    readonly droppings: { pos: Vector; at: number; landed?: boolean }[] = [];
    private ctx: CanvasRenderingContext2D;
    private meadow = new Meadow();
    private ratio = 1;
    private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    constructor(protected canvas: HTMLCanvasElement, width: number, height: number) {
        super(width, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Could not get canvas context');
        this.ctx = ctx;
    }

    protected sizeCanvas(): void {
        const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
        this.ratio = Math.min(window.devicePixelRatio, 2);
        this.canvas.width = Math.round(w * this.ratio);
        this.canvas.height = Math.round(h * this.ratio);
    }

    resize(focus?: Vector): void {
        this.sizeCanvas();
        const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
        const top = document.querySelector('header')!.getBoundingClientRect().bottom;
        const footer = document.querySelector('footer')!.getBoundingClientRect();
        // Short landscape windows dock the story and dog controls beside the field.
        const side = footer.width < w / 2;
        const left = side ? footer.right : 0;
        // In landscape the pack selector sits opposite the steering stick.
        const pack = side && document.querySelector('#pack-stick:not([hidden])');
        const right = pack ? pack.getBoundingClientRect().left : w;
        this.fit(right - left, top, side ? h - 14 : footer.top - 14, focus);
        this.origin = this.origin.add(new Vector(left, 0));
        this.center = this.center.add(new Vector(left, 0));
    }

    private get guardRise() { return Math.max(96, 34 / this.scale); }

    markerAt(journey: Journey, x: number, y: number): Vector | undefined {
        // Count a tap anywhere from a heart down to the dog's feet. Leave
        // occupied markers alone so a tap on the working dog toggles selection.
        const hit = Math.max(18, 38 * this.scale);
        for (const dog of journey.lostDogs) {
            const p = this.worldToScreen(dog.pos);
            if (!journey.rescuer(dog) && Math.abs(x - p.x) <= hit &&
                y >= p.y - 83 * this.scale - hit && y <= p.y + hit) return dog.pos;
        }
        for (const predator of journey.predators) {
            if (predator.held) continue;
            const p = this.worldToScreen(predator.pos);
            const badge = Math.abs(y-p.y+this.guardRise*this.scale) <= Math.max(15, 18*this.scale);
            if (badge && Math.abs(x-p.x) <= Math.max(24, 35*this.scale)) return predator.pos;
            if (Math.hypot(x-p.x,y-p.y+20*this.scale) <= Math.max(18,46*this.scale)) return predator.pos;
        }
        const tap = new Vector(x, y);
        const guide = this.showGuide && journey.guidePoint;
        if (guide && this.worldToScreen(guide).dist(tap) <= hit) return guide;
        const guards = journey.guards;
        return journey.gaps.find((point, i) => !guards[i] && this.worldToScreen(point).dist(tap) <= hit);
    }

    dogAt(dogs: Dog[], x: number, y: number): Dog | undefined {
        const tap = new Vector(x, y);
        return dogs.find(d => this.worldToScreen(d.pos).add(new Vector(0, -20 * this.scale))
            .dist(tap) < Math.max(14, 33 * this.scale));
    }

    private ring(p: Vector, radius: number, color: string, stroke = 5): void {
        const ctx = this.ctx;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, radius, radius * tilt, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#23482666';
        ctx.lineWidth = stroke * 1.6;
        ctx.stroke();
        ctx.strokeStyle = color;
        ctx.lineWidth = stroke;
        ctx.stroke();
    }

    private heart(dog: Dog, time: number): void {
        const ctx = this.ctx;
        const p = project(dog.pos);
        const bob = this.reducedMotion.matches ? 0 : 5*Math.sin(time/250);
        ctx.save();
        ctx.translate(p.x,p.y-83+bob);
        // Keep the lost dog's marker readable when the whole field fits a phone.
        const pixel = Math.max(5,1.7/this.scale);
        ctx.scale(pixel,pixel);
        paintHeart(ctx);
        ctx.restore();
    }

    private badge(point: Vector, symbol: Badge): void {
        const ctx = this.ctx;
        const p = project(point);
        ctx.save();
        ctx.translate(p.x, p.y - (symbol === 'check' || symbol === 'stray' ? 83 : 0));
        const unit = Math.max(4.5, 1.7 / this.scale);
        ctx.scale(unit, unit);
        paintBadge(ctx, symbol);
        ctx.restore();
    }

    draw(dogs: Dog[], sheep: Sheep[], obstacles: Obstacle[], pen: Pen, time: number, chapter: number, journey: Journey, celebration?: Celebration, field?: CustomField): boolean {
        const ctx = this.ctx;
        ctx.resetTransform();
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.scale(this.ratio, this.ratio);
        const weather = field?.weather ?? weatherForChapter(chapter);
        const skyTime = this.reducedMotion.matches ? 0 : time;
        const w = this.canvas.width / this.ratio, h = this.canvas.height / this.ratio;
        if (!field && journey.predators.length) twilight(ctx, w, h);
        if (isRaining(weather)) clouds(ctx, weather, skyTime, w, h);
        ctx.translate(this.origin.x, this.origin.y);
        ctx.scale(this.scale, this.scale);
        const actors = [...dogs, ...sheep].map((animal, index) => ({
            depth: depth(animal.pos),
            draw: () => {
                ctx.save();
                const p = project(animal.pos);
                if (animal instanceof Dog && animal.selected && !field?.editing) {
                    // Keep the selected pack visible even on a phone-sized field.
                    this.ring(p, 42, '#fffce0', Math.max(5, 2 / this.scale));
                }
                ctx.translate(p.x, p.y);
                const pose = animalPose(animal, index, chapter, time, celebration, this.reducedMotion.matches);
                drawAnimal(ctx, animal, pose);
                ctx.restore();
            }
        }));
        journey.predators.forEach((animal,index) => {
            const p = project(animal.pos);
            if (!field?.editing && !celebration) actors.push({depth: -2, draw: () => {
                ctx.save();
                ctx.beginPath();
                for (const corner of [new Vector(), new Vector(this.width,0), new Vector(this.width,this.height), new Vector(0,this.height)]) {
                    const edge = project(corner);
                    ctx.lineTo(edge.x,edge.y);
                }
                ctx.closePath();
                ctx.clip();
                ctx.translate(p.x,p.y);
                guardCircle(ctx,this.scale,animal.held);
                ctx.restore();
            }});
            actors.push({depth: depth(animal.pos), draw: () => {
                ctx.save();
                ctx.translate(p.x,p.y);
                drawPredator(ctx,animal.kind,predatorPose(animal,skyTime,index,this.reducedMotion.matches));
                ctx.restore();
            }});
        });
        // Use the same clock as the animation. Two landings on one frame
        // share a single cue, and a bounce never triggers a second one.
        let plop = false;
        for (let i = this.droppings.length - 1; i >= 0; i--) {
            const pile = this.droppings[i];
            const { pos, at } = pile;
            const pose = droppingPose(time - at, this.reducedMotion.matches);
            if (!pose) {
                this.droppings.splice(i, 1);
                continue;
            }
            if (pose.landed && !pile.landed) {
                pile.landed = true;
                plop = true;
            }
            actors.push({ depth: depth(pos), draw: () => {
                const p = project(pos);
                ctx.save();
                ctx.translate(p.x, p.y);
                // Keep the smile legible at roughly eleven pixels wide on a phone.
                const size = Math.max(1, .38 / this.scale);
                ctx.scale(size, size);
                drawDropping(ctx, pose);
                ctx.restore();
            }});
        }
        for (const dog of dogs) {
            const target = dog.destination;
            if (!target) continue;
            actors.push({ depth: -1, draw: () => {
                const from = project(dog.pos), to = project(target);
                ctx.save();
                ctx.strokeStyle = '#fffde5';
                ctx.lineWidth = 4;
                ctx.setLineDash([9, 9]);
                ctx.beginPath();
                ctx.moveTo(from.x, from.y);
                ctx.lineTo(to.x, to.y);
                ctx.stroke();
                ctx.restore();
                this.ring(to, 15, dog.color);
            }});
        }
        const gaps = journey.gaps;
        if (field) field.draw(ctx, actors, skyTime);
        else this.meadow.draw(ctx, this.width, this.height, pen, obstacles, actors, chapter, skyTime, gaps);
        if (isRaining(weather)) {
            ctx.save();
            ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
            rain(ctx, weather, skyTime, w, h);
            ctx.restore();
        }
        // Paint the clues last. A moving cloud or hedge should never hide the next decision.
        if (celebration === undefined && !field?.editing) {
            const guide = this.showGuide && journey.guidePoint;
            if (guide) this.badge(guide, 'paw');
            if (journey.regrouping) this.badge(sheep[1].pos, 'stray');
            for (const friend of journey.lostDogs) {
                if (journey.rescuer(friend)) this.badge(friend.pos, 'check');
                else this.heart(friend, time);
            }
            for (const predator of journey.predators) {
                const p = project(predator.pos);
                ctx.save();
                ctx.translate(p.x,p.y - this.guardRise);
                guardBadge(ctx,predator,this.scale);
                ctx.restore();
            }
            const guards = journey.guards;
            gaps.forEach((gap, i) => {
                const guard = guards[i];
                if (guard) this.badge(guard.pos, 'check');
                else this.badge(gap, 'shield');
            });
        }
        if (this.aim) this.ring(project(this.aim), 20, '#fff');
        return plop;
    }
}
