import { DEFAULT_CONFIG } from './config.js';
import { SheepState } from './entities.js';
export const voiceClips = [
    ...DEFAULT_CONFIG.dogs.flatMap(({ id }) => ['ack', 'redirect', 'water', 'reunion'].map(call => id + '-' + call)),
    ...['lamb', 'ewe'].flatMap(id => ['alert', 'alarm', 'safe'].map(call => id + '-' + call))
];
// A single pending reaction, never a queue of calls from earlier frames.
// Escalation and reaching safety take precedence over routine replies.
const priority = { order: 1, alert: 2, alarm: 3, water: 4, safe: 5, reunion: 6 };
export class Voices {
    pending = null;
    nextBark = 0;
    nextWater = 0;
    nextAlert = 0;
    nextAlarm = 0;
    settlingUntil = 0;
    greeted = new Set();
    flock;
    constructor(sheep, firstVoice = 'ewe') {
        this.flock = sheep.map((animal, index) => ({
            animal, voice: index === 0 ? firstVoice : 'lamb', state: animal.state
        }));
    }
    say(clip, rank, tick) {
        // A session frame spans at most three ticks. An unread older frame
        // (for example, during a headless run) never blocks a new reaction.
        if (!this.pending || tick - this.pending.tick > 3 || rank > this.pending.rank) {
            this.pending = { clip, rank, tick };
        }
    }
    take() {
        const clip = this.pending?.clip ?? null;
        this.pending = null;
        return clip;
    }
    order(dog, redirect, tick) {
        if (tick < this.nextBark)
            return;
        this.nextBark = tick + 24;
        this.say(dog.id + (redirect ? '-redirect' : '-ack'), priority.order, tick);
    }
    water(dog, tick) {
        if (tick < this.nextWater)
            return;
        this.nextWater = tick + 60;
        this.say(dog.id + '-water', priority.water, tick);
    }
    update(journey, tick) {
        for (const friend of journey.lostDogs) {
            if (this.greeted.has(friend) || !journey.rescuer(friend))
                continue;
            this.greeted.add(friend);
            this.say(friend.id + '-reunion', priority.reunion, tick);
        }
        for (const member of this.flock) {
            const { state } = member.animal;
            const previous = member.state;
            if (state === previous)
                continue;
            member.state = state;
            if (tick < this.settlingUntil)
                continue;
            // Cooldowns use the pasture's 60 Hz clock. A frightened animal
            // needn't wait for a polite alert cooldown before crying out.
            if (state === SheepState.PENNED) {
                // Give a close pair one unbroken call. The longer settling
                // bleat lasts 1.084 s, plus a frame to start playback.
                this.settlingUntil = tick + 69;
                this.say(member.voice + '-safe', priority.safe, tick);
            }
            else if (state === SheepState.SPOOKED && tick >= this.nextAlarm) {
                this.nextAlarm = tick + 120;
                this.say(member.voice + '-alarm', priority.alarm, tick);
            }
            else if (previous === SheepState.GRAZING && state === SheepState.FLOCKING && tick >= this.nextAlert) {
                this.say(member.voice + '-alert', priority.alert, tick);
            }
            else {
                continue;
            }
            this.nextAlert = tick + 120;
        }
    }
}
