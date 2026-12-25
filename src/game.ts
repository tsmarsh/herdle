import { Dog, SheepState } from './entities.js';
import { chapters, weatherForChapter } from './story.js';
import { passages } from './passages.js';
import { createSession } from './session.js';
import Renderer from './renderer.js';
import { LEVELS } from './levels.js';
import Vector from './vector.js';
import { GameConfig, loadConfig, saveConfig, DEFAULT_CONFIG } from './config.js';

import SoundEngine from './sound.js';

const element = (id: string) => document.getElementById(id)!;
const dialog = (id: string) => element(id) as HTMLDialogElement;

const opening = {
    title: 'The Way Home', action: 'Find Shep',
    passage: 'Thunder rattles the barn. The storm has scattered the four sheepdogs across the farm. Through the rain, Ace hears a woof from the haystack.'
};
// Once players have practised handling a sheep, let them try the next
// field independently. They can still ask for the paw in the pause menu.
function optionalPaw(chapter: number): boolean {
    return chapter >= passages.length - 3 ||
        (chapter >= 5 && chapter % 2 === 1 && chapter !== 9);
}

function readProgress(key: string): number[] {
    try {
        const saved = JSON.parse(localStorage.getItem(key) || '[]');
        if (Array.isArray(saved)) return saved.filter(Number.isInteger);
    } catch { /* Play without progress when storage is unavailable. */ }
    return [];
}

function saveProgress(key: string, values: Iterable<number>): void {
    try {
        localStorage.setItem(key, JSON.stringify([...values]));
    } catch {
        element('save-warning').textContent = 'Progress could not be saved on this device.';
    }
}

// Match old saves by the skills each field actually taught. Home used to
// finish the story, so resume at the next lesson without granting a finale.
function restoreJourney() {
    const [current] = readProgress('herdle-current');
    const chapters = readProgress('herdle-chapters');
    const saved = { current, chapters };
    try {
        if (localStorage.getItem('herdle-route-version') === '2') return saved;
        const old = [0, 3, 4, 7, 9, 10];
        const chapter = current - LEVELS.length;
        if ((current === undefined || chapter <= old.length) && chapters.every(c => c >= 0 && c <= old.length)) {
            localStorage.setItem('herdle-journey-v1', JSON.stringify(saved));
            if (chapter >= 0) saved.current = LEVELS.length + (old[chapter] ?? 11);
            saved.chapters = chapters.filter(c => c < old.length).map(c => old[c]);
            localStorage.setItem('herdle-chapters', JSON.stringify(saved.chapters));
        }
        localStorage.setItem('herdle-route-version', '2');
    } catch { /* Progress remains available in memory on a read-only device. */ }
    return saved;
}

class Game {
    private canvas: HTMLCanvasElement;
    private renderer: Renderer;
    private session!: ReturnType<typeof createSession>;
    private activeDogs: Dog[] = [];
    private keysPressed: Record<string, boolean> = {};
    private lastTime?: number;
    private sceneTime = 0;
    private currentLevelIndex = 0;
    private levelComplete = false;
    private currentLevelName = '';
    private config = loadConfig();
    private completedLevels = new Set(readProgress('herdle-completed'));
    private completedChapters: Set<number>;
    private sound = new SoundEngine();
    private audioEnabled = false;
    private coarsePointer = matchMedia('(pointer: coarse)');
    private worldWidth = 1200;
    private worldHeight = 900;

    constructor() {
        this.canvas = element('game-canvas') as HTMLCanvasElement;
        this.renderer = new Renderer(this.canvas, this.worldWidth, this.worldHeight);
        this.setupInput();
        this.setupConfigUI();
        element('levels').addEventListener('click', () => this.showLevelSelect());
        element('story-mode').addEventListener('click', () => this.populatePicker(true));
        element('classic-mode').addEventListener('click', () => this.populatePicker(false));
        element('pause').addEventListener('click', () => this.pause());
        element('resume').addEventListener('click', () => dialog('paused').close());
        element('show-hint').addEventListener('click', () => {
            this.renderer.showGuide = !this.renderer.showGuide;
            dialog('paused').close();
            this.canvas.focus();
        });
        element('restart').addEventListener('click', () => {
            dialog('paused').close();
            this.loadLevel(this.currentLevelIndex);
        });
        element('story-action').addEventListener('click', () => {
            if (this.levelComplete) this.loadLevel(this.nextChapter());
            else this.enterField();
        });
        for (const modal of document.querySelectorAll('dialog')) {
            modal.querySelector('.close')?.addEventListener('click', () => modal.close());
            modal.addEventListener('click', e => {
                if (e.target === modal && modal.id !== 'complete') {
                    const r = modal.getBoundingClientRect();
                    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
                }
            });
            modal.addEventListener('close', () => this.updateView());
        }
        dialog('complete').addEventListener('cancel', e => e.preventDefault());
        element('continue').addEventListener('click', () => {
            dialog('complete').close();
            this.showLevelSelect();
        });
        window.addEventListener('resize', () => this.resize());
        document.addEventListener('visibilitychange', () => {
            this.lastTime = undefined;
            this.updateRain();
        });
        window.addEventListener('focus', () => this.updateRain());
        window.addEventListener('blur', () => this.updateRain());
        const { current: saved, chapters: finished } = restoreJourney();
        this.completedChapters = new Set(finished);
        this.loadLevel(saved >= 0 && saved < LEVELS.length + chapters.length ? saved : LEVELS.length);
        document.fonts.ready.then(() => this.resize());
        requestAnimationFrame((t) => this.loop(t));
    }

    private nextChapter(): number {
        return LEVELS.length + (this.session.chapter + 1) % chapters.length;
    }

    private loadLevel(index: number): void {
        this.currentLevelIndex = index;
        this.session = createSession(index, this.config);
        const { chapter, journey, dogs } = this.session;
        this.activeDogs = dogs.filter(dog => !journey?.lostDogs.includes(dog));
        this.currentLevelName = journey ? chapters[chapter] + ' · The Way Home' : LEVELS[index].name;
        this.levelComplete = false;
        this.keysPressed = {};
        this.renderer.aim = null;
        this.renderer.showGuide = !optionalPaw(chapter);
        this.renderer.zoomed = false;
        element('zoom').setAttribute('aria-pressed', 'false');
        document.body.dataset.chapter = String(chapter);
        document.body.dataset.weather = weatherForChapter(chapter);
        element('level-number').textContent = journey ? 'Ch. ' + (chapter + 1) : 'Level ' + (index + 1);
        element('level-name').textContent = journey ? chapters[chapter] : LEVELS[index].name.split(': ')[1];
        element('levels').setAttribute('aria-label', 'Choose a chapter or level. Current: ' + this.currentLevelName);
        element('hud').replaceChildren(...this.activeDogs.map(dog => {
            const button = document.createElement('button');
            button.id = 'dog-' + dog.id;
            button.className = 'dog';
            button.innerHTML = '<svg aria-hidden="true"><use href="#dog"/></svg>' + dog.name + ' <kbd>' + dog.key.toUpperCase() + '</kbd>';
            button.addEventListener('click', () => this.toggleDog(dog));
            return button;
        }));
        this.canvas.setAttribute('aria-label', this.currentLevelName + ' pasture');
        this.updateHUD();
        this.updateScore(0, 0);
        if (chapter === 0) this.showStory(opening);
        else this.enterField();
        saveProgress('herdle-current', [index]);
    }

    private showStory(beat: typeof opening): void {
        element('story-title').textContent = beat.title;
        element('story-passage').textContent = beat.passage;
        element('story-action').textContent = beat.action;
        element('story-card').hidden = false;
        element('hud').hidden = element('controls-hint').hidden = true;
        this.updateView();
        this.resize();
        element('story-action').focus();
    }

    private enterField(): void {
        element('story-card').hidden = true;
        element('hud').hidden = element('controls-hint').hidden = false;
        this.canvas.focus();
        this.updateView();
        this.resize();
    }

    private resize(): void {
        this.renderer.resize(this.activeDogs.find(d => d.selected)?.pos ?? this.activeDogs[0].pos);
    }

    private updateRain(): void {
        if (!this.audioEnabled) return;
        const muted = document.hidden || !document.hasFocus() || document.querySelector('dialog[open]');
        this.sound.setWeather(muted ? 'clear' : weatherForChapter(this.session.chapter));
    }

    private updateView(): void {
        this.updateRain();
        const story = !element('story-card').hidden && element('story-title').textContent;
        document.title = (document.querySelector('dialog[open] h2')?.textContent || story || this.currentLevelName) + ' · Herdle';
    }

    private updateScore(penned: number, fallen: number): void {
        const { journey, sheep } = this.session;
        let score = penned + ' / ' + (sheep.length - fallen);
        let label = ' sheep penned';
        if (journey?.lostDogs.length) {
            score = journey.arrived + ' / ' + journey.lostDogs.length;
            label = ' friends reached';
        }
        if (element('score').textContent !== score) element('score').textContent = score;
        if (element('score-label').textContent !== label) {
            element('score-label').textContent = label;
            element('score-icon').setAttribute('href', sheep.length ? '#sheep' : '#dog');
        }
    }

    private updateHUD(): void {
        for (const dog of this.activeDogs) {
            element('dog-' + dog.id).setAttribute('aria-pressed', String(dog.selected));
        }
        this.updateHint();
    }

    private hint(): string {
        const { chapter, journey } = this.session;
        const selected = this.activeDogs.filter(d => d.selected);
        const action = this.coarsePointer.matches ? 'Tap' : 'Click';
        if (!journey) return selected.length ? action + ' the field to move ' +
            (selected.length > 1 ? 'your dogs' : selected[0].name) : 'Choose a dog to move.';

        if (journey.feedback) return journey.feedback;
        const guards = journey.guards;
        const waiting = this.activeDogs.filter(d => guards.includes(d) ||
            journey.lostDogs.some(friend => journey.rescuer(friend) === d));
        const free = this.activeDogs.filter(d => !waiting.includes(d));
        const posted = selected.find(d => waiting.includes(d));
        if (posted && free.length) {
            const next = selected.length === 1 ? ' Then select ' + free[0].name + '.' : '';
            return action + ' ' + posted.name + ' to leave him here.' + next;
        }
        if (!selected.length) return free.length === 1 ? 'Select ' + free[0].name + ' to move him.' : 'Choose a dog to move.';
        if (selected.length > 1) return 'Choose one dog at a time. ' + action + ' a selected dog to leave him behind.';
        if (journey.lostDogs.length > 1 && waiting.length) return 'Send ' + selected[0].name + ' to the remaining heart.';
        if (journey.gaps.length && waiting.length) {
            if (waiting.length < journey.gaps.length) return 'Send ' + selected[0].name + ' to an open gap.';
            if (!journey.guidePoint) return 'Keep the gaps covered until the sheep are safe.';
            if (this.renderer.showGuide) return 'Keep watch. Send ' + selected[0].name + ' to the gold paw.';
        }
        if (chapter === 0) return action + ' the grass to move Ace. Aim for the heart above Shep.';
        if (chapter === 2 && journey.guidePoint) return action + ' the gold paw to steer Ace round the end of the hedge.';
        if ((chapter === 4 || chapter === 5) && !journey.guidePoint) return 'That’s it! The lamb is heading for the pen.';
        if (chapter === 6 && !journey.guidePoint) return 'Watch where the sheep stops. Then move Ace behind her again.';
        if (chapter === 10) return 'Leave a dog at the blue shield to guard the gap. The other can guide the ewe.';
        if (journey.regrouping && chapter === 12) return 'Look for the orange mark. Send Ace behind the stray to bring the pair together.';
        if (this.session.sheep.length > 1 && !journey.regrouping) {
            if (!journey.guidePoint) return 'The pair are moving together. Watch where they stop.';
            if (chapter === 20) return 'Keep the bouncy dog back while you guide the pair.';
            if (journey.gaps.length) return 'Watch the fence as the pair turn. Which gap needs a guard?';
            return 'Walk round the outside of the pair to steer them towards the pen.';
        }
        if (journey.lostDogs.length === 1 && !journey.guidePoint && chapter > 1)
            return 'Now ' + action.toLowerCase() + ' the heart to reach Shep.';
        return passages[chapter].hint;
    }

    private updateHint(): void {
        const prompt = !this.renderer.showGuide && this.session.journey?.guidePoint ? ' Pause for a paw.' : '';
        const message = this.hint() + prompt + (this.renderer.zoomed ? ' · Drag to pan' : '');
        const hint = element('controls-hint');
        if (hint.textContent !== message) hint.textContent = message;
    }

    private toggleDog(dog: Dog): void {
        dog.selected = !dog.selected;
        this.updateHUD();
    }

    private moveDogs(p: Vector): void {
        const sent = this.session.move(p.x, p.y);
        if (sent.length && !element('story-card').hidden) this.enterField();
        for (const dog of sent) this.sound.dogAck(dog.id);
    }

    private pause(): void {
        element('show-hint').hidden = !optionalPaw(this.session.chapter);
        element('show-hint').textContent = this.renderer.showGuide ? 'Hide gold paw' : 'Show gold paw';
        dialog('paused').showModal();
        this.updateView();
    }

    private setupInput(): void {
        const enableRain = () => {
            this.audioEnabled = true;
            this.updateRain();
        };
        window.addEventListener('click', enableRain, { once: true });
        window.addEventListener('keydown', enableRain, { once: true });
        window.addEventListener('keydown', e => {
            if (document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey) return;
            if (e.key === 'Escape') return this.openConfig();
            const key = e.key.toLowerCase();
            if (key === 'p' && !e.repeat) return this.pause();
            if (this.levelComplete) return;
            if (this.activeDogs.some(d => d.key === key)) {
                this.keysPressed[key] = true;
                this.activeDogs.forEach(d => d.selected = !!this.keysPressed[d.key]);
                this.updateHUD();
            }
        });
        window.addEventListener('keyup', e => delete this.keysPressed[e.key.toLowerCase()]);
        window.addEventListener('blur', () => this.keysPressed = {});
        this.canvas.addEventListener('keydown', e => {
            if (this.levelComplete) return;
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
            this.renderer.zoomed = !this.renderer.zoomed;
            this.updateHUD();
            zoom.setAttribute('aria-pressed', String(this.renderer.zoomed));
            this.resize();
        });
        let start = new Vector(), last = new Vector(), dragged = false;
        this.canvas.addEventListener('pointerdown', e => {
            if (!e.isPrimary || e.button !== 0) return;
            this.canvas.setPointerCapture(e.pointerId);
            this.renderer.aim = null;
            start = last = new Vector(e.clientX, e.clientY);
            dragged = false;
        });
        this.canvas.addEventListener('pointermove', e => {
            if (!this.canvas.hasPointerCapture(e.pointerId)) return;
            const p = new Vector(e.clientX, e.clientY);
            if (p.dist(start) > 8) dragged = true;
            if (dragged && this.renderer.zoomed) this.renderer.pan(p.x - last.x, p.y - last.y);
            last = p;
        });
        this.canvas.addEventListener('pointerup', e => {
            if (dragged || !this.canvas.hasPointerCapture(e.pointerId)) return;
            if (this.levelComplete) return;
            const journey = this.session.journey;
            if (journey) {
                const marker = this.renderer.markerAt(journey, e.clientX, e.clientY);
                if (marker) return this.moveDogs(marker);
            }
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

    private showLevelSelect(): void {
        this.populatePicker(!!this.session.journey);
        dialog('level-select').showModal();
        this.updateView();
        element('level-grid').querySelector<HTMLButtonElement>('[aria-current]')?.focus();
    }

    private populatePicker(story: boolean): void {
        element('story-mode').setAttribute('aria-pressed', String(story));
        element('classic-mode').setAttribute('aria-pressed', String(!story));
        const grid = element('level-grid');
        grid.replaceChildren();
        const names = story ? chapters : LEVELS.map(level => level.name.split(': ')[1]);
        const completed = story ? this.completedChapters : this.completedLevels;
        element('route-progress').textContent = completed.size + ' / ' + names.length + ' complete';
        grid.classList.toggle('journey', story);
        grid.scrollTop = 0;
        let group = grid;
        names.forEach((name, i) => {
            const index = story ? i + LEVELS.length : i;
            const card = document.createElement('button');
            if (index === this.currentLevelIndex) card.setAttribute('aria-current', 'true');
            card.className = 'level-card';
            const label = document.createElement('span');
            label.className = 'level-number';
            if (story) {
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
                const done = completed.has(i);
                card.setAttribute('aria-label', 'Chapter ' + (i + 1) + '. ' + name + (done ? '. Complete' : ''));
                card.append(label, name);
                if (done) {
                    const check = document.createElement('span');
                    check.className = 'done-mark';
                    check.textContent = '✓';
                    card.classList.add('done');
                    card.append(check);
                }
            } else {
                label.textContent = 'Level ' + (i + 1) + (completed.has(i) ? ' ✔ Complete' : '');
                const details = document.createElement('span');
                details.className = 'level-info';
                const level = LEVELS[i];
                const cliffs = level.setupEnvironment(this.worldWidth, this.worldHeight).cliffs;
                details.textContent = level.numSheep + ' sheep · ' + level.availableDogs.length +
                    (level.availableDogs.length === 1 ? ' dog' : ' dogs') + (cliffs?.length ? ' · cliffs' : '');
                card.append(label, name, details);
            }
            card.addEventListener('click', () => {
                dialog('level-select').close();
                this.loadLevel(index);
            });
            group.appendChild(card);
        });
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

        const s = config.settings;
        const setGameSlider = (id: string, value: number) => {
            const el = document.getElementById(id) as HTMLInputElement | null;
            if (el) {
                el.value = String(value);
                const display = el.parentElement?.querySelector('.slider-value');
                if (display) display.textContent = String(value);
            }
        };
        setGameSlider('cfg-panic-radius', s.sheepPanicRadius);
        setGameSlider('cfg-flock-radius', s.sheepFlockRadius);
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

        const readGameSlider = (id: string): number | null => {
            const el = document.getElementById(id) as HTMLInputElement | null;
            return el ? parseFloat(el.value) : null;
        };
        this.config.settings.sheepPanicRadius = readGameSlider('cfg-panic-radius') ?? this.config.settings.sheepPanicRadius;
        this.config.settings.sheepFlockRadius = readGameSlider('cfg-flock-radius') ?? this.config.settings.sheepFlockRadius;
    }

    private applyConfig(): void {
        this.readConfigFromUI();
        try {
            saveConfig(this.config);
        } catch {
            element('save-warning').textContent = 'Settings apply until this window closes.';
        }
        dialog('config-modal').close();
        this.loadLevel(this.currentLevelIndex);
    }

    private resetConfig(): void {
        this.populateConfigUI(DEFAULT_CONFIG);
    }

    private update(dt: number): void {
        const { sheep, chapter, journey } = this.session;
        const moving = this.activeDogs.filter(dog => dog.destination);
        const spooked = sheep.map(s => s.state === SheepState.SPOOKED);
        const { penned, fallen, complete } = this.session.step(dt);
        for (const dog of moving) if (!dog.destination) this.sound.dogDone(dog.id);
        sheep.forEach((s, i) => {
            if (s.state === SheepState.SPOOKED && !spooked[i]) this.sound.scream();
            else if (s.state === SheepState.FLOCKING && Math.random() < 0.003) this.sound.bleat();
        });
        this.levelComplete = complete;
        this.updateScore(penned, fallen);
        if (!complete) {
            if (journey) this.updateHint();
            return;
        }
        if (journey) {
            this.completedChapters.add(chapter);
            saveProgress('herdle-chapters', this.completedChapters);
            saveProgress('herdle-current', [this.nextChapter()]);
            this.showStory(passages[chapter]);
        } else {
            this.completedLevels.add(this.currentLevelIndex);
            saveProgress('herdle-completed', this.completedLevels);
            element('summary').textContent = penned + ' sheep penned' + (fallen ? ' · ' + fallen + ' fallen' : '');
            dialog('complete').showModal();
            this.updateView();
        }
    }

    private loop(time: number): void {
        if (document.hidden || document.querySelector('dialog[open]')) {
            this.lastTime = undefined;
        } else {
            // Weather continues over the story cards, without catching up after a pause.
            const elapsed = time - (this.lastTime ?? time);
            this.lastTime = time;
            this.sceneTime += elapsed;
            if (elapsed > 0 && !this.levelComplete) this.update(elapsed / 1000);
            const { dogs, sheep, field, chapter, journey } = this.session;
            this.renderer.draw(dogs, sheep, field.obstacles, field.pen, field.cliffs ?? [], this.sceneTime, chapter,
                journey, this.levelComplete);
        }
        requestAnimationFrame((t) => this.loop(t));
    }
}

new Game();
