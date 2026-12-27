import { lessons, weatherForChapter } from './story.js';
import { isRaining, splashes } from './weather.js';
const turf = ['#a4d958', '#75b73e', '#559734'];
const bark = ['#e1a159', '#a45d34', '#73412c'];
const rail = ['#ffe1a1', '#dc914e', '#985436'];
const pine = ['#80c854', '#389655', '#216e51'];
const lime = ['#bfdf4b', '#7fb939', '#489432'];
const leaf = ['#9dda49', '#58ad38', '#308749'];
const moss = ['#75bd3b', '#488e37', '#286e3a'];
function depth(x, y) { return .342 * x + .94 * y; }
function horizontal(x, y) { return .94 * x - .342 * y; }
// Work in the local coordinates of each visible plane of an orthographic cuboid.
function box(c, x, y, z, w, d, h, [top, front, side]) {
    const u = horizontal(x, y), v = depth(x, y) * .72 - (z + h) * .694;
    c.save();
    c.translate(u, v);
    c.save();
    c.transform(.94, .342 * .72, 0, .694, -.342 * d, .94 * .72 * d);
    c.fillStyle = front;
    c.fillRect(0, -.45, w + .4, h + .45);
    c.restore();
    c.save();
    c.transform(-.342, .94 * .72, 0, .694, .94 * w, .342 * .72 * w);
    c.fillStyle = side;
    c.fillRect(0, -.45, d, h + .45);
    c.restore();
    c.transform(.94, .342 * .72, -.342, .94 * .72, 0, 0);
    c.fillStyle = top;
    c.fillRect(0, 0, w + .25, d + .25);
    c.restore();
}
// The shadow stays on the turf while the swirl drops and rebounds.
// Age comes from the pause-aware scene clock, never the score timer.
export function droppingPose(age, reducedMotion) {
    if (age >= 4000)
        return null;
    const t = reducedMotion ? 1000 : age;
    const fall = 240;
    const bounce = Math.min(1, Math.max(0, (t - fall) / 240));
    const lift = t < fall ? 16 * (1 - (t / fall) ** 2) : 18 * bounce * (1 - bounce);
    const puff = Math.min(1, Math.max(0, (t - fall) / 500));
    return { landed: t >= fall, lift, puff, opacity: Math.min(1, (4000 - t) / 450) };
}
export function drawDropping(c, pose) {
    c.globalAlpha *= pose.opacity;
    c.fillStyle = '#39471e55';
    c.beginPath();
    c.ellipse(1, 1, 16, 8, 0, 0, 2 * Math.PI);
    c.fill();
    if (pose.puff > 0 && pose.puff < 1) {
        const t = pose.puff;
        const r = 5 * Math.sin(t * Math.PI);
        c.fillStyle = '#fffce0';
        for (const side of [-1, 1]) {
            const x = side * (13 + 14 * t), y = -2 - 12 * t;
            c.fillRect(x - r, y - r / 2, 2 * r, r);
            c.fillRect(x - r / 2, y - r, r, 2 * r);
            c.fillRect(x + 3 * side, y - 12, r, r);
        }
    }
    c.translate(0, -pose.lift);
    const cocoa = ['#e99a5c', '#b5673d', '#77402d'];
    box(c, -13, -8, 0, 26, 16, 15, cocoa);
    box(c, -10, -6, 15, 19, 12, 8, cocoa);
    box(c, -4, -4, 23, 10, 8, 6, cocoa);
    box(c, -6, -2, 29, 6, 5, 3, cocoa);
    // Paint the smile in the same plane as the front of the lowest voxel.
    c.transform(.94, .342 * .72, 0, .694, -.342 * 8, .94 * .72 * 8 - 15 * .694);
    for (const side of [-1, 1]) {
        c.fillStyle = '#31192a';
        c.fillRect(side * 6 - 1.8, 3, 3.6, 6);
        c.fillRect(side * 2.6 - 1, 9, 2, 2);
        c.fillStyle = '#ffaca2';
        c.fillRect(side * 9 - 2, 9, 4, 2.8);
    }
    c.fillStyle = '#31192a';
    c.fillRect(-2, 10.5, 4, 2);
}
function onGround(c, paint) {
    c.save();
    c.transform(.94, .342 * .72, -.342, .94 * .72, 0, 0);
    paint();
    c.restore();
}
// Share the allocation budget across the ground and its depth-sorted scenery.
// A phone drawing the board at half size needn't cache a desktop-sized image.
export class SpriteCache {
    images = [];
    full = false;
    density = 0;
    reset(density) {
        // Release pixel buffers before requesting replacements, even if the
        // browser hasn't garbage-collected the previous chapter's closures yet.
        for (const image of this.images)
            image.width = image.height = 0;
        this.images = [];
        this.full = false;
        this.density = density;
    }
    sprite = (w, h, left, top, paint) => {
        if (!this.full) {
            const scale = this.density;
            const image = document.createElement('canvas');
            image.width = Math.ceil(w * scale);
            image.height = Math.ceil(h * scale);
            const c = image.getContext('2d');
            if (c) {
                this.images.push(image);
                c.scale(scale, scale);
                c.translate(-left, -top);
                paint(c);
                return (ctx, x, y) => ctx.drawImage(image, horizontal(x, y) + left, depth(x, y) * .72 + top, image.width / scale, image.height / scale);
            }
            image.width = image.height = 0;
            this.full = true;
        }
        // WebKit can refuse an extra context while the visible one still works.
        return (ctx, x, y) => {
            ctx.save();
            ctx.translate(horizontal(x, y), depth(x, y) * .72);
            paint(ctx);
            ctx.restore();
        };
    };
}
function tree(c, fir, light) {
    box(c, -10, -10, 0, 20, 20, 65, bark);
    box(c, -14, -12, 0, 27, 24, 8, bark);
    if (fir) {
        for (let i = 0; i < 4; i++) {
            const r = 44 - i * 10;
            box(c, -r, -r, 37 + i * 23, 2 * r, 2 * r, 24, i === 3 ? leaf : pine);
        }
    }
    else {
        const crown = light ? lime : leaf;
        box(c, -39, -39, 40, 78, 78, 51, light ? leaf : moss);
        box(c, -51, -26, 52, 96, 54, 42, crown);
        box(c, -29, -46, 56, 59, 91, 44, crown);
        box(c, -30, -31, 92, 61, 61, 24, crown);
        box(c, -22, -25, 116, 34, 32, 9, light ? lime : leaf);
        box(c, 17, 18, 51, 28, 21, 23, light ? leaf : lime);
        if (!light) {
            box(c, -19, 43, 74, 10, 10, 10, apple);
            box(c, 40, 2, 86, 10, 10, 10, apple);
            box(c, 8, 43, 59, 10, 10, 10, apple);
        }
    }
}
function hedge(b, r) {
    box(b, -r, -r, 0, r * 2, r * 2, 47, moss);
    box(b, -r + 8, -r + 8, 47, r * 2 - 16, r * 2 - 16, 17, leaf);
    box(b, -r + 8, r - 16, 35, 19, 15, 9, lime);
}
function boulder(c, r, warm) {
    const stone = warm ? ['#c3c4a7', '#91958b', '#626d72'] : ['#bcc5bb', '#899196', '#636978'];
    box(c, -.8 * r, -.75 * r, 0, 1.55 * r, 1.49 * r, .72 * r, stone);
    box(c, -.54 * r, -.55 * r, .71 * r, 1.05 * r, r, .28 * r, stone);
    box(c, .37 * r, .11 * r, 0, .58 * r, .54 * r, .42 * r, stone);
    box(c, -.5 * r, .66 * r, 0, .51 * r, .3 * r, .24 * r, stone);
    if (warm)
        box(c, -.55 * r, -.56 * r, .99 * r, .6 * r, .44 * r, .08 * r, turf);
}
function pasture(c, width, height, random, storm, night = false) {
    const w = width + 48, h = height + 48;
    box(c, -24, -24, -75, w, h, 62, ['#a25e40', '#b46f43', '#854931']);
    // Break up the two exposed walls with soil strata, pebbles and sod.
    for (const front of [true, false]) {
        const length = front ? w : h;
        for (let i = 0; i < length; i += 32) {
            const run = Math.min(32, length - i);
            const slice = (z, size, hue, span = run, offset = 0) => box(c, front ? i - 24 + offset : w - 25, front ? h - 25 : i - 24 + offset, z, front ? span : 2, front ? 2 : span, size, [hue, hue, hue]);
            slice(-75, 8 + Math.floor(random() * 3) * 5, front ? '#945032' : '#693e31');
            slice(-42, 28, front ? '#c7804b' : '#995c37');
            if (random() < .7)
                slice(-54 + random() * 19, 7, front ? '#e79b5d' : '#b47146', Math.min(11, run), 2);
            slice(-27 - Math.floor(random() * 3) * 5, 22, front ? '#538d31' : '#357737');
            slice(-20 - Math.floor(random() * 3) * 5, 17, front ? '#75b33a' : '#4b9131');
        }
    }
    box(c, -24, -24, -15, w, h, 15, turf);
    onGround(c, () => {
        const greens = night ? ['#478a77', '#4e9177', '#57977b', '#5c9d7b', '#63a37c', '#69a97c', '#72af7e']
            : storm ? ['#32856d', '#3b916f', '#409970', '#4ca672', '#56ad74', '#68b679', '#7ac27f']
                : ['#93cc51', '#99d152', '#9fd454', '#a4d958', '#a9dc59', '#b0df5c', '#b6e260'];
        for (let x = -24; x < width + 24; x += 36) {
            for (let y = -24; y < height + 24; y += 36) {
                const wave = Math.sin(x / 90 + y / 71) + Math.cos(y / 82 - x / 145);
                c.fillStyle = greens[Math.round(3 + wave + random() * 2 - 1)];
                c.fillRect(x, y, Math.min(36.6, width + 24 - x), Math.min(36.6, height + 24 - y));
            }
        }
        for (let i = 0; i < 630; i++) {
            const x = random() * width, y = random() * height;
            c.fillStyle = random() < .5 ? (night ? '#488775' : storm ? '#3b916f' : '#89bf46')
                : (night ? '#89c788' : storm ? '#86cc80' : '#c6e96b');
            c.fillRect(x, y, 5 + random() * 10, 4);
            if (random() < .35)
                c.fillRect(x + 7, y + 6, 6, 4);
        }
    });
}
function flower(c, x, y, petal) {
    box(c, x, y, 0, 3, 3, 11, moss);
    box(c, x - 4, y - 4, 10, 10, 10, 4, petal);
    box(c, x - 1, y - 1, 14, 4, 4, 2, ['#ffcc31', '#ffa31e', '#ff822b']);
}
function shadow(c, x, y, w, d) {
    c.fillStyle = '#30683540';
    c.beginPath();
    c.rect(x - w * .5, y - d * .35, w, d * .7);
    c.rect(x - w * .35, y - d * .5, w * .7, d);
    c.fill();
}
function fence(c, w, h, paint = rail) {
    for (const z of [8, 23])
        box(c, -3, -3, z, w + 6, h + 6, 7, paint);
    box(c, -6, -6, 0, 12, 12, 37, bark);
    box(c, -7, -7, 35, 14, 14, 4, rail);
}
function brokenFence(c) {
    for (const start of [-147, 51]) {
        for (let i = 0; i <= 2; i++) {
            c.save();
            const x = start + i * 48;
            c.translate(horizontal(x, 0), depth(x, 0) * .72);
            fence(c, i < 2 ? 48 : 0, 0);
            c.restore();
        }
    }
}
function flag(c) {
    box(c, -3, -3, 0, 6, 6, 101, bark);
    box(c, -5, -5, 101, 10, 10, 9, rail);
    const red = ['#ff9261', '#f65037', '#bc322f'];
    const cream = ['#fff9d9', '#ffedb7', '#ffdcab'];
    for (let i = 0; i < 5; i++) {
        box(c, 3 + i * 9, -2, 68 + i * 3, 9, 4, 30 - i * 6, i === 1 ? cream : red);
    }
}
// A cutout on the back rail repeats the lamb's fleece and contrasting face.
// The short, square ears and stepped outline stay legible at phone scale.
function sheepSign(c, black) {
    box(c, -5, -5, 0, 10, 10, 82, bark);
    c.save();
    c.translate(0, -77);
    c.scale(5, 5);
    const light = '#fffdf0', dark = '#302c3e';
    function face(color, inset) {
        c.fillStyle = color;
        c.fillRect(-9 + inset, -5 + inset, 18 - inset * 2, 10 - inset * 2);
        c.fillRect(-7 + inset, -8 + inset, 14 - inset * 2, 15 - inset * 2);
        c.fillRect(-5 + inset, -10 + inset, 10 - inset * 2, 19 - inset * 2);
        c.fillRect(-11 + inset, -1 + inset, 22 - inset * 2, 6 - inset * 2);
    }
    face('#56392e', 0);
    face(black ? light : dark, .7);
    face(black ? dark : light, 1.5);
    c.fillStyle = black ? '#544f60' : '#e4dbc7';
    c.fillRect(-6, -3, 12, 4);
    c.fillRect(-4, -5, 8, 2);
    c.fillStyle = black ? light : dark;
    c.fillRect(-5, 0, 10, 5);
    c.fillRect(-3, 4, 6, 3);
    for (const side of [-1, 1]) {
        c.fillStyle = '#ffa796';
        c.fillRect(side * 8 - 1.5, 1, 3, 2.5);
        c.fillStyle = black ? dark : light;
        c.fillRect(side * 3 - 1, 1, 2, 2);
    }
    c.fillRect(-1.5, 4, 3, 1.5);
    c.restore();
}
const straw = ['#ffe37b', '#f7bd48', '#d78931'];
const brick = ['#fc8560', '#c74a3e', '#9c3d32'];
const milk = ['#fff7d3', '#ffe7ae', '#e1b679'];
const apple = ['#ffad5a', '#ff6450', '#ce3836'];
// These drawings are anchored at the centre of their ground footprint.
function haystack(c) {
    for (const [x, z] of [[-42, 0], [42, 0], [0, 46]]) {
        box(c, x - 40, -33, z, 80, 66, 46, straw);
        for (const u of [-26, 21])
            box(c, x + u, -34, z, 6, 68, 48, bark);
        box(c, x - 11, 33, z + 12, 23, 2, 5, milk);
        box(c, x - 15, 33, z + 23, 14, 2, 4, milk);
    }
}
function fallenTree(c) {
    box(c, -16, -17, 0, 32, 34, 32, bark);
    box(c, -16, -16, 32, 20, 32, 11, rail);
    box(c, -15, -8, 43, 8, 15, 12, rail);
    box(c, 29, -13, 0, 109, 25, 22, bark);
    box(c, 28, -10, 3, 8, 18, 16, rail);
    box(c, 73, 4, 6, 13, 30, 12, bark);
    box(c, 82, 26, 6, 33, 9, 9, bark);
    box(c, 155, -30, 0, 31, 35, 26, leaf);
    box(c, 123, -27, 0, 42, 54, 33, pine);
    box(c, 137, 9, 15, 32, 27, 16, moss);
}
// Ground-only features are painted into the cached meadow beneath the actors.
function puddle(c, x, y, size) {
    for (const inset of [0, 4]) {
        c.fillStyle = inset ? '#72d5e1' : '#5496aa';
        c.fillRect(x - size / 2 + inset, y - 19 + inset, size - inset * 2, 38 - inset * 2);
        c.fillRect(x - size * .32 + inset, y - 32 + inset, size * .64 - inset * 2, 64 - inset * 2);
    }
    c.fillStyle = '#ccffff';
    c.fillRect(x - 22, y - 14, 23, 4);
    c.fillRect(x + 3, y - 8, 12, 4);
    c.fillRect(x - 4, y + 13, 19, 4);
}
// The brook crosses the far edge. The lamb has a clear run to its pen.
function brook(c) {
    for (let i = 0; i < 26; i++) {
        const x = i * 48 - 24, y = 58 + 16 * Math.sin(i * .5);
        for (const [width, color] of [[96, '#76b39b'], [80, '#359ebd'], [56, '#58d1df']]) {
            c.fillStyle = color;
            c.fillRect(x, y - width / 2, 49, width);
        }
        c.fillStyle = '#bdffff';
        c.fillRect(x + 17, y + (i % 2 ? -21 : 0), 22, 5);
        c.fillRect(x + 23, y + (i % 2 ? -2 : -16), 9, 3);
    }
    for (let i = -4; i <= 4; i++) {
        c.fillStyle = i % 2 ? '#e49d51' : '#f5bb68';
        c.fillRect(555, 50 + i * 18, 90, 17);
    }
}
// The deep blue part follows the impassable bank exactly. Stepped shallows,
// whitecaps and broken reeds separate floodwater from rain puddles.
function flood(c, x, y, w, h) {
    c.save();
    c.translate(x, y);
    c.fillStyle = '#78895a';
    c.fillRect(-7, 0, w + 14, h + 7);
    c.fillStyle = '#5fd0cd';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#318eb7';
    c.fillRect(8, 0, w - 16, h - 8);
    for (let j = 0; j < h - 25; j += 24) {
        const left = 22 + Math.floor(2 + 2 * Math.sin(j / 48)) * 8;
        const right = 20 + Math.floor(2 + 2 * Math.cos(j / 48)) * 8;
        c.fillStyle = '#27769f';
        c.fillRect(left, j, w - left - right, 24);
        const foam = left + (j * 37) % (w - left - right - 24);
        c.fillStyle = j % 5 < 2 ? '#c3f8ed' : '#64c7db';
        c.fillRect(foam, j + 6, 23, 4);
        c.fillRect(foam + 12, j + 10, 16, 3);
        if (j % 120 === 24) {
            c.fillStyle = '#66803b';
            c.fillRect(-16, j + 6, 18, 5);
            c.fillRect(w - 3, j + 23, 14, 6);
        }
    }
    c.restore();
}
function bridgeRail(c) {
    box(c, -3, -72, 22, 6, 144, 7, rail);
    for (const y of [-72, 72]) {
        box(c, -7, y - 7, 0, 14, 14, 35, bark);
        box(c, -8, y - 8, 35, 16, 16, 4, rail);
    }
}
function cottage(c) {
    box(c, -115, -154, 0, 230, 148, 13, ['#ad957e', '#9d8571', '#736454']);
    box(c, -112, -151, 13, 224, 142, 90, milk);
    for (const side of [-1, 1]) {
        const x = side * 68;
        box(c, side * 108 - 5, -14, 12, 10, 10, 91, bark);
        box(c, x - 25, -10, 34, 50, 8, 48, bark);
        box(c, x - 21, -3, 38, 42, 4, 40, straw);
        box(c, x - 2, 1, 38, 4, 3, 40, milk);
        box(c, x - 21, 1, 56, 42, 3, 4, milk);
        box(c, x - 29, -5, 30, 58, 15, 6, milk);
        box(c, x - 25, 0, 18, 50, 16, 14, brick);
        for (const dx of [-16, 0, 16]) {
            box(c, x + dx - 3, 5, 32, 6, 5, 6, moss);
            box(c, x + dx - 5, 5, 38, 10, 9, 6, dx ? apple : straw);
        }
    }
    box(c, -27, -11, 0, 54, 11, 79, bark);
    box(c, -22, 0, 3, 44, 6, 71, ['#529686', '#26786d', '#15524b']);
    box(c, -12, 6, 47, 24, 4, 18, straw);
    box(c, 12, 6, 30, 6, 5, 6, straw);
    box(c, -56, 6, 0, 112, 49, 3, brick);
    box(c, -52, 10, 3, 104, 41, 1, straw);
    for (let i = 0; i < 9; i++) {
        const z = 100 + i * 10, half = 125 - i * 13;
        box(c, 9 - half, -151, z, 2 * half - 18, 142, 10, milk);
        const tile = i % 2 ? ['#e45e44', '#b63e32', '#ab3b31'] : brick;
        for (const x of [-half, half - 21])
            box(c, x, -167, z, 21, 175, 11, tile);
    }
    box(c, -13, -169, 190, 26, 178, 9, brick);
    box(c, 55, -136, 141, 28, 30, 61, brick);
    box(c, 51, -140, 202, 36, 38, 10, bark);
    box(c, 58, -133, 212, 22, 24, 1, ['#573832', '#573832', '#573832']);
}
function trough(c, across) {
    function plank(w, h, z, rise, paint) {
        const [a, b] = across ? [h, w] : [w, h];
        box(c, -a / 2, -b / 2, z, a, b, rise, paint);
    }
    plank(52, 106, 0, 14, bark);
    plank(52, 106, 14, 5, rail);
    plank(44, 98, 19, 1, ['#1685ba', '#187ca0', '#286987']);
    plank(38, 90, 20, 1, ['#4fdcff', '#29b4ec', '#209acb']);
    for (const side of [-1, 1]) {
        if (across)
            box(c, side * 23, side * 4 - 9, 21, 5, 18, 1, milk);
        else
            box(c, side * 4 - 9, side * 23, 21, 18, 5, 1, milk);
    }
}
// Keep the sign off the entrance. Its projected centre is also the designer's
// hit target, so the sign can be dragged just like the enclosure below it.
export function penMarker(pen, split, black = false) {
    const { x, y, width, height, center, gateSide } = pen;
    if (!split)
        return { x: gateSide === 'right' ? x : x + width, y, rise: 60, radius: 30 };
    const size = Math.min(.78, Math.min(width, height) / 180);
    const side = gateSide === 'top' || (split === 'horizontal' && black);
    const left = gateSide === 'right' || (split === 'vertical' && !black);
    return {
        x: side ? (left ? x : x + width) : center.x,
        y: side ? center.y : y,
        rise: 77 * size, radius: 55 * size
    };
}
// Paint both halves together. The divider belongs to the white half and
// has a single run of rails with one post at each shared corner.
export function paintPen(c, pen, random, place, sprite, blackPen) {
    const split = !blackPen ? undefined : pen.x === blackPen.x ? 'horizontal' : 'vertical';
    const posts = new Map();
    function half(p, black) {
        const { x, y, width, height, center, gateSide } = p;
        c.fillStyle = '#498f46';
        c.fillRect(x, y, width, height);
        c.fillStyle = '#83de69';
        c.fillRect(x + 6, y + 6, width - 12, height - 12);
        for (let i = 0; i < (split ? 32 : 65); i++) {
            c.fillStyle = i % 2 ? '#69bb55' : '#c4ed6d';
            c.fillRect(x + random() * (width - 16), y + random() * (height - 8), 14, 5);
        }
        const across = !p.verticalGate;
        const size = split ? Math.min(.72, Math.min(width, height) / 160) : 1;
        const inset = (split ? 44 : 32) * size;
        const u = across ? center.x : gateSide === 'left' ? x + width - inset : x + inset;
        const v = !across ? center.y : gateSide === 'top' ? y + height - inset : y + inset;
        place(u, v, sprite(140, 124, -70, -70, b => {
            b.save();
            b.scale(size, size);
            trough(b, across);
            b.restore();
        }));
        const paint = !split ? rail :
            black ? ['#575267', '#322f40', '#302737'] : ['#fffef0', '#f7edd9', '#d1c8bf'];
        // Inlaid hoof-sized chevrons make a short opening legible at phone scale.
        if (split) {
            const dir = gateSide === 'top' || gateSide === 'left' ? 1 : -1;
            const gate = p.gate;
            for (const radius of [8, 6]) {
                c.fillStyle = radius === 6 ? paint[1] : black ? '#fff9e7' : '#477840';
                for (let i = -2; i <= 2; i++) {
                    const step = dir * (30 - 7 * Math.abs(i));
                    c.fillRect(gate.x + (across ? 9 * i : step) - radius, gate.y + (across ? step : 9 * i) - radius, 2 * radius, 2 * radius);
                }
            }
        }
        const divider = split === 'horizontal' ? (black ? 'top' : 'bottom')
            : split === 'vertical' ? (black ? 'left' : 'right') : undefined;
        for (const side of ['top', 'bottom', 'left', 'right']) {
            if (side === gateSide || (side === divider && black))
                continue;
            const along = side === 'top' || side === 'bottom';
            const n = split ? Math.max(2, Math.ceil((along ? width : height) / 82)) : 4;
            const dx = along ? width / n : 0, dy = along ? 0 : height / n;
            const a = side === 'right' ? x + width : x, b = side === 'bottom' ? y + height : y;
            const material = side === divider ? rail : paint;
            const section = sprite(along ? 132 : 60, along ? 70 : 120, along ? -10 : -48, -32, brush => {
                for (const z of [8, 23])
                    box(brush, -3, -3, z, dx + 6, dy + 6, 7, material);
            });
            for (let i = 0; i <= n; i++) {
                const px = a + i * dx, py = b + i * dy;
                posts.set(px.toFixed(5) + ',' + py.toFixed(5), [px, py]);
                if (i === n)
                    break;
                c.fillStyle = '#aa6a333f';
                c.fillRect(px, py, dx || 13, dy || 9);
                place(px, py, section);
            }
        }
        const mark = penMarker(p, split, black);
        if (!split)
            place(mark.x, mark.y, sprite(72, 108, -12, -90, flag));
        else
            place(mark.x, mark.y, sprite(100, 112, -50, -105, b => {
                b.save();
                b.scale(mark.radius / 55, mark.radius / 55);
                sheepSign(b, black);
                b.restore();
            }));
    }
    half(pen, false);
    if (blackPen)
        half(blackPen, true);
    const post = sprite(32, 60, -16, -44, b => fence(b, 0, 0));
    for (const [x, y] of posts.values())
        place(x, y, post);
}
export function plantFlowers(c, w, h, random, storm, level = 0, water = [], pen) {
    const flowers = [
        ['#ffffec', '#fff6da', '#ffe4ab'], ['#ffdb43', '#ffb523', '#ff8c29'], ['#ff9a80', '#ff6653', '#db3d4d']
    ];
    for (let i = 0; i < 180; i++) {
        const x = random() * (w - 35), y = random() * (h - 35);
        if (level === 5 && y < 130)
            continue;
        if (water.some(pool => x > pool.x - 16 && x < pool.x + pool.width + 8 && y < pool.y + pool.height + 6))
            continue;
        if (pen && x > pen.x && y < pen.y + pen.height)
            continue;
        if (storm && i < 96) {
            const color = ['#df954a', '#f5c244', '#7a9e35'][i % 3];
            box(c, x, y, 0, 13, 7, 1, [color, color, color]);
            if (i % 3 === 0)
                box(c, x + 10, y + 6, 0, 9, 6, 1, bark);
        }
        else if (i < (level === 15 || level === 16 || level === 21 ? 75 : 32)) {
            const petals = flowers[i % flowers.length];
            flower(c, x, y, petals);
            flower(c, x + 18, y + 8, petals);
            if (i % 2)
                flower(c, x + 7, y + 23, flowers[0]);
        }
        else {
            box(c, x, y, 0, 4, 4, 9, turf);
            box(c, x + 6, y, 0, 4, 4, 5, turf);
        }
    }
}
// The horizon fades to pale lavender behind the keyboard hints. Light
// sources are painted directly so twilight needs no offscreen canvases.
export function twilight(c, width, height) {
    const sky = c.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#283463');
    sky.addColorStop(.46, '#50639a');
    sky.addColorStop(.73, '#968fc3');
    sky.addColorStop(1, '#fee0cf');
    c.fillStyle = sky;
    c.fillRect(0, 0, width, height);
    const stars = Math.ceil(width * height / 11600);
    for (let i = 0; i < stars; i++) {
        const x = Math.round((i * .381966 + .057) % 1 * width);
        const y = Math.round((i * .71432 + i * i * .0192) % 1 * height * .76);
        c.fillStyle = ['#ffffeca1', '#fef8dc', '#cef6ff85'][i % 3];
        if (i % 7 === 0) {
            c.fillRect(x - 1, y - 4, 2, 8);
            c.fillRect(x - 4, y - 1, 8, 2);
        }
        else
            c.fillRect(x, y, 2, 2);
    }
    const unit = Math.max(2, Math.min(5, Math.round(Math.min(width, height) / 170)));
    const x = Math.round(width * .845), y = Math.round(Math.max(100, height * .21));
    const halo = c.createRadialGradient(x, y, 0, x, y, unit * 22);
    halo.addColorStop(0, '#fff3b986');
    halo.addColorStop(1, '#fff3b900');
    c.fillStyle = halo;
    c.fillRect(x - 22 * unit, y - 22 * unit, 44 * unit, 44 * unit);
    c.save();
    c.translate(x, y);
    c.scale(unit, unit);
    // A stepped crescent with a warm rim along the shaded edge.
    const rows = [[-2, 2], [-4, 0], [-5, -1], [-5, -2], [-6, -2], [-6, -2], [-6, -1], [-6, 0], [-5, 2], [-5, 6], [-4, 5], [-2, 3]];
    rows.forEach(([left, right], row) => {
        c.fillStyle = '#ffdf8d';
        c.fillRect(left, row - 6, right - left, 1);
        c.fillStyle = '#fff5c7';
        c.fillRect(left, row - 6, right - left - 1, 1);
    });
    c.restore();
}
function fireflies(c, time) {
    c.save();
    const points = [[130, 118], [152, 131], [290, 751], [306, 788], [333, 767], [830, 88], [853, 65],
        [1123, 228], [1107, 255], [882, 816], [897, 840], [90, 682], [68, 663]];
    points.forEach(([x, y], i) => {
        const t = time / 1200 + i * 3.81;
        const u = horizontal(x, y) + 9 * Math.sin(t * .75), v = depth(x, y) * .72 - 23 + 12 * Math.cos(t);
        c.globalAlpha = .64 + .35 * Math.sin(t * 2);
        const glow = c.createRadialGradient(u, v, 0, u, v, 18);
        glow.addColorStop(0, '#faff6bf0');
        glow.addColorStop(1, '#fcff4500');
        c.fillStyle = glow;
        c.fillRect(u - 18, v - 18, 36, 36);
        c.fillStyle = '#fffee2';
        c.fillRect(u - 2.5, v - 2.5, 5, 5);
    });
    c.restore();
}
export class Meadow {
    pen;
    chapter = -1;
    cache = new SpriteCache();
    ground;
    puddles = [];
    scenery = [];
    brokenFence;
    draw(ctx, width, height, pen, obstacles, actors, chapter, time = 0, gaps = []) {
        const weather = weatherForChapter(chapter);
        // Round up in quarter steps so small viewport changes reuse the image.
        const density = Math.max(.75, Math.min(1.5, Math.ceil(ctx.getTransform().a * 4) / 4));
        if (pen !== this.pen || chapter !== this.chapter || density !== this.cache.density) {
            this.cache.reset(density);
            this.chapter = chapter;
            this.pen = pen;
            this.puddles = weather === 'clear' ? [] : [[307, 164, 136], [687, 758, 108], [164, 756, 80]];
            if (chapter === 0)
                this.puddles.push([615, 459, 129]);
            this.ground = this.cache.sprite(.94 * width + .342 * height + 224, depth(width, height) * .72 + 250, -.342 * height - 112, -150, c => {
                // An uncached ground is painted again every frame.
                this.scenery = [];
                this.paint(c, ctx, width, height, pen, obstacles);
            });
            this.brokenFence = this.cache.sprite(321, 155, -159, -96, brokenFence);
        }
        this.ground(ctx, 0, 0);
        if (isRaining(weather))
            onGround(ctx, () => splashes(ctx, weather, time, width, height, this.puddles));
        const scene = this.scenery.concat(actors);
        for (const { x, y } of gaps) {
            scene.push({ depth: depth(x, y), draw: () => this.brokenFence(ctx, x, y) });
        }
        scene.sort((a, b) => a.depth - b.depth);
        for (const item of scene)
            item.draw();
        if (lessons[chapter].predators?.length)
            fireflies(ctx, time);
    }
    paint(c, ctx, w, h, pen, obstacles) {
        const sprite = this.cache.sprite;
        const chapter = this.chapter, storm = isRaining(weatherForChapter(chapter));
        const level = chapter + 1;
        const lesson = lessons[chapter];
        const water = lesson.water ?? [];
        const farmhouse = level === 23 || level === 26;
        let seed = 2137 + chapter * 53;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        const place = (x, y, model) => this.scenery.push({ depth: depth(x, y), draw: () => model(ctx, x, y) });
        pasture(c, w, h, random, storm, !!lesson.predators?.length);
        plantFlowers(c, w, h, random, storm, level, water, farmhouse ? pen : undefined);
        const trees = [0, 1, 2].map(i => sprite(150, 200, -75, -150, brush => tree(brush, i === 0, i === 1)));
        const shrubs = [lime, leaf, pine].map(color => sprite(92, 84, -46, -58, brush => {
            box(brush, -24, -14, 0, 39, 33, 28, color);
            box(brush, -16, -10, 28, 23, 21, 10, color);
            box(brush, 9, 1, 0, 22, 22, 18, leaf);
        }));
        onGround(c, () => {
            c.beginPath();
            c.rect(-24, -24, w + 48, h + 48);
            c.clip();
            for (const [u, v, type] of [[.016, .043, 2], [.085, .012, 0], [.31, .008, 1], [.71, .015, 0],
                [.79, .006, 2], [.98, .05, 1], [.99, .28, 0], [.003, .66, 1], [.013, .8, 0]]) {
                const x = w * u, y = h * v;
                shadow(c, x + 39, y + 7, 105, 82);
                shadow(c, x + 5, y + 2, 43, 36);
                place(x, y, trees[type]);
            }
            for (const [u, v] of [[.12, .03], [.26, 0], [.34, .04], [.66, .01], [.845, .02], [.96, .095],
                [.997, .34], [.995, .61], [.007, .195], [0, .235], [0, .735], [.045, .832], [.115, .987],
                [.15, .998], [.44, .999], [.685, .99], [.712, .999]]) {
                const x = w * u, y = h * v;
                shadow(c, x + 9, y + 2, 64, 44);
                place(x, y, shrubs[Math.floor(random() * 3)]);
            }
            for (const { pos: { x, y }, radius: r } of obstacles) {
                shadow(c, x + r * .3, y + r * .08, 2.15 * r, 1.7 * r);
                if (level === 3 || level === 7) {
                    place(x, y, sprite(3.5 * r, 3.5 * r, -1.75 * r, -2.2 * r, b => {
                        if (level === 3) {
                            hedge(b, r);
                        }
                        else {
                            const granite = ['#c9cbbb', '#929a98', '#6e7778'];
                            box(b, -r, -r, 0, r * 2, r * 2, 23, granite);
                            for (const offset of [-r, 0])
                                box(b, offset, -r, 23, r - 2, r * 2, 20, granite);
                            box(b, -r + 4, -r + 6, 43, r * 2 - 10, r * 2 - 12, 5, turf);
                        }
                    }));
                }
                else if (level === 4) {
                    // Each raised bed marks the footprint Ace must go around.
                    place(x, y, sprite(190, 206, -95, -141, b => {
                        box(b, -r + 6, -r + 6, 0, 2 * r - 12, 2 * r - 12, 9, bark);
                        box(b, -r + 10, -r + 10, 9, 2 * r - 20, 2 * r - 20, 5, moss);
                        b.translate(0, -10);
                        tree(b, false, false);
                        box(b, 14, 34, 0, 13, 13, 13, apple);
                    }));
                }
                else {
                    const warm = random() < .4;
                    place(x, y, sprite(3 * r, 3 * r, -1.5 * r, -2 * r, b => boulder(b, r, warm)));
                }
            }
            for (const [x, y, size] of this.puddles)
                puddle(c, x, y, size);
            for (const pool of water)
                flood(c, pool.x, pool.y, pool.width, pool.height);
            if (level === 1 || level === 2 || level === 8) {
                const log = sprite(250, 150, -46, -52, fallenTree);
                const logs = storm ? [[438, 85], [273, 813]] : [[410, 114]];
                if (level === 1)
                    logs.push([911, 647]);
                for (const [x, y] of logs) {
                    shadow(c, x + 95, y + 6, 210, 45);
                    place(x, y, log);
                }
            }
            if ([1, 10, 12, 13].includes(level)) {
                const u = level === 1 ? pen.center.x + 60 : level === 10 ? 1085 : 655;
                const v = level === 1 ? pen.center.y - 119 : level === 10 ? 797 : 122;
                shadow(c, u + 25, v, 180, 80);
                place(u, v, sprite(208, 176, -104, -118, haystack));
            }
            if (level === 5) {
                brook(c);
                const handrail = sprite(96, 170, -48, -96, bridgeRail);
                for (const x of [555, 645])
                    place(x, 58, handrail);
            }
            if (level === 8)
                puddle(c, 325, 803, 119);
            if (farmhouse) {
                const x = pen.center.x + 45, y = pen.y - 154;
                shadow(c, x + 38, y - 66, 274, 181);
                place(x, y, sprite(346, 345, -150, -270, cottage));
                for (const side of [-1, 1]) {
                    for (let i = 0; i < 5; i++) {
                        place(x + side * (56 + i * 18), y + 35, sprite(32, 32, -16, -20, b => flower(b, 0, 0, i % 2 ? milk : apple)));
                    }
                }
            }
            if (lesson.friends?.length)
                return;
            paintPen(c, pen, random, place, sprite, lesson.blackPen);
        });
    }
}
export { boulder, brokenFence, flood, hedge, onGround, pasture, shadow, tree };
