import type { AnimalPose } from './animal-motion.js';
import { Dog, Sheep } from './entities.js';

// Each material has a sunlit top, a warm side and a cool side.
export type Fur = readonly [string, string, string];
const wool: Fur = ['#fffdf0', '#f5e7cd', '#d8cfbd'];
const midnight: Fur = ['#383443', '#292536', '#191a27'];
const curl: Fur = ['#504b5d', '#363245', '#252332'];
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

// The body turns around the feet and the head around the neck. Project
// each block's top corners, then extrude the two camera-facing sides.
export function voxelPart(ctx: CanvasRenderingContext2D, angle: number, yaw = angle, pivot = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const near = Math.sign(c) || 1, forward = s > 0;
    const pivotX = pivot * (Math.cos(angle) - c);
    const pivotY = pivot * (Math.sin(angle) - s);
    function block(x: number, y: number, z: number, length: number, width: number, height: number, fur: Fur) {
        const u = pivotX + c * x - s * y;
        const v = (pivotY + s * x + c * y) * 0.72 - (z + height) * 0.694;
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
    return { block, near, forward };
}

export function drawAnimal(ctx: CanvasRenderingContext2D, animal: Dog | Sheep, pose: AnimalPose): void {
    const dog = animal instanceof Dog;
    const black = !dog && animal.black;
    const coat = dog ? coats[animal.id] ?? charcoal : black ? midnight : wool;
    const tuft = black ? curl : cream;
    const { angle, back, stride, wag, bow } = pose;
    const shadow = 1 - pose.jump * .007;

    ctx.save();
    ctx.fillStyle = 'rgba(46, 72, 32, ' + .23 * shadow + ')';
    ctx.beginPath();
    ctx.ellipse(3, 1, (dog ? 29 : 24) * shadow, 13 * shadow, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(0, -pose.jump * .694);

    const { block, near, forward } = voxelPart(ctx, angle);
    for (const side of [-near, near]) {
        for (const end of forward ? [-1, 1] : [1, -1]) {
            const step = side * end * stride;
            const front = end > 0;
            const paw = front ? (side < 0 ? pose.left : pose.right) : 0;
            const x = end * (dog ? 13 : 11) + step * 5 - 2 + (front ? 7 * bow + .32 * paw : 0);
            const lift = Math.max(step * 5, 0) + paw + pose.tuck;
            block(x, side * 9, lift, 7, 7, Math.max(1, 17 - lift + back), dog ? coat : charcoal);
            block(x + 1, side * 9, lift, 8, 7, 5, dog ? cream : ink);
        }
    }

    function tail() {
        if (dog) {
            const back = pose.back + 4 * bow;
            block(-25, wag / 2, 22 + back, 10, 8, 9, coat);
            block(-31, wag, 27 + back, 9, 8, 9, coat);
            block(-35, wag * 1.5, 33 + back, 8, 8, 8, cream);
        } else {
            block(-23, 0, 19 + back, 8, 11, 10, tuft);
        }
    }

    function head() {
        const { block, near, forward } = voxelPart(ctx, angle, angle + pose.look, 11);
        const base = (dog ? 24 : 18) + back + pose.head;
        const muzzle = base + Math.min(0, pose.head * .15);
        const face = dog ? coat : black ? wool : charcoal;
        const nose = dog || black ? cream : charcoal;
        if (!forward) {
            block(36, 0, muzzle + 7, 4, 7, 4, ink);
            block(32, 0, muzzle + 2, 8, 14, 8, nose);
        }
        block(19, 0, base, 21, 27, 23, face);
        if (forward) {
            if (dog) {
                block(30, 0, base + 8, 2, 5, 15, cream);
                block(32, 0, muzzle - 2, 8, 6, 6, pink);
            }
            for (const side of [-near, near]) {
                block(30, side * 8, base + (pose.blink ? 11 : 9), 2, 5, pose.blink ? 2 : 7, ink);
                if (!pose.blink) block(31.1, side * 8 + 0.7, base + 13, 0.6, 2.4, 2.4, cream);
                if (!dog) block(30, side * 10, base + 5, 1.5, 4, 2.5, pink);
            }
            block(32, 0, muzzle + 2, 8, 14, 8, nose);
            block(36, 0, muzzle + 7, 4, 7, 4, ink);
        }
        if (dog) {
            block(18, 0, base + 23, 21, 5, 0.8, cream);
            for (const side of [-near, near]) {
                const perk = pose.ear * (side < 0 ? 3 : -2);
                block(13, side * 10, base + 22, 10, 9, 8 + perk, coat);
                block(13, side * (11 - perk), base + 30 + perk, 7, 6, 5, coat);
                if (forward) block(18, side * 10, base + 23, 1, 5, 5, pink);
            }
        } else {
            for (const side of [-near, near]) {
                const ear = base + 13 + side * 5 * pose.ear;
                block(18, side * 17, ear, 8, 10, 7, charcoal);
                if (forward) block(22, side * 17, ear + 2, 1, 7, 4, pink);
            }
            block(17, 0, base + 19, 24, 30, 8, tuft);
            block(17, 0, base + 27, 15, 20, 5, coat);
            block(28, 0, base + 17, 6, 11, 8, tuft);
        }
    }

    function ruff(collar: string) {
        const back = pose.back - 7 * bow;
        block(10, 0, 10 + back, 13, 29, 25, cream);
        // Only the exposed sides of the collar sit outside the ruff.
        block(13, near * 15, 17 + back, 10, 2, 7, [collar, collar, collar]);
    }

    if (forward) tail();
    else {
        if (dog) ruff(animal.color);
        head();
    }
    block(-3, 0, 11 + back - 2 * bow, 38, 27, dog ? 21 : 25, coat);
    if (dog) {
        if (forward) ruff(animal.color);
    } else {
        // Interlocking tiers give the fleece a stepped silhouette.
        block(-4, 0, 15 + back, 32, 35, 19, coat);
        block(-4, 0, 32 + back, 33, 30, 9, tuft);
        block(-6, 0, 41 + back, 22, 20, 5, coat);
    }
    if (forward) head();
    else tail();
    ctx.restore();
}
