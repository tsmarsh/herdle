import { DEFAULT_CONFIG } from './config.js';
async function wave(file) {
    if (typeof EMBEDDED_SOUNDS !== 'undefined') {
        return Uint8Array.from(atob(EMBEDDED_SOUNDS[file]), c => c.charCodeAt(0)).buffer;
    }
    const response = await fetch(new URL('../sounds/' + file, import.meta.url));
    if (!response.ok)
        throw new Error('Missing animal sound: ' + file);
    return response.arrayBuffer();
}
export default class SoundEngine {
    ctx;
    master;
    samples = new Map();
    firstBarks = new Map(DEFAULT_CONFIG.dogs.map(({ id }) => [id, wave(id + '-1.wav').catch(() => undefined)]));
    lastBark = new Map();
    barkAfter = 0;
    bleatAfter = 0;
    lastBleat = 0;
    rainBuffer;
    rain;
    rainStop;
    getCtx() {
        try {
            if (!this.ctx) {
                this.ctx = new AudioContext();
                this.master = this.ctx.createGain();
                this.master.gain.value = 0.4;
                this.master.connect(this.ctx.destination);
            }
            if (this.ctx.state !== 'running')
                void this.ctx.resume().catch(() => { });
            return this.ctx;
        }
        catch {
            // A browser without audio permission can still play the game.
            return undefined;
        }
    }
    // Fetch each dog's first answer ahead of time, but only open Web Audio
    // and decode samples in response to a gesture (including on iOS).
    prime() {
        const ctx = this.getCtx();
        if (!ctx || this.samples.size)
            return;
        for (const [id, first] of this.firstBarks) {
            this.decode(ctx, id + '-1', first);
            this.decode(ctx, id + '-2', wave(id + '-2.wav'));
        }
        for (let i = 1; i <= 4; i++)
            this.decode(ctx, 'sheep-' + i, wave('sheep-' + i + '.wav'));
        this.firstBarks.clear();
    }
    decode(ctx, name, bytes) {
        this.samples.set(name, bytes.then(data => data && ctx.decodeAudioData(data)).catch(() => undefined));
    }
    async play(ctx, name, volume) {
        const when = ctx.currentTime;
        const buffer = await this.samples.get(name);
        // A late response must not queue up a chorus after a slow download.
        if (!buffer || ctx.currentTime - when > .45 || document.hidden || document.querySelector('dialog[open]'))
            return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.value = volume;
        source.connect(gain).connect(this.master);
        source.start();
    }
    dogAck(dogId) {
        this.prime();
        const ctx = this.ctx;
        // A group order gets one reply, even if the whole pack is selected.
        if (!ctx || ctx.currentTime < this.barkAfter)
            return;
        this.barkAfter = ctx.currentTime + .4;
        const variant = this.lastBark.get(dogId) === 1 ? 2 : 1;
        this.lastBark.set(dogId, variant);
        void this.play(ctx, dogId + '-' + variant, .8).catch(() => { });
    }
    bleat(penned = false) {
        const ctx = this.ctx;
        if (!ctx || ctx.currentTime < this.bleatAfter)
            return;
        this.bleatAfter = ctx.currentTime + 2;
        this.lastBleat = this.lastBleat % 4 + 1;
        void this.play(ctx, 'sheep-' + this.lastBleat, penned ? .42 : .55).catch(() => { });
    }
    // Low-pass noise under short, scattered bursts of patter on the grass.
    makeRain(ctx) {
        const rate = ctx.sampleRate;
        const buffer = ctx.createBuffer(1, rate * 6, rate);
        const samples = buffer.getChannelData(0);
        const decay = Math.exp(-1 / (.018 * rate));
        let wind = 0, drop = 0;
        for (let i = 0; i < samples.length; i++) {
            const noise = Math.random() * 2 - 1;
            wind += .13 * (noise - wind);
            if (Math.random() < 20 / rate)
                drop = .15 + Math.random() * .35;
            samples[i] = wind + noise * (.09 + drop);
            drop *= decay;
        }
        return buffer;
    }
    setWeather(weather) {
        const volume = weather === 'storm' ? .06 : weather === 'rain' ? .032 : 0;
        if (!volume && !this.rain)
            return;
        const ctx = volume ? this.getCtx() : this.ctx;
        if (!ctx)
            return;
        if (!this.rain) {
            const source = ctx.createBufferSource();
            this.rainBuffer ??= this.makeRain(ctx);
            source.buffer = this.rainBuffer;
            source.loop = true;
            const gain = ctx.createGain();
            gain.gain.value = 0;
            source.connect(gain).connect(this.master);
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
