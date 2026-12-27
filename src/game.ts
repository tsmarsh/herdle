import type { Celebration } from './animal-motion.js';
import { Dog, SheepState } from './entities.js';
import { chapters, weatherForChapter } from './story.js';
import { passages } from './passages.js';
import { createSession } from './session.js';
import Renderer, { groundSteering } from './renderer.js';
import { Joystick } from './joystick.js';
import { PackStick } from './pack-stick.js';
import { BrowserController, type PadAction } from './browser-controller.js';
import { bindDogButton } from './dog-button.js';
import { encodeJourney, progressKey, restoreJourney } from './progress.js';
import { betterScore, type Scorecard } from './score.js';
import Vector from './vector.js';
import { GameConfig, loadConfig, saveConfig, DEFAULT_CONFIG } from './config.js';

import SoundEngine from './sound.js';

const element = (id: string) => document.getElementById(id)!;
const dialog = (id: string) => element(id) as HTMLDialogElement;

function clock(seconds: number): string {
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function stopwatch(ticks: number, complete: boolean): string {
    const fraction = complete ? String(Math.round(ticks % 60 * 100 / 60)).padStart(2, '0')
        : Math.floor(ticks % 60 / 6);
    return clock(Math.floor(ticks / 60)) + '.' + fraction;
}

function rating({ sheep, silver }: Scorecard) {
    const icons = document.createElement('span');
    icons.className = 'sheep-rating';
    if (silver) icons.classList.add('silver');
    icons.setAttribute('role', 'img');
    icons.setAttribute('aria-label', sheep + ' out of 3 ' + (silver ? 'silver' : 'golden') + ' sheep');
    const earned = silver ? '#silver-sheep' : '#golden-sheep';
    for (let i = 0; i < 3; i++) {
        const symbol = i < sheep ? earned : '#sheep-slot';
        icons.insertAdjacentHTML('beforeend', '<svg aria-hidden="true"><use href="' + symbol + '"/></svg>');
        if (i < sheep) icons.lastElementChild!.classList.add('earned');
    }
    return icons;
}

function showScorecard(score: Scorecard) {
    const silver = !!score.silver;
    element('rating-heading').textContent = silver ? 'Silver sheep' : 'Rating';
    element('rating-guide').textContent = silver
        ? 'One silver sheep for finishing, one for the time target and one for the dog target.'
        : 'One golden sheep for finishing, one for the time target and one for meeting both click and dog targets.';
    element('clicks-heading').hidden = element('result-clicks').hidden = element('goal-clicks').hidden = silver;
    element('result-rating').replaceChildren(rating(score));
    element('result-time').textContent = stopwatch(score.elapsedTicks, true);
    element('result-clicks').textContent = String(score.clicks);
    element('result-dogs').textContent = String(score.dogsUsed);
    element('goal-time').textContent = clock(score.parSeconds);
    element('goal-clicks').textContent = String(score.parClicks);
    element('goal-dogs').textContent = String(score.parDogs);
    element('story-result').hidden = false;
}

const opening = {
    title: 'The Way Home', action: 'Find Shep',
    passage: 'Thunder rattles the barn. The storm has scattered the four sheepdogs across the farm. Through the rain, Ace hears a woof from the haystack.'
};
// Once players have practised handling a sheep, let them try the next
// field independently. From The last hill onwards the paw is always opt-in.
function optionalPaw(chapter: number): boolean {
    return chapter >= 20 ||
        (chapter >= 5 && chapter % 2 === 1 && chapter !== 9);
}

class Game {
    private canvas: HTMLCanvasElement;
    private renderer: Renderer;
    private session!: ReturnType<typeof createSession>;
    private activeDogs: Dog[] = [];
    private keysPressed: Record<string, boolean> = {};
    private lastTime?: number;
    private sceneTime = 0;
    private celebration?: Celebration;
    private readonly wins = chapters.map(() => 0);
    private get chapterComplete() { return this.celebration !== undefined; }
    private chapterTitle = '';
    private config = loadConfig();
    private completedChapters: Set<number>;
    private best: Map<number, Scorecard>;
    private silver: Map<number, Scorecard>;
    private sound = new SoundEngine();
    private audioEnabled = false;
    private readonly joystick: Joystick;
    private readonly packStick: PackStick;
    private readonly controller: BrowserController;
    private steeringDog?: Dog;
    private worldWidth = 1200;
    private worldHeight = 900;

    constructor() {
        this.canvas = element('game-canvas') as HTMLCanvasElement;
        this.renderer = new Renderer(this.canvas, this.worldWidth, this.worldHeight);
        const footer = document.querySelector('footer')!;
        this.joystick = new Joystick(footer, (x, y, retarget) => {
            const direction = groundSteering(x, y);
            if (!this.session.steer(direction.x, direction.y, retarget)) {
                this.steeringDog = undefined;
                return;
            }
            this.steeringDog = this.activeDogs.find(d => d.selected);
            this.renderer.aim = null;
            this.sound.voice(this.session.takeVoice());
        }, () => {
            this.steeringDog = undefined;
            this.session.stopSteering();
        });
        this.packStick = new PackStick(footer, indices => {
            this.activeDogs.forEach((dog, i) => dog.selected = indices.includes(i));
            this.joystick.retarget();
            this.updateHUD();
        });
        this.controller = new BrowserController(this.joystick, this.packStick, () => {
            document.body.classList.toggle('using-gamepad', this.controller.active);
            if (this.controller.active && !this.audioEnabled) this.enableAudio();
            this.updateHelp();
            this.updateHint();
            this.resize();
        });
        this.setupInput();
        this.setupConfigUI();
        element('levels').addEventListener('click', () => this.showChapters());
        element('pause').addEventListener('click', () => this.pause());
        element('resume').addEventListener('click', () => dialog('paused').close());
        element('show-hint').addEventListener('click', () => {
            this.renderer.showGuide = !this.renderer.showGuide;
            dialog('paused').close();
            this.canvas.focus();
        });
        element('restart').addEventListener('click', () => {
            dialog('paused').close();
            this.loadChapter(this.session.chapter);
        });
        element('story-action').addEventListener('click', () => {
            if (this.chapterComplete) this.loadChapter(this.nextChapter());
            else this.enterField();
        });
        for (const modal of document.querySelectorAll('dialog')) {
            modal.querySelector('.close')?.addEventListener('click', () => modal.close());
            modal.addEventListener('click', e => {
                if (e.target === modal) {
                    const r = modal.getBoundingClientRect();
                    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
                }
            });
            modal.addEventListener('close', () => this.updateView());
        }
        window.addEventListener('resize', () => this.resize());
        document.addEventListener('visibilitychange', () => {
            this.lastTime = undefined;
            this.updateAudio();
        });
        window.addEventListener('focus', () => this.updateAudio());
        window.addEventListener('blur', () => this.updateAudio());
        const { current, finished, best, silver } = restoreJourney(key => localStorage.getItem(key));
        this.completedChapters = finished;
        this.best = best;
        this.silver = silver;
        this.loadChapter(current);
        document.fonts.ready.then(() => this.resize());
        requestAnimationFrame((t) => this.loop(t));
    }

    private nextChapter(): number {
        return (this.session.chapter + 1) % chapters.length;
    }

    private saveJourney(current: number): void {
        try {
            localStorage.setItem(progressKey, encodeJourney(current, this.completedChapters, this.best, this.silver));
        } catch {
            element('save-warning').textContent = 'Progress could not be saved on this device.';
        }
    }

    private loadChapter(index: number): void {
        this.resetControls();
        this.sound.stopCues();
        this.session = createSession(index, this.config);
        const { chapter, journey, dogs } = this.session;
        this.activeDogs = dogs.filter(dog => !journey.lostDogs.includes(dog));
        this.chapterTitle = chapters[chapter] + ' · The Way Home';
        this.celebration = undefined;
        this.keysPressed = {};
        this.renderer.aim = null;
        this.renderer.droppings.length = 0;
        this.renderer.showGuide = !optionalPaw(chapter);
        this.renderer.zoomed = false;
        element('zoom').setAttribute('aria-pressed', 'false');
        document.body.dataset.chapter = String(chapter);
        document.body.dataset.weather = weatherForChapter(chapter);
        element('level-number').textContent = 'Ch. ' + (chapter + 1);
        element('level-name').textContent = chapters[chapter];
        element('levels').setAttribute('aria-label', 'Choose a chapter. Chapter ' + (chapter + 1) + '. ' + this.chapterTitle);
        element('hud').replaceChildren(...this.activeDogs.map(dog => {
            const button = document.createElement('button');
            button.id = 'dog-' + dog.id;
            button.className = 'dog';
            button.innerHTML = '<svg aria-hidden="true"><use href="#dog"/></svg>' + dog.name + ' <kbd>' + dog.key.toUpperCase() + '</kbd>';
            bindDogButton(button, () => this.toggleDog(dog));
            return button;
        }));
        this.packStick.setTeam(this.activeDogs);
        let pasture = this.chapterTitle + ' pasture';
        const {pen, blackPen} = this.session.field;
        if (blackPen) {
            const vertical = Math.abs(pen.center.y - blackPen.center.y) > Math.abs(pen.center.x - blackPen.center.x);
            const first = vertical ? pen.center.y < blackPen.center.y : pen.center.x < blackPen.center.x;
            pasture += '. ' + (first ? 'White' : 'Black') + ' pen ' + (vertical ? 'above' : 'left of') +
                ' the ' + (first ? 'black' : 'white') + ' pen.';
        }
        this.canvas.setAttribute('aria-label', pasture);
        this.updateHUD();
        this.updateScore(this.session.step(0));
        element('story-result').hidden = true;
        if (chapter === 0) this.showStory(opening);
        else this.enterField();
        this.saveJourney(chapter);
    }

    private showStory(beat: typeof opening): void {
        this.controller.reset();
        this.joystick.setEnabled(false);
        this.packStick.setEnabled(false);
        element('story-title').textContent = beat.title;
        element('story-passage').textContent = beat.passage;
        element('story-action').textContent = beat.action;
        element('story-action').setAttribute('aria-describedby', this.chapterComplete ? 'story-passage story-result' : 'story-passage');
        element('story-card').hidden = false;
        element('hud').hidden = element('controls-hint').hidden = true;
        this.updateView();
        this.resize();
        element('story-action').focus();
    }

    private enterField(): void {
        element('story-card').hidden = true;
        element('hud').hidden = element('controls-hint').hidden = false;
        this.joystick.setEnabled(true);
        this.packStick.setEnabled(true);
        this.updateHint();
        this.canvas.focus();
        this.updateView();
        this.resize();
    }

    private resize(): void {
        this.renderer.resize(this.activeDogs.find(d => d.selected)?.pos ?? this.activeDogs[0].pos);
    }

    private updateAudio(): void {
        const muted = document.hidden || !document.hasFocus() || document.querySelector('dialog[open]');
        if (muted) this.sound.stopCues();
        if (this.audioEnabled) this.sound.setWeather(muted ? 'clear' : weatherForChapter(this.session.chapter));
    }

    private updateView(): void {
        if (document.querySelector('dialog[open]')) this.resetControls();
        this.updateAudio();
        const story = !element('story-card').hidden && element('story-title').textContent;
        document.title = (document.querySelector('dialog[open] h2')?.textContent || story || this.chapterTitle) + ' · Herdle';
    }

    private updateScore({ penned, clicks, elapsedTicks, complete, silver }: ReturnType<typeof this.session.step>): void {
        const { journey, sheep } = this.session;
        let score = penned + ' / ' + sheep.length;
        let label = ' sheep penned';
        if (journey.lostDogs.length) {
            score = journey.arrived + ' / ' + journey.lostDogs.length;
            label = ' friends reached';
        } else if (journey.blackPen) {
            let black = 0, safe = 0;
            for (const animal of sheep) if (animal.black) {
                black++;
                if (animal.state === SheepState.PENNED) safe++;
            }
            label += '. ' + safe + ' of ' + black + ' black, ' + (penned - safe) + ' of ' + (sheep.length - black) + ' white.';
        }
        if (element('score').textContent !== score) element('score').textContent = score;
        if (element('score-label').textContent !== label) {
            element('score-label').textContent = label;
            element('score-icon').setAttribute('href', journey.blackPen ? '#mixed-flock' : sheep.length ? '#sheep' : '#dog');
            element('score').parentElement!.title = journey.blackPen ? score + label : '';
        }
        if (element('click-counter').hidden !== !!silver) {
            element('click-counter').hidden = !!silver;
            element('silver-mode').hidden = !silver;
            element('score-mode').textContent = silver ? 'Silver sheep for finishing, time and dogs.' : '';
        }
        const time = stopwatch(elapsedTicks, complete);
        if (element('clicks').textContent !== String(clicks)) element('clicks').textContent = String(clicks);
        if (element('stopwatch').textContent !== time) element('stopwatch').textContent = time;
    }

    private updateHUD(): void {
        this.packStick.sync();
        for (const dog of this.activeDogs) {
            element('dog-' + dog.id).setAttribute('aria-pressed', String(dog.selected));
        }
        this.updateHint();
    }

    private hint(): string {
        const { chapter, journey } = this.session;
        const selected = this.activeDogs.filter(d => d.selected);
        const action = this.controller.active ? 'Aim for' : this.joystick.visible ? 'Tap' : 'Click';
        if (journey.feedback) return journey.feedback;
        const guards = journey.guards;
        const waiting = this.activeDogs.filter(d => guards.includes(d) ||
            journey.lostDogs.some(friend => journey.rescuer(friend) === d));
        const free = this.activeDogs.filter(d => !waiting.includes(d));
        const posted = selected.find(d => waiting.includes(d));
        if (posted && free.length) {
            if (this.packStick.visible) return 'Choose ' + free[0].name + ' on the right to leave ' + posted.name + ' here.';
            const next = selected.length === 1 ? ' Then select ' + free[0].name + '.' : '';
            return action + ' ' + posted.name + ' to leave him here.' + next;
        }
        if (!selected.length) return free.length === 1 ? 'Select ' + free[0].name + ' to move him.' : 'Choose a dog to move.';
        if (this.controller.active && chapter === 8) return 'Choose a dog with the right stick. Press it for both.';
        if (this.packStick.visible && chapter === 8) return 'Choose a dog on the right for each heart. Center selects both.';
        if (selected.length > 1 && !this.packStick.visible) return action + ' a selected dog to leave him behind.';
        if (journey.lostDogs.length > 1 && waiting.length) return 'Send ' + selected[0].name + ' to the remaining heart.';
        if (journey.gaps.length && waiting.length) {
            if (waiting.length < journey.gaps.length) return 'Send ' + selected[0].name + ' to an open gap.';
            if (this.renderer.showGuide) return 'Leave the guards in place. Keep moving ' + selected[0].name + ' behind the flock.';
        }
        if (chapter === 0 && this.controller.active) return 'Use the left stick to steer Ace to the heart. Menu pauses.';
        if (chapter === 0 && this.joystick.visible) return 'Drag the stick to steer Ace or tap the heart above Shep.';
        if (chapter === 0) return action + ' the grass to move Ace. Aim for the heart above Shep.';
        if (chapter === 2 && journey.guidePoint) return action + ' the gold paw to steer Ace round the end of the hedge.';
        if (chapter === 4) return 'Sheep move away from Ace. ' + action + ' the moving paw to keep him behind the lamb.';
        if (chapter === 10) return 'Leave a dog at the blue shield to guard the gap. The other can guide the ewe.';
        if (journey.blackPen) return passages[chapter].hint;
        if (journey.regrouping && chapter === 12) return 'Look for the orange mark. Send Ace behind the stray to bring the pair together.';
        if (this.session.sheep.length > 1 && !journey.regrouping) {
            if (chapter === 20) return 'Keep the bouncy dog back while you guide the pair.';
            if (journey.gaps.length) return 'Watch the fence as the pair turn. Which gap needs a guard?';
            return 'Walk round the outside of the pair to steer them towards the pen.';
        }
        if (journey.lostDogs.length === 1 && !journey.guidePoint && chapter > 1)
            return 'Now ' + action.toLowerCase() + ' the heart to reach Shep.';
        return passages[chapter].hint;
    }

    private updateHint(): void {
        const { journey } = this.session;
        const prompt = !this.renderer.showGuide && journey.guidePoint && journey.predators.every(p => p.held) ?
            ' Pause for a paw.' : '';
        const message = this.hint() + prompt + (this.renderer.zoomed ? ' · Drag to pan' : '');
        const hint = element('controls-hint');
        if (hint.textContent !== message) hint.textContent = message;
    }

    private resetControls(): void {
        this.controller.reset();
        this.joystick.reset();
        this.packStick.reset();
    }

    private toggleDog(dog: Dog): void {
        this.resetControls();
        dog.selected = !dog.selected;
        this.updateHUD();
    }

    private moveDogs(p: Vector): void {
        this.resetControls();
        const sent = this.session.move(p.x, p.y);
        this.sound.voice(this.session.takeVoice());
        this.updateScore(this.session.step(0));
        if (sent.length && !element('story-card').hidden) this.enterField();
    }

    private updateHelp(): void {
        element('controller-help').hidden = !this.controller.active;
        element('stick-help').hidden = !this.joystick.visible || this.controller.active;
        element('pack-help').hidden = !this.packStick.visible;
        element('pack-help').textContent = this.packStick.help;
    }

    private pause(): void {
        this.updateHelp();
        element('show-hint').hidden = !optionalPaw(this.session.chapter);
        element('show-hint').textContent = this.renderer.showGuide ? 'Hide gold paw' : 'Show gold paw';
        dialog('paused').showModal();
        this.updateView();
    }

    private gamepadAction(action: PadAction): void {
        const modal = document.querySelector<HTMLDialogElement>('dialog[open]');
        if (modal) {
            if (action === 'back' || (action === 'pause' && modal.id === 'paused')) return modal.close();
            if (modal.id !== 'paused' && modal.id !== 'level-select') return;
            const choices = Array.from(modal.querySelectorAll<HTMLButtonElement>('button:not([hidden], .close)'));
            const current = choices.findIndex(b => b === document.activeElement);
            if (action === 'confirm') choices[current]?.click();
            if (action === 'previous' || action === 'next') {
                const index = (current + (action === 'next' ? 1 : -1) + choices.length) % choices.length;
                choices[index].focus();
            }
            return;
        }
        if (action === 'pause') this.pause();
        if (action === 'chapters') this.showChapters();
        if (action === 'confirm' && !element('story-card').hidden) element('story-action').click();
    }

    private enableAudio(): void {
        this.sound.prime();
        this.audioEnabled = true;
        this.updateAudio();
    }

    private setupInput(): void {
        const enableAudio = () => this.enableAudio();
        window.addEventListener('touchstart', enableAudio, { once: true, passive: true });
        window.addEventListener('click', enableAudio, { once: true });
        window.addEventListener('keydown', enableAudio, { once: true });
        window.addEventListener('keydown', e => {
            if (document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey) return;
            if (e.key === 'Escape') return this.openConfig();
            const key = e.key.toLowerCase();
            if (key === 'p' && !e.repeat) return this.pause();
            if (this.chapterComplete) return;
            if (this.activeDogs.some(d => d.key === key)) {
                this.resetControls();
                this.keysPressed[key] = true;
                this.activeDogs.forEach(d => d.selected = !!this.keysPressed[d.key]);
                this.updateHUD();
            }
        });
        window.addEventListener('keyup', e => delete this.keysPressed[e.key.toLowerCase()]);
        window.addEventListener('blur', () => this.keysPressed = {});
        this.canvas.addEventListener('keydown', e => {
            if (this.chapterComplete) return;
            if (e.key === 'Enter' && this.renderer.aim) {
                this.moveDogs(this.renderer.aim);
                this.renderer.aim = null;
            }
            if (!e.key.startsWith('Arrow')) return;
            e.preventDefault();
            const pos = this.renderer.aim ?? this.activeDogs.find(d => d.selected)?.pos ?? this.activeDogs[0].pos;
            const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
            const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
            this.renderer.aim = new Vector(Math.max(0, Math.min(this.worldWidth, pos.x + dx * 25)),
                Math.max(0, Math.min(this.worldHeight, pos.y + dy * 25)));
            this.renderer.follow(this.renderer.aim);
        });
        const zoom = element('zoom');
        zoom.addEventListener('click', () => {
            this.resetControls();
            this.renderer.zoomed = !this.renderer.zoomed;
            this.updateHUD();
            zoom.setAttribute('aria-pressed', String(this.renderer.zoomed));
            this.resize();
        });
        let start = new Vector(), last = new Vector(), dragged = false;
        this.canvas.addEventListener('pointerdown', e => {
            if (!e.isPrimary || e.button !== 0) return;
            this.resetControls();
            this.canvas.setPointerCapture(e.pointerId);
            this.renderer.aim = null;
            start = last = new Vector(e.clientX, e.clientY);
            dragged = false;
        });
        this.canvas.addEventListener('pointermove', e => {
            if (!e.isPrimary || !this.canvas.hasPointerCapture(e.pointerId)) return;
            const p = new Vector(e.clientX, e.clientY);
            if (p.dist(start) > 8) dragged = true;
            if (dragged && this.renderer.zoomed) this.renderer.pan(p.x - last.x, p.y - last.y);
            last = p;
        });
        this.canvas.addEventListener('pointerup', e => {
            if (!e.isPrimary || dragged || !this.canvas.hasPointerCapture(e.pointerId)) return;
            if (this.chapterComplete) return;
            const marker = this.renderer.markerAt(this.session.journey, e.clientX, e.clientY);
            if (marker) return this.moveDogs(marker);
            const dog = this.renderer.dogAt(this.activeDogs, e.clientX, e.clientY);
            if (dog && !element('story-card').hidden) this.enterField();
            else if (dog) this.toggleDog(dog);
            else this.moveDogs(this.renderer.screenToWorld(e.clientX, e.clientY));
        });
    }

    private setupConfigUI(): void {
        const btn = document.getElementById('config-btn');
        const applyBtn = document.getElementById('config-apply');
        const resetBtn = document.getElementById('config-reset');

        btn?.addEventListener('click', () => this.openConfig());
        applyBtn?.addEventListener('click', () => this.applyConfig());
        resetBtn?.addEventListener('click', () => this.resetConfig());

        // Wire up live slider value displays
        const sliders = document.querySelectorAll<HTMLInputElement>('#config-modal input[type="range"]');
        for (const slider of sliders) {
            slider.addEventListener('input', () => {
                const display = slider.parentElement?.querySelector('.slider-value');
                if (display) display.textContent = slider.value;
            });
        }
    }

    private showChapters(): void {
        const grid = element('level-grid');
        grid.replaceChildren();
        element('route-progress').textContent = this.completedChapters.size + ' / ' + chapters.length + ' complete';
        grid.scrollTop = 0;
        let group = grid;
        chapters.forEach((name, i) => {
            const card = document.createElement('button');
            if (i === this.session.chapter) card.setAttribute('aria-current', 'true');
            card.className = 'level-card';
            const label = document.createElement('span');
            label.className = 'level-number';
            if (i === 0 || passages[i - 1].lesson !== passages[i].lesson) {
                const section = document.createElement('section');
                section.className = 'lesson';
                const heading = document.createElement('h3');
                heading.textContent = passages[i].lesson;
                group = document.createElement('div');
                group.className = 'lesson-fields';
                section.append(heading, group);
                grid.append(section);
            }
            label.textContent = String(i + 1);
            const done = this.completedChapters.has(i);
            let description = 'Chapter ' + (i + 1) + '. ' + name + (done ? '. Complete' : '');
            const best = this.best.get(i);
            const silver = this.silver.get(i);
            if (done) card.classList.add('done');
            card.append(label);
            if (best || silver) {
                const details = document.createElement('span');
                details.className = 'best-score';
                const title = document.createElement('strong');
                title.textContent = name;
                details.append(title);
                for (const run of [best, silver]) {
                    if (!run) continue;
                    const icons = rating(run);
                    const stats = document.createElement('small');
                    stats.textContent = 'Best ' + stopwatch(run.elapsedTicks, true) +
                        (run.silver ? '' : ' · ' + run.clicks + (run.clicks === 1 ? ' click' : ' clicks')) +
                        ' · ' + run.dogsUsed + (run.dogsUsed === 1 ? ' dog' : ' dogs');
                    details.append(icons, stats);
                    description += '. ' + icons.getAttribute('aria-label') + '. ' + stats.textContent;
                }
                card.append(details);
            } else card.append(name);
            if (done && !best && !silver) {
                const check = document.createElement('span');
                check.className = 'done-mark';
                check.textContent = '✓';
                card.append(check);
            }
            card.setAttribute('aria-label', description);
            card.addEventListener('click', () => {
                dialog('level-select').close();
                this.loadChapter(i);
            });
            group.appendChild(card);
        });
        dialog('level-select').showModal();
        this.updateView();
        grid.querySelector<HTMLButtonElement>('[aria-current]')?.focus();
    }

    private openConfig(): void {
        this.populateConfigUI(this.config);
        dialog('config-modal').showModal();
        this.updateView();
    }

    private populateConfigUI(config: GameConfig): void {
        for (const dc of config.dogs) {
            const setSlider = (trait: string, value: number) => {
                const el = document.getElementById(`${dc.id}-${trait}`) as HTMLInputElement | null;
                if (el) {
                    el.value = String(value);
                    const display = el.parentElement?.querySelector('.slider-value');
                    if (display) display.textContent = String(value);
                }
            };
            setSlider('speed', dc.personality.speed);
            setSlider('obedience', dc.personality.obedience);
            setSlider('distractibility', dc.personality.distractibility);
        }

        const radius = element('cfg-flock-radius') as HTMLInputElement;
        radius.value = String(config.settings.sheepFlockRadius);
        element('flock-value').textContent = radius.value;
    }

    private readConfigFromUI(): void {
        for (const dc of this.config.dogs) {
            const readSlider = (trait: string): number | null => {
                const el = document.getElementById(`${dc.id}-${trait}`) as HTMLInputElement | null;
                return el ? parseFloat(el.value) : null;
            };
            dc.personality.speed = readSlider('speed') ?? dc.personality.speed;
            dc.personality.obedience = readSlider('obedience') ?? dc.personality.obedience;
            dc.personality.distractibility = readSlider('distractibility') ?? dc.personality.distractibility;
        }

        this.config.settings.sheepFlockRadius = (element('cfg-flock-radius') as HTMLInputElement).valueAsNumber;
    }

    private applyConfig(): void {
        this.readConfigFromUI();
        try {
            saveConfig(this.config);
        } catch {
            element('save-warning').textContent = 'Settings apply until this window closes.';
        }
        dialog('config-modal').close();
        this.loadChapter(this.session.chapter);
    }

    private resetConfig(): void {
        this.populateConfigUI(DEFAULT_CONFIG);
    }

    private update(dt: number): void {
        const { chapter } = this.session;
        const score = this.session.step(dt);
        if (this.steeringDog) this.renderer.track(this.steeringDog.pos);
        this.sound.voice(this.session.takeVoice());
        for (const { x, y } of this.session.takeDroppings()) {
            this.renderer.droppings.push({ pos: new Vector(x, y), at: this.sceneTime });
        }
        if (score.complete) this.celebration = { at: this.sceneTime, replay: this.wins[chapter]++ };
        this.updateScore(score);
        if (!score.scorecard) return this.updateHint();
        showScorecard(score.scorecard);
        const records = score.scorecard.silver ? this.silver : this.best;
        if (betterScore(score.scorecard, records.get(chapter))) records.set(chapter, score.scorecard);
        this.completedChapters.add(chapter);
        this.saveJourney(this.nextChapter());
        this.showStory(passages[chapter]);
    }

    private loop(time: number): void {
        const inField = element('story-card').hidden && !document.querySelector('dialog[open]');
        const action = this.controller.poll((time - (this.lastTime ?? time)) / 1000, inField);
        if (action) this.gamepadAction(action);
        if (document.hidden || document.querySelector('dialog[open]')) {
            this.lastTime = undefined;
        } else {
            // Weather continues over the story cards, without catching up after a pause.
            const elapsed = time - (this.lastTime ?? time);
            this.lastTime = time;
            this.sceneTime += elapsed;
            if (elapsed > 0 && !this.chapterComplete) this.update(elapsed / 1000);
            const { dogs, sheep, field, chapter, journey } = this.session;
            const plop = this.renderer.draw(dogs, sheep, field.obstacles, field.pen, this.sceneTime, chapter, journey, this.celebration);
            if (plop) this.sound.plop();
        }
        requestAnimationFrame((t) => this.loop(t));
    }
}

new Game();
