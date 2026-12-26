import { Dog, Sheep, SheepState } from './entities.js';

const clamp = (v: number) => Math.max(0, Math.min(v, 1));
function ease(t: number, start: number, duration: number) {
    const f = clamp((t - start) / duration);
    return f * f * (3 - 2 * f);
}
function pulse(t: number, start: number, duration: number) {
    return t > start && t < start + duration ? Math.sin(Math.PI * (t - start) / duration) ** 2 : 0;
}

const tempos: Record<string, number> = { ace: 1, shep: 1.16, duke: .77, fido: 1.43 };

export interface Celebration { at: number; replay: number }

// This clock belongs to the view. On the scorecard even a dog that was
// running on the last simulation tick can land, celebrate and settle.
export function animalPose(animal: Dog | Sheep, index: number, chapter: number,
    time: number, celebration?: Celebration, reducedMotion = false) {
    const dog = animal instanceof Dog;
    const running = animal.vel.mag() > 5;
    const angle = (!running && animal.angle === 0 ? .62 : animal.angle) + Math.PI / 9;
    const pose = {
        angle, look: 0, wag: 0, ear: 0, blink: false, head: 0, bow: 0,
        back: 0, stride: 0, jump: 0, tuck: 0, left: 0, right: 0
    };
    if (reducedMotion) return pose;

    const age = celebration ? (time - celebration.at) / 1000 : -1;
    const phase = index * 2.71 + chapter * .83;
    const clock = time / 1000 * (dog ? tempos[animal.id] ?? 1 : .86 + .09 * (index % 3)) + phase;
    const beat = clock % 6.6;
    const settled = age < 0 ? 0 : ease(age, 0, .36);
    const idle = running ? settled : 1;
    const t = (age - .1 * index - .055 * (chapter % 3)) * (1 + .05 * ((chapter + index) % 3));
    const cheer = ease(t, 0, .22) - ease(t, 1.65, .58);
    const quiet = idle * (1 - cheer);
    pose.stride = Math.sin(animal.animTime * 3.2) * (1 - idle);
    pose.back = Math.abs(pose.stride) * 2.5 + Math.sin(3 * clock) * quiet;
    pose.blink = (clock + .38) % 3.13 < .105 && !cheer;
    pose.ear = quiet * (pulse(beat, 1.52, .32) - pulse(beat, 1.83, .26) + pulse(beat, 4.62, .38));

    if (dog) {
        const sniff = pulse(beat, .08, 1.85);
        const listen = pulse(beat, 2.03, 2.45);
        const glance = pulse(beat, 4.45, 1.65);
        pose.wag = (3 + 4 * listen + 3 * (1 - idle)) * Math.sin(clock * 11)
            + cheer * 4 * Math.sin(t * 23);
        pose.look = quiet * (.65 * listen - .83 * glance);
        pose.head = quiet * (5 * listen - sniff * (16 + 3 * Math.sin(17 * clock)));
        pose.bow = quiet * sniff * .45;
        pose.ear += quiet * listen;
        if (animal.id === 'shep') pose.left = 8 * quiet * listen;
        if (animal.id === 'fido') pose.look += quiet * .35 * Math.sin(11 * clock) * glance;
        if (animal.id === 'duke') pose.head += quiet * (4 * glance - 4 * sniff);
    } else if (age >= 0 || animal.state === SheepState.GRAZING || animal.state === SheepState.PENNED) {
        const graze = quiet * (ease(beat, .2, .62) - ease(beat, 3.1, .47));
        pose.head = -graze * (14 + 1.6 * Math.sin(13 * clock)) + 6 * quiet * pulse(beat, 3.42, 1.3);
        pose.look = .24 * graze * Math.sin(4 * clock) - .71 * quiet * pulse(beat, 3.84, 2.35);
        pose.ear += quiet * pulse(beat, 3.31, .55);
    }

    if (Math.floor(clock / 6.6) % 2) {
        pose.look *= -1;
        pose.ear *= -1;
    }
    if (!celebration) return pose;
    // Turn towards the player by the shorter arc, without steering the animal.
    const facing = Math.PI / 2 - (Math.cos(angle) < 0 ? -.63 : .63);
    pose.angle += settled * Math.atan2(Math.sin(facing - angle), Math.cos(facing - angle));
    if (t <= 0 || t >= 2.23) return pose;

    // Load the legs before takeoff, tuck the paws on the ballistic arc,
    // then absorb the landing with a second bend at the knees.
    function hop(start: number, duration: number, height: number) {
        const f = clamp((t - start) / duration);
        const arc = 4 * f * (1 - f);
        pose.jump += arc * height;
        pose.tuck += arc * 6;
        pose.back -= 5 * (pulse(t, start - .21, .21) + pulse(t, start + duration, .24));
        pose.head += 4 * arc;
    }

    const alternate = (chapter + index + celebration.replay) % 2 === 1;
    pose.ear += cheer * Math.cos(t * 17);
    if (!dog) {
        if (alternate) {
            hop(.43, .73, 45);
            pose.look -= .7 * pulse(t, .27, 1.66);
        } else {
            hop(.27, .41, 27);
            hop(.97, .56, 40);
            pose.look += .48 * cheer * Math.sin(t * 6);
        }
        pose.ear += pulse(t, 1.62, .35);
    } else if (animal.id === 'ace') {
        const bow = pulse(t, 0, .74);
        pose.bow += bow;
        pose.head -= 17 * bow;
        if (alternate) {
            hop(.92, .64, 41);
            pose.right += 7 * pulse(t, .67, 1.14);
            pose.look += .66 * pulse(t, .7, 1.38);
        } else {
            hop(.77, .45, 29);
            hop(1.48, .32, 16);
        }
    } else if (animal.id === 'shep') {
        pose.angle += (alternate ? -2.2 : 2.2) * pulse(t, .16, 1.47);
        hop(.27, .61, 39);
        if (!alternate) hop(1.18, .45, 23);
        pose.left += 6 * cheer;
    } else if (animal.id === 'duke') {
        if (alternate) {
            pose.right += 12 * pulse(t, .02, 1.23);
            pose.look -= .81 * pulse(t, .08, 1.28);
            pose.back -= 5 * pulse(t, 1.14, .29);
        } else {
            pose.left += 11 * pulse(t, .03, .5);
            pose.right += 11 * pulse(t, .59, .5);
            pose.back -= 5 * (pulse(t, .44, .27) + pulse(t, 1, .27));
        }
        pose.head += 9 * pulse(t, .96, 1.22);
        pose.look += .44 * pulse(t, 1, .95);
    } else {
        if (alternate) {
            if (t < 1.1) pose.angle -= 2 * Math.PI * ease(t, .08, 1.02);
            hop(.31, .6, 35);
            pose.bow += .81 * pulse(t, 1.18, .83);
            pose.head -= 11 * pulse(t, 1.18, .83);
        } else {
            pose.angle += 2 * Math.PI * (ease(t, .07, .84) - ease(t, 1.03, .76));
            hop(.24, .45, 24);
            hop(1.15, .44, 32);
        }
    }
    return pose;
}

export type AnimalPose = ReturnType<typeof animalPose>;
