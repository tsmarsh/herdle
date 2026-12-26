import { voiceClips } from './voices.js';
async function wave(file) {
    if (typeof EMBEDDED_SOUNDS !== 'undefined') {
        return Uint8Array.from(atob(EMBEDDED_SOUNDS[file]), c => c.charCodeAt(0)).buffer;
    }
    const response = await fetch(new URL('../sounds/' + file, import.meta.url));
    if (!response.ok)
        throw new Error('Missing sound: ' + file);
    return response.arrayBuffer();
}
export default class SoundEngine {
    ctx;
    master;
    samples = new Map();
    firstBarks = new Map(voiceClips.filter(name => name.endsWith('-ack'))
        .map(name => [name, wave(name + '.wav').catch(() => undefined)]));
    pack = { gain: .8, request: 0 };
    flock = { gain: .55, request: 0 };
    impact = { gain: .65, request: 0 };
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
        for (const name of ['plop', ...voiceClips]) {
            const bytes = this.firstBarks.get(name) ?? wave(name + '.wav');
            this.samples.set(name, bytes.then(data => data && ctx.decodeAudioData(data)).catch(() => undefined));
        }
        this.firstBarks.clear();
    }
    stopCues() {
        for (const channel of [this.pack, this.flock, this.impact]) {
            channel.request++;
            channel.fade?.();
            channel.fade = undefined;
        }
    }
    voice(name) {
        if (!name)
            return;
        const sheep = name.startsWith('ewe-') || name.startsWith('lamb-');
        this.cue(name, sheep ? this.flock : this.pack);
    }
    plop() {
        this.cue('plop', this.impact);
    }
    cue(name, channel) {
        if (document.hidden || !document.hasFocus() || document.querySelector('dialog[open]'))
            return;
        this.prime();
        if (this.ctx)
            void this.play(this.ctx, name, channel).catch(() => { });
    }
    async play(ctx, name, channel) {
        const requested = ++channel.request;
        const when = ctx.currentTime;
        const buffer = await this.samples.get(name);
        // A late plop would sound like a second landing on the rebound.
        const deadline = channel === this.impact ? .08 : .45;
        if (!buffer || requested !== channel.request || ctx.currentTime - when > deadline)
            return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.value = channel.gain;
        source.connect(gain).connect(this.master);
        channel.fade?.();
        source.start();
        const fade = () => {
            const now = ctx.currentTime;
            gain.gain.setTargetAtTime(0, now, .005);
            source.stop(now + .025);
        };
        channel.fade = fade;
        source.onended = () => {
            if (channel.fade === fade)
                channel.fade = undefined;
        };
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
