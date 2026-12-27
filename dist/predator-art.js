import { voxelPart } from './animals.js';
import { dogsNeeded, guardRadius } from './predators.js';
const ink = ['#372b36', '#201d29', '#1e1920'];
const ivory = ['#fffdf5', '#fff1d8', '#e2d5bc'];
const rose = ['#ffb99c', '#fb917b', '#d97b64'];
const oats = ['#ffd796', '#f7bc78', '#df9a5e'];
const coats = {
    coyote: { fur: ['#f8bf5b', '#df8737', '#c36a29'], dark: ['#905533', '#72402c', '#542d21'], bib: ivory },
    wolf: { fur: ['#94aeca', '#6e87a4', '#4d617f'], dark: ['#576882', '#40546d', '#303e59'], bib: ['#f6fbff', '#e2edf5', '#bbcede'] },
    bear: { fur: ['#975536', '#773821', '#542c21'], dark: ['#603020', '#45251b', '#36201c'], bib: oats }
};
// A wolf carries its ruff high. The coyote's longer ears flatten when
// surrounded, and the heavy bear sits back on its haunches.
export function predatorPose(animal, time, index, reduced) {
    const { kind, moving, held } = animal;
    const t = reduced ? 0 : time / 1000 + index * 2.73;
    const stride = moving && !held ? Math.sin(t * (kind === 'bear' ? 6 : 9)) : 0;
    const breath = Math.sin(t * 2.8);
    return {
        angle: animal.angle + Math.PI / 9,
        look: (held ? .22 : moving ? .04 : .14) * Math.sin(2 * t),
        stride,
        head: (held ? 3 : moving ? -5 : 0) + (held ? 1.1 : 1.8) * breath,
        back: .8 * breath + Math.abs(stride) * 1.8,
        blink: !reduced && (t + .8) % 3.25 < .11,
        tail: (held ? 1.8 : 4.6) * Math.sin(t * 4),
        perk: (held ? -4 : 0) + (!reduced && t % 4.5 < .4 ? 3 * Math.sin(t * Math.PI * 5) : 0),
        sit: held ? 1 : 0
    };
}
export function drawPredator(c, kind, pose) {
    const { fur, dark, bib } = coats[kind];
    const { angle, back, head, stride, sit, perk, tail, blink, look } = pose;
    const bear = kind === 'bear', wolf = kind === 'wolf';
    const size = bear ? 1.28 : wolf ? 1.14 : 1.02;
    c.save();
    c.scale(size, size);
    c.beginPath();
    c.ellipse(1, 1, bear ? 36 : 31, bear ? 18 : 14, 0, 0, Math.PI * 2);
    c.fillStyle = 'rgba(52, 57, 34, .26)';
    c.fill();
    const { block, near, forward } = voxelPart(c, angle);
    for (const side of [-near, near]) {
        for (const end of forward ? [-1, 1] : [1, -1]) {
            const step = stride * end * side;
            const paw = bear ? 10 : 7;
            const x = end * 14 - 3 + 5 * step + (end < 0 ? 8 : 4) * sit;
            const y = side * (bear ? 12 : 9);
            const z = Math.max(step * 5, 0);
            block(x, y, z, paw, paw, 18 - z, bear ? dark : fur);
            block(x + 1, y, z, paw + 2, paw, 5, bear ? dark : bib);
        }
    }
    function brush() {
        const z = 19 + back - sit * 5;
        if (bear) {
            block(-26, 0, z, 8, 10, 10, dark);
        }
        else {
            block(-24, 0, z, 12, 9, 11, fur);
            block(-31, tail / 2, z - 5, 11, 13, 13, fur);
            block(-38, tail, z - 6, 9, 11, 10, wolf ? bib : dark);
        }
    }
    function face() {
        const { block, near, forward } = voxelPart(c, angle, angle + look, 12);
        const z = (bear ? 25 : 23) + back + head - sit * 2;
        const half = bear ? 18 : wolf ? 16 : 14;
        const side = half - 6;
        const mask = wolf ? dark : fur;
        block(19, 0, z, 24, half * 2, 24, mask);
        // The ear bases sit on top of the face. At tabletop height they
        // disappear behind the forehead if we paint them before the skull.
        for (const i of [-near, near]) {
            const y = i * (half - 2);
            if (bear) {
                block(16, y, z + 22, 8, 14, 11, dark);
                block(16, y, z + 33, 8, 9, 3, dark);
                if (forward)
                    block(20, y, z + 24, 1, 8, 7, fur);
            }
            else {
                const lift = (wolf ? 8 : 14) + perk;
                block(16, y, z + 23, 9, 11, lift, mask);
                block(16, y, z + 23 + lift, 7, 7, 4, dark);
                block(16, y, z + 27 + lift, 5, 3, 3, dark);
                if (forward)
                    block(20.5, y, z + 24, 1, 5, lift - 1, rose);
            }
        }
        if (wolf) {
            block(24, 0, z + 23, 16, 10, 2, fur);
            for (const i of [-near, near]) {
                block(23, half * i, z + 2, 14, 10, 9, bib);
                block(22, (half + 3) * i, z + 7, 9, 7, 6, bib);
            }
        }
        if (!forward)
            return;
        const cheek = bear ? fur : bib;
        block(28, 0, z, 8, half * 2, 10, cheek);
        for (const sideSign of [-near, near]) {
            const y = sideSign * side;
            if (wolf) {
                block(31, y, z + 6, 2, 10, 10, bib);
                block(31, y, z + 15, 2, 9, 4, fur);
            }
            block(32, y, z + (blink ? 12 : 10), 2, 5, blink ? 2 : 6, ink);
            if (!blink)
                block(33.1, y + 1, z + 13, .5, 2, 2, ivory);
            if (bear)
                block(31.5, y, z + 18, 2, 5, 2, oats);
            else
                block(32, y + sideSign * 2, z + 6, 1, 4, 2, rose);
        }
        const length = bear ? 8 : wolf ? 10 : 13;
        block(31 + length / 2, 0, z + 1, length, bear ? 17 : 13, 10, bib);
        block(31 + length, 0, z + 7, 5, bear ? 10 : 7, 5, ink);
    }
    if (forward)
        brush();
    else
        face();
    const body = 10 + back - sit * 6;
    block(-4, 0, body, 42, bear ? 36 : 26, bear ? 30 : 22, fur);
    if (bear) {
        block(-6, 0, body + 28, 34, 32, 6, fur);
        block(14, 0, body + 6, 10, 31, 22, fur);
    }
    else {
        block(-8, 0, body + 21, 29, 15, 3, dark);
        if (wolf) {
            block(8, 0, body + 2, 19, 37, 24, fur);
            block(9, 0, body + 18, 14, 31, 11, dark);
        }
        block(14, 0, body, 11, wolf ? 35 : 26, 21, bib);
    }
    if (forward)
        face();
    else
        brush();
    c.restore();
}
export function guardCircle(c, unit, held) {
    c.save();
    c.beginPath();
    c.ellipse(0, 0, guardRadius, guardRadius * .72, 0, 0, Math.PI * 2);
    c.fillStyle = held ? '#136e4710' : '#fca03f18';
    c.fill();
    if (!held)
        c.setLineDash([6 / unit, 4 / unit]);
    c.strokeStyle = held ? '#164c4285' : '#6a421489';
    c.lineWidth = 3.5 / unit;
    c.stroke();
    c.strokeStyle = held ? '#b8ffcd' : '#ffdf83';
    c.lineWidth = 1.8 / unit;
    c.stroke();
    c.restore();
}
export function guardLabel(predator) {
    const required = dogsNeeded(predator.kind);
    return Math.min(predator.guardedBy, required) + '/' + required;
}
export function guardBadge(c, predator, scale) {
    c.save();
    const factor = Math.max(1 / scale, 1.45);
    c.scale(factor, factor);
    c.beginPath();
    c.roundRect(-23, -11, 46, 22, 10);
    c.fillStyle = predator.held ? '#166645' : '#ffcc59';
    c.fill();
    c.strokeStyle = '#fff8e8';
    c.lineWidth = 2;
    c.stroke();
    const ink = predator.held ? '#fff9e2' : '#593019';
    c.fillStyle = ink;
    if (predator.held) {
        c.beginPath();
        c.moveTo(-17, 0);
        c.lineTo(-13, 4);
        c.lineTo(-7, -4);
        c.strokeStyle = ink;
        c.lineWidth = 2.7;
        c.stroke();
    }
    else {
        for (const i of [-1, 1]) {
            c.fillRect(-12 + i * 4 - 1, -3, 2.2, 3);
            c.fillRect(-12 + i * 1.5 - 1, -5, 2.2, 3);
        }
        c.fillRect(-15, 1, 6, 4);
        c.fillRect(-14, -1, 4, 3);
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '600 14px Fredoka, sans-serif';
    c.fillText(guardLabel(predator), 6, .5);
    c.restore();
}
