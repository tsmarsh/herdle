import { voiceClips } from './voices.js';
import type { Weather } from './story.js';

// Only the standalone Mac / offline bundle supplies these base64 WAVs.
declare const EMBEDDED_SOUNDS: Record<string, string> | undefined;

async function wave(file: string): Promise<ArrayBuffer> {
    if (typeof EMBEDDED_SOUNDS !== 'undefined') {
        return Uint8Array.from(atob(EMBEDDED_SOUNDS[file]), c => c.charCodeAt(0)).buffer;
    }
    const response = await fetch(new URL('../sounds/' + file, import.meta.url));
    if (!response.ok) throw new Error('Missing sound: ' + file);
    return response.arrayBuffer();
}

// Barks, bleats and plops can overlap. A new cue only replaces the
// previous one on the same channel, even if downloads finish out of order.
interface Channel {
    gain: number;
    request: number;
    fade?: () => void;
}

export default class SoundEngine {
    private ctx?: AudioContext;
    private master?: GainNode;
    private readonly samples = new Map<string, Promise<AudioBuffer | undefined>>();
    private readonly firstBarks = new Map(voiceClips.filter(name => name.endsWith('-ack'))
        .map(name => [name, wave(name + '.wav').catch(() => undefined)]));
    private readonly pack: Channel = { gain: .8, request: 0 };
    private readonly flock: Channel = { gain: .55, request: 0 };
    private readonly impact: Channel = { gain: .65, request: 0 };

    private rainBuffer?: AudioBuffer;
    private rain?: { source: AudioBufferSourceNode; gain: GainNode };
    private rainStop?: number;

    private getCtx(): AudioContext | undefined {
        try {
            if (!this.ctx) {
                this.ctx = new AudioContext();
                this.master = this.ctx.createGain();
                this.master.gain.value = 0.4;
                this.master.connect(this.ctx.destination);
            }
            if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
            return this.ctx;
        } catch {
            // A browser without audio permission can still play the game.
            return undefined;
        }
    }

    // Fetch each dog's first answer ahead of time, but only open Web Audio
    // and decode samples in response to a gesture (including on iOS).
    prime(): void {
        const ctx = this.getCtx();
        if (!ctx || this.samples.size) return;
        for (const name of ['plop', ...voiceClips]) {
            const bytes = this.firstBarks.get(name) ?? wave(name + '.wav');
            this.samples.set(name, bytes.then(data => data && ctx.decodeAudioData(data)).catch(() => undefined));
        }
        this.firstBarks.clear();
    }

    stopCues(): void {
        for (const channel of [this.pack, this.flock, this.impact]) {
            channel.request++;
            channel.fade?.();
            channel.fade = undefined;
        }
    }

    voice(name: string | null): void {
        if (!name) return;
        const sheep = name.startsWith('ewe-') || name.startsWith('lamb-');
        this.cue(name, sheep ? this.flock : this.pack);
    }

    plop(): void {
        this.cue('plop', this.impact);
    }

    private cue(name: string, channel: Channel): void {
        if (document.hidden || !document.hasFocus() || document.querySelector('dialog[open]')) return;
        this.prime();
        if (this.ctx) void this.play(this.ctx, name, channel).catch(() => {});
    }

    private async play(ctx: AudioContext, name: string, channel: Channel): Promise<void> {
        const requested = ++channel.request;
        const when = ctx.currentTime;
        const buffer = await this.samples.get(name);
        // A late plop would sound like a second landing on the rebound.
        const deadline = channel === this.impact ? .08 : .45;
        if (!buffer || requested !== channel.request || ctx.currentTime - when > deadline) return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.value = channel.gain;
        source.connect(gain).connect(this.master!);
        channel.fade?.();
        source.start();
        const fade = () => {
            const now = ctx.currentTime;
            gain.gain.setTargetAtTime(0, now, .005);
            source.stop(now + .025);
        };
        channel.fade = fade;
        source.onended = () => {
            if (channel.fade === fade) channel.fade = undefined;
        };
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
        const ctx = volume ? this.getCtx() : this.ctx;
        if (!ctx) return;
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
}
