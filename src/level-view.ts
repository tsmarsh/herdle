import { isPredator } from './predators.js';
import { guardCircle } from './predator-art.js';
import { type Joined, joinedFeatures, outlineFeature, pond, wall } from './level-shore.js';
import { type Bounds, type Corner, bounds, corners } from './boundaries.js';
import { enclosures, isPen, isSheep, type Level, type LevelSession, type Piece, type Point } from './level.js';
import { atPoint, drawPen, iconContext, marker, preview, terrain } from './level-art.js';
import { brokenFence, type Layer, onGround, pasture, penMarker, plantFlowers, shadow, SpriteCache } from './meadow.js';
import Renderer, { depth, project } from './renderer.js';
import Vector from './vector.js';
import { isRaining, splashes } from './weather.js';

export { drawIcon } from './level-art.js';

type Brush = CanvasRenderingContext2D;
type ViewOptions = {
    play: boolean;
    selected: number;
    selection?: number[];
    grid: boolean;
    ghost?: Piece;
    cursor?: Point;
    finishedAt?: number;
};
const width = 1200, height = 900;

// Inspector previews use the selected contours, including any holes, rather
// than the single item that represents a material in the placement palette.
export function drawFeatureIcon(canvas: HTMLCanvasElement, pieces: Piece[]) {
    const feature = joinedFeatures(pieces).get(0);
    if (!feature) return;
    const box = corners(feature.box);
    const left = project(box.sw).x, right = project(box.ne).x;
    const rise = Math.max(...pieces.map(p => p.kind === 'hedge' ? 45 : .8*(p.radius ?? 0)));
    const top = project(box.nw).y-rise, bottom = project(box.se).y;
    const c = iconContext(canvas, right-left+24, bottom-top+24);
    if (!c) return;
    c.translate(-(left+right)/2,-(top+bottom)/2);
    if (pieces[0].kind === 'water') pond(c,pieces,feature);
    else {
        const items = pieces.map((p,i) => ({p,i}));
        for (const {p,i} of items.sort((a,b) => depth(a.p)-depth(b.p))) {
            obstacle(c,p,i,i,feature);
        }
    }
}

function obstacle(c: Brush, p: Piece, index: number, variety: number, join?: Joined) {
    if (join) wall(c,p,index,join);
    if (!join || p.kind !== 'hedge') atPoint(c,p,() => terrain(c,p,variety));
}

class FieldCamera extends Renderer {
    zoomFactor = 1;
    headroom = 0;
    get unit() { return this.scale; }

    resize() {
        this.sizeCanvas();
        this.frame(this.zoomFactor);
    }

    frame(zoom: number, reset = false) {
        const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
        const offset = this.origin.sub(this.center);
        const bounds = project({x: width, y: height});
        const span = project({x: width, y: -height}).x;
        this.zoomFactor = zoom;
        this.scale = Math.max(.01, Math.min(w / (span + 140), h / (bounds.y + 224 + this.headroom))) * zoom;
        this.center = new Vector(w/2, h/2 + this.scale*(this.headroom/2 - 23)).sub(bounds.mul(this.scale / 2));
        this.origin = this.center;
        this.panLimit = new Vector(Math.max(w*.2, (span*this.scale-w)/2 + w*.18),
            Math.max(h*.2, (bounds.y*this.scale-h)/2 + h*.22));
        if (!reset) this.pan(offset.x, offset.y);
    }
}

// A guard who stays for the second watch has two separate editable markers
// at one point. Stack the badges slightly apart without moving the actual gap.
function watchOffset(pieces: Piece[], p: Piece, unit: number) {
    if (p.kind === 'nextWatch' && pieces.some(q => q.kind === 'watch' && q.x === p.x && q.y === p.y)) {
        const step = Math.max(46, 17 / unit);
        return new Vector(step, -step * .56);
    }
    return new Vector();
}

function penSigns(p: Piece) {
    const { pen, blackPen } = enclosures(p);
    const signs = [penMarker(pen, p.split)];
    if (blackPen) signs.push(penMarker(blackPen, p.split, true));
    return signs;
}

// Test in projected units so that users can grab a treetop, a face or the
// heart above a lost dog. A small screen keeps a finger-sized hit area.
export function pickPiece(pieces: Piece[], ground: Point, scale: number): number {
    const tap = project(ground);
    let best = -1, nearest = Infinity;
    pieces.forEach((p, i) => {
        const delta = tap.sub(project(p)).sub(watchOffset(pieces, p, scale));
        const x = Math.abs(delta.x), y = delta.y;
        let score = Infinity;
        if (p.kind === 'water' || isPen(p.kind)) {
            const pad = isPen(p.kind) ? 12 : 0;
            if (Math.abs(ground.x-p.x) <= p.width!/2 + pad && Math.abs(ground.y-p.y) <= p.height!/2 + pad) {
                score = 5 + delta.mag()/1600;
            } else if (isPen(p.kind)) {
                for (const mark of penSigns(p)) {
                    const post = project(mark);
                    const dx = tap.x - post.x - (p.split ? 0 : 18);
                    if (Math.abs(dx) <= mark.radius && tap.y > post.y-mark.rise-mark.radius && tap.y < post.y) score = 4;
                }
            }
        } else if (p.radius) {
            const r = p.radius;
            const top = p.kind === 'tree' ? 2.12*r : p.kind === 'rock' ? 1.2*r : .92*r+44;
            const size = p.kind === 'hedge' ? 1.28*r : 1.08*r;
            const distance = Math.hypot(x / size, (y+top*.35) / (top*.72));
            const footprint = p.kind === 'hedge' ? Math.max(Math.abs(ground.x-p.x),Math.abs(ground.y-p.y))
                : Math.hypot(ground.x-p.x, ground.y-p.y);
            if (distance <= 1.08 || footprint <= r) score = 2 + distance;
        } else {
            const animal = p.kind === 'dog' || isSheep(p.kind) || p.kind === 'friend';
            const predator = isPredator(p.kind);
            const distance = Math.hypot(x, y+(predator ? 22 : animal ? 16 : 0));
            const hit = Math.max(predator ? 48 : 38, 14/scale);
            if (distance <= hit) score = distance / hit;
            if (p.kind === 'friend' && Math.abs(y+83) <= Math.max(28, 12/scale) &&
                x <= Math.max(33, 12/scale)) score = Math.min(score, .5);
        }
        if (delta.mag() < .01) score = -1;
        if (score <= nearest && score < Infinity) { best = i; nearest = score; }
    });
    return best;
}

// Give the four grips room to stay distinct from each other and from the
// central drag target, even when a small rock is only ten pixels across.
function gripBox(pieces: Piece[], indices: number[], unit: number): Bounds | undefined {
    const first = pieces[indices[0]];
    if (!first || !(first.radius || first.width)) return;
    const area = bounds(pieces, indices);
    area.width = Math.max(area.width, 32 / unit);
    area.height = Math.max(area.height, 42 / unit);
    return area;
}

function grips(c: Brush, box: Bounds, unit: number) {
    const {nw, ne, sw, se} = corners(box);
    const points = [nw, ne, se, sw].map(project);
    c.save();
    c.scale(1/unit, 1/unit);
    c.beginPath();
    for (const p of points) c.lineTo(p.x*unit, p.y*unit);
    c.closePath();
    c.strokeStyle = '#1547359c';
    c.lineWidth = 3;
    c.stroke();
    c.strokeStyle = '#fffef0';
    c.lineWidth = 1.6;
    c.setLineDash([5, 4]);
    c.stroke();
    c.setLineDash([]);
    for (const p of points) {
        const x = p.x*unit, y = p.y*unit;
        c.beginPath();
        c.roundRect(x-7, y-5, 14, 14, 5);
        c.fillStyle = '#1b443e77';
        c.fill();
        c.beginPath();
        c.roundRect(x-6.5, y-6.5, 13, 13, 4);
        c.fillStyle = '#fffdf0';
        c.fill();
        c.strokeStyle = '#15573a';
        c.lineWidth = 2;
        c.stroke();
        c.fillStyle = '#298451';
        c.fillRect(x-2, y-2, 4, 4);
    }
    c.restore();
}

function grid(c: Brush, unit: number) {
    onGround(c, () => {
        c.strokeStyle = '#32542b36';
        c.lineWidth = .85 / unit;
        c.beginPath();
        for (let x = 0; x <= width; x += 50) {
            c.moveTo(x,0);
            c.lineTo(x,height);
        }
        for (let y = 0; y <= height; y += 50) {
            c.moveTo(0,y);
            c.lineTo(width,y);
        }
        c.stroke();
    });
}

function outline(c: Brush, p: Piece, unit: number, ghost = false) {
    onGround(c, () => {
        c.beginPath();
        if (p.width && p.height) c.rect(p.x-p.width/2, p.y-p.height/2, p.width, p.height);
        else c.arc(p.x,p.y,Math.max(p.radius ?? 45, 14/unit)+6, 0, Math.PI*2);
        if (ghost) c.setLineDash([6/unit, 3/unit]);
        c.fillStyle = '#fff9be39';
        c.fill();
        c.lineWidth = 5 / unit;
        c.strokeStyle = '#16563dbf';
        c.stroke();
        c.lineWidth = 2.6 / unit;
        c.strokeStyle = '#fffde7';
        c.stroke();
    });
}

function route(c: Brush, points: Point[], unit: number, color: string) {
    if (points.length < 2) return;
    c.save();
    c.beginPath();
    for (const point of points) {
        const p = project(point);
        c.lineTo(p.x, p.y);
    }
    c.lineWidth = 2 / unit;
    c.strokeStyle = color;
    c.setLineDash([5/unit, 4/unit]);
    c.stroke();
    c.restore();
}

// Cache the detailed turf independently from movable items. Dragging a tree
// or changing a dog mustn't reallocate a phone-sized bitmap each pointermove.
class Landscape {
    joined = joinedFeatures([]);
    private cache = new SpriteCache();
    private ground?: ReturnType<SpriteCache['sprite']>;
    private storm = false;

    draw(c: Brush, level: Level, session: LevelSession, options: ViewOptions, actors: Layer[], time: number, unit: number) {
        const storm = isRaining(level.weather);
        const density = Math.max(.75, Math.min(1.5, Math.ceil(c.getTransform().a*4)/4));
        if (!this.ground || this.storm !== storm || density !== this.cache.density) {
            this.storm = storm;
            this.cache.reset(density);
            this.ground = this.cache.sprite(1620, 1150, -405, -85, brush => {
                // Cast a soft shadow from the underside only once per cached
                // image. If WebKit refuses the cache, skip the per-frame blur.
                if (brush !== c) {
                    brush.save();
                    brush.translate(0, 75*.694);
                    onGround(brush, () => {
                        brush.shadowColor = '#244b6252';
                        brush.shadowOffsetY = 17*density;
                        brush.shadowBlur = 24*density;
                        brush.fillStyle = '#775336';
                        brush.fillRect(-23,-23,width+46,height+46);
                    });
                    brush.restore();
                }
                let seed = 3415;
                const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
                pasture(brush, width, height, random, storm);
                plantFlowers(brush, width, height, random, storm);
            });
        }
        this.ground(c,0,0);
        const {pieces} = level;
        const layers: Layer[] = [];
        let trees = 0, rocks = 0;
        for (const [index, p] of pieces.entries()) {
            const join = this.joined.get(index);
            if (p.kind === 'water') {
                if (!join) atPoint(c, p, () => terrain(c, p, 0));
                else if (index === join.indices[0]) pond(c, pieces, join);
            }
            if (isPen(p.kind)) drawPen(c, p, layers);
            if (!p.radius) continue;
            const variety = p.kind === 'tree' ? trees++ : rocks++;
            layers.push({depth: depth(p), draw: () => obstacle(c,p,index,variety,join)});
        }
        onGround(c, () => {
            c.beginPath();
            c.rect(-24, -24, width+48, height+48);
            c.clip();
            for (const {x, y, radius: r, kind} of pieces) {
                if (!r) continue;
                shadow(c, x+r*(kind === 'tree' ? .65 : .25), y+r*.09, 2.15*r, 1.7*r);
                if (kind === 'tree') shadow(c, x+4, y+2, r, .75*r);
            }
        });
        if (isRaining(level.weather)) {
            const weather = level.weather;
            onGround(c, () => splashes(c, weather, time, width, height, []));
        }
        if (!options.play) {
            if (options.grid) grid(c, unit);
            for (const kind of ['trail', 'chase'] as const) {
                const start = pieces.find(p => p.kind === (kind === 'trail' ? 'dog' : 'friend'));
                const path = pieces.filter(p => p.kind === kind);
                if (start) path.unshift(start);
                route(c, path, unit, kind === 'trail' ? '#815318' : '#c02d48');
            }
            const selected = pieces[options.selected];
            if (selected && isPredator(selected.kind)) atPoint(c, selected, () => guardCircle(c,unit,false));
            const feature = this.joined.get(options.selected);
            if (feature) outlineFeature(c,pieces,feature,unit);
            else if (pieces[options.selected]) outline(c, pieces[options.selected], unit);
        }
        for (const p of session.journey.gaps) {
            layers.push({depth: depth(p), draw: () => atPoint(c,p,() => brokenFence(c))});
        }
        for (const layer of layers.concat(actors).sort((a,b) => a.depth - b.depth)) layer.draw();

        if (!options.play) {
            for (const p of pieces) {
                if (['trail','chase','friend','watch','nextWatch'].includes(p.kind)) {
                    atPoint(c, p, () => {
                        const offset = watchOffset(pieces, p, unit);
                        c.translate(offset.x,offset.y);
                        marker(c, p.kind, unit);
                    });
                }
            }
            if (options.ghost) {
                c.save();
                c.globalAlpha = .68;
                preview(c, options.ghost, unit);
                c.restore();
                outline(c, options.ghost, unit, true);
            }
        }
        if (!options.play && options.selected >= 0) {
            const area = gripBox(pieces, options.selection ?? this.joined.get(options.selected)?.indices ?? [options.selected], unit);
            if (area) grips(c, area, unit);
        }
        if (options.cursor) {
            const p = project(options.cursor);
            c.save();
            c.translate(p.x,p.y);
            c.scale(1/unit,1/unit);
            c.beginPath();
            for (let i = 0; i < 4; i++) {
                c.moveTo(4,0);
                c.lineTo(12,0);
                c.rotate(Math.PI/2);
            }
            c.lineWidth = 4;
            c.strokeStyle = '#153529';
            c.stroke();
            c.lineWidth = 2;
            c.strokeStyle = '#fff';
            c.stroke();
            c.restore();
        }
    }
}

export class LevelView {
    private camera: FieldCamera;
    private landscape = new Landscape();
    private level!: Level;
    private session!: LevelSession;

    constructor(canvas: HTMLCanvasElement) {
        this.camera = new FieldCamera(canvas, width, height);
        this.resize();
    }

    display(level: Level, session: LevelSession) {
        const first = !this.level;
        this.level = level;
        this.landscape.joined = joinedFeatures(level.pieces);
        this.session = session;
        this.camera.showGuide = level.goal === 'reunion';
        this.camera.droppings.length = 0;
        if (first) this.fit();
    }

    resize() { this.camera.resize(); }
    fit() {
        // Only refit on request. A tall tree in the far corner needs some
        // extra sky, but the ground must not shift underneath a moving tool.
        this.camera.headroom = 0;
        for (const p of this.level?.pieces ?? []) {
            if (isPen(p.kind)) {
                for (const mark of penSigns(p)) {
                    this.camera.headroom = Math.max(this.camera.headroom, mark.rise+mark.radius-project(mark).y-72);
                }
            }
            const rise = p.kind === 'tree' ? 2.15*p.radius! : p.kind === 'friend' ? 114 : 0;
            this.camera.headroom = Math.max(this.camera.headroom, rise - project(p).y - 72);
        }
        this.camera.frame(1, true);
    }
    pan(dx: number, dy: number) { this.camera.pan(dx, dy); }

    zoom(factor: number) {
        this.camera.frame(Math.min(2.5, Math.max(.65, this.camera.zoomFactor * factor)));
        return this.camera.zoomFactor;
    }

    world(x: number, y: number): Point { return this.camera.screenToWorld(x,y); }
    screen(p: Point): Point { return this.camera.worldToScreen(new Vector(p.x,p.y)); }

    hit(x: number, y: number) {
        return pickPiece(this.level.pieces, this.world(x,y), this.camera.unit);
    }

    handleAt(index: number, x: number, y: number): Corner | undefined {
        const {pieces} = this.level;
        const box = gripBox(pieces, this.landscape.joined.get(index)?.indices ?? [index], this.camera.unit);
        if (!box) return;
        const center = this.screen(box);
        if (Math.hypot(center.x-x, center.y-y) < 10) return;
        let nearest = 16, hit: Corner | undefined;
        const grips = corners(box);
        for (const corner of Object.keys(grips) as Corner[]) {
            const p = this.screen(grips[corner]);
            const distance = Math.hypot(p.x-x, p.y-y);
            if (distance < nearest) { hit = corner; nearest = distance; }
        }
        return hit;
    }

    markerAt(x: number, y: number) {
        return this.camera.markerAt(this.session.journey,x,y);
    }

    dogAt(x: number, y: number) {
        const {dogs, journey} = this.session;
        return this.camera.dogAt(dogs.filter(d => !journey.lostDogs.includes(d)),x,y);
    }

    draw(time: number, options: ViewOptions): boolean {
        if (!this.session || !this.level) return false;
        const {dogs, sheep, field, journey} = this.session;
        if (options.play) {
            for (const {x, y} of this.session.takeDroppings()) {
                this.camera.droppings.push({pos: new Vector(x,y), at: time});
            }
        }
        const celebration = options.finishedAt === undefined ? undefined : {at: options.finishedAt, replay: 0};
        return this.camera.draw(dogs, sheep, field.obstacles, field.pen, time, 0, journey, celebration, {
            weather: this.level.weather, editing: !options.play,
            draw: (ctx, actors, skyTime) => this.landscape.draw(ctx, this.level, this.session, options, actors, skyTime, this.camera.unit)
        });
    }
}
