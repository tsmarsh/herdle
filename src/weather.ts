import type { Weather } from './story.js';

type Brush = CanvasRenderingContext2D;
type Rain = 'storm' | 'rain';

// Heights along the underside of three banks of block clouds. They drift at
// different speeds, independently of the camera, behind the tabletop.
const banks = [
    [7, 8, 9, 8, 8, 7, 7, 6, 7, 8, 8, 9, 11, 10, 9, 8, 8, 7, 8, 9, 9, 8, 7, 6],
    [6, 7, 7, 6, 5, 4, 4, 5, 6, 6, 5, 5, 6, 7, 8, 8, 7, 6, 6, 5, 5, 6, 5, 5],
    [2, 3, 5, 5, 4, 3, 3, 2, 3, 4, 4, 3, 2, 3, 4, 5, 6, 6, 5, 4, 4, 3, 2, 2]
];
const shades = {
    storm: ['#7188a7', '#536888', '#3b4d70'],
    rain: ['#889fb8', '#7086a3', '#566e8c']
};

export function clouds(ctx: Brush, weather: Rain, time: number, w: number, h: number) {
    const unit = Math.ceil(Math.min(22, h / 47, w / 24));
    banks.forEach((bank, i) => {
        const span = unit * (2 + i);
        const drift = Math.floor(time * (.006 + .004 * i));
        ctx.fillStyle = shades[weather][i];
        for (let j = 0; j < bank.length; j++) {
            const x = (j * span + drift) % (span * bank.length) - span;
            const height = bank[j] * unit;
            for (let left = x; left < w; left += span * bank.length) {
                ctx.fillRect(left, 0, span, height);
            }
        }
    });
}

// Stable phases keep drops moving continuously across frames and avoid
// consuming any randomness from the simulation.
function drops() {
    let seed = 7231;
    const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    return Array.from({ length: 800 }, () => ({ x: next(), y: next(), speed: .75 + next() * .5 }));
}

const shower = drops();

export function rain(ctx: Brush, weather: Rain, time: number, w: number, h: number) {
    const heavy = weather === 'storm';
    const size = Math.max(.65, Math.min(1, Math.min(w, h) / 720));
    const density = Math.min(shower.length, w * h / 3200 / size);
    const count = Math.ceil(density * (heavy ? 1 : .64));
    const breeze = heavy ? .42 : .28;
    // The angle of the streak follows the same gust as its horizontal travel.
    const wind = breeze + .08 * Math.sin(time / 1300);
    const drift = breeze * time + .08 * 1300 * (1 - Math.cos(time / 1300));
    // Two depths give the rain parallax. Batch the streaks into two strokes.
    for (let layer = 0; layer < 2; layer++) {
        ctx.strokeStyle = layer ? '#e6faff99' : '#d1eaff61';
        ctx.lineWidth = layer ? 2.3 * size : 1.45 * size;
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
            if ((i % 3 === 0) !== (layer === 1)) continue;
            const drop = shower[i];
            const speed = drop.speed * (layer ? .76 : .48) * size;
            const length = speed * (heavy ? 29 : 24);
            const y = (drop.y * (h + 32) + time * speed) % (h + 32);
            const x = (drop.x * (w + 20) + speed * drift) % (w + 20);
            ctx.moveTo(x, y);
            ctx.lineTo(x - length * wind, y - length);
        }
        ctx.stroke();
    }
}

// Draw in field coordinates so each splash stays put when zooming or panning.
export function splashes(ctx: Brush, weather: Rain, time: number, width: number, height: number,
    puddles: readonly number[][]) {
    ctx.fillStyle = '#cbf7ff';
    for (let i = 0; i < (weather === 'storm' ? 80 : 45); i++) {
        const drop = shower[i];
        const phase = (time * drop.speed / 1300 + shower[i + 80].x) % 1;
        if (phase > .22) continue;
        const x = 15 + drop.x * (width - 30), y = 15 + drop.y * (height - 30);
        const r = 4 + phase * 31;
        ctx.globalAlpha = .9 - 4 * phase;
        ctx.fillRect(x - r, y - r * .7, 4, 5);
        ctx.fillRect(x + r, y - r, 4, 4);
        ctx.fillRect(x - 4, y, 11, 3);
    }
    ctx.strokeStyle = '#efffff';
    ctx.lineWidth = 3;
    puddles.forEach(([x, y], i) => {
        const phase = (time / 830 + shower[i].x) % 1;
        ctx.globalAlpha = 1 - phase;
        ctx.beginPath();
        ctx.arc(x + 10, y + 2, 3 + phase * 24, 0, Math.PI * 2);
        ctx.stroke();
    });
}

export function isRaining(weather: Weather): weather is Rain {
    return weather === 'rain' || weather === 'storm';
}
