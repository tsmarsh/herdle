// Procedural sound effects via Web Audio API
import type { Weather } from './story.js';

interface DogVoice {
    freq: number;
    type: OscillatorType;
}

const DOG_VOICES: Record<string, DogVoice> = {
    ace:  { freq: 320, type: 'square' },
    shep: { freq: 440, type: 'sawtooth' },
    duke: { freq: 220, type: 'square' },
    fido: { freq: 520, type: 'triangle' },
};

export default class SoundEngine {
    private ctx: AudioContext | null = null;
    private master: GainNode | null = null;

    private rainBuffer?: AudioBuffer;
    private rain?: { source: AudioBufferSourceNode; gain: GainNode };
    private rainStop?: number;

    private getCtx(): AudioContext {
        if (!this.ctx) {
            this.ctx = new AudioContext();
            this.master = this.ctx.createGain();
            this.master.gain.value = 0.4;
            this.master.connect(this.ctx.destination);
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
    }

    private out(): GainNode {
        this.getCtx();
        return this.master!;
    }

    // Low-pass noise under short, scattered bursts of patter on the grass.
    private makeRain(ctx: AudioContext): AudioBuffer {
        const rate = ctx.sampleRate;
        const buffer = ctx.createBuffer(1, rate * 6, rate);
        const samples = buffer.getChannelData(0);
        const decay = Math.exp(-1 / (.018 * rate));
        let wind = 0, drop = 0;
        for (let i = 0; i < samples.length; i++) {
            const noise = Math.random() * 2 - 1;
            wind += .13 * (noise - wind);
            if (Math.random() < 20 / rate) drop = .15 + Math.random() * .35;
            samples[i] = wind + noise * (.09 + drop);
            drop *= decay;
        }
        return buffer;
    }

    setWeather(weather: Weather): void {
        const volume = weather === 'storm' ? .06 : weather === 'rain' ? .032 : 0;
        if (!volume && !this.rain) return;
        const ctx = volume ? this.getCtx() : this.ctx!;
        if (!this.rain) {
            const source = ctx.createBufferSource();
            this.rainBuffer ??= this.makeRain(ctx);
            source.buffer = this.rainBuffer;
            source.loop = true;
            const gain = ctx.createGain();
            gain.gain.value = 0;
            source.connect(gain).connect(this.master!);
            source.start();
            this.rain = { source, gain };
        }
        // A quick pause and resume reuses the fading loop instead of layering two.
        window.clearTimeout(this.rainStop);
        const { source, gain } = this.rain;
        gain.gain.setTargetAtTime(volume, ctx.currentTime, .06);
        if (!volume) {
            this.rainStop = window.setTimeout(() => {
                source.stop();
                gain.disconnect();
                this.rain = undefined;
            }, 360);
        }
    }

    // ── Dog barks ──

    /** Short bark when dog receives a destination */
    dogAck(dogId: string): void {
        const voice = DOG_VOICES[dogId] ?? DOG_VOICES.ace;
        this.barkOnce(voice.freq, voice.type, 0);
    }

    /** Happy double-bark when dog arrives */
    dogDone(dogId: string): void {
        const voice = DOG_VOICES[dogId] ?? DOG_VOICES.ace;
        const pitch = voice.freq * 1.15; // slightly higher = happy
        this.barkOnce(pitch, voice.type, 0);
        this.barkOnce(pitch * 1.05, voice.type, 0.12);
    }

    private barkOnce(freq: number, type: OscillatorType, delay: number): void {
        const ctx = this.getCtx();
        const now = ctx.currentTime + delay;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.45, now + 0.09);

        gain.gain.setValueAtTime(0.25, now);
        gain.gain.setValueAtTime(0.25, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

        osc.connect(gain);
        gain.connect(this.out());
        osc.start(now);
        osc.stop(now + 0.12);
    }

    // ── Sheep sounds ──

    /** Gentle bleat for moving sheep */
    bleat(): void {
        this.sheepSound(350 + Math.random() * 100, 8, 40, 0.08, 0.25);
    }

    /** Panicked scream for spooked sheep */
    scream(): void {
        this.sheepSound(550 + Math.random() * 150, 14, 90, 0.15, 0.35);
    }

    private sheepSound(freq: number, vibratoRate: number, vibratoDepth: number, volume: number, duration: number): void {
        const ctx = this.getCtx();
        const now = ctx.currentTime;

        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const env = ctx.createGain();

        // Main voice
        osc.type = 'triangle';
        osc.frequency.value = freq;

        // Vibrato
        lfo.type = 'sine';
        lfo.frequency.value = vibratoRate;
        lfoGain.gain.value = vibratoDepth;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);

        // Envelope
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(volume, now + 0.02);
        env.gain.setValueAtTime(volume, now + duration * 0.6);
        env.gain.linearRampToValueAtTime(0, now + duration);

        osc.connect(env);
        env.connect(this.out());

        osc.start(now);
        lfo.start(now);
        osc.stop(now + duration + 0.02);
        lfo.stop(now + duration + 0.02);
    }
}
