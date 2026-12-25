import { Dog, Sheep } from './entities.js';

// Each material has a sunlit top, a warm side and a cool side.
type Fur = readonly [string, string, string];
const wool: Fur = ['#fffdf0', '#f5e7cd', '#d8cfbd'];
const cream: Fur = ['#fffef7', '#fff6e5', '#e8dccb'];
const charcoal: Fur = ['#514854', '#3c3440', '#2e2937'];
const ink: Fur = ['#292330', '#17141d', '#100f17'];
const pink: Fur = ['#ffb2a5', '#f48380', '#cd5c60'];
const coats: Record<string, Fur> = {
    ace: ['#3d3742', '#302d37', '#21202d'],
    shep: ['#da813c', '#b75b26', '#95421f'],
    duke: ['#90593b', '#71432e', '#503027'],
    fido: ['#918fa2', '#666479', '#4a495e']
};

export function drawAnimal(ctx: CanvasRenderingContext2D, animal: Dog | Sheep, time: number): void {
    const dog = animal instanceof Dog;
    const moving = animal.vel.mag() > 5;
    const angle = (!moving && animal.angle === 0 ? 0.62 : animal.angle) + Math.PI / 9;
    const c = Math.cos(angle), s = Math.sin(angle);
    const near = Math.sign(c) || 1;
    const forward = s > 0;
    const coat = dog ? coats[animal.id] ?? charcoal : wool;
    const stride = moving ? Math.sin(animal.animTime * 3.2) : 0;
    const bounce = Math.abs(stride) * 2.5;
    const breath = Math.sin(time * 0.003 + animal.pos.x * 0.012);
    const back = bounce + breath * 0.65;

    ctx.save();
    ctx.fillStyle = 'rgba(46, 72, 32, .23)';
    ctx.beginPath();
    ctx.ellipse(3, 1, dog ? 29 : 24, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Local +X goes from the tail to the nose. Project the top four corners
    // once, then extrude the two camera-facing edges down to the base.
    function block(x: number, y: number, z: number, length: number, width: number, height: number, fur: Fur) {
        const u = c * x - s * y;
        const v = (s * x + c * y) * 0.72 - (z + height) * 0.694;
        const dx = c * length / 2, dy = s * length * 0.36;
        const wx = -s * width / 2, wy = c * width * 0.36;
        const drop = height * 0.694;

        function side(a: number, b: number, h: number, k: number) {
            ctx.fillStyle = fur[a < 0 ? 1 : 2];
            ctx.beginPath();
            ctx.moveTo(u + a - h, v + b - k);
            ctx.lineTo(u + a + h, v + b + k);
            ctx.lineTo(u + a + h, v + b + k + drop);
            ctx.lineTo(u + a - h, v + b - k + drop);
            ctx.closePath();
            ctx.fill();
        }
        side(near * wx, near * wy, dx, dy);
        side(forward ? dx : -dx, Math.abs(dy), wx, wy);
        ctx.fillStyle = fur[0];
        ctx.beginPath();
        ctx.moveTo(u - dx - wx, v - dy - wy);
        ctx.lineTo(u + dx - wx, v + dy - wy);
        ctx.lineTo(u + dx + wx, v + dy + wy);
        ctx.lineTo(u - dx + wx, v - dy + wy);
        ctx.closePath();
        ctx.fill();
    }

    for (const side of [-near, near]) {
        for (const end of forward ? [-1, 1] : [1, -1]) {
            const step = side * end * stride;
            const x = end * (dog ? 13 : 11) + step * 5 - 2;
            const lift = Math.max(step * 5, 0);
            block(x, side * 9, lift, 7, 7, 17 - lift + bounce, dog ? coat : charcoal);
            block(x + 1, side * 9, lift, 8, 7, 5, dog ? cream : ink);
        }
    }

    function tail() {
        if (dog) {
            const wag = Math.sin(time * 0.012) * 6;
            block(-25, wag / 2, 22 + back, 10, 8, 9, coat);
            block(-31, wag, 27 + back, 9, 8, 9, coat);
            block(-35, wag * 1.5, 33 + back, 8, 8, 8, cream);
        } else {
            block(-23, 0, 19 + back, 8, 11, 10, cream);
        }
    }

    function head() {
        const base = (dog ? 24 : 18) + back + breath;
        const face = dog ? coat : charcoal;
        if (!forward) {
            block(36, 0, base + 7, 4, 7, 4, ink);
            block(32, 0, base + 2, 8, 14, 8, dog ? cream : charcoal);
        }
        block(19, 0, base, 21, 27, 23, face);
        if (forward) {
            if (dog) {
                block(30, 0, base + 8, 2, 5, 15, cream);
                block(32, 0, base - 2, 8, 6, 6, pink);
            }
            for (const side of [-near, near]) {
                block(30, side * 8, base + 9, 2, 5, 7, ink);
                block(31.1, side * 8 + 0.7, base + 13, 0.6, 2.4, 2.4, cream);
                if (!dog) block(30, side * 10, base + 5, 1.5, 4, 2.5, pink);
            }
            block(32, 0, base + 2, 8, 14, 8, dog ? cream : charcoal);
            block(36, 0, base + 7, 4, 7, 4, ink);
        }
        if (dog) {
            block(18, 0, base + 23, 21, 5, 0.8, cream);
            for (const side of [-near, near]) {
                block(13, side * 10, base + 22, 10, 9, 8, coat);
                block(13, side * 11, base + 30, 7, 6, 5, coat);
                if (forward) block(18, side * 10, base + 23, 1, 5, 5, pink);
            }
        } else {
            for (const side of [-near, near]) {
                block(18, side * 17, base + 13, 8, 10, 7, charcoal);
                if (forward) block(22, side * 17, base + 15, 1, 7, 4, pink);
            }
            block(17, 0, base + 19, 24, 30, 8, cream);
            block(17, 0, base + 27, 15, 20, 5, wool);
            block(28, 0, base + 17, 6, 11, 8, cream);
        }
    }

    function ruff(collar: string) {
        block(10, 0, 10 + back, 13, 29, 25, cream);
        // Only the exposed sides of the collar sit outside the ruff.
        block(13, near * 15, 17 + back, 10, 2, 7, [collar, collar, collar]);
    }

    if (forward) tail();
    else {
        if (dog) ruff(animal.color);
        head();
    }
    block(-3, 0, 11 + back, 38, 27, dog ? 21 : 25, coat);
    if (dog) {
        if (forward) ruff(animal.color);
    } else {
        // Interlocking tiers give the fleece a stepped silhouette.
        block(-4, 0, 15 + back, 32, 35, 19, wool);
        block(-4, 0, 32 + back, 33, 30, 9, cream);
        block(-6, 0, 41 + back, 22, 20, 5, wool);
    }
    if (forward) head();
    else tail();
    ctx.restore();
}
