import { isPredator } from './predators.js';
import { drawPredator, predatorPose } from './predator-art.js';
import { animalPose } from './animal-motion.js';
import { drawAnimal } from './animals.js';
import { DEFAULT_CONFIG } from './config.js';
import { Dog, Pen, Sheep } from './entities.js';
import { isPen, isSheep, type DogId, type Kind, type Piece, type Point } from './level.js';
import { boulder, flood, hedge, type Layer, onGround, paintPen, tree } from './meadow.js';
import { depth, paintBadge, paintHeart, project } from './renderer.js';

type Brush = CanvasRenderingContext2D;

// The palette, placement preview and playtest use the very same models.
// Positions are always ground centres, including for water and the pen.
export function atPoint(c: Brush, p: Point, paint: () => void) {
    const screen = project(p);
    c.save();
    c.translate(screen.x, screen.y);
    paint();
    c.restore();
}

export function drawPen(c: Brush, p: Piece, layers: Layer[], sorting: boolean) {
    const width = p.width!, height = p.height!;
    const pen = new Pen(p.x-width/2, p.y-height/2, width, height);
    let seed = 6935;
    onGround(c, () => paintPen(c, 1200, pen, () => (seed = seed * 16807 % 2147483647) / 2147483647,
        (x, y, model) => layers.push({ depth: depth({x,y}), draw: () => model(c,x,y) }),
        (_w, _h, _left, _top, paint) => (ctx, x, y) => atPoint(ctx, {x,y}, () => paint(ctx)),
        sorting ? p.kind === 'blackPen' : undefined));
}

export function terrain(c: Brush, piece: Piece, variety: number) {
    const r = piece.radius!;
    switch (piece.kind) {
    case 'tree':
        c.scale(r / 53, r / 53);
        tree(c, variety % 3 === 1, variety % 3 === 2);
        break;
    case 'rock':
        boulder(c, r, variety % 2 === 0);
        break;
    case 'hedge':
        hedge(c, r);
        break;
    case 'water':
        onGround(c, () => {
            const w = piece.width!, h = piece.height!;
            c.translate(-w/2, -h/2);
            // The brook painting has stepped banks on its sides and bottom.
            // Complete the upper bank inland, and scale down for narrow pools.
            if (piece.y > h / 2) {
                c.fillStyle = '#78895a';
                c.fillRect(-7, -7, w+14, 7);
                c.fillStyle = '#5fd0cd';
                c.fillRect(0, 0, w, 7);
                c.translate(0, 7);
                c.scale(1, (h-7)/h);
            }
            const span = Math.max(150, w);
            c.scale(w / span, 1);
            flood(c, 0, 0, span, h);
        });
        break;
    }
}

export function marker(c: Brush, kind: Kind, scale: number) {
    const unit = Math.max(4.5, 1.7 / scale);
    c.save();
    if (kind === 'friend' || kind === 'chase') {
        const pixel = Math.max(5, 1.7 / scale);
        if (kind === 'friend') c.translate(0, -83);
        c.scale(pixel, pixel);
        paintHeart(c);
    } else {
        c.scale(unit, unit);
        paintBadge(c, kind === 'trail' ? 'paw' : 'shield');
        if (kind === 'nextWatch') {
            c.translate(5, 4.5);
            c.fillStyle = '#ffe56a';
            c.strokeStyle = '#633d25';
            c.lineWidth = .55;
            c.beginPath();
            c.moveTo(-3,-1.3);
            c.lineTo(0,-1.3);
            c.lineTo(0,-3.7);
            c.lineTo(4,0);
            c.lineTo(0,3.7);
            c.lineTo(0,1.3);
            c.lineTo(-3,1.3);
            c.closePath();
            c.fill();
            c.stroke();
        }
    }
    c.restore();
}

export function preview(c: Brush, piece: Piece, scale: number, icon = false, sorting = false) {
    const {kind, dog} = piece;
    if (isPen(kind)) {
        const layers: Layer[] = [];
        drawPen(c, piece, layers, icon || sorting || kind === 'blackPen');
        for (const layer of layers.sort((a,b) => a.depth - b.depth)) layer.draw();
        return;
    }
    atPoint(c, piece, () => {
        if (isPredator(kind)) {
            drawPredator(c,kind,predatorPose({kind, angle: .62, held: false, moving: false}, 0, 0, true));
        } else if (kind === 'dog' || kind === 'friend' || isSheep(kind)) {
            const config = DEFAULT_CONFIG.dogs.find(d => d.id === dog) ?? DEFAULT_CONFIG.dogs[0];
            const animal = isSheep(kind) ? new Sheep(0, 0, 150, kind === 'blackSheep') :
                new Dog(config.id, config.name, config.key, config.color, 0, 0, config.personality);
            drawAnimal(c, animal, animalPose(animal, 0, 0, 0, undefined, true));
            if (kind === 'friend' && icon) {
                c.translate(23, -46);
                c.scale(3.15, 3.15);
                paintHeart(c);
            } else if (kind === 'friend') marker(c, kind, scale);
        } else if (piece.radius || kind === 'water') {
            terrain(c, piece, 0);
        } else marker(c, kind, scale);
    });
}

// Orthographic view boxes include raised parts (the pennant, ears and heart).
const frames: Record<Kind, [number, number, number]> = {
    coyote: [85, 88, 18], wolf: [95, 92, 18], bear: [102, 106, 21],
    dog: [76, 76, 19], sheep: [76, 70, 16], friend: [93, 88, 25],
    blackSheep: [76, 70, 16], blackPen: [242, 285, 54],
    tree: [140, 144, 49], rock: [124, 110, 14], hedge: [150, 151, 21],
    water: [262, 188, 0], pen: [242, 285, 54],
    trail: [80, 80, 0], chase: [66, 54, 0], watch: [80, 80, 0], nextWatch: [88, 82, 0]
};

export function iconContext(canvas: HTMLCanvasElement, span: number, rise: number) {
    const w = canvas.clientWidth || 76, h = canvas.clientHeight || 58;
    const ratio = Math.max(2, window.devicePixelRatio);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const c = canvas.getContext('2d');
    if (!c) return;
    const scale = Math.min(w / span, h / rise);
    c.scale(ratio, ratio);
    c.translate(w/2, h/2);
    c.scale(scale, scale);
    return c;
}

export function drawIcon(canvas: HTMLCanvasElement, kind: Kind, dog?: DogId) {
    const [span, rise, offset] = frames[kind];
    const c = iconContext(canvas, span, rise);
    if (!c) return;
    c.translate(kind === 'friend' ? -5 : 0, offset);
    const piece: Piece = {kind, dog, x: 0, y: 0};
    if (isPen(kind) || kind === 'water') {
        piece.width = isPen(kind) ? 160 : 190;
        piece.height = isPen(kind) ? 160 : 161;
        piece.x = 900;
        piece.y = 450;
        const center = project(piece);
        c.translate(-center.x, -center.y);
    } else if (kind === 'rock' || kind === 'tree' || kind === 'hedge') piece.radius = 53;
    // A touch target needs a minimum size on the field. A toolbar icon
    // already has its own button and should scale all the way down with it.
    preview(c, piece, 1, true);
}
